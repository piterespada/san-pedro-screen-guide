import type { CinemaView, Movie } from "./movies";

export type BoardSearch = { vista?: CinemaView; fecha?: string; pelicula?: string };
/** Treat URL state as input, never as an arbitrary remote request. */
export function parseBoardSearch(input: Record<string, unknown>): BoardSearch {
  const vista = input["vista"];
  const fecha = input["fecha"];
  const rawId = input["pelicula"];
  const pelicula = typeof rawId === "number" && Number.isSafeInteger(rawId) && rawId >= 0 ? String(rawId) : rawId;
  return {
    ...(vista === "cartelera" || vista === "preventas" ? { vista } : {}),
    ...(typeof fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? { fecha } : {}),
    ...(typeof pelicula === "string" && pelicula.length <= 256 && /^[\p{L}\p{N}:/_.-]+$/u.test(pelicula) ? { pelicula } : {}),
  };
}

export function findLinkedMovie(id: string, movies: Movie[]): Movie | undefined {
  const matches = movies.filter((m) => m.id === id || m.sourceIds?.includes(id) || (m.tmdbId && id === "tmdb:" + m.tmdbId));
  return matches.length === 1 ? matches[0] : undefined;
}
