import { parseCinepolis } from "./cinepolis";
import { parseBillboard } from "./cinemark";
import { CINEMAS, todayHN, type CinemaId, type Listing } from "./movies";
import { MEGAMALL, METRO, metroCards, metroListing, metroRows } from "./metro";

const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126 Safari/537.36" };
const TIMEOUT = 7000;

export type Partial = Listing;

export const today = todayHN;
const get = (url: string, headers: Record<string, string> = {}) => fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(TIMEOUT) }).then((r) => {
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r;
});

/** Branch maps include regular listings and presales, including dates beyond the daily window. */
async function metro(): Promise<Partial[]> {
  const cards = metroCards(await (await get(`${METRO}/cartelera/cartelera`)).text(), today());
  const out = await Promise.all(cards.map(async (card) => {
    const [days, detail] = await Promise.all([
      Promise.all(card.dates.map(async (date) => {
        const response = await get(`${METRO}/Peliculas/GetCacheFuncionesComplejoPeliculaFecha?complejoId=${MEGAMALL}&codPelicula=${card.id}&fecha=${date}`);
        return metroRows(await response.json(), date);
      })),
      get(`${METRO}/Peliculas/GetDetallePelicula?codPelicula=${card.id}`).then((r) => r.json()).catch(() => ({})),
    ]);
    return metroListing(card, days.flat(), detail);
  }));
  return out.filter((x): x is NonNullable<typeof x> => !!x);
}

/** Cinépolis: showtimes are server-rendered as radio inputs with data-* attributes. */
async function cinepolis(url: string): Promise<Partial[]> {
  return parseCinepolis(await (await get(url)).text(), today());
}

/** Cinemark: official billboard API (all upcoming dates). Any failure throws, so the cinema is hidden. */
async function cinemark(cinema: CinemaId, url: string): Promise<Partial[]> {
  const json = await (await get(url, { Accept: "application/json" })).json();
  return parseBillboard(json, cinema, today());
}

export const SCRAPERS: Record<CinemaId, () => Promise<Partial[]>> = {
  citymall: () => cinemark("citymall", CINEMAS[0].url),
  galerias: () => cinemark("galerias", CINEMAS[1].url),
  altara: () => cinepolis(CINEMAS[2].url),
  megamall: metro,
};
