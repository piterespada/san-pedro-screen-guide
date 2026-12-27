import * as Dialog from "@radix-ui/react-dialog";
import { ExternalLink, X } from "lucide-react";
import { useRef, useState } from "react";
import { CINEMAS, datesForView, dateSpan, dayLabel, isPast, longDate, nowHN, sessionsForView, shortDate, type CinemaView, type Movie } from "@/lib/movies";
import type { Status } from "@/lib/cache";
import { ticketFor, ticketLabel } from "@/lib/tickets";
import { useNow } from "@/hooks/use-now";
import { Badge } from "./Badge";
import { CastCarousel } from "./CastCarousel";
import { Poster } from "./Poster";
import { RerunBadge } from "./RerunBadge";
import { Button } from "./ui/button";

const SEATING = { "D-BOX": "Butacas D-BOX", Tradicional: "Butacas tradicionales" } as const;
const JOBS: Record<string, string> = {
  Director: "Dirección", Writer: "Guion", Screenplay: "Guion cinematográfico",
  Producer: "Producción", "Original Music Composer": "Música original",
  "Director of Photography": "Dirección de fotografía", Editor: "Montaje", "Production Design": "Diseño de producción",
};
const RATING_NAMES: Record<string, string> = { "Internet Movie Database": "IMDb" };

export function MovieModal({ movie, date, view, loading = false, status, onClose }: {
  movie: Movie; date?: string | undefined; view: CinemaView; loading?: boolean; status?: Status[] | undefined; onClose: () => void;
}) {
  const trigger = useRef<HTMLElement | null>(typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const now = useNow();
  const today = nowHN(now).date;
  const dates = datesForView([movie], today, view);
  const upcoming = sessionsForView(movie, today, view);
  const span = dateSpan(upcoming);

  const [chosen, setDay] = useState<string | undefined>(date);
  const day = chosen && dates.includes(chosen) ? chosen : dates[0];
  const rows = upcoming.filter((s) => s.date === day);
  const cinemas = CINEMAS.filter((c) => rows.some((s) => s.cinema === c.id));
  const ratings = [...(movie.rating ? [{ source: "TMDB", value: movie.rating + "/10" }] : []), ...(movie.ratings ?? [])];
  const uniqueRatings = [...new Map(ratings.map((r) => [r.source, r])).values()];
  const crew = movie.crew?.map((person) => ({ ...person, character: person.character ? JOBS[person.character] ?? person.character : undefined })) ?? [];

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm" />
        <Dialog.Content onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus(); }} className="cinema-dialog cinema-scrollbar fixed left-1/2 top-1/2 z-[51] max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl border bg-card text-card-foreground shadow-2xl outline-none sm:max-h-[90dvh] sm:w-[calc(100%-3rem)]">
          <Dialog.Description className="sr-only">Información, valoraciones, reparto, equipo creativo y horarios de la película.</Dialog.Description>
          <div className="flex min-w-0 items-start gap-3 p-4 sm:gap-4 sm:p-5">
            <div className="w-[82px] shrink-0 sm:w-32"><Poster src={movie.poster} fallbackSrc={movie.posterAlt} title={movie.title} eager /></div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <Dialog.Title className="min-w-0 break-words text-xl font-bold leading-tight sm:text-2xl">{movie.title}</Dialog.Title>
                <Dialog.Close aria-label="Cerrar ficha" className="-mr-1 grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"><X size={20} aria-hidden="true" /></Dialog.Close>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{[movie.rating ? `★ ${movie.rating} TMDb` : "", movie.year, movie.runtime ? `${movie.runtime} min` : "", movie.certification].filter(Boolean).join(" · ")}</p>
              {movie.rerun && <RerunBadge size="md" className="mr-2 mt-2" />}
              {view === "preventas" && (
                <div className="mt-2 space-y-0.5 text-sm">
                  <span className="inline-block rounded bg-primary/20 px-2 py-0.5 text-xs font-bold uppercase text-primary">Preventa</span>
                  {movie.opening && <p><span className="text-muted-foreground">Estreno:</span> <span className="capitalize">{longDate(movie.opening)}</span></p>}
                  {span && <p><span className="text-muted-foreground">Funciones de preventa:</span> {span[0] === span[1] ? shortDate(span[0]) : `${shortDate(span[0])} – ${shortDate(span[1])}`}</p>}
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0 space-y-6 px-4 pb-5 text-sm sm:px-5">
            {loading && <p role="status" className="rounded-lg bg-secondary p-3 text-muted-foreground">Actualizando información y horarios…</p>}
            <section aria-labelledby="movie-ratings">
              <h3 id="movie-ratings" className="mb-3 text-xl font-bold">Valoraciones</h3>
              {uniqueRatings.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {uniqueRatings.map((r) => <div key={r.source} className="min-w-0 rounded border p-3"><p className="break-words text-xs text-muted-foreground">{RATING_NAMES[r.source] ?? r.source}</p><b className="text-lg sm:text-xl">{r.value}</b></div>)}
              </div> : <p className="text-muted-foreground">{loading ? "Consultando valoraciones…" : "Valoraciones no disponibles."}</p>}
            </section>
            <section>
              <h3 className="mb-3 text-xl font-bold">Sinopsis</h3>
              <p className="leading-relaxed">{movie.synopsis || "Sinopsis no disponible."}</p>
              {!!movie.genres?.length && <div className="mt-2 flex flex-wrap gap-2">{movie.genres.map((genre) => <span key={genre} className="rounded-full border px-2.5 py-1 text-xs">{genre}</span>)}</div>}
            </section>
            <section className="min-w-0">
              <h3 className="mb-3 text-xl font-bold">Reparto</h3>
              {movie.director && <p className="mb-3"><span className="text-muted-foreground">Director:</span> {movie.director}</p>}
              {movie.topCast?.length ? <CastCarousel cast={movie.topCast} /> :
                movie.cast.length > 0 ? <p>{movie.cast.join(", ")}</p> :
                <p className="text-muted-foreground">{loading ? "Consultando reparto…" : "Reparto no disponible."}</p>}
            </section>
            <section className="min-w-0">
              <h3 className="mb-3 text-xl font-bold">Equipo creativo</h3>
              {crew.length ? <CastCarousel cast={crew} label="Créditos de producción" /> :
                <p className="text-muted-foreground">{loading ? "Consultando créditos…" : "Créditos no disponibles."}</p>}
            </section>
            <section>
              <h3 className="mb-3 text-xl font-bold">Información de la película</h3>
              <dl className="grid gap-2 break-words">
                {movie.originalTitle && <div><dt className="text-xs text-muted-foreground">Título original</dt><dd>{movie.originalTitle}</dd></div>}
                {!!movie.countries?.length && <div><dt className="text-xs text-muted-foreground">Países</dt><dd>{movie.countries.join(", ")}</dd></div>}
                {!!movie.companies?.length && <div><dt className="text-xs text-muted-foreground">Productoras</dt><dd>{movie.companies.join(", ")}</dd></div>}
                {movie.runtime > 0 && <div><dt className="text-xs text-muted-foreground">Duración</dt><dd>{movie.runtime} min</dd></div>}
              </dl>
              {movie.trailer && <a href={movie.trailer} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block rounded-md bg-primary px-3 py-1.5 font-semibold text-primary-foreground">▶ Ver tráiler</a>}
            </section>
            <section className="space-y-3 border-t pt-6">
              <h3 className="text-xl font-bold">Horarios y funciones</h3>
              {dates.length > 1 && <div aria-label="Fechas de funciones" className="cinema-scrollbar flex gap-2 overflow-x-auto pb-2">
                {dates.map((d) => <Button variant="secondary" size="sm" key={d} onClick={() => setDay(d)} aria-pressed={d === day} className={`min-h-11 shrink-0 rounded-md px-3 py-2 text-xs capitalize ${d === day ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>
                  {dayLabel(d, today)}
                </Button>)}
              </div>}
              {day && <h4 className="text-sm font-semibold capitalize">{longDate(day)}</h4>}
              {cinemas.length > 0 && <p className="text-xs text-muted-foreground">Los horarios abren el sitio oficial de la función, la película o la cartelera, según el enlace disponible.</p>}
              {cinemas.length === 0 ? <p className="text-sm text-muted-foreground">Sin funciones para este día.</p> : cinemas.map((c) => (
                <div key={c.id} className="min-w-0 rounded-lg bg-secondary p-3">
                  <p className="font-semibold">{c.name}</p>
                  {status?.find((s) => s.cinema === c.id)?.state === "stale" && <p className="text-xs text-muted-foreground">Horarios guardados: confirma directamente con el cine.</p>}
                  {status?.find((s) => s.cinema === c.id)?.state === "partial" && <p className="text-xs text-muted-foreground">Algunas funciones podrían faltar.</p>}
                  <div className="mt-1 divide-y divide-border">
                    {rows.filter((s) => s.cinema === c.id).map((s, i) => (
                      <div key={i} className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-3">
                        <div className="shrink-0 sm:w-44">
                          <div className="flex flex-wrap gap-1">{s.formats.map((k) => <Badge key={k} kind={k} />)}{s.audio && <Badge kind={s.audio} />}</div>
                          {s.seating && <p className="mt-1 text-[11px] text-muted-foreground">{SEATING[s.seating]}</p>}
                        </div>
                        <div className="flex min-w-0 flex-wrap gap-2">
                          {s.times.map((t) => {
                            if (isPast(s.date, t, now)) return <span key={t} title="Función ya transcurrida" aria-label={t + ", función ya transcurrida"} className="rounded border px-3 py-2 text-sm tabular-nums line-through opacity-40">{t}</span>;
                            const booking = ticketFor(s, t);
                            const label = ticketLabel(booking.scope);
                            return <a key={t} href={booking.url} target="_blank" rel="noopener noreferrer" title={label} aria-label={t + " · " + c.name + " · " + label} className="inline-flex min-h-10 items-center gap-1.5 rounded border px-3 py-2 text-sm tabular-nums hover:bg-primary hover:text-primary-foreground">{t}<ExternalLink size={12} aria-hidden="true" /></a>;
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
