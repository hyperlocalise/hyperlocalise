import { expect, test } from "vite-plus/test";

import { maskText } from "./mask";

test("hides letters and digits of any script, and keeps the shape of the line", () => {
  expect(maskText("Jane Example (jane@example.test)")).toBe("Xxxx Xxxxxxx (xxxx@xxxxxxx.xxxx)");
  expect(maskText("€4,310.55 ٣")).toBe("€0,000.00 0");
  expect(maskText("山田さん 김")).toBe("〇〇〇〇 〇");
  expect(maskText("Žofie ẞ")).toBe("Xxxxx X");
});
