import type { Movie } from "./movies";
const KEY = "cartelera-sps:favorites:v1";
/** Use trusted IDs and source aliases so enriched and basic boards remain compatible. */
export function movieKeys(movie: Movie): string[] {
  return [...new Set([movie.id, ...(movie.sourceIds ?? []), ...(movie.tmdbId ? ["tmdb:" + movie.tmdbId] : [])])];
}
export function isFavorite(movie: Movie, values: string[]): boolean {
  return movieKeys(movie).some((id) => values.includes(id));
}
export function toggleFavorite(movie: Movie, values: string[]): string[] {
  const keys = movieKeys(movie);
  return isFavorite(movie, values) ? values.filter((id) => !keys.includes(id)) : [...new Set([...values, ...keys])].slice(-1000);
}
export function readFavorites(): string[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(data) ? data.filter((x): x is string => typeof x === "string" && x.length <= 256).slice(-1000) : [];
  } catch { return []; }
}
export function saveFavorites(values: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(values)); } catch { /* storage disabled */ }
}
