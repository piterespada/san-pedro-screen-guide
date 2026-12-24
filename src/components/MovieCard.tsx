import { dateSpan, shortDate, type Movie, type Showtime } from "@/lib/movies";
import { Badge } from "./Badge";
import { Poster } from "./Poster";
import { RerunBadge } from "./RerunBadge";

export function MovieCard({ movie, shown, range, onSelect }: {
  movie: Movie; shown: Showtime[]; range?: Showtime[] | undefined; onSelect: (movie: Movie) => void;
}) {
  const badges = [...new Set(shown.flatMap((s) => [...s.formats, ...(s.audio ? [s.audio] : [])]))];
  const span = movie.presale ? dateSpan(range ?? shown) : null;
  const cinemaCount = new Set(shown.map((s) => s.cinema)).size;
  return (
    <button type="button" onClick={() => onSelect(movie)} className="cinema-movie-card group min-w-0 text-left" aria-label={`Ver detalles y horarios de ${movie.title}`}>
      <div className="cinema-poster-wrap relative overflow-hidden rounded-2xl">
        <Poster src={movie.poster} title={movie.title} className="cinema-poster-image transition-transform duration-500 group-hover:scale-[1.055]" />
        <div className="cinema-poster-shade pointer-events-none absolute inset-0" />
        {movie.rerun && <RerunBadge className="absolute left-2 top-2" />}
        {movie.presale && <span className="absolute right-2 top-2 rounded-md bg-rose-500 px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide text-white">Preventa</span>}
        <div className="cinema-card-action pointer-events-none absolute inset-x-3 bottom-3 rounded-lg bg-rose-500 px-3 py-2.5 text-center text-xs font-bold text-white">Ver horarios y detalles</div>
      </div>
      <h3 className="mt-3 line-clamp-2 text-[13px] font-bold leading-snug text-zinc-100 transition-colors group-hover:text-rose-300 sm:text-[15px]">{movie.title}</h3>
      <p className="mt-1.5 text-[11px] text-zinc-400 sm:text-xs">{[movie.rating ? `★ ${movie.rating.toFixed(1)}` : "", movie.year, `${cinemaCount} ${cinemaCount === 1 ? "cine" : "cines"}`].filter(Boolean).join(" · ")}</p>
      {movie.presale && <div className="mt-1 text-[11px] leading-5">{movie.opening && <p className="font-semibold text-rose-300">Estreno: {shortDate(movie.opening)}</p>}{span && <p className="text-zinc-400">Funciones: {span[0] === span[1] ? shortDate(span[0]) : `${shortDate(span[0])} – ${shortDate(span[1])}`}</p>}</div>}
      <div className="mt-2.5 flex flex-wrap gap-1.5">{badges.slice(0, 4).map((k) => <Badge key={k} kind={k} />)}{badges.length > 4 && <span className="text-[10px] text-zinc-400">+{badges.length - 4}</span>}</div>
    </button>
  );
}
