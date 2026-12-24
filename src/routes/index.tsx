import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { CalendarDays, Clapperboard, Film, MapPin, RefreshCw, Search, Ticket, X } from "lucide-react";
import { readCache, saveBoard, type Board } from "@/lib/cache";
import { CINEMAS, scheduleDates, dayLabel, filterMovies, matches, presaleCalendar, todayHN, visibleShowtimes, type Filters, type Movie } from "@/lib/movies";
import { getShowtimes } from "@/lib/showtimes.functions";
import { MovieModal } from "@/components/MovieModal";
import { MovieCard } from "@/components/MovieCard";
import { PresaleCalendar } from "@/components/PresaleCalendar";

const showtimesQuery = queryOptions({ queryKey: ["showtimes"], queryFn: () => getShowtimes(), staleTime: 1000 * 60 * 60, retry: 1 });

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cartelera SPS — Cine en San Pedro Sula" },
      { name: "description", content: "Descubre películas, preventas y horarios de Cinemark, Cinépolis y Metrocinemas en San Pedro Sula." },
      { property: "og:title", content: "Cartelera SPS" },
      { property: "og:description", content: "Toda la experiencia de cine en San Pedro Sula, en un solo lugar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

type Tab = "cartelera" | "preventas";

function Index() {
  const { data: fresh, isFetching, isError, refetch } = useQuery(showtimesQuery);
  const [data, setData] = useState<Board | null>(null);
  const [fromCache, setFromCache] = useState(false);
  useEffect(() => { const c = readCache(); if (c) { setData((d) => d ?? c); setFromCache(true); } }, []);
  useEffect(() => { if (fresh) { setData(saveBoard(fresh)); setFromCache(false); } }, [fresh]);
  const [q, setQ] = useState("");
  const [f, setF] = useState<Filters>({ cinema: "all" });
  const [sel, setSel] = useState<{ movie: Movie; date: string | undefined } | null>(null);
  const [tab, setTab] = useState<Tab>("cartelera");
  const [day, setDay] = useState<string | null>(null);

  const today = todayHN();
  const all = data?.movies ?? [];
  const dates = scheduleDates(today);
  const date = day && dates.includes(day) ? day : today;
  const view = { presale: tab === "preventas", date: tab === "cartelera" ? date : undefined };
  const movies = filterMovies(all, f, view).filter((m) => m.title.toLocaleLowerCase("es").includes(q.trim().toLocaleLowerCase("es")));
  const presaleCount = all.filter((m) => m.presale).length;
  const presaleDays = tab === "preventas" ? presaleCalendar(movies, today, f) : null;
  const nothingToShow = presaleDays ? presaleDays.size === 0 : movies.length === 0;
  const nobodyAnswered = !!data && data.status.length > 0 && data.status.every((s) => !s.ok);
  const updatedAt = data ? new Date(data.fetchedAt).toLocaleTimeString("es-HN", { timeZone: "America/Tegucigalpa", hour: "numeric", minute: "2-digit" }) : null;

  return (
    <div className="cinema-site min-h-screen">
      <div className="cinema-topline" />
      <div className="mx-auto max-w-[1440px] px-4 pb-14 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between gap-4 border-b border-white/10 py-5 sm:py-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="cinema-logo flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"><Clapperboard size={22} strokeWidth={2.4} /></span>
            <div className="min-w-0">
              <p className="text-lg font-black tracking-[-0.05em] text-white sm:text-xl">CARTELERA<span className="text-rose-400">.</span>SPS</p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">Tu guía local de cine</p>
            </div>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-zinc-300 sm:flex">
            <MapPin size={14} className="text-rose-400" /> San Pedro Sula, Honduras
          </div>
          <button type="button" onClick={() => refetch()} disabled={isFetching} aria-label="Actualizar cartelera" title="Actualizar cartelera" className="cinema-icon-button flex h-10 w-10 shrink-0 items-center justify-center rounded-full sm:h-11 sm:w-11">
            <RefreshCw size={17} className={isFetching ? "animate-spin" : ""} />
          </button>
        </header>

        <section className="cinema-hero relative overflow-hidden rounded-[28px] px-6 py-11 sm:rounded-[36px] sm:px-11 sm:py-16 lg:px-16 lg:py-20">
          <div className="cinema-hero-glow" aria-hidden="true" />
          <div className="relative z-10 max-w-3xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-rose-400/25 bg-rose-400/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.17em] text-rose-300"><span className="h-1.5 w-1.5 rounded-full bg-rose-400" /> La magia del cine, cerca de ti</div>
            <h1 className="max-w-3xl text-[clamp(2.9rem,7vw,5.75rem)] font-black leading-[0.99] tracking-[-0.065em] text-white">Tu próxima gran <span className="cinema-gradient-text">historia</span> comienza aquí.</h1>
            <p className="mt-6 max-w-xl text-sm leading-7 text-zinc-300 sm:text-base">Todas las películas, horarios y preventas de San Pedro Sula. Encuentra tu función ideal sin saltar de cine en cine.</p>
            <div className="mt-7 flex flex-wrap gap-3 text-xs text-zinc-300">
              <span className="flex items-center gap-2"><Film size={15} className="text-rose-400" /> {data ? `${all.filter(m => !m.presale).length} películas en cartelera` : "Cartelera actualizada"}</span>
              <span className="hidden text-zinc-600 sm:inline">·</span>
              <span className="flex items-center gap-2"><MapPin size={15} className="text-rose-400" /> 4 salas y complejos</span>
            </div>
          </div>
          <div className="cinema-hero-rings pointer-events-none absolute -right-36 -top-32 hidden h-[520px] w-[520px] rounded-full lg:block" aria-hidden="true" />
        </section>

        <div className="mt-8 flex flex-col gap-5 lg:mt-10 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.23em] text-rose-400">Explora la cartelera</p>
            <h2 className="text-3xl font-extrabold tracking-[-0.045em] text-white sm:text-4xl">¿Qué vemos hoy?</h2>
            <p className="mt-2 text-sm text-zinc-400">{updatedAt ? `Actualizado a las ${updatedAt} · Hora de Honduras` : "Buscando funciones disponibles en los cines…"}</p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto">
            <label className="cinema-field flex min-h-12 flex-1 items-center gap-3 rounded-xl px-4 lg:w-64">
              <Search size={17} className="shrink-0 text-zinc-500" />
              <input aria-label="Buscar película" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar película..." className="w-full min-w-0 bg-transparent text-sm text-white outline-none placeholder:text-zinc-500" />
              {q && <button type="button" aria-label="Limpiar búsqueda" onClick={() => setQ("")} className="text-zinc-400 hover:text-white"><X size={16} /></button>}
            </label>
            <select aria-label="Filtrar por cine" value={f.cinema} onChange={(e) => setF({ cinema: e.target.value as Filters["cinema"] })} className="cinema-field min-h-12 w-full rounded-xl px-4 text-sm text-white outline-none sm:w-56">
              <option value="all">Todos los cines</option>
              {CINEMAS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-b border-white/10">
          <nav aria-label="Secciones de la cartelera" className="flex gap-6">
            <button type="button" onClick={() => setTab("cartelera")} aria-pressed={tab === "cartelera"} className={`cinema-tab flex items-center gap-2 pb-4 text-sm font-semibold ${tab === "cartelera" ? "is-active" : ""}`}><Film size={16} /> En cartelera</button>
            <button type="button" onClick={() => setTab("preventas")} aria-pressed={tab === "preventas"} className={`cinema-tab flex items-center gap-2 pb-4 text-sm font-semibold ${tab === "preventas" ? "is-active" : ""}`}><Ticket size={16} /> Preventas {presaleCount > 0 && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">{presaleCount}</span>}</button>
          </nav>
          {data && <span className="hidden pb-4 text-xs text-zinc-500 sm:block">{movies.length} {movies.length === 1 ? "película disponible" : "películas disponibles"}</span>}
        </div>

        {tab === "cartelera" && dates.length > 0 && (
          <div aria-label="Seleccionar fecha" className="cinema-date-scroll mt-6 flex gap-2 overflow-x-auto pb-3">
            {dates.map((d) => <button type="button" key={d} onClick={() => setDay(d)} aria-pressed={d === date} className={`cinema-date shrink-0 rounded-xl px-5 py-3 text-sm font-semibold capitalize ${d === date ? "is-active" : ""}`}><CalendarDays size={14} className="mr-2 inline-block align-[-2px]" />{dayLabel(d, today)}</button>)}
          </div>
        )}

        {data?.status.some(s => !s.ok) && <div className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-xs leading-5 text-amber-200">Algunos cines no están respondiendo. Solo se muestran las funciones que se pudieron confirmar.</div>}
        {(isError || (fromCache && !isFetching)) && <p className="mt-4 text-xs text-zinc-400">No se pudo actualizar la cartelera. Mostrando la última información guardada.</p>}
        {fromCache && isFetching && <p className="mt-4 text-xs text-zinc-400">Mostrando la cartelera guardada mientras se actualiza…</p>}

        <main className="mt-7">
          {!data ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {Array.from({ length: 12 }, (_, i) => <div key={i} className="animate-pulse"><div className="aspect-[2/3] rounded-2xl bg-white/10" /><div className="mt-4 h-4 w-3/4 rounded bg-white/10" /><div className="mt-2 h-3 w-1/2 rounded bg-white/5" /></div>)}
            </div>
          ) : nothingToShow ? (
            <div className="flex min-h-64 flex-col items-center justify-center rounded-3xl border border-white/10 bg-white/[0.025] px-6 text-center">
              <Film size={30} className="mb-4 text-rose-400" />
              <h3 className="text-lg font-bold text-white">{nobodyAnswered ? "No pudimos conectar con los cines" : "No encontramos funciones"}</h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-zinc-400">{nobodyAnswered ? "Los proveedores no respondieron. Prueba a actualizar la cartelera." : tab === "preventas" && presaleCount === 0 ? "No hay preventas confirmadas en este momento." : "Prueba otra fecha, un cine distinto o cambia tu búsqueda."}</p>
            </div>
          ) : presaleDays ? (
            <PresaleCalendar days={presaleDays} today={today} renderDay={(dayMovies, d) => (
              <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 xl:grid-cols-4">
                {dayMovies.map((m) => {
                  const mine = m.showtimes.filter((s) => matches(s, f));
                  const thatDay = mine.filter((s) => s.date === d);
                  return <MovieCard key={m.id} movie={m} shown={thatDay.length ? thatDay : mine} range={mine} onSelect={(movie) => setSel({ movie, date: d })} />;
                })}
              </div>
            )} />
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {movies.map((m) => <MovieCard key={m.id} movie={m} shown={visibleShowtimes(m, f, view)} onSelect={(movie) => setSel({ movie, date: view.date })} />)}
            </div>
          )}
        </main>
        {sel && <MovieModal movie={sel.movie} date={sel.date} onClose={() => setSel(null)} />}
      </div>
    </div>
  );
}
