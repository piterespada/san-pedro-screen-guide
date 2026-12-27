import { consolidateShowtimes, type Movie } from "./movies";
import { limitedJson } from "./response.server";
import { RequestCache, mapLimited } from "./request-cache.server";
import { topCast } from "./cast";
import { pickHit, pickLoose, sameMovie, searchAttempts, titleYear } from "./titles";

const API = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p/w780";
const LANG = "es-MX"; // Spanish for synopsis, title and cast characters

// Accepts either a v3 API key or a v4 read access token (JWT).
const tmdbCache = new RequestCache<any>(512);
const ratingCache = new RequestCache<any>(256);
const day = 24 * 60 * 60_000;
let tmdbCooldownUntil = 0;
let omdbCooldownUntil = 0;
function req(path: string, key: string, lang = LANG) {
  const v4 = key.startsWith("eyJ");
  const url = `${API}${path}${path.includes("?") ? "&" : "?"}language=${lang}${v4 ? "" : `&api_key=${key}`}`;
  const ttl = path.endsWith("/credits") ? 7 * day : day;
  return tmdbCache.get(lang + ":" + path, ttl, async () => {
    if (Date.now() < tmdbCooldownUntil) return null;
    const response = await fetch(url, { headers: v4 ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(5000) });
    if ([401, 403, 429].includes(response.status)) tmdbCooldownUntil = Date.now() + 5 * 60_000;
    if (!response.ok) return null;
    const json = await limitedJson(response, 4 * 1024 * 1024);
    return json && typeof json === "object" && !Array.isArray(json) ? json : null;
  }, (value) => value !== null);
}

/** How TMDb is queried; injectable so the lookup can be tested without the network. */
export type TmdbRequest = (path: string, key: string, lang?: string) => Promise<any>;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// A fallback search guess is only linked when the runtimes agree this closely (both must be known).
const RUNTIME_TOLERANCE = 20;
const runtimeAgrees = (cinema: number | undefined, tmdb: unknown) =>
  !!cinema && typeof tmdb === "number" && tmdb > 0 && Math.abs(cinema - tmdb) <= RUNTIME_TOLERANCE;

const directorOf = (credits: any): string => {
  const crew: any[] = Array.isArray(credits?.crew) ? credits.crew : [];
  return text(crew.find((c) => c?.job === "Director")?.name)
    || text(crew.find((c) => c?.department === "Directing" && /direct/i.test(String(c?.job)))?.name);
};

export async function lookup(m: Movie, key: string, request: TmdbRequest = req): Promise<Movie> {
  try {
    // Search with the sanitized title (forced to the release year when the cinema gives one) and pick the
    // result that really is that movie, not just the first one; with no acceptable result try the next attempt.
    let hit: any;
    let loose = false;
    const want = titleYear(m.title);
    for (const a of searchAttempts(m.title)) {
      const s = await request(`/search/movie?query=${encodeURIComponent(a.query)}${a.year ? `&primary_release_year=${a.year}` : ""}`, key, LANG);
      const found = a.loose ? pickLoose(a.query, m.title, s?.results) : pickHit(a.query, s?.results, want);
      if (found) { hit = found; loose = a.loose; break; }
    }
    if (!hit) return m;
    const [d, credits] = await Promise.all([
      request(`/movie/${hit.id}?append_to_response=release_dates,external_ids`, key, LANG),
      request(`/movie/${hit.id}/credits`, key, LANG).catch(() => null),
    ]);
    if (!d || typeof d !== "object" || !Number.isInteger(d.id) || d.id !== hit.id) return m;
    // A vague guess (subtitle / keyword search) must at least have the same length as the cinema's movie.
    if (loose && !runtimeAgrees(m.runtime, d.runtime)) return m;
    if (m.runtime > 0 && typeof d.runtime === "number" && d.runtime > 0 && !runtimeAgrees(m.runtime, d.runtime)) return m;
    const releaseYear = text(d.release_date).slice(0, 4);
    if (want && /^\d{4}$/.test(releaseYear) && Math.abs(Number(want) - Number(releaseYear)) > 1) return m;

    const rd = Array.isArray(d.release_dates?.results) ? d.release_dates.results : [];
    const cert = [ "HN", "MX", "US" ].map((c) => rd.find((r: any) => r.iso_3166_1 === c)?.release_dates?.find((x: any) => x.certification)?.certification).find(Boolean);
    // Show TMDb's Spanish name, but only when it is clearly the same film as the cinema's title
    // (matching its localized or original title), so a wrong search hit never renames a movie.
    const named = (x: unknown) => typeof x === "string" && x.trim() !== "" && sameMovie(m.title, x);
    // Synopsis in Spanish from TMDb: es-MX, then es-ES when es-MX has none.
    const overview = text(d.overview) || text((await request(`/movie/${hit.id}`, key, "es-ES").catch(() => null))?.overview);
    const stars = topCast(credits, Infinity);
    const ratings: {source:string;value:string}[] = [];
    const imdbId = /^tt\d+$/.test(text(d.external_ids?.imdb_id)) ? text(d.external_ids?.imdb_id) : undefined;
    const omdb = process.env["OMDB_API_KEY"] || "24df0849";
    if (omdb && imdbId) {
      try {
        const result = await ratingCache.get(imdbId, 12 * 60 * 60_000, async () => {
          if (Date.now() < omdbCooldownUntil) return null;
          const response = await fetch("https://www.omdbapi.com/?" + new URLSearchParams({apikey:omdb,i:imdbId}), {signal:AbortSignal.timeout(4000)});
          if ([401, 403, 429].includes(response.status)) omdbCooldownUntil = Date.now() + 15 * 60_000;
          if (!response.ok) return null;
          const json = await limitedJson(response, 128 * 1024) as { Response?: unknown; Error?: unknown } | null;
          if (/limit|invalid api key/i.test(text(json?.Error))) omdbCooldownUntil = Date.now() + 15 * 60_000;
          return json?.Response === "True" ? json : null;
        }, (value) => value !== null);
        if (result?.Response === "True") {
          if (Array.isArray(result.Ratings)) {
            for (const r of result.Ratings) if (typeof r.Source === "string" && typeof r.Value === "string" && r.Value !== "N/A") ratings.push({source:r.Source,value:r.Value});
          }
          if (!ratings.some((r) => r.source === "Internet Movie Database") && /^\d(?:\.\d+)?$|^10(?:\.0+)?$/.test(text(result.imdbRating))) {
            ratings.push({ source: "Internet Movie Database", value: result.imdbRating + "/10" });
          }
          if (!ratings.some((r) => r.source === "Metacritic") && /^(?:100|\d{1,2})$/.test(text(result.Metascore))) {
            ratings.push({ source: "Metacritic", value: result.Metascore + "/100" });
          }
        }
      } catch { /* optional ratings must not interrupt listings */ }
    }
    return {
      ...m,
      title: named(d.title) || named(d.original_title) ? String(d.title || d.original_title).trim() : m.title,
      // TMDb's Spanish synopsis replaces the cinema's; the cinema's is kept only if TMDb has none in Spanish.
      synopsis: overview || m.synopsis || "",
      // Cast comes from TMDb; the cinema's list is kept only when TMDb has no cast for the movie.
      cast: stars.length ? stars.slice(0, 5).map((s) => s.name) : m.cast,
      // Main cast with photo and character, from the same credits response.
      topCast: stars.length ? stars : undefined,
      director: m.director || directorOf(credits),
      rating: Math.round((d.vote_average ?? 0) * 10) / 10,
      runtime: m.runtime || d.runtime || 0,
      year: releaseYear || m.year,
      certification: m.certification ?? cert,
      tmdbId: d.id,
      imdbId,
      ratings,
      originalTitle: d.original_title,
      genres: (Array.isArray(d.genres) ? d.genres : []).map((g:any)=>text(g?.name)).filter(Boolean),
      countries: (Array.isArray(d.production_countries) ? d.production_countries : []).map((g:any)=>text(g?.name)).filter(Boolean),
      companies: (Array.isArray(d.production_companies) ? d.production_companies : []).map((g:any)=>text(g?.name)).filter(Boolean),
      crew: (Array.isArray(credits?.crew) ? credits.crew : []).filter((c:any)=>["Director","Writer","Screenplay","Producer","Original Music Composer","Director of Photography","Editor","Production Design"].includes(c.job)).map((c:any)=>({name:c.name,character:c.job,photo:c.profile_path?"https://image.tmdb.org/t/p/w185"+c.profile_path:undefined})),
      // The cinema's own poster always wins; TMDb's only when the cinema gave no image URL (or a placeholder).
      poster: m.poster && !m.poster.includes("placehold.co") ? m.poster : d.poster_path ? IMG + d.poster_path : m.poster,
      posterAlt: d.poster_path ? IMG + d.poster_path : undefined,
    };
  } catch {
    return m;
  }
}

export async function enrich(movies: Movie[], key: string | undefined, request: TmdbRequest = req) {
  if (!key) return movies;
  const found = await mapLimited(movies, 3, (m) => lookup(m, key, request));
  // Second pass: titles TMDb resolved to the same film become one card.
  const out: Movie[] = [];
  for (const m of found) {
    const dup = m.tmdbId ? out.find((x) => x.tmdbId === m.tmdbId) : undefined;
    if (dup) {
      dup.sourceIds = [...new Set([dup.id, ...(dup.sourceIds ?? []), m.id, ...(m.sourceIds ?? [])])];
      dup.showtimes = consolidateShowtimes([...dup.showtimes, ...m.showtimes]);
      dup.poster ||= m.poster;
      dup.posterAlt ||= m.posterAlt;
      if (!dup.ratings?.length && m.ratings?.length) dup.ratings = m.ratings;
      if (!dup.topCast?.length && m.topCast?.length) dup.topCast = m.topCast;
      if (!dup.crew?.length && m.crew?.length) dup.crew = m.crew;
      dup.presale = !!dup.presale && !!m.presale;
      dup.rerun = !!dup.rerun || !!m.rerun;
      dup.trailer ||= m.trailer;
      if (m.opening && (!dup.opening || m.opening < dup.opening)) dup.opening = m.opening;
    } else out.push({ ...m, showtimes: [...m.showtimes] });
  }
  return out;
}
