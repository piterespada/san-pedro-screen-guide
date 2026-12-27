import { z } from "zod";
import { CINEMAS, type CinemaId, type Movie } from "./movies";

const KEY = "cartelera-sps:v3";
const LEGACY = "cartelera-sps:v2";
const MAX_AGE = 60 * 60_000;
export type SourceState = "fresh" | "partial" | "stale" | "unavailable";
export type Status = { cinema: CinemaId; ok: boolean; count: number; state?: SourceState; verifiedAt?: string | undefined; checkedAt?: string | undefined };
export type Board = { movies: Movie[]; status: Status[]; fetchedAt: string; snapshotId?: string; day?: string };

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const cinema = z.enum(["citymall", "galerias", "altara", "megamall"]);
const strings = z.array(z.string());
const member = z.object({ name: z.string(), character: z.string().optional(), photo: z.string().optional() });
const session = z.object({
  cinema, date, formats: z.array(z.enum(["2D","3D","XD","D-BOX","IV","PREMIER","VIP"])),
  audio: z.enum(["SUB","DOB"]).optional(), seating: z.enum(["D-BOX","Tradicional"]).optional(),
  times: z.array(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)),
  tickets: z.record(z.string(), z.object({ url: z.string(), scope: z.enum(["session","movie","cinema"]) })).optional(),
  presale: z.boolean().optional(),
});
const movie = z.object({
  id: z.string(), title: z.string(), poster: z.string(), synopsis: z.string(), director: z.string(),
  cast: strings, rating: z.number().finite(), runtime: z.number().finite(), showtimes: z.array(session),
  sourceIds: strings.optional(), topCast: z.array(member).optional(), crew: z.array(member).optional(),
  genres: strings.optional(), companies: strings.optional(), countries: strings.optional(),
  ratings: z.array(z.object({ source: z.string(), value: z.string() })).optional(),
  year: z.string().optional(), originalTitle: z.string().optional(), imdbId: z.string().optional(),
  tmdbId: z.number().int().optional(), posterAlt: z.string().optional(), certification: z.string().optional(),
  trailer: z.string().optional(), presale: z.boolean().optional(), opening: date.optional(), rerun: z.boolean().optional(),
});
const boardSchema = z.object({
  movies: z.array(movie), fetchedAt: z.string().datetime(),
  status: z.array(z.object({ cinema, ok: z.boolean(), count: z.number().int().nonnegative(), state: z.enum(["fresh","partial","stale","unavailable"]).optional(), verifiedAt: z.string().datetime().optional(), checkedAt: z.string().datetime().optional() })),
  snapshotId: z.string().optional(), day: date.optional(),
});

/** Cached information is not confirmation of the current showtimes. */
export function readCache(now = Date.now()): Board | null {
  try {
    const parsed = boardSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY) ?? "null"));
    if (!parsed.success) return null;
    const board = parsed.data as Board;
    const age = now - Date.parse(board.fetchedAt);
    if (age < 0 || age > MAX_AGE) return null;
    return {
      ...board,
      status: board.status.map((s) => ({
        ...s, ok: false,
        state: s.state === "unavailable" || (!s.state && !s.ok) ? "unavailable" : "stale",
        verifiedAt: s.verifiedAt ?? board.fetchedAt,
      })),
      movies: board.movies.map((m) => ({ ...m, showtimes: m.showtimes.filter((s) => {
        const status = board.status.find((x) => x.cinema === s.cinema);
        return !status || (status.state !== "unavailable" && (status.state || status.ok) && now - Date.parse(status.verifiedAt ?? board.fetchedAt) <= MAX_AGE);
      }) })).filter((m) => m.showtimes.length > 0),
    };
  } catch { return null; }
}

export function saveBoard(board: Board): Board {
  // A complete, genuinely empty listing should replace stale information. A total
  // source outage never overwrites the last saved board used by the offline screen.
  if (board.movies.length || board.status.some((s) => s.ok)) {
    try { localStorage.setItem(KEY, JSON.stringify(board)); } catch { /* storage can be disabled */ }
  }
  return board;
}

export const cinemaName = (id: CinemaId) => CINEMAS.find((c) => c.id === id)?.name ?? id;

/** Apply expiry per branch while the page remains open, not only when loaded. */
export function visibleBoard(board: Board, now: number): Board {
  const status = board.status.map((s): Status => {
    const age = now - Date.parse(s.verifiedAt ?? board.fetchedAt);
    if (s.state === "unavailable" || !Number.isFinite(age) || age > MAX_AGE) return { ...s, ok: false, count: 0, state: "unavailable" };
    if (s.state === "stale" || age > 5 * 60_000) return { ...s, ok: false, state: "stale" };
    return { ...s, state: s.state ?? (s.ok ? "fresh" : "unavailable") };
  });
  return { ...board, status, movies: board.movies.map((m) => ({
    ...m, showtimes: m.showtimes.filter((s) => {
      const source = status.find((x) => x.cinema === s.cinema);
      return source ? source.state !== "unavailable" : now - Date.parse(board.fetchedAt) <= MAX_AGE;
    }),
  })).filter((m) => m.showtimes.length > 0) };
}
