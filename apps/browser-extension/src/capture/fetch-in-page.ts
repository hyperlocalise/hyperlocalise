import { bytesToBase64 } from "../bytes";

export type FetchedFile = { url: string; base64: string | null };

/** The bundle limit for one file. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;
const PARALLEL_FETCHES = 6;

export async function fetchFile(url: string, init: RequestInit = {}): Promise<FetchedFile> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) return { url, base64: null };
    const bytes = new Uint8Array(await response.arrayBuffer());
    return { url, base64: bytes.length > MAX_FILE_BYTES ? null : bytesToBase64(bytes) };
  } catch {
    return { url, base64: null };
  }
}

export async function fetchAll(
  urls: string[],
  fetchOne: (url: string) => Promise<FetchedFile>,
): Promise<FetchedFile[]> {
  const files: FetchedFile[] = [];
  const waiting = [...new Set(urls)];
  const worker = async () => {
    for (let url = waiting.shift(); url !== undefined; url = waiting.shift()) {
      files.push(await fetchOne(url));
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_FETCHES }, worker));
  return files;
}

/**
 * Reads files as the page would, so a picture behind the person's sign-in still loads. The
 * cookies go to the page's own site only, and only the file comes back.
 */
export function fetchInPage(urls: string[]): Promise<FetchedFile[]> {
  return fetchAll(urls, (url) => fetchFile(url, { credentials: "same-origin" }));
}
