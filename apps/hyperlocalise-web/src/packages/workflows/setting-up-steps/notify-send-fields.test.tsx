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
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { createIntl, IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { visualNotifySendSchema } from "@/lib/visual-workflows/schema/definition-schema";
import type { VisualNotifySend } from "@/lib/visual-workflows/schema/types";

import {
  defaultDailyHourUtc,
  describeNotifySend,
  localHourToUtc,
  NOTIFY_GATHER_MAX_MINUTES,
  NOTIFY_GATHER_MIN_MINUTES,
  NotifySendFields,
  NotifySlackSendFields,
} from "./notify-send-fields";

function renderSend(initial?: VisualNotifySend, timeZone = "UTC") {
  const onChange = vi.fn();
  function Harness() {
    const [send, setSend] = useState(initial);
    return (
      <NotifySendFields
        idPrefix="vw-test"
        send={send}
        onChange={(next) => {
          setSend(next);
          onChange(next);
        }}
      />
    );
  }
  render(
    <IntlProvider locale="en" messages={{}} timeZone={timeZone}>
      <Harness />
    </IntlProvider>,
  );
  return { onChange, user: userEvent.setup() };
}

describe("NotifySendFields", () => {
  it("starts on each run and gathers runs five minutes apart when asked", async () => {
    const { onChange, user } = renderSend();
    expect(screen.getByRole("combobox", { name: "Send" })).toHaveTextContent(
      "Each time this step runs",
    );
    expect(screen.queryByLabelText("Wait this many minutes for more")).toBeNull();

    await user.click(screen.getByRole("combobox", { name: "Send" }));
    await user.click(
      await screen.findByRole("option", { name: "One message for runs close together" }),
    );

    expect(onChange).toHaveBeenLastCalledWith({ mode: "gather", minutes: 5 });
    expect(screen.getByLabelText("Wait this many minutes for more")).toHaveValue(5);
  });

  it("keeps the minutes inside what a workflow can store", () => {
    const { onChange } = renderSend({ mode: "gather", minutes: 5 });
    const minutes = screen.getByLabelText("Wait this many minutes for more");

    fireEvent.change(minutes, { target: { value: "500" } });
    expect(onChange).toHaveBeenLastCalledWith({
      mode: "gather",
      minutes: NOTIFY_GATHER_MAX_MINUTES,
    });
    fireEvent.change(minutes, { target: { value: "0" } });
    expect(onChange).toHaveBeenLastCalledWith({
      mode: "gather",
      minutes: NOTIFY_GATHER_MIN_MINUTES,
    });

    for (const value of [NOTIFY_GATHER_MIN_MINUTES, NOTIFY_GATHER_MAX_MINUTES]) {
      expect(visualNotifySendSchema.safeParse({ mode: "gather", minutes: value }).success).toBe(
        true,
      );
    }
    expect(
      visualNotifySendSchema.safeParse({ mode: "gather", minutes: NOTIFY_GATHER_MAX_MINUTES + 1 })
        .success,
    ).toBe(false);
  });

  it("stores each run as no setting", async () => {
    const { onChange, user } = renderSend({ mode: "hourly" });

    await user.click(screen.getByRole("combobox", { name: "Send" }));
    await user.click(await screen.findByRole("option", { name: "Each time this step runs" }));

    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it("shows a daily summary's hour as a time of day and stores the hour picked", async () => {
    const { onChange, user } = renderSend({ mode: "daily", hourUtc: 14 });
    const time = screen.getByRole("combobox", { name: "Time of day" });
    expect(time).toHaveTextContent("2:00 PM");
    expect(screen.getByText(/Shown in your time zone \(UTC\)/)).toBeInTheDocument();

    await user.click(time);
    await user.click(await screen.findByRole("option", { name: "8:00 AM" }));

    expect(onChange).toHaveBeenLastCalledWith({ mode: "daily", hourUtc: 8 });
  });

  it("starts a daily summary at 9 AM and lists the hours in the chosen time zone", async () => {
    const { onChange, user } = renderSend(undefined, "Pacific/Pago_Pago");
    await user.click(screen.getByRole("combobox", { name: "Send" }));
    await user.click(await screen.findByRole("option", { name: "A summary every day at" }));
    // Eleven hours behind UTC all year.
    expect(onChange).toHaveBeenLastCalledWith({ mode: "daily", hourUtc: 20 });

    await user.click(screen.getByRole("combobox", { name: "Time of day" }));
    await screen.findByRole("option", { name: "12:00 AM" });
    const hours = screen.getAllByRole("option").map((option) => option.textContent);
    expect(hours[0]).toMatch(/^12:00\sAM$/);
    expect(hours.at(-1)).toMatch(/^11:00\sPM$/);
  });

  it("starts a daily summary at 9 AM also on the days the clocks change", () => {
    const newYork = (now: string) => defaultDailyHourUtc("America/New_York", new Date(now));
    // Before and after the change to summer time, then the change back.
    expect(newYork("2026-03-08T05:30:00Z")).toBe(13);
    expect(newYork("2026-03-08T18:00:00Z")).toBe(13);
    expect(newYork("2026-11-01T04:30:00Z")).toBe(14);
    expect(newYork("2026-11-01T18:00:00Z")).toBe(14);
  });

  it("turns a local hour into the UTC hour it is", () => {
    // `getTimezoneOffset` is minutes behind UTC: 300 in New York in winter, -120 in Paris in summer.
    expect(localHourToUtc(9, 300)).toBe(14);
    expect(localHourToUtc(9, -120)).toBe(7);
    expect(localHourToUtc(1, -120)).toBe(23);
    expect(localHourToUtc(22, 300)).toBe(3);
    expect(localHourToUtc(9, 0)).toBe(9);
  });
});

describe("NotifySlackSendFields", () => {
  it("stores the thread reply as true, and as nothing when unchecked", async () => {
    const onChangeReplyInThread = vi.fn();
    const user = userEvent.setup();
    const view = render(
      <IntlProvider locale="en" messages={{}}>
        <NotifySlackSendFields
          send={undefined}
          replyInThread={undefined}
          onChangeSend={vi.fn()}
          onChangeReplyInThread={onChangeReplyInThread}
        />
      </IntlProvider>,
    );
    const name = "Reply in the thread of this run's first message";

    await user.click(screen.getByRole("checkbox", { name }));
    expect(onChangeReplyInThread).toHaveBeenLastCalledWith(true);

    view.rerender(
      <IntlProvider locale="en" messages={{}}>
        <NotifySlackSendFields
          send={undefined}
          replyInThread
          onChangeSend={vi.fn()}
          onChangeReplyInThread={onChangeReplyInThread}
        />
      </IntlProvider>,
    );
    await user.click(screen.getByRole("checkbox", { name }));
    expect(onChangeReplyInThread).toHaveBeenLastCalledWith(undefined);
  });
});

describe("describeNotifySend", () => {
  const intl = createIntl({ locale: "en", messages: {} });

  it("says how a step gathers its messages, and nothing when it sends each time", () => {
    expect(describeNotifySend(intl, undefined)).toBeUndefined();
    expect(describeNotifySend(intl, { mode: "each" })).toBeUndefined();
    expect(describeNotifySend(intl, { mode: "gather", minutes: 5 })).toBe("One message per 5 min");
    expect(describeNotifySend(intl, { mode: "hourly" })).toBe("Hourly summary");
    expect(describeNotifySend(intl, { mode: "daily", hourUtc: 9 })).toBe("Daily summary");
  });
});
