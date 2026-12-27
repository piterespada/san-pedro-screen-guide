import { createServerFn } from "@tanstack/react-start";

// The initial schedule and optional enrichment are separately resolved. Both
// share the bounded, single-flight source cache and never take arbitrary URLs.
export const getShowtimes = createServerFn({ method: "GET" }).handler(async () => {
  const { basicBoard } = await import("./boards.server");
  return basicBoard();
});

export const getDetailedShowtimes = createServerFn({ method: "GET" }).handler(async () => {
  const { detailedBoard } = await import("./boards.server");
  return detailedBoard();
});

export const getCachedShowtimes = createServerFn({ method: "GET" }).handler(async () => {
  const { cachedBoard } = await import("./boards.server");
  return cachedBoard();
});
