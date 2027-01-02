/**
 * Replaces letters and digits so nobody can read the text, but lines keep about the same
 * length. Spaces and punctuation stay, so text still wraps where it did.
 */
export function maskText(text: string): string {
  return text
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, "〇")
    .replace(/\p{Lu}/gu, "X")
    .replace(/(?![xX〇])[\p{L}\p{M}]/gu, "x")
    .replace(/\p{N}/gu, (digit) => (digit === "〇" ? digit : "0"));
}
