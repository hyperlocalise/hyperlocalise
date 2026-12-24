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
import { render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { FailureNotice } from "./failure-notice";

function renderNotice(title: string, reason?: string) {
  render(
    <IntlProvider locale="en">
      <FailureNotice title={title} reason={reason} />
    </IntlProvider>,
  );
  return screen.getByRole("alert").textContent;
}

describe("FailureNotice", () => {
  it("shows the title without its full stop, and the reason as written", () => {
    expect(renderNotice("Couldn't disconnect Customer.io.", "The server is busy.")).toBe(
      "Couldn't disconnect Customer.ioThe server is busy.",
    );
  });

  it("keeps the full stop of a title with two sentences", () => {
    expect(renderNotice("Couldn't save. Try again.")).toBe("Couldn't save. Try again.");
  });

  it.each(["Couldn't save the glossary.", "save_failed", " "])(
    "leaves out a reason that says nothing new: %s",
    (reason) => {
      expect(renderNotice("Couldn't save the glossary", reason)).toBe("Couldn't save the glossary");
    },
  );
});
