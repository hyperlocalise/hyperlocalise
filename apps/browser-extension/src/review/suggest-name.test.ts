import { expect, test } from "vite-plus/test";

import { captureOf } from "../test/capture";

import { suggestName, withTime } from "./suggest-name";

const hints = { testId: "", id: "", label: "", heading: "" };

test("names a capture after the page and the part, never its address", () => {
  expect(suggestName(captureOf(""))).toBe("Account");
  const part = (nameHints: Partial<typeof hints>) =>
    suggestName(captureOf("", {}, { nameHints: { ...hints, ...nameHints } }));
  expect(part({ testId: "payButton", heading: "Pay" })).toBe("Account – pay Button");
  expect(part({ heading: "Your cards", id: "x1" })).toBe("Account – Your cards");
  expect(
    suggestName(captureOf("", {}, { info: { title: "", locale: "", direction: "ltr" } })),
  ).toBe("Page");
});

test("adds the time to a capture that is kept beside earlier ones", () => {
  expect(withTime("Account", "2026-12-24T10:20:30.000Z")).toBe("Account (2026-12-24 10:20:30)");
});
