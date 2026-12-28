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

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { QaExportMenu } from "./qa-export-menu";

describe("QaExportMenu", () => {
  it("exports CSV or XLSX when a menu option is chosen", async () => {
    const user = userEvent.setup();
    const onExport = vi.fn();

    render(
      <IntlProvider locale="en" messages={{}}>
        <QaExportMenu label="Export QA issues" exportingLabel="Exporting…" onExport={onExport} />
      </IntlProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Export QA issues" }));
    await user.click(await screen.findByRole("menuitem", { name: "CSV" }));
    expect(onExport).toHaveBeenCalledWith("csv");

    await user.click(screen.getByRole("button", { name: "Export QA issues" }));
    await user.click(await screen.findByRole("menuitem", { name: "XLSX" }));
    expect(onExport).toHaveBeenCalledWith("xlsx");
  });

  it("names the export, counts it and blocks another one", async () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <QaExportMenu
          label="Export scorecard"
          exportingLabel="Exporting QA issues"
          isExporting
          progress={{ completed: 300, total: 1200 }}
          onExport={vi.fn()}
        />
      </IntlProvider>,
    );

    expect(screen.getByText("Exporting QA issues")).toBeInTheDocument();
    expect(await screen.findByText("300 of 1,200")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Export scorecard/ })).toHaveAttribute(
      "aria-busy",
      "true",
    );
  });
});
