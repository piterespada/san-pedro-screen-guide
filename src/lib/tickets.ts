import type { CinemaId, Showtime } from "./movies";

export type TicketLink = { url: string; scope: "session" | "movie" | "cinema" };
const CINEMARK_TAGS = { citymall: "774", galerias: "2200" } as const;
const CINEMA_URLS: Record<CinemaId, string> = {
  citymall: "https://www.cinemarkca.com/honduras?cine=honduras_-_citymall_san_pedro_sula&tag=774",
  galerias: "https://www.cinemarkca.com/honduras?cine=honduras_-_galerias_del_valle&tag=2200",
  altara: "https://cinepolis.com.hn/cinema/cinepolis-altara/?cinema_selected=1#showtimes",
  megamall: "https://www.metrocinemas.hn/cartelera/cartelera",
};
const HOSTS: Record<CinemaId, string[]> = {
  citymall: ["cinemarkca.com", "www.cinemarkca.com"],
  galerias: ["cinemarkca.com", "www.cinemarkca.com"],
  altara: ["cinepolis.com.hn", "www.cinepolis.com.hn", "enlinea.cinepolis.com.hn"],
  megamall: ["metrocinemas.hn", "www.metrocinemas.hn"],
};

/** Only follow HTTPS links on the corresponding official cinema's domains. */
export function officialTicketLink(cinema: CinemaId, raw: unknown, scope: TicketLink["scope"]): TicketLink | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  try {
    const url = new URL(raw, CINEMA_URLS[cinema]);
    if (url.protocol !== "https:" || url.username || url.password || url.port || !HOSTS[cinema].includes(url.hostname)) return undefined;
    const branch = cinema === "citymall" || cinema === "galerias" ? ["tag", CINEMARK_TAGS[cinema]]
      : cinema === "altara" ? ["cinema", "1602"] : ["complejoId", "509"];
    const value = url.searchParams.get(branch[0]!);
    if (value !== null && value !== branch[1]) return undefined;
    return { url: url.toString(), scope };
  } catch {
    return undefined;
  }
}

/** Verified public Cinemark film page, preserving the cinema tag and the official corporate film id. */
export function cinemarkMovieLink(cinema: CinemaId, filmId: unknown): TicketLink | undefined {
  if (cinema !== "citymall" && cinema !== "galerias") return undefined;
  const id = typeof filmId === "number" || typeof filmId === "string" ? String(filmId).trim() : "";
  if (!/^\d+$/.test(id)) return undefined;
  const params = new URLSearchParams({ tag: CINEMARK_TAGS[cinema], corporate_film_id: id, coming_soon: "false" });
  return { url: "https://www.cinemarkca.com/honduras/pelicula?" + params, scope: "movie" };
}

/** Session links must be explicitly supplied by the source, never guessed from session IDs. */
export function explicitSessionLink(cinema: CinemaId, source: Record<string, unknown>): TicketLink | undefined {
  for (const field of ["booking_url", "purchase_url", "ticket_url"]) {
    const value = source[field];
    if (typeof value !== "string" || !/^https:\/\//i.test(value)) continue;
    const link = officialTicketLink(cinema, value, "session");
    if (link) return link;
  }
  return undefined;
}

export function ticketFor(showtime: Showtime, time: string): TicketLink {
  const link = showtime.tickets?.[time];
  return (link && officialTicketLink(showtime.cinema, link.url, link.scope)) ??
    { url: CINEMA_URLS[showtime.cinema], scope: "cinema" };
}

export const ticketLabel = (scope: TicketLink["scope"]) =>
  scope === "session" ? "Comprar para esta función" :
    scope === "movie" ? "Ver funciones de esta película en el sitio oficial" :
    "Abrir cartelera oficial; selecciona película y función";
