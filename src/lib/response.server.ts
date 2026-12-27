/** Limit memory spent on remote HTML/JSON, including chunked responses. */
export async function limitedText(response: Response, maxBytes = 8 * 1024 * 1024): Promise<string> {
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > maxBytes) { await response.body?.cancel(); throw new Error("Oversized source response"); }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  const parts: string[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel(); throw new Error("Oversized source response"); }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join("");
  } finally { reader.releaseLock(); }
}
export async function limitedJson(response: Response, limit?: number): Promise<unknown> {
  return JSON.parse(await limitedText(response, limit));
}
