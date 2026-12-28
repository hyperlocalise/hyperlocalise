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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { Calendar } from "@/components/ui/calendar";
import type { UserPreferences } from "@/lib/user-preferences/user-preferences";

import { UserPreferencesProvider, useUserPreferences } from "./user-preferences-provider";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  updatePreferences: vi.fn(),
  toastError: vi.fn(),
}));
const client = vi.hoisted(() => ({ account: {} as Record<string, unknown> }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client, loading: false }),
}));
vi.mock("@/lib/app-i18n/use-app-locale", () => ({ useAppLocale: () => "en" }));
vi.mock("next-themes", () => ({ useTheme: () => ({ setTheme: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

const SAVED: UserPreferences = {
  theme: "light",
  locale: "en",
  timezone: "UTC",
  hourCycle: "h12",
  weekStart: "auto",
  editorDensity: "comfortable",
  editorOneLine: false,
  editorTextSize: 100,
  editorTipsSeen: [],
};
const accountWith = (preferences: UserPreferences) => ({ id: "user", preferences });

let update: ReturnType<typeof useUserPreferences>["update"];

function Probe() {
  const value = useUserPreferences();
  update = value.update;
  const { editorDensity, editorTipsSeen } = value.preferences;
  if (value.isError) {
    return <output>not loaded</output>;
  }
  return <output>{value.isLoading ? "" : `${editorDensity} ${editorTipsSeen.join()}`}</output>;
}

/** Answers each save only when the test says so. */
function holdSaves() {
  const answers: Array<(succeeds: boolean) => void> = [];
  mocks.updatePreferences.mockImplementation(
    (body: UserPreferences) =>
      new Promise((resolve, reject) => {
        answers.push((succeeds) =>
          succeeds ? resolve(accountWith(body)) : reject(new Error("refused")),
        );
      }),
  );
  return answers;
}

function renderProbe(children?: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" onError={() => undefined}>
        <UserPreferencesProvider>
          <Probe />
          {children}
        </UserPreferencesProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
}

async function renderProvider() {
  renderProbe();
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("comfortable "));
}

/** The calendar's first column, by its short name. */
const firstWeekday = () => screen.getAllByRole("columnheader")[0]?.textContent;

describe("UserPreferencesProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(client.account, {
      get: mocks.get.mockResolvedValue(accountWith(SAVED)),
      updatePreferences: mocks.updatePreferences,
    });
  });

  it("keeps both of two changes made at once", async () => {
    const answers = holdSaves();
    await renderProvider();

    // As the editor's "Try it" does: both come from the same render.
    act(() => {
      void update({ editorTipsSeen: ["density_prompt"] });
      void update({ editorDensity: "compact" });
    });
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe("compact density_prompt"),
    );
    // The second waits for the first.
    expect(mocks.updatePreferences).toHaveBeenCalledTimes(1);

    await act(async () => answers[0]!(true));
    await waitFor(() => expect(mocks.updatePreferences).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("status").textContent).toBe("compact density_prompt");
    await act(async () => answers[1]!(true));
    expect(mocks.updatePreferences).toHaveBeenLastCalledWith({
      ...SAVED,
      editorTipsSeen: ["density_prompt"],
      editorDensity: "compact",
    });
  });

  it("starts the weeks of every calendar on the chosen day, at once", async () => {
    renderProbe(<Calendar value={null} onValueChange={() => undefined} />);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("comfortable "));
    expect(firstWeekday()).toMatch(/^Su/);

    mocks.updatePreferences.mockImplementation(async (body: UserPreferences) => accountWith(body));
    await act(() => update({ weekStart: "monday" }));
    await waitFor(() => expect(firstWeekday()).toMatch(/^Mo/));
  });

  it("undoes only the change whose save failed", async () => {
    const answers = holdSaves();
    await renderProvider();
    act(() => {
      void update({ editorTipsSeen: ["density_prompt"] }).catch(() => undefined);
      void update({ editorDensity: "compact" });
    });
    await waitFor(() => expect(answers).toHaveLength(1));

    await act(async () => answers[0]!(false));
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[1]!(true));

    expect(mocks.toastError).toHaveBeenCalledOnce();
    expect(mocks.updatePreferences).toHaveBeenLastCalledWith({
      ...SAVED,
      editorDensity: "compact",
    });
    expect(screen.getByRole("status").textContent).toBe("compact ");
  });

  it("does not send changes that are still waiting with an earlier save", async () => {
    const answers = holdSaves();
    await renderProvider();
    act(() => {
      void update({ editorTipsSeen: ["density_prompt"] });
      void update({ editorDensity: "compact" });
      void update({ editorOneLine: true, theme: "dark" }).catch(() => undefined);
    });
    await waitFor(() => expect(answers).toHaveLength(1));
    await act(async () => answers[0]!(true));
    await waitFor(() => expect(answers).toHaveLength(2));

    const afterSecond = {
      ...SAVED,
      editorTipsSeen: ["density_prompt"],
      editorDensity: "compact",
    };
    expect(mocks.updatePreferences).toHaveBeenLastCalledWith(afterSecond);

    await act(async () => answers[1]!(true));
    await waitFor(() => expect(answers).toHaveLength(3));
    await act(async () => answers[2]!(false));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledOnce());
    expect(screen.getByRole("status").textContent).toBe("compact density_prompt");
  });

  it("does not bring back a failed change when the next save fails too", async () => {
    const answers = holdSaves();
    await renderProvider();
    act(() => {
      void update({ editorTipsSeen: ["density_prompt"] }).catch(() => undefined);
      void update({ editorDensity: "compact" }).catch(() => undefined);
    });
    await waitFor(() => expect(answers).toHaveLength(1));
    await act(async () => answers[0]!(false));
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[1]!(false));

    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("comfortable "));
    expect(mocks.toastError).toHaveBeenCalledTimes(2);
  });

  it("saves over the account's own preferences when they had not loaded", async () => {
    const answers = holdSaves();
    mocks.get.mockRejectedValueOnce(new Error("offline"));
    renderProbe();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("not loaded"));

    act(() => void update({ hourCycle: "h23" }));
    await waitFor(() => expect(answers).toHaveLength(1));
    expect(mocks.updatePreferences).toHaveBeenCalledWith({ ...SAVED, hourCycle: "h23" });
    await act(async () => answers[0]!(true));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("comfortable "));
  });

  it("saves nothing while the account's preferences cannot be loaded", async () => {
    mocks.get.mockRejectedValue(new Error("offline"));
    renderProbe();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("not loaded"));

    await act(async () => {
      await update({ hourCycle: "h23" }).catch(() => undefined);
    });
    expect(mocks.updatePreferences).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledOnce();
  });
});
