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
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { JobDueDateInput } from "./job-due-date-input";
import { nativeJobDueDateFieldMessages as messages } from "./native-job-due-date-field.messages";

const label = messages.dueDateAriaLabel.defaultMessage;

afterEach(cleanup);

describe("JobDueDateInput", () => {
  it.each([
    ["Pacific/Kiritimati", "2031-01-05T09:59:59.000Z", "2031-01-07T09:59:59.000Z"],
    ["Pacific/Pago_Pago", "2031-01-06T10:59:59.000Z", "2031-01-08T10:59:59.000Z"],
  ])("shows and saves days in the person's time zone, %s", (timeZone, dueAt, saved) => {
    const onSave = vi.fn();
    render(
      <IntlProvider locale="en" messages={{}} timeZone={timeZone}>
        <JobDueDateInput dueAt={dueAt} onSave={onSave} />
      </IntlProvider>,
    );
    const button = screen.getByRole("button", { name: new RegExp(`^${label} `) });
    expect(button.textContent).toBe("Jan 5, 2031");
    fireEvent.click(button);

    const input = screen.getByRole<HTMLInputElement>("textbox", { name: label });
    expect(input.value).toBe("01/05/2031");
    fireEvent.input(input, { target: { value: "1/7/2031" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSave).toHaveBeenCalledWith(saved);
  });
});
