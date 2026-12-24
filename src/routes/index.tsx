import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Film, Heart, RefreshCw, Search, Ticket } from "lucide-react";
import { useEffect, useState } from "react";
import { readCache, saveBoard, type Board } from "@/lib/cache";
import { datesForView, dayLabel, nowHN, resolveMovie, shortDate, type CinemaView, type Movie } from "@/lib/movies";
import { getShowtimes } from "@/lib/showtimes.functions";
import { MovieModal } from "@/components/MovieModal";
import { Poster } from "@/components/Poster";
import { useNow } from "@/hooks/use-now";

const showtimesQuery = queryOptions({ queryKey: ["showtimes"], queryFn: () => getShowtimes(), staleTime: 1000 * 60 * 60, retry: 1 });

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cartelera SPS — Cines de San Pedro Sula hoy" },
      { name: "description", content: "Horarios de hoy en Cinemark, Cinépolis y Metrocinema en San Pedro Sula." },
      { property: "og:title", content: "Cartelera SPS" },
      { property: "og:description", content: "Todas las películas de hoy en San Pedro Sula en un solo lugar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const NAV = [
  { value: "cartelera", label: "Cartelera", icon: Film },
  { value: "preventas", label: "Preventas", icon: Ticket },
] as const;

function Index() {
  const { data: fresh, isFetching, isError, refetch } = useQuery(showtimesQuery);
  const [cached, setCached] = useState<Board | null>(null);
  useEffect(() => { setCached(readCache()); }, []);
  useEffect(() => { if (fresh) saveBoard(fresh); }, [fresh]);
  // Keep fresher query data authoritative; the previous board is only a fast initial paint.
  const data = fresh ?? cached;
  const [tab, setTab] = useState<CinemaView>("cartelera");
  const [day, setDay] = useState("");
  const [pre, setPre] = useState("");
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Movie | null>(null);
  const [fav, setFav] = useState<string[]>([]);
  const today = nowHN(useNow()).date;
  const all = data?.movies ?? [];
  const days = datesForView(all, today, tab);
  const chosen = tab === "cartelera" ? day : pre;
  const date = days.includes(chosen) ? chosen : days[0];
  const query = q.trim().toLocaleLowerCase("es");
  const movies = all.filter((m) =>
    m.showtimes.some((s) => s.date === date) && (tab === "cartelera" || m.presale)
    && [m.title, m.originalTitle].some((title) => title?.toLocaleLowerCase("es").includes(query)));
  const active = movies.length ? index % movies.length : 0;
  const movie = movies[active];
  const move = (n: number) => { if (movies.length) setIndex((active + n + movies.length) % movies.length); };
  const liveSelection = selected ? resolveMovie(selected, all) : undefined;

  return (
    <main className="cinema-shell relative min-h-[520px] overflow-x-clip bg-[#080808] px-4 pb-28 pt-5 text-white sm:px-8 lg:pl-40 lg:pr-10 lg:pb-12">
      <nav aria-label="Navegación principal" className="cinema-nav fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-30 flex -translate-x-1/2 gap-1 rounded-full border border-neutral-700 bg-neutral-950/95 p-2 shadow-lg backdrop-blur lg:absolute lg:bottom-auto lg:left-5 lg:top-1/2 lg:-translate-x-0 lg:-translate-y-1/2 lg:flex-col">
        {NAV.map(({ value, label, icon: Icon }) => (
          <button key={value} type="button" aria-pressed={tab === value} onClick={() => { setTab(value); setIndex(0); }} className={"flex min-w-[84px] flex-col items-center gap-1 rounded-2xl px-3 py-2 text-xs transition-colors " + (tab === value ? "bg-white text-black" : "text-neutral-300 hover:text-white")}>
            <Icon size={17} aria-hidden="true" />{label}
          </button>
        ))}
      </nav>

      <header className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs uppercase tracking-[.25em] text-neutral-400">{tab}</span>
        <div className="flex min-w-0 items-center gap-2">
          <label className="flex min-w-0 items-center gap-2 rounded border border-neutral-700 bg-neutral-900 px-2">
            <Search size={15} aria-hidden="true" className="shrink-0 text-neutral-400" />
            <input aria-label="Buscar película" placeholder="Buscar película" value={q} onChange={(e) => { setQ(e.target.value); setIndex(0); }} className="w-28 min-w-0 bg-transparent py-2 text-sm outline-none sm:w-40" />
          </label>
          <button type="button" onClick={() => void refetch()} disabled={isFetching} aria-label="Actualizar cartelera" className="grid min-h-10 min-w-10 place-items-center rounded-lg hover:bg-neutral-900 disabled:opacity-50">
            <RefreshCw size={16} className={isFetching ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div key={tab} aria-label={tab === "cartelera" ? "Fechas de cartelera" : "Fechas de preventas"} className="cinema-scrollbar my-4 flex min-w-0 gap-2 overflow-x-auto border-b border-neutral-800 pb-3 motion-safe:animate-[cinemaEnter_.4s_ease-out]">
        {days.map((d) => {
          const label = dayLabel(d, today);
          return <button type="button" key={d} onClick={() => { tab === "cartelera" ? setDay(d) : setPre(d); setIndex(0); }} aria-pressed={date === d} className={"flex min-h-11 min-w-[72px] shrink-0 flex-col justify-center rounded-lg px-3 py-2 text-xs capitalize transition-colors " + (date === d ? "bg-white text-black" : "bg-neutral-900 text-neutral-300")}>
            {label}
            {label !== shortDate(d) && <span className="block text-[10px]">{shortDate(d)}</span>}
          </button>;
        })}
      </div>

      {isFetching && data && <p role="status" className="text-xs text-neutral-400">Actualizando información de las películas…</p>}
      {isError && <p role="status" className="text-xs text-neutral-400">No se pudo actualizar la cartelera.</p>}
      {data?.status.filter((s) => !s.ok).map((s) => <p key={s.cinema} className="text-xs text-neutral-400">Fuente {s.cinema} no disponible.</p>)}

      {movie ? <>
        <section className="relative flex min-h-[360px] min-w-0 flex-col-reverse items-center gap-4 py-3 md:flex-row">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-2 select-none truncate text-[clamp(64px,13vw,180px)] font-black tracking-tighter text-neutral-900">{movie.title.toUpperCase()}</div>
          <div key={movie.id} className="relative z-10 w-full min-w-0 motion-safe:animate-[cinemaEnter_.4s_ease-out] md:w-[49%]">
            <p className="text-xs tabular-nums text-neutral-400">{active + 1} / {movies.length}</p>
            <h1 className="my-3 break-words text-[clamp(2.1rem,4.4vw,4.5rem)] font-black leading-[1.02] tracking-tighter">{movie.title}</h1>
            <p className="text-sm text-neutral-400">{[movie.year, movie.runtime ? movie.runtime + " min" : "", movie.certification].filter(Boolean).join(" · ")}</p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button type="button" onClick={() => setSelected(movie)} className="flex min-h-11 items-center gap-2 rounded text-left font-semibold hover:text-neutral-300"><ArrowRight size={18} aria-hidden="true" /> Explorar película</button>
              <button type="button" aria-label="Favorito" aria-pressed={fav.includes(movie.id)} onClick={() => setFav((a) => a.includes(movie.id) ? a.filter((x) => x !== movie.id) : [...a, movie.id])} className="grid size-11 place-items-center rounded-full hover:bg-neutral-900"><Heart size={22} fill={fav.includes(movie.id) ? "currentColor" : "none"} aria-hidden="true" /></button>
            </div>
          </div>
          <div className="relative h-[clamp(260px,43svh,360px)] w-full min-w-0 overflow-hidden md:w-[51%]">
            {movies.map((m, n) => {
              let d = (n - active + movies.length) % movies.length;
              if (d > movies.length / 2) d -= movies.length;
              const hidden = Math.abs(d) > 1;
              return <button type="button" key={m.id} aria-label={m.title} aria-hidden={hidden} tabIndex={hidden ? -1 : 0} onClick={() => d === 0 ? setSelected(m) : setIndex(n)} className="absolute left-1/2 top-1/2 aspect-[2/3] h-[80%] max-w-[52%] overflow-hidden bg-neutral-800 shadow-2xl motion-safe:transition-[transform,opacity,filter] motion-safe:duration-700" style={{ transform: "translate(-50%,-50%) translateX(" + (d === 0 ? 0 : d < 0 ? -48 : 48) + "%) rotate(" + (d === 0 ? -2 : d < 0 ? -14 : 14) + "deg) scale(" + (d === 0 ? 1 : .84) + ")", opacity: hidden ? 0 : 1, zIndex: d === 0 ? 5 : 3, filter: d === 0 ? "brightness(1)" : "brightness(.55)", pointerEvents: hidden ? "none" : "auto" }}>
                <Poster src={m.poster} fallbackSrc={m.posterAlt} title={m.title} bare eager={!hidden} />
              </button>;
            })}
          </div>
        </section>
        {movies.length > 1 && <div className="flex min-w-0 items-center justify-between gap-4">
          <span className="min-w-0 truncate text-xs text-neutral-400">Siguiente / {movies[(active + 1) % movies.length]?.title}</span>
          <div className="flex shrink-0 gap-2">
            <button type="button" aria-label="Anterior" onClick={() => move(-1)} className="grid size-11 place-items-center rounded-full hover:bg-neutral-900"><ArrowLeft size={20} aria-hidden="true" /></button>
            <button type="button" aria-label="Siguiente" onClick={() => move(1)} className="grid size-11 place-items-center rounded-full hover:bg-neutral-900"><ArrowRight size={20} aria-hidden="true" /></button>
          </div>
        </div>}
      </> : <p className="py-24 text-center text-neutral-400">{!data && isFetching ? "Cargando cartelera…" : "Sin funciones disponibles para esta fecha."}</p>}

      {selected && <MovieModal movie={liveSelection ?? (fresh ? { ...selected, showtimes: [] } : selected)} date={date} view={tab} loading={isFetching} onClose={() => setSelected(null)} />}
    </main>
  );
}
