/* İstek gövdesini boyut sınırıyla okuma (bağımlılıksız; node testinde doğrudan çalışır). */

/**
 * Gövdeyi en fazla `maxBytes` bayt okur; aşılırsa okumayı keser ve null döndürür. content-length başlığı olmayan (parçalı)
 * isteklerde de gövdenin tamamı belleğe alınmaz.
 */
export async function readTextLimited(request: Pick<Request, "headers" | "body">, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? "0") > maxBytes) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}
