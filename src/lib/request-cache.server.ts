/** Bounded, per-runtime cache. Never stores rejected promises or credentials in keys. */
export class RequestCache<T> {
  private entries = new Map<string, { value: T; expires: number }>();
  private pending = new Map<string, Promise<T>>();
  constructor(private maxEntries: number, private clock = Date.now) {}
  async get(key: string, ttl: number, load: () => Promise<T>, cacheable: (value: T) => boolean = () => true): Promise<T> {
    const hit = this.entries.get(key);
    if (hit && hit.expires > this.clock()) {
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.value;
    }
    this.entries.delete(key);
    const running = this.pending.get(key);
    if (running) return running;
    const promise = Promise.resolve().then(load).then((value) => {
      if (cacheable(value)) {
        this.entries.set(key, { value, expires: this.clock() + ttl });
        while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
      }
      return value;
    }).finally(() => { this.pending.delete(key); });
    this.pending.set(key, promise);
    return promise;
  }
}

export async function mapLimited<T, R>(items: readonly T[], limit: number, run: (item: T, index: number) => Promise<R>): Promise<R[]> {
  if (limit < 1) throw new Error("Invalid concurrency limit");
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await run(items[i]!, i);
    }
  }));
  return results;
}
