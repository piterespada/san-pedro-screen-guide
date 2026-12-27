// Text nodes only: do not insert markup from cached external data.
(() => {
  const container = document.getElementById("board");
  const checked = document.getElementById("checked");
  const names = { citymall: "Cinemark Citymall", galerias: "Cinemark Galerías", altara: "Cinépolis Altara", megamall: "Metrocinemas Megamall" };
  const append = (parent, tag, value) => { const el = document.createElement(tag); el.textContent = value; parent.append(el); return el; };
  try {
    const data = JSON.parse(localStorage.getItem("cartelera-sps:v3") || localStorage.getItem("cartelera-sps:v2") || "null");
    const timestamp = Date.parse(data?.fetchedAt);
    if (!Number.isFinite(timestamp) || !Array.isArray(data.movies)) throw new Error("No saved board");
    checked.textContent = "Última actualización guardada: " + new Date(timestamp).toLocaleString("es-HN", { timeZone: "America/Tegucigalpa" });
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Tegucigalpa" });
    const end = new Date(Date.parse(today + "T00:00:00Z") + 6 * 86400000).toISOString().slice(0,10);
    if (Date.now() - timestamp > 60 * 60_000 || timestamp > Date.now()) {
      append(container, "p", "La copia guardada supera una hora de antigüedad. Vuelve a conectarte para consultar horarios fiables.");
      return;
    }
    for (const movie of data.movies) {
      if (typeof movie?.title !== "string" || !Array.isArray(movie?.showtimes)) continue;
      const rows = movie.showtimes.filter((s) => {
        const source = Array.isArray(data.status) ? data.status.find((x) => x.cinema === s?.cinema) : undefined;
        const verified = Date.parse(source?.verifiedAt ?? data.fetchedAt);
        return s && Object.hasOwn(names, s.cinema) && typeof s.date === "string" && s.date >= today && s.date <= end
          && Date.now() - verified <= 60 * 60_000 && source?.state !== "unavailable" && Array.isArray(s.times);
      });
      if (!rows.length) continue;
      const article = append(container, "article", "");
      append(article, "h3", movie.title);
      for (const row of rows) append(article, "p", names[row.cinema] + " · " + row.date + " · " + row.times.filter((t) => typeof t === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)).join(", "));
    }
    if (!container.children.length) append(container, "p", "No hay funciones guardadas para los próximos siete días.");
  } catch { checked.textContent = "No hay una cartelera guardada aún."; }
})();
