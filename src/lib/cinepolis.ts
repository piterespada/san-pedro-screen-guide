import { attr, elements, first, hasClass, parseHtml, textContent } from "./html";
import { group, inScheduleRange, type Audio, type Format, type Listing, type SessionRow } from "./movies";
import { officialTicketLink } from "./tickets";
import { isRerun } from "./titles";

/** Parse only official Altara screenings from the branch-specific showtimes page. */
export function parseCinepolis(html: string, today: string): Listing[] {
  const document = parseHtml(html);
  return elements(document, (el) => hasClass(el, "movie-projection")).flatMap((movie) => {
    const title = textContent(first(movie, (el) => el.tagName === "h2")).trim();
    if (!title) return [];
    // Only explicit labels or source fields can identify a presale.
    const presale = /\bpre[\s-]?venta\b/i.test(title) || /^(?:true|1|presale|preventa)$/i.test(attr(movie, "data-presale") ?? "");
    const movieLink = elements(movie, (el) => el.tagName === "a" && attr(el, "href") !== undefined).flatMap((a) => {
      const link = officialTicketLink("altara", attr(a, "href"), "movie");
      if (!link) return [];
      const url = new URL(link.url);
      return /^\/movie\/[^/]+\/?$/.test(url.pathname) && url.searchParams.get("cinema") === "1602" ? [link] : [];
    })[0];
    const rows: SessionRow[] = [];
    for (const input of elements(movie, (el) => el.tagName === "input" && attr(el, "data-show-time") !== undefined)) {
      const date = attr(input, "data-show-date") ?? "";
      const sessionPresale = presale || /^(?:true|1|presale|preventa)$/i.test(attr(input, "data-presale") ?? "");
      const time = attr(input, "data-show-time") ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || (!sessionPresale && !inScheduleRange(date, today)) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) continue;
      const format = attr(input, "data-format") ?? "";
      const formats: Format[] = [];
      if (/vip/i.test(format)) formats.push("VIP");
      if (/3d/i.test(format)) formats.push("3D");
      if (/2d/i.test(format)) formats.push("2D");
      const audio: Audio | undefined = /sub/i.test(format) ? "SUB" : /dob|dub/i.test(format) ? "DOB" : undefined;
      const direct = officialTicketLink("altara", attr(input, "data-booking-url"), "session");
      rows.push({ date, time, formats, audio, ticket: direct ?? movieLink, presale: sessionPresale });
    }
    if (!rows.length) return [];
    const runtime = Number(textContent(first(movie, (el) => hasClass(el, "movie-projection__inner--meta"))).match(/(\d+)\s*Min/i)?.[1]) || undefined;
    return [{ title, sourceId: movieLink ? "cinepolis:" + new URL(movieLink.url).pathname.replace(/\/$/, "") : undefined, presale, poster: (() => { const image = first(movie, (el) => el.tagName === "img"); return image ? attr(image, "src") ?? "" : ""; })(), runtime, rerun: isRerun(title), showtimes: group("altara", rows) }];
  });
}
