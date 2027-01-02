/** True for a page Chrome lets extensions read. */
export function canCapture(url: string | undefined): boolean {
  return /^(https?|file):/i.test(url ?? "");
}
