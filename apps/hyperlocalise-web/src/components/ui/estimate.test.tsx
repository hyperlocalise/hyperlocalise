// @vitest-environment happy-dom
/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { Estimate, roundEstimate } from "./estimate";

const show = (estimate: React.ReactNode, locale = "en") =>
  render(
    <IntlProvider locale={locale} messages={{}} onError={() => {}}>
      {estimate}
    </IntlProvider>,
  ).container.textContent;

afterEach(cleanup);

describe("roundEstimate", () => {
  it.each([
    [0, 0],
    [0.4, 0],
    [34, 34],
    [787, 790],
    [84_213, 84_000],
  ])("rounds %d to %d", (value, rounded) => {
    expect(roundEstimate(value)).toBe(rounded);
  });
});

describe("Estimate", () => {
  it("has a sign, and reads as about", () => {
    expect(show(<Estimate value={787} />)).toBe("~790");
    expect(screen.getByRole("img", { name: "about 790" })).toBeTruthy();
  });

  it("keeps every digit when asked, such as for money", () => {
    const format = { style: "currency", currency: "USD" } as const;
    expect(show(<Estimate value={1514.58} precision="exact" format={format} />)).toBe("~$1,514.58");
    expect(show(<Estimate value={14_800} precision="exact" />)).toBe("~14,800");
  });

  it("can be short", () => {
    expect(show(<Estimate value={84_213} format={{ notation: "compact" }} />)).toBe("~84K");
  });

  it("uses the sign of the reader's language", () => {
    expect(show(<Estimate value={8100} />, "ja")).toBe("約8,100");
    expect(show(<Estimate value={8100} />, "de")).toBe("≈8.100");
  });
});
