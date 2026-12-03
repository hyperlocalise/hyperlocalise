import { createHash } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { sha256 } from "./sha256";

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("sha256", () => {
  it.each([0, 1, 55, 56, 63, 64, 65, 200])("matches node:crypto for %i bytes", (length) => {
    const input = Uint8Array.from({ length }, (_, index) => (index * 31 + 7) % 256);
    const expected = createHash("sha256").update(input).digest("hex");
    expect(hex(sha256(input))).toBe(expected);
  });
});
