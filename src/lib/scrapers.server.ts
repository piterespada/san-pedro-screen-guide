import { parseCinepolis } from "./cinepolis";
import { parseBillboard } from "./cinemark";
import { CINEMAS, type CinemaId, type SessionRow } from "./movies";
import { MEGAMALL, METRO, metroCards, metroListing, metroRows } from "./metro";
import { limitedJson, limitedText } from "./response.server";
import { mapLimited } from "./request-cache.server";
import type { SourceReader, SourceResult } from "./board.server";

const UA = { "User-Agent": "Mozilla/5.0", Accept: "*/*" };
const TIMEOUT = 4_000;
type Fetcher = typeof fetch;

/** One bounded retry for transient failures. A 429 is not immediately retried. */
async function get(url: string, signal: AbortSignal, fetcher: Fetcher = fetch, headers: Record<string, string> = {}): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) throw new Error("Source deadline");
    try {
      const response = await fetcher(url, { headers: { ...UA, ...headers }, signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]) });
      if (response.ok) return response;
      if (response.status < 500 || attempt === 1) throw new Error("Source HTTP " + response.status);
    } catch (error) {
      if (signal.aborted || attempt === 1 || (error instanceof Error && error.message.startsWith("Source HTTP"))) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Source unavailable");
}

/** Per-date failures are isolated; the limited queue is shared by all Metro requests. */
export async function scrapeMetro(today: string, signal: AbortSignal, fetcher: Fetcher = fetch): Promise<SourceResult> {
  const cards = metroCards(await limitedText(await get(METRO + "/cartelera/cartelera", signal, fetcher)), today);
  const rows = new Map<string, SessionRow[]>();
  const details = new Map<string, unknown>();
  let failures = 0;
  const tasks = cards.flatMap((card) => card.dates.map((date) => ({ card, date })));
  await mapLimited(tasks, 8, async ({ card, date }) => {
    try {
      const response = await get(METRO + "/Peliculas/GetCacheFuncionesComplejoPeliculaFecha?" + new URLSearchParams({ complejoId: String(MEGAMALL), codPelicula: card.id, fecha: date }), signal, fetcher);
      const found = metroRows(await limitedJson(response), date);
      rows.set(card.id, [...(rows.get(card.id) ?? []), ...found]);
    } catch { failures++; }
  });
  // Cinema metadata is optional and never blocks a successful date from being returned.
  await mapLimited(cards.filter((c) => rows.get(c.id)?.length), 8, async (card) => {
    if (signal.aborted) return;
    try {
      const response = await get(METRO + "/Peliculas/GetDetallePelicula?" + new URLSearchParams({ codPelicula: card.id }), signal, fetcher);
      details.set(card.id, await limitedJson(response));
    } catch { /* TMDb can fill optional information later */ }
  });
  const listings = cards.flatMap((card) => {
    const listing = metroListing(card, rows.get(card.id) ?? [], details.get(card.id));
    return listing ? [listing] : [];
  });
  return { listings, partial: failures > 0 };
}

const cinepolis: SourceReader = async (today, signal) => {
  const html = await limitedText(await get(CINEMAS[2].url, signal));
  if (!html.includes("movie-projection")) throw new Error("Cinépolis response cannot be verified");
  return { listings: parseCinepolis(html, today) };
};

const cinemark = (cinema: CinemaId, url: string): SourceReader => async (today, signal) => {
  const json = await limitedJson(await get(url, signal, fetch, { Accept: "application/json" }));
  return { listings: parseBillboard(json, cinema, today), partial: Array.isArray(json) && json.some((entry) => !entry || typeof entry !== "object" || !Array.isArray((entry as Record<string, unknown>)["movies"])) };
};

export const SCRAPERS: Record<CinemaId, SourceReader> = {
  citymall: cinemark("citymall", CINEMAS[0].url),
  galerias: cinemark("galerias", CINEMAS[1].url),
  altara: cinepolis,
  megamall: scrapeMetro,
};
