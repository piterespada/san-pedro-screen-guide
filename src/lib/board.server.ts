import { CINEMAS, todayHN, type CinemaId, type Listing } from "./movies";
import { merge } from "./merge";
import type { Board, Status } from "./cache";

export type SourceResult = { listings: Listing[]; partial?: boolean };
export type SourceReader = (today: string, signal: AbortSignal) => Promise<SourceResult>;
export const SOURCE_TTL = 5 * 60_000;
export const RETRY_TTL = 60_000;
export const STALE_LIMIT = 60 * 60_000;
const DEADLINE = 12_000;
type Snapshot = { listings: Listing[]; status: Status; next: number; day: string };

/**
 * Four independent source caches, scoped to the current Honduran calendar day.
 * A delayed/failed refresh cannot overwrite the last verified source; partial
 * refreshes keep their successful rows without pretending missing rows are verified.
 */
export function createBoardService(readers: Record<CinemaId, SourceReader>, clock = Date.now, localDay = todayHN) {
  const snapshots = new Map<CinemaId, Snapshot>();
  const complete = new Map<CinemaId, Snapshot>();
  const pending = new Map<string, Promise<Snapshot>>();
  let lastBoard: Board | undefined;

  async function source(cinema: CinemaId, day: string): Promise<Snapshot> {
    const now = clock();
    const hit = snapshots.get(cinema);
    if (hit?.day === day && now < hit.next) return hit;
    const key = cinema + ":" + day;
    const ongoing = pending.get(key);
    if (ongoing) return ongoing;
    const promise = (async (): Promise<Snapshot> => {
      let result: Snapshot;
      try {
        const value = await readers[cinema](day, AbortSignal.timeout(DEADLINE));
        if (value.partial && !value.listings.length) throw new Error("Incomplete source");
        const checked = clock();
        result = {
          listings: value.listings, day, next: checked + (value.partial ? RETRY_TTL : SOURCE_TTL),
          status: { cinema, ok: true, count: value.listings.length, state: value.partial ? "partial" : "fresh", verifiedAt: new Date(checked).toISOString(), checkedAt: new Date(checked).toISOString() },
        };
        if (!value.partial && localDay() === day) complete.set(cinema, result);
      } catch {
        const checked = clock();
        const prior = complete.get(cinema);
        const valid = prior?.day === day && checked - Date.parse(prior.status.verifiedAt ?? "") <= STALE_LIMIT;
        result = {
          listings: valid ? prior.listings : [], day, next: valid ? Math.min(checked + RETRY_TTL, Date.parse(prior.status.verifiedAt!) + STALE_LIMIT) : checked + RETRY_TTL,
          status: { cinema, ok: false, count: valid ? prior.listings.length : 0, state: valid ? "stale" : "unavailable", ...(valid ? { verifiedAt: prior.status.verifiedAt } : {}), checkedAt: new Date(checked).toISOString() },
        };
        console.warn("[cartelera] source unavailable:", cinema, result.status.state);
      }
      if (localDay() === day) snapshots.set(cinema, result);
      return result;
    })().finally(() => { pending.delete(key); });
    pending.set(key, promise);
    return promise;
  }

  function compose(sources: Snapshot[], day: string): Board {
    const status = sources.map((s) => s.status);
    return {
      status, movies: merge(sources.flatMap((s) => s.listings)),
      fetchedAt: status.map((s) => s.checkedAt ?? "").sort().at(-1) || new Date(clock()).toISOString(),
      snapshotId: day + ":" + status.map((s) => [s.cinema, s.state, s.checkedAt].join(",")).join("|"),
      day,
    };
  }

  async function get(): Promise<Board> {
    const day = localDay();
    const sources = await Promise.all(CINEMAS.map((c) => source(c.id, day)));
    // Do not expose a board generated for yesterday across midnight.
    if (localDay() !== day) return get();
    const board = compose(sources, day);
    lastBoard = board;
    return board;
  }
  /** Only for a quick SSR initial paint; never initiates network requests. */
  function peek(): Board | null {
    const now = clock();
    if (!lastBoard || lastBoard.day !== localDay() || now - Date.parse(lastBoard.fetchedAt) > SOURCE_TTL) return null;
    return lastBoard;
  }
  return { get, peek };
}
