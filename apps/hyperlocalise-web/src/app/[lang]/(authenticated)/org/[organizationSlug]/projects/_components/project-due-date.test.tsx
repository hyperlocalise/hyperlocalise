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

import { ProjectDueDate } from "./project-due-date";

const past = "2020-03-01T12:59:59.000Z";

afterEach(cleanup);

describe("ProjectDueDate", () => {
  it.each([
    [2, "Overdue, Mar 1, 2020"],
    [0, "Mar 1, 2020"],
  ])("is late only while jobs are open after the date, %i open", (openJobCount, text) => {
    render(
      <IntlProvider locale="en" messages={{}} timeZone="UTC">
        <ProjectDueDate project={{ dueAt: past, openJobCount }} />
      </IntlProvider>,
    );
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
