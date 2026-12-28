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
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { ProjectDueDate, ProjectDueDateButton } from "./project-due-date";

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

describe("ProjectDueDateButton", () => {
  function Saved({ openJobCount }: { openJobCount: number }) {
    const [dueAt, setDueAt] = useState<string | null>(past);
    return <ProjectDueDateButton project={{ dueAt, openJobCount }} onChange={setDueAt} />;
  }
  const show = (openJobCount: number) =>
    render(
      <IntlProvider locale="en" messages={{}} timeZone="UTC">
        <Saved openJobCount={openJobCount} />
      </IntlProvider>,
    );
  const pick = (day: string) => {
    fireEvent.click(screen.getByRole("button", { name: /^Project due date/ }));
    const field = screen.getByRole("textbox");
    fireEvent.input(field, { target: { value: day } });
    fireEvent.keyDown(field, { key: "Enter" });
  };

  it("warns about a past day just picked for a project without open jobs, until it is moved", () => {
    show(0);
    expect(screen.queryByRole("status")).toBeNull();
    pick("4/5/2020");
    expect(screen.getByRole("status").textContent).toBe(
      "The due date, Apr 5, 2020, has already passed.",
    );
    pick("4/5/2090");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("only turns the date red when jobs are open", () => {
    show(2);
    pick("4/5/2020");
    expect(screen.getByText("Overdue, Apr 5, 2020")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
