import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBoardService, SOURCE_TTL, STALE_LIMIT, type SourceReader } from "@/lib/board.server";
import { RequestCache, mapLimited } from "@/lib/request-cache.server";
import { scrapeMetro } from "@/lib/scrapers.server";
import { merge } from "@/lib/merge";
import { CINEMAS, datesForView, scheduleDates, sessionsForView, type CinemaId, type Listing, type Movie } from "@/lib/movies";
import { parseBillboard } from "@/lib/cinemark";
import { parseCinepolis } from "@/lib/cinepolis";
import { readCache, saveBoard, visibleBoard, type Board } from "@/lib/cache";
import { findLinkedMovie, parseBoardSearch } from "@/lib/board-search";
import { isFavorite, readFavorites, saveFavorites, toggleFavorite } from "@/lib/favorites";
import { officialTicketLink } from "@/lib/tickets";
import { limitedText } from "@/lib/response.server";
import { lookup, type TmdbRequest } from "@/lib/tmdb.server";

const TODAY = "2026-12-27";
const ms = Date.parse(TODAY + "T14:00:00Z");
const listing = (cinema: CinemaId, title = "Prueba", extra: Partial<Listing> = {}): Listing => ({
  title, runtime: 100, ...extra, showtimes: extra.showtimes ?? [{ cinema, date: TODAY, formats: ["2D"], times: ["20:00"] }],
});
const film = (extra: Partial<Movie> = {}): Movie => ({ id: "fixture", title: "Prueba", runtime: 100, rating: 0, poster: "", synopsis: "", cast: [], director: "", showtimes: [], ...extra });

describe("V9 bounded request cache", () => {
  it("coalesces concurrent requests and expires cached values", async () => {
    let now = 0;
    const cache = new RequestCache<number>(2, () => now);
    const load = vi.fn(async () => 42);
    expect(await Promise.all(Array.from({ length: 30 }, () => cache.get("a", 100, load)))).toEqual(Array(30).fill(42));
    expect(load).toHaveBeenCalledTimes(1);
    now = 101;
    await cache.get("a", 100, load);
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("does not cache errors and evicts the least recently used value", async () => {
    const cache = new RequestCache<number>(1);
    const bad = vi.fn(async () => { throw new Error("failure"); });
    await expect(cache.get("x", 1000, bad)).rejects.toThrow();
    const good = vi.fn(async () => 1);
    await cache.get("x", 1000, good);
    await cache.get("y", 1000, good);
    await cache.get("x", 1000, good);
    expect(good).toHaveBeenCalledTimes(3);
  });
  it("limits simultaneous requests", async () => {
    let running = 0, max = 0;
    await mapLimited(Array.from({ length: 16 }, (_, i) => i), 3, async () => {
      running++; max = Math.max(max, running);
      await new Promise((r) => setTimeout(r, 1)); running--;
    });
    expect(max).toBe(3);
  });
});

describe("V9 independent cinema updates", () => {
  function service() {
    let now = ms, today = TODAY;
    const readers = Object.fromEntries(CINEMAS.map((c) => [c.id, vi.fn(async () => ({ listings: [listing(c.id)] }))])) as unknown as Record<CinemaId, ReturnType<typeof vi.fn<SourceReader>>>;
    return { readers, setNow: (n: number) => { now = n; }, setDay: (d: string) => { today = d; }, api: createBoardService(readers, () => now, () => today) };
  }
  it("shares four source requests across visitors", async () => {
    const { api, readers } = service();
    expect(api.peek()).toBeNull();
    const boards = await Promise.all(Array.from({ length: 20 }, () => api.get()));
    for (const reader of Object.values(readers)) expect(reader).toHaveBeenCalledTimes(1);
    expect(new Set(boards.map((b) => b.snapshotId)).size).toBe(1);
    expect(api.peek()?.movies).toHaveLength(1);
  });
  it("labels failed branches stale, retains other branches and expires stale data", async () => {
    const { api, readers, setNow } = service();
    await api.get();
    readers.megamall.mockRejectedValue(new Error("offline"));
    setNow(ms + SOURCE_TTL + 1);
    const stale = await api.get();
    expect(stale.status.find((s) => s.cinema === "megamall")?.state).toBe("stale");
    expect(stale.movies[0]?.showtimes).toHaveLength(4);
    const before = readers.megamall.mock.calls.length;
    await api.get();
    expect(readers.megamall).toHaveBeenCalledTimes(before);
    setNow(ms + STALE_LIMIT + 1);
    const expired = await api.get();
    expect(expired.status.find((s) => s.cinema === "megamall")?.state).toBe("unavailable");
    expect(expired.movies[0]?.showtimes.map((s) => s.cinema)).not.toContain("megamall");
  });
  it("never borrows yesterday's source cache and treats confirmed empty as fresh", async () => {
    const { api, readers, setDay, setNow } = service();
    await api.get();
    setDay("2026-12-28"); setNow(ms + 1000);
    readers.megamall.mockRejectedValue(new Error("offline"));
    readers.altara.mockResolvedValue({ listings: [] });
    const next = await api.get();
    expect(next.status.find((s) => s.cinema === "megamall")?.state).toBe("unavailable");
    expect(next.status.find((s) => s.cinema === "altara")).toMatchObject({ state: "fresh", ok: true, count: 0 });
  });
  it("keeps partial rows clearly marked instead of replacing them with unverified rows", async () => {
    const { api, readers } = service();
    readers.megamall.mockResolvedValue({ listings: [listing("megamall")], partial: true });
    const b = await api.get();
    expect(b.status.find((s) => s.cinema === "megamall")?.state).toBe("partial");
    expect(b.movies[0]?.showtimes.some((s) => s.cinema === "megamall")).toBe(true);
  });
  it("retains correct Metro dates when another official date fails", async () => {
    const html = '<div id="v2MovieGrid"><div class="v2-mcard" data-cod="12"><div class="v2-mc-title">Prueba</div></div></div><script>const _compMap = {"12":[509]}; const _dateMap = {"12":["509|2026-12-27","509|2026-12-28"]};</script>';
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("cartelera/cartelera")) return new Response(html);
      if (url.includes("fecha=2026-12-28")) return new Response("", { status: 400 });
      if (url.includes("GetDetalle")) return Response.json({ duracion: 100 });
      return Response.json([{ nombreComplejo: "Megamall", tecnologiaNombre: "2D", funciones: [{ horaComienzoOriginal: "20:00" }] }]);
    }) as unknown as typeof fetch;
    const result = await scrapeMetro(TODAY, new AbortController().signal, fetcher);
    expect(result.partial).toBe(true);
    expect(result.listings[0]?.showtimes.map((s) => s.date)).toEqual([TODAY]);
  });
});

describe("V9 response size limits", () => {
  it("rejects both oversized content-length and oversized streamed bodies", async () => {
    await expect(limitedText(new Response("x", { headers: { "content-length": "1000" } }), 10)).rejects.toThrow("Oversized");
    await expect(limitedText(new Response("a".repeat(100)), 10)).rejects.toThrow("Oversized");
    expect(await limitedText(new Response("texto"), 10)).toBe("texto");
  });
});

describe("V9 source identity and calendar", () => {
  it("does not fuse incompatible namesakes and gives them different IDs", () => {
    const movies = merge([listing("citymall", "La película", { runtime: 90, sourceId: "cinemark:1" }), listing("altara", "La película", { runtime: 145, sourceId: "cinepolis:2" })]);
    expect(movies).toHaveLength(2);
    expect(new Set(movies.map((m) => m.id)).size).toBe(2);
    expect(movies.every((m) => !m.sourceIds?.includes("lapelicula"))).toBe(true);
  });
  it("does not fuse same-titled different release years", () => {
    expect(merge([listing("citymall", "Ejemplo (1995)"), listing("altara", "Ejemplo (2026)")])).toHaveLength(2);
  });
  it("uses native IDs to group date listings and deduplicates identical schedules", () => {
    const p = listing("citymall", "Ejemplo", { sourceId: "cinemark:123" });
    const [m] = merge([p, p]);
    expect(m?.id).toBe("cinemark:123");
    expect(m?.showtimes).toHaveLength(1);
  });
  it("keeps the seven-day calendar and a mixed film's real future presale", () => {
    const mixed = merge([
      listing("citymall", "Ejemplo", { presale: false }),
      listing("altara", "Ejemplo", { presale: true, showtimes: [{ cinema: "altara", date: "2027-01-05", formats: ["2D"], times: ["19:00"] }] }),
    ])[0]!;
    expect(mixed.presale).toBe(false);
    expect(datesForView([mixed], TODAY, "cartelera")).toEqual(scheduleDates(TODAY));
    expect(datesForView([mixed], TODAY, "preventas")).toEqual(["2027-01-05"]);
    expect(sessionsForView(mixed, TODAY, "preventas").map((s) => s.cinema)).toEqual(["altara"]);
  });
  it("only reports known Cinépolis audio and admits explicitly published presale sessions", () => {
    const html = '<div class="movie-projection"><h2>Ejemplo</h2><input data-show-date="2026-12-27" data-show-time="15:30" data-format="VIP"><input data-show-date="2027-01-05" data-show-time="16:00" data-format="3D SUB" data-presale="true"><input data-show-date="2027-01-06" data-show-time="16:00"></div>';
    const [p] = parseCinepolis(html, TODAY);
    expect(p?.showtimes[0]?.audio).toBeUndefined();
    expect(p?.showtimes[0]?.formats).toEqual(["VIP"]);
    expect(p?.showtimes[1]).toMatchObject({ date: "2027-01-05", audio: "SUB", presale: true });
    expect(p?.showtimes).toHaveLength(2);
  });
  it("accepts numeric duration and rejects impossible times", () => {
    const [p] = parseBillboard([{ date: TODAY, movies: [{ title: "Ejemplo", runtime: 121, corporate_film_id: 99, movie_versions: [{ title: "2D DOB", sessions: [{ day: TODAY, hour: "25:90" }, { day: TODAY, hour: "20:00" }] }] }] }], "citymall", TODAY);
    expect(p?.runtime).toBe(121);
    expect(p?.sourceId).toBe("cinemark:99");
    expect(p?.showtimes[0]?.times).toEqual(["20:00"]);
  });
  it("does not link a conflicting exact-title TMDb runtime or release year", async () => {
    const request: TmdbRequest = async (path) => path.startsWith("/search") ? { results: [{ id: 9, title: "Prueba" }] } : { id: 9, title: "Prueba", release_date: "1980-01-01", runtime: 150 };
    expect((await lookup(film(), "test", request)).tmdbId).toBeUndefined();
    const yearRequest: TmdbRequest = async (path) => path.startsWith("/search") ? { results: [{ id: 9, title: "Prueba" }] } : { id: 9, title: "Prueba", release_date: "1980-01-01", runtime: 100 };
    expect((await lookup(film({ title: "Prueba (2026)" }), "test", yearRequest)).tmdbId).toBeUndefined();
  });
  it("rejects ticket URLs that explicitly point to a different branch", () => {
    expect(officialTicketLink("citymall", "https://www.cinemarkca.com/honduras/pelicula?tag=2200", "movie")).toBeUndefined();
    expect(officialTicketLink("altara", "https://cinepolis.com.hn/movie/example/?cinema=999", "movie")).toBeUndefined();
  });
});

describe("V9 browser persistence and sharing", () => {
  beforeEach(() => localStorage.clear());
  const board: Board = { fetchedAt: new Date(ms).toISOString(), movies: merge([listing("citymall")]), status: [{ cinema: "citymall", ok: true, count: 1, state: "fresh", verifiedAt: new Date(ms).toISOString() }] };
  it("validates stored boards and labels them stale", () => {
    saveBoard(board);
    expect(readCache(ms + 1000)?.status[0]?.state).toBe("stale");
    expect(readCache(ms + STALE_LIMIT + 1)).toBeNull();
    localStorage.setItem("cartelera-sps:v3", JSON.stringify({ movies: null, fetchedAt: "bad" }));
    expect(readCache(ms)).toBeNull();
  });
  it("filters expired branch sessions while the page stays open", () => {
    expect(visibleBoard(board, ms + STALE_LIMIT + 1).movies).toEqual([]);
    expect(visibleBoard(board, ms + SOURCE_TTL + 1).status[0]?.state).toBe("stale");
  });
  it("keeps favorites after reload and follows source aliases", () => {
    const m = film({ id: "cinemark:123", sourceIds: ["metro:99"] });
    saveFavorites(toggleFavorite(m, []));
    expect(isFavorite(film({ id: "metro:99" }), readFavorites())).toBe(true);
    expect(toggleFavorite(m, readFavorites())).toEqual([]);
  });
  it("validates shareable query parameters and resolves only unambiguous identities", () => {
    expect(parseBoardSearch({ vista: "preventas", fecha: "2027-01-05", pelicula: "cinemark:123" })).toEqual({ vista: "preventas", fecha: "2027-01-05", pelicula: "cinemark:123" });
    expect(parseBoardSearch({ vista: "other", fecha: "x", pelicula: "https://example.com?x=1" })).toEqual({});
    const m = film({ id: "cinemark:123" });
    expect(findLinkedMovie(m.id, [m])).toBe(m);
    expect(findLinkedMovie(m.id, [m, { ...m }])).toBeUndefined();
  });
});
