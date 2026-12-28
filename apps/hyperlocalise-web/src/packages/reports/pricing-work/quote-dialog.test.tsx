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
// @vitest-environment happy-dom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createIntl, IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { CostEstimateReport } from "./cost-estimate";
import { reportsCostEstimate } from "./pricing-work.fixture";
import { QuoteDialog } from "./quote-dialog";
import { quoteDocument } from "./quote-document";

const [priced] = reportsCostEstimate.rows;
const exact: CostEstimateReport = {
  ...reportsCostEstimate,
  unit: "words",
  rows: [priced!],
  totals: { ...reportsCostEstimate.totals, unpricedUnits: 0, incomplete: false },
};
const withTotals = (totals: Partial<CostEstimateReport["totals"]>): CostEstimateReport => ({
  ...exact,
  totals: { ...exact.totals, incomplete: true, ...totals },
});

function renderDialog(estimate: CostEstimateReport) {
  const onDownload = vi.fn(() => new Promise<never>(() => {}));
  render(
    <IntlProvider locale="en" messages={{}}>
      <QuoteDialog
        sender={{ name: "Acme", flagUrl: () => null }}
        estimate={estimate}
        today="2026-10-21"
        onDownload={onDownload}
        onClose={vi.fn()}
      />
    </IntlProvider>,
  );
  return onDownload;
}

describe("QuoteDialog", () => {
  it.each([
    {
      name: "unpriced units",
      estimate: withTotals({ unpricedUnits: 8_270 }),
      caveats: ["8,270 units have no rate and are not in the total."],
    },
    {
      name: "missing analysis",
      estimate: withTotals({ unavailableUnits: 12, uncounted: 1 }),
      caveats: [
        "12 units couldn't be matched against translation memory and are priced as new work.",
        "1 string couldn't be counted and is not in the total.",
      ],
    },
    {
      name: "unestimated time",
      estimate: {
        ...withTotals({}),
        rows: [{ ...priced!, basis: "hour" as const, costUsd: null, unestimated: true }],
      },
      caveats: ["Some hourly work has no time estimate and is not in the total."],
    },
    {
      name: "fixed fees of whole tasks",
      estimate: { ...exact, fixedFeesLeftOut: 2 },
      caveats: ["2 fixed fees are not in the total, because the estimate is for one language."],
    },
    {
      name: "an incomplete total without a reason",
      estimate: withTotals({}),
      caveats: ["Some work has no rate, time estimate or match band, so this total is not exact."],
    },
  ])("warns about $name as the printed quote does, and still exports", async (each) => {
    const onDownload = renderDialog(each.estimate);
    const warning = screen
      .getByText("This quote is not exact")
      .closest<HTMLElement>("[data-slot=alert]")!;
    expect(
      within(warning)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(each.caveats);

    const html = quoteDocument(
      createIntl({ locale: "en", messages: {} }),
      each.estimate,
      {
        client: "",
        reference: "",
        validDays: 30,
        issued: "2026-10-21",
      },
      { name: "Acme <b>", flagUrl: () => "/flags/fr.png" },
    );
    const printed = new DOMParser().parseFromString(html, "text/html");
    expect(printed.querySelector("header strong")?.textContent).toBe("Acme <b>");
    expect(printed.querySelector("td img")?.getAttribute("src")).toBe("/flags/fr.png");
    expect(Array.from(printed.querySelectorAll(".note"), (note) => note.textContent)).toEqual(
      each.caveats,
    );

    expect(screen.getByRole("button", { name: "Print or save as PDF" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Download Excel" }));
    expect(onDownload).toHaveBeenCalledTimes(1);
  });

  it("does not warn when all of the work has an exact price", () => {
    renderDialog(exact);
    expect(screen.queryByText("This quote is not exact")).not.toBeInTheDocument();
  });
});
