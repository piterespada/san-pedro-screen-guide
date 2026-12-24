import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { datesForView, group, resolveMovie, scheduleDates, type Movie } from "@/lib/movies";
import { Poster } from "@/components/Poster";
import { MovieModal } from "@/components/MovieModal";
import { parseBillboard } from "@/lib/cinemark";
import { parseCinepolis } from "@/lib/cinepolis";
import { metroRows } from "@/lib/metro";
import { cinemarkMovieLink, officialTicketLink, ticketFor } from "@/lib/tickets";
import { enrich, lookup, type TmdbRequest } from "@/lib/tmdb.server";

const today = "2026-12-24";
const movie = (over: Partial<Movie> = {}): Movie => ({
  id: "duna3", title: "Duna parte 3", poster: "", synopsis: "", director: "", cast: [],
  runtime: 150, rating: 0, showtimes: [], ...over,
});
const session = { formats: ["2D" as const], date: today, time: "20:00" };

describe("V8: rolling schedule and live film identity", () => {
  it("keeps the seven-day navigator disjoint from actual presale dates", () => {
    const m = movie({ presale: true, showtimes: group("citymall", [
      session, { ...session, date: "2026-12-30" }, { ...session, date: "2027-01-01" },
    ]) });
    expect(datesForView([m], today, "cartelera")).toEqual(scheduleDates(today));
    expect(datesForView([m], today, "cartelera")).toHaveLength(7);
    expect(datesForView([m], today, "preventas")).toEqual(["2027-01-01"]);
    expect(datesForView([{ ...m, presale: false }], today, "preventas")).toEqual([]);
  });
  it("replaces cached movie details with live data, even if the selected duplicate disappears", () => {
    const old = movie({ id: "dunapartetres" });
    const updated = movie({ tmdbId: 88, sourceIds: [old.id], rating: 7.5, topCast: [{ name: "Actor" }] });
    expect(resolveMovie(old, [updated])).toBe(updated);
    expect(resolveMovie({ ...old, tmdbId: 99 }, [updated])).toBeUndefined();
    expect(resolveMovie({ ...old, tmdbId: 88 }, [updated])).toBe(updated);
  });
  it("preserves the clicked duplicate's source ID and screenings after enrichment", async () => {
    const a = movie({ id: "duna3", title: "Duna parte 3", showtimes: group("citymall", [session]) });
    const b = movie({ id: "dunapartetres", title: "Duna: Parte tres", showtimes: group("altara", [session]) });
    const request: TmdbRequest = async (path) => path.startsWith("/search/movie") ?
      { results: [{ id: 88, title: path.includes("tres") ? "Duna Parte tres" : "Duna parte 3" }] } :
      path.endsWith("/credits") ? { cast: [], crew: [] } :
      { id: 88, title: "Duna parte 3", runtime: 150, overview: "Sinopsis", vote_average: 7.5 };
    const result = await enrich([a, b], "test", request);
    expect(result).toHaveLength(1);
    expect(result[0]?.showtimes.map((s) => s.cinema)).toEqual(["citymall", "altara"]);
    expect(resolveMovie(b, result)?.tmdbId).toBe(88);
    expect(a.showtimes).toHaveLength(1);
  });
});

describe("V8: official booking destinations", () => {
  it("constructs the verified Cinemark movie link from the branch and corporate film id", () => {
    expect(cinemarkMovieLink("galerias", 114175)).toEqual({
      url: "https://www.cinemarkca.com/honduras/pelicula?tag=2200&corporate_film_id=114175&coming_soon=false", scope: "movie",
    });
    expect(cinemarkMovieLink("citymall", "not-an-id")).toBeUndefined();
    expect(cinemarkMovieLink("altara", 114175)).toBeUndefined();
  });
  it("keeps source-provided session destinations associated with the correct time and cinema", () => {
    const exact = "https://www.cinemarkca.com/honduras/compra?session=123"; // synthetic fixture, not a hard-coded live route
    const [listing] = parseBillboard([{ date: today, movies: [{ title: "Prueba", corporate_film_id: 114175, opening_date: today,
      movie_versions: [{ title: "Prueba (2D SUB -HN)", sessions: [
        { day: today, hour: "18:00", purchase_url: exact },
        { day: today, hour: "20:00" },
      ] }],
    }] }], "citymall", today);
    const show = listing!.showtimes[0]!;
    expect(ticketFor(show, "18:00")).toEqual({ url: exact, scope: "session" });
    expect(ticketFor(show, "20:00")).toEqual(cinemarkMovieLink("citymall", 114175));
  });
  it("uses the actual Altara movie link and retains only the seven daily dates", () => {
    const html = `<div class="movie-projection">
      <a href="/movie/duna-parte-tres/?cinema=1602"><h2>Duna: Parte tres</h2></a>
      <input data-show-date="2026-12-24" data-show-time="15:30" data-format="2D SUBTITLE">
      <input data-show-date="2026-12-30" data-show-time="15:30" data-format="2D DOB">
      <input data-show-date="2026-12-31" data-show-time="15:30"></div>`;
    const [listing] = parseCinepolis(html, today);
    expect(listing?.showtimes.map((s) => s.date)).toEqual([today, "2026-12-30"]);
    expect(ticketFor(listing!.showtimes[0]!, "15:30")).toEqual({ url: "https://cinepolis.com.hn/movie/duna-parte-tres/?cinema=1602", scope: "movie" });
  });
  it("rejects other hosts, non-HTTPS, credentials, and wrong branch movie links", () => {
    expect(officialTicketLink("citymall", "https://cinemarkca.com.evil.test/x", "session")).toBeUndefined();
    expect(officialTicketLink("altara", "javascript:alert(1)", "session")).toBeUndefined();
    expect(officialTicketLink("megamall", "https://u:p@www.metrocinemas.hn", "session")).toBeUndefined();
    const [l] = parseCinepolis(`<div class="movie-projection"><a href="/movie/x/?cinema=999"><h2>X</h2></a><input data-show-date="${today}" data-show-time="15:30"></div>`, today);
    expect(ticketFor(l!.showtimes[0]!, "15:30").scope).toBe("cinema");
  });
  it("does not invent a Metrocinemas purchase route if the official source only gives a time", () => {
    const rows = metroRows([{ nombreComplejo: "Megamall", tecnologiaNombre: "2D", funciones: [{ horaComienzoOriginal: "18:00" }] }], today);
    const [show] = group("megamall", rows);
    expect(ticketFor(show!, "18:00")).toEqual({ scope: "cinema", url: "https://www.metrocinemas.hn/cartelera/cartelera" });
  });
});

describe("V8: detail usability", () => {
  it("uses the alternate poster after the official poster fails and resets for a new title", () => {
    const { rerender } = render(<Poster src="https://example.test/broken.jpg" fallbackSrc="https://example.test/alt.jpg" title="Duna" />);
    fireEvent.error(screen.getByRole("img", { name: "Duna" }));
    expect(screen.getByRole("img", { name: "Duna" })).toHaveAttribute("src", "https://example.test/alt.jpg");
    fireEvent.error(screen.getByRole("img", { name: "Duna" }));
    expect(screen.getByRole("img", { name: "Duna (sin póster)" })).toBeInTheDocument();
    rerender(<Poster src="https://example.test/new.jpg" title="Duna" />);
    expect(screen.getByRole("img", { name: "Duna" })).toHaveAttribute("src", "https://example.test/new.jpg");
  });
  it("renders updated metadata without reopening the dialog and never claims missing ratings", () => {
    const onClose = vi.fn();
    const initial = movie();
    const { rerender } = render(<MovieModal movie={initial} view="cartelera" loading onClose={onClose} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Consultando valoraciones…")).toBeInTheDocument();
    rerender(<MovieModal movie={{ ...initial, rating: 7.4, ratings: [{ source: "Internet Movie Database", value: "7.9/10" }], topCast: [{ name: "Actor de prueba", character: "Personaje" }], crew: [{ name: "Directora de prueba", character: "Director" }] }} view="cartelera" onClose={onClose} />);
    expect(within(screen.getByRole("dialog")).getByText("7.9/10")).toBeInTheDocument();
    expect(screen.getByText("Actor de prueba")).toBeInTheDocument();
    expect(screen.getByText("Directora de prueba")).toBeInTheDocument();
    expect(screen.getByText("Dirección")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar ficha" }));
    expect(onClose).toHaveBeenCalled();
  });
  it("keeps optional credits or translated synopsis outages from dropping all TMDb metadata", async () => {
    const request: TmdbRequest = async (path) => {
      if (path.startsWith("/search/movie")) return { results: [{ id: 1, title: "Duna parte 3" }] };
      if (path.endsWith("/credits") || path === "/movie/1") throw new Error("temporary failure");
      return { id: 1, title: "Duna parte 3", overview: "", vote_average: 7.4, poster_path: "/poster.jpg" };
    };
    const updated = await lookup(movie({ synopsis: "Del cine" }), "test", request);
    expect(updated.tmdbId).toBe(1);
    expect(updated.rating).toBe(7.4);
    expect(updated.synopsis).toBe("Del cine");
  });
});
