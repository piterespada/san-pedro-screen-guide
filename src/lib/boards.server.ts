import { createBoardService } from "./board.server";
import { SCRAPERS } from "./scrapers.server";
import { enrich } from "./tmdb.server";
import { RequestCache } from "./request-cache.server";
import type { Board } from "./cache";

const service = createBoardService(SCRAPERS);
const enriched = new RequestCache<Board>(4);

export async function basicBoard(): Promise<Board> { return service.get(); }
export function cachedBoard(): Board | null { return service.peek(); }
export async function detailedBoard(): Promise<Board> {
  const board = await service.get();
  const key = process.env["TMDB_API_KEY"];
  if (!key || !board.movies.length) return board;
  return enriched.get(board.snapshotId!, 5 * 60_000, async () => ({
    ...board, movies: await enrich(board.movies, key),
  }));
}
