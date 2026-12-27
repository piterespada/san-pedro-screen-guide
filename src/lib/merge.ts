import type { Listing, Movie } from "./movies";
import { consolidateShowtimes } from "./movies";
import { pickTitle, sameMovie, titleKey, titleYear } from "./titles";

type Candidate = Movie & { names: string[]; nativeIds: string[]; years: string[] };

/** Merge only compatible cinema listings; a title alone cannot override known conflicting identity. */
export function merge(parts: Listing[]): Movie[] {
  const out: Candidate[] = [];
  for (const p of parts) {
    const year = titleYear(p.title);
    const gap = (m: Movie) => (m.runtime && p.runtime ? Math.abs(m.runtime - p.runtime) : undefined);
    let m = out.find((x) => p.sourceId && x.nativeIds.includes(p.sourceId));
    if (!m) {
      const compatible = out.filter((x) => {
        if (year && x.years.length && !x.years.includes(year)) return false;
        const diff = gap(x);
        if (diff !== undefined && diff > 15) return false;
        // Distinct IDs from the same provider should not be fused by title alone.
        if (p.sourceId && x.nativeIds.some((id) => id.split(":")[0] === p.sourceId!.split(":")[0] && id !== p.sourceId)) return false;
        return x.names.some((n) => sameMovie(n, p.title, diff));
      });
      if (compatible.length === 1) m = compatible[0];
    }
    if (!m) out.push((m = { id: titleKey(p.title), title: p.title, names: [], nativeIds: [], years: [],
      poster: "", synopsis: "", director: "", cast: [], rating: 0, runtime: 0, showtimes: [], presale: true, rerun: false }));
    m.names.push(p.title);
    if (p.sourceId) m.nativeIds.push(p.sourceId);
    if (year) m.years.push(year);
    if (p.poster && (!m.poster || m.poster.includes("placehold.co"))) m.poster = p.poster;
    m.synopsis ||= p.synopsis ?? "";
    m.runtime ||= p.runtime ?? 0;
    if (!m.director) m.director = p.director ?? "";
    if (!m.cast.length) m.cast = p.cast ?? [];
    m.certification ||= p.certification;
    m.trailer ||= p.trailer;
    if (p.opening && (!m.opening || p.opening < m.opening)) m.opening = p.opening;
    m.presale = !!m.presale && !!p.presale;
    m.rerun = !!m.rerun || !!p.rerun;
    m.showtimes.push(...p.showtimes.map((s) => ({ ...s, presale: s.presale ?? !!p.presale })));
  }
  const aliasCount = new Map<string, number>();
  for (const m of out) for (const key of new Set(m.names.map(titleKey))) aliasCount.set(key, (aliasCount.get(key) ?? 0) + 1);
  return out.map(({ names, nativeIds, years, ...m }, i) => {
    const title = pickTitle(names);
    const aliases = [...new Set(names.map(titleKey))].filter((key) => aliasCount.get(key) === 1 && key);
    const native = [...new Set(nativeIds)].sort();
    const id = native[0] ?? aliases[0] ?? [titleKey(title), years[0] ?? m.runtime, i].join(":");
    return { ...m, id, title, ...(years[0] ? { year: years[0] } : {}), sourceIds: [...native, ...aliases], showtimes: consolidateShowtimes(m.showtimes) };
  }).sort((a, b) => a.title.localeCompare(b.title));
}
