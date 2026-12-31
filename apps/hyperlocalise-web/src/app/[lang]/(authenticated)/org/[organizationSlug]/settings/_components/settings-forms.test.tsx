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

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
}));

vi.mock("@/components/user-preferences/user-preferences-provider", () => ({
  useUserPreferences: () => ({
    isLoading: false,
    isSaving: false,
    preferences: {
      theme: "system",
      locale: "en-US",
      timezone: "Australia/Sydney",
      hourCycle: "h12",
      weekStart: "auto",
      editorDensity: "comfortable",
      editorOneLine: false,
      editorTextSize: 100,
    },
    update: mocks.update,
  }),
}));

vi.mock("@/components/locale-toggle/locale-dialog", () => ({
  LocaleDialog: ({ open }: { open: boolean }) => (open ? <div role="dialog" /> : null),
}));

import { NotificationPreferencesForm } from "@/packages/workspace/setting-preferences/notification-preferences-form";
import { PreferencesForm } from "./preferences-form";

describe("Settings forms", () => {
  it("shows preference sections and opens the language picker", async () => {
    render(
      <IntlProvider locale="en-US" messages={{}}>
        <PreferencesForm />
      </IntlProvider>,
    );

    expect(screen.getByRole("heading", { name: "Appearance" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Language and time" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Theme" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Language/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch", { name: /one line per string/i }));
    expect(mocks.update).toHaveBeenCalledWith({ editorOneLine: true });
  });

  it("saves the text size of the editor", async () => {
    render(
      <IntlProvider locale="en-US" messages={{}}>
        <PreferencesForm />
      </IntlProvider>,
    );

    const textSize = screen.getByRole("combobox", { name: "Text size in the editor" });
    expect(textSize).toHaveTextContent("100%");
    await userEvent.click(textSize);
    await userEvent.click(await screen.findByRole("option", { name: "150%" }));
    expect(mocks.update).toHaveBeenLastCalledWith({ editorTextSize: 150 });
  });

  it("saves the first day of the week, with the language's own day on Automatic", async () => {
    render(
      <IntlProvider locale="en-US" messages={{}}>
        <PreferencesForm />
      </IntlProvider>,
    );

    const weekStart = screen.getByRole("combobox", { name: "First day of the week" });
    expect(weekStart).toHaveTextContent("Automatic (Sunday)");
    await userEvent.click(weekStart);
    await userEvent.click(await screen.findByRole("option", { name: "Saturday" }));
    expect(mocks.update).toHaveBeenLastCalledWith({ weekStart: "saturday" });
  });

  it("keeps notification controls connected to their callbacks", async () => {
    const onChange = vi.fn();
    render(
      <IntlProvider locale="en-US" messages={{}}>
        <NotificationPreferencesForm
          values={{
            emailEnabled: false,
            emailFormat: "digest",
            inboxOff: ["qa"],
            emailOff: [],
            slackOff: [],
          }}
          onChange={onChange}
          dailyEmailHour={9}
          onProjectLevelChange={vi.fn()}
        />
      </IntlProvider>,
    );

    expect(screen.getByRole("combobox", { name: "When emails are sent" })).toBeDisabled();
    await userEvent.click(screen.getByRole("switch", { name: "Email" }));
    expect(onChange).toHaveBeenLastCalledWith({ emailEnabled: true });
    await userEvent.click(screen.getByRole("checkbox", { name: "QA: Inbox" }));
    expect(onChange).toHaveBeenLastCalledWith({ inboxOff: [] });
  });
});
