import { load } from "cheerio/slim";
import { group, inScheduleRange, type Audio, type Format, type Listing, type SessionRow } from "./movies";
import { officialTicketLink } from "./tickets";
import { isRerun } from "./titles";

/** Parse only official Altara screenings from the branch-specific showtimes page. */
export function parseCinepolis(html: string, today: string): Listing[] {
  const $ = load(html);
  return $(".movie-projection").toArray().flatMap((el) => {
    const movie = $(el);
    const title = movie.find("h2").first().text().trim();
    if (!title) return [];
    const movieLink = movie.find("a[href]").toArray().flatMap((a) => {
      const link = officialTicketLink("altara", $(a).attr("href"), "movie");
      if (!link) return [];
      const url = new URL(link.url);
      return /^\/movie\/[^/]+\/?$/.test(url.pathname) && url.searchParams.get("cinema") === "1602" ? [link] : [];
    })[0];
    const rows: SessionRow[] = [];
    for (const el of movie.find("input[data-show-time]").toArray()) {
      const input = $(el);
      const date = input.attr("data-show-date") ?? "";
      const time = input.attr("data-show-time") ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !inScheduleRange(date, today) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) continue;
      const format = input.attr("data-format") ?? "";
      const formats: Format[] = [/vip/i.test(format) ? "VIP" : /3d/i.test(format) ? "3D" : "2D"];
      const audio: Audio = /sub/i.test(format) ? "SUB" : "DOB";
      const direct = officialTicketLink("altara", input.attr("data-booking-url"), "session");
      rows.push({ date, time, formats, audio, ticket: direct ?? movieLink });
    }
    if (!rows.length) return [];
    const runtime = Number(movie.find(".movie-projection__inner--meta").text().match(/(\d+)\s*Min/i)?.[1]) || undefined;
    return [{ title, poster: movie.find("img").attr("src") ?? "", runtime, rerun: isRerun(title), showtimes: group("altara", rows) }];
  });
}
