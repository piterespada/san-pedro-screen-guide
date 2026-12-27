import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Film, Heart, RefreshCw, Search, Ticket } from "lucide-react";
import { useEffect, useState } from "react";
import { cinemaName, readCache, saveBoard, visibleBoard, type Board } from "@/lib/cache";
import { datesForView, dayLabel, nowHN, resolveMovie, sessionsForView, shortDate, type CinemaView, type Movie } from "@/lib/movies";
import { getShowtimes, getDetailedShowtimes, getCachedShowtimes } from "@/lib/showtimes.functions";
import { MovieModal } from "@/components/MovieModal";
import { Poster } from "@/components/Poster";
import { useNow } from "@/hooks/use-now";
import { isFavorite, readFavorites, saveFavorites, toggleFavorite } from "@/lib/favorites";
import { parseBoardSearch, findLinkedMovie } from "@/lib/board-search";

const showtimesQuery = queryOptions({ queryKey: ["showtimes"], queryFn: () => getShowtimes(), staleTime: 5 * 60_000, refetchInterval: 5 * 60_000, retry: 1 });

export const Route = createFileRoute("/")({
  validateSearch: parseBoardSearch,
  // A warm server can render real listings without delaying a cold first visit.
  loader: async () => typeof window === "undefined" ? getCachedShowtimes() : null,
  head: ({ match, loaderData }) => {
    const linked = match.search.pelicula && loaderData ? findLinkedMovie(match.search.pelicula, loaderData.movies) : undefined;
    const title = linked ? linked.title + " — Cartelera SPS" : "Cartelera SPS — Cines de San Pedro Sula hoy";
    const description = linked?.synopsis?.slice(0, 200) || "Consulta horarios, estrenos y preventas de Cinemark Citymall, Cinemark Galerías, Cinépolis Altara y Metrocinemas Megamall en San Pedro Sula, Honduras.";
    return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      ...(linked?.poster && /^https:\/\//.test(linked.poster) ? [{ property: "og:image", content: linked.poster }] : []),
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "es_HN" },
      { property: "og:url", content: "https://cartelera-sps.lovable.app/" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://cartelera-sps.lovable.app/" }],
    scripts: [{ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: "Cartelera SPS", url: "https://cartelera-sps.lovable.app/", inLanguage: "es-HN" }) }],
  }; },
  component: Index,
});

const NAV = [
  { value: "cartelera", label: "Cartelera", icon: Film },
  { value: "preventas", label: "Preventas", icon: Ticket },
] as const;

function Index() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const initial = Route.useLoaderData();
  const { data: fresh, isFetching, isError, refetch } = useQuery({
    ...showtimesQuery, ...(initial ? { initialData: initial, initialDataUpdatedAt: Date.parse(initial.fetchedAt) } : {}),
  });
  const details = useQuery({
    queryKey: ["movie-details", fresh?.snapshotId], queryFn: () => getDetailedShowtimes(),
    enabled: !!fresh?.snapshotId && fresh.movies.length > 0, staleTime: 5 * 60_000, retry: 0,
  });
  const [cached, setCached] = useState<Board | null>(null);
  const [fav, setFav] = useState<string[]>([]);
  useEffect(() => { setCached(readCache()); setFav(readFavorites()); }, []);
  const detailed = details.data?.snapshotId === fresh?.snapshotId ? details.data : undefined;
  useEffect(() => { if (fresh) { saveBoard(detailed ?? fresh); setCached(readCache()); } }, [fresh, detailed]);

  const now = useNow();
  const today = nowHN(now).date;
  useEffect(() => { if (fresh?.day && fresh.day !== today) void refetch(); }, [today, fresh?.day, refetch]);
  // Only combine boards from the same snapshot. During a total outage, a still
  // recent local board is an explicitly labelled fallback, never a live result.
  const current = fresh && (fresh.movies.length || fresh.status.some((s) => s.ok)) ? detailed ?? fresh : cached ?? fresh;
  const data = current ? visibleBoard(current, now.getTime()) : undefined;
  const tab: CinemaView = search.vista ?? "cartelera";
  const [day, setDay] = useState(search.vista !== "preventas" ? search.fecha ?? "" : "");
  const [pre, setPre] = useState(search.vista === "preventas" ? search.fecha ?? "" : "");
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Movie | null>(null);
  const all = data?.movies ?? [];
  const days = datesForView(all, today, tab);
  const chosen = search.fecha ?? (tab === "cartelera" ? day : pre);
  const date = days.includes(chosen) ? chosen : days[0];
  const query = q.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es");
  const movies = all.filter((m) =>
    sessionsForView(m, today, tab).some((s) => s.date === date)
    && [m.title, m.originalTitle].some((title) => title?.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es").includes(query)));
  const active = movies.length ? index % movies.length : 0;
  const movie = movies[active];
  const move = (n: number) => { if (movies.length) setIndex((active + n + movies.length) % movies.length); };
  const liveSelection = search.pelicula ? findLinkedMovie(search.pelicula, all) ?? (selected ? resolveMovie(selected, all) : undefined) : undefined;
  const displayed = search.pelicula ? liveSelection ?? (selected ? { ...selected, showtimes: [] } : undefined) : undefined;
  const openMovie = (m: Movie) => {
    setSelected(m);
    void navigate({ search: { ...search, pelicula: m.id, ...(date ? { fecha: date } : {}) }, replace: true, resetScroll: false });
  };
  const closeMovie = () => {
    setSelected(null);
    const { pelicula: _pelicula, ...rest } = search;
    void navigate({ search: rest, replace: true, resetScroll: false });
  };
  useEffect(() => {
    document.title = displayed ? displayed.title + " — Cartelera SPS" : "Cartelera SPS — Cines de San Pedro Sula hoy";
  }, [displayed?.title]);

  return (
    <main className="cinema-shell relative min-h-[520px] overflow-x-clip bg-[#080808] px-4 pb-28 pt-5 text-white sm:px-8 lg:pl-40 lg:pr-10 lg:pb-12">
      <nav aria-label="Navegación principal" className="cinema-nav fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-30 flex -translate-x-1/2 gap-1 rounded-full border border-neutral-700 bg-neutral-950/95 p-2 shadow-lg backdrop-blur lg:absolute lg:bottom-auto lg:left-5 lg:top-1/2 lg:-translate-x-0 lg:-translate-y-1/2 lg:flex-col">
        {NAV.map(({ value, label, icon: Icon }) => (
          <button key={value} type="button" aria-pressed={tab === value} onClick={() => { const next = value === "cartelera" ? day : pre; void navigate({ search: { vista: value, ...(next ? { fecha: next } : {}) }, replace: true, resetScroll: false }); setIndex(0); }} className={"flex min-w-[84px] flex-col items-center gap-1 rounded-2xl px-3 py-2 text-xs transition-colors " + (tab === value ? "bg-white text-black" : "text-neutral-300 hover:text-white")}>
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
          return <button type="button" key={d} onClick={() => { tab === "cartelera" ? setDay(d) : setPre(d); void navigate({ search: { ...search, fecha: d }, replace: true, resetScroll: false }); setIndex(0); }} aria-pressed={date === d} className={"flex min-h-11 min-w-[72px] shrink-0 flex-col justify-center rounded-lg px-3 py-2 text-xs capitalize transition-colors " + (date === d ? "bg-white text-black" : "bg-neutral-900 text-neutral-300")}>
            {label}
            {label !== shortDate(d) && <span className="block text-[10px]">{shortDate(d)}</span>}
          </button>;
        })}
      </div>

      {isFetching && data && <p role="status" className="text-xs text-neutral-400">Actualizando información de las películas…</p>}
      {isError && <p role="status" className="text-xs text-neutral-400">No se pudo actualizar la cartelera.</p>}
      {data?.status.filter((s) => s.state !== "fresh" || !s.ok).map((s) => <p role="status" key={s.cinema} className="text-xs text-neutral-400">{cinemaName(s.cinema)}: {s.state === "stale" ? "horarios guardados; confirma con el cine" : s.state === "partial" ? "información parcial" : "fuente no disponible"}{s.verifiedAt && s.state !== "unavailable" ? " · verificado " + new Date(s.verifiedAt).toLocaleTimeString("es-HN", { timeZone: "America/Tegucigalpa", hour: "2-digit", minute: "2-digit" }) : ""}.</p>)}
      {search.pelicula && !displayed && data && !isFetching && !details.isFetching && <p className="text-xs text-neutral-400">La película del enlace no tiene funciones disponibles actualmente.</p>}

      {movie ? <>
        <section className="relative flex min-h-[360px] min-w-0 flex-col-reverse items-center gap-4 py-3 md:flex-row">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-2 select-none truncate text-[clamp(64px,13vw,180px)] font-black tracking-tighter text-neutral-900">{movie.title.toUpperCase()}</div>
          <div key={movie.id} className="relative z-10 w-full min-w-0 motion-safe:animate-[cinemaEnter_.4s_ease-out] md:w-[49%]">
            <p className="text-xs tabular-nums text-neutral-400">{active + 1} / {movies.length}</p>
            <h1 className="my-3 break-words text-[clamp(2.1rem,4.4vw,4.5rem)] font-black leading-[1.02] tracking-tighter">{movie.title}</h1>
            <p className="text-sm text-neutral-400">{[movie.year, movie.runtime ? movie.runtime + " min" : "", movie.certification].filter(Boolean).join(" · ")}</p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button type="button" onClick={() => openMovie(movie)} className="flex min-h-11 items-center gap-2 rounded text-left font-semibold hover:text-neutral-300"><ArrowRight size={18} aria-hidden="true" /> Explorar película</button>
              <button type="button" aria-label="Favorito" aria-pressed={isFavorite(movie, fav)} onClick={() => setFav((a) => { const next = toggleFavorite(movie, a); saveFavorites(next); return next; })} className="grid size-11 place-items-center rounded-full hover:bg-neutral-900"><Heart size={22} fill={isFavorite(movie, fav) ? "currentColor" : "none"} aria-hidden="true" /></button>
            </div>
          </div>
          <div className="relative h-[clamp(260px,43svh,360px)] w-full min-w-0 overflow-hidden md:w-[51%]">
            {movies.map((m, n) => {
              let d = (n - active + movies.length) % movies.length;
              if (d > movies.length / 2) d -= movies.length;
              const hidden = Math.abs(d) > 1;
              return <button type="button" key={m.id} aria-label={m.title} aria-hidden={hidden} tabIndex={hidden ? -1 : 0} onClick={() => d === 0 ? openMovie(m) : setIndex(n)} className="absolute left-1/2 top-1/2 aspect-[2/3] h-[80%] max-w-[52%] overflow-hidden bg-neutral-800 shadow-2xl motion-safe:transition-[transform,opacity,filter] motion-safe:duration-700" style={{ transform: "translate(-50%,-50%) translateX(" + (d === 0 ? 0 : d < 0 ? -48 : 48) + "%) rotate(" + (d === 0 ? -2 : d < 0 ? -14 : 14) + "deg) scale(" + (d === 0 ? 1 : .84) + ")", opacity: hidden ? 0 : 1, zIndex: d === 0 ? 5 : 3, filter: d === 0 ? "brightness(1)" : "brightness(.55)", pointerEvents: hidden ? "none" : "auto" }}>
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

      {displayed && <MovieModal movie={displayed} date={date} view={tab} loading={isFetching || details.isFetching} status={data?.status} onClose={closeMovie} />}
    </main>
  );
}
