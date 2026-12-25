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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import type { SavedViewRecord } from "@/lib/go-svc/go-svc-saved-view-api";
import type { SavedViewFormat } from "@/packages/workspace/saving-views/saved-view";
import { saveViewDraft } from "@/packages/workspace/saving-views/saved-views-store";

import { useWorkspaceSavedViews } from "./use-workspace-saved-views";

const savedView = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { savedView } }),
}));
const session = vi.hoisted(() => ({ isVendor: false }));
vi.mock("@/components/app-shell/store/app-shell-session-context", () => ({
  useOptionalAppShellSession: () => session,
}));

type State = { status?: string };
const format: SavedViewFormat<State> = {
  write: (state) => state,
  read: ({ status }) => ({ status: status as string | undefined }),
  isWorthSaving: ({ status }) => Boolean(status),
};
const state: State = { status: "done" };
const urgent: SavedViewRecord = {
  id: "1",
  list: "jobs",
  projectId: null,
  name: "Urgent",
  description: "Due today",
  icon: { type: "icon", name: "fire", color: "rose" },
  state: { status: "urgent" },
  createdAt: "2026-12-24T00:00:00Z",
  updatedAt: "2026-12-24T00:00:00Z",
};

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>
      <IntlProvider locale="en">{children}</IntlProvider>
    </QueryClientProvider>
  );
  const { result } = renderHook(
    () =>
      useWorkspaceSavedViews({
        organizationSlug: "acme",
        list: "jobs",
        format,
        state,
        onOpen: vi.fn(),
      }),
    { wrapper },
  );
  return { result, names: () => result.current.items.map((view) => view.name) };
}

beforeEach(() => {
  vi.clearAllMocks();
  savedView.list.mockResolvedValue([urgent]);
});

it("offers Save view only once the saved views are here", async () => {
  const { result, names } = setup();
  expect(result.current.hasUnsavedState).toBe(false);
  await waitFor(() => expect(names()).toEqual(["Urgent"]));
  expect(result.current.hasUnsavedState).toBe(true);
});

it("shows the old name again when a rename fails", async () => {
  const answer = Promise.withResolvers<SavedViewRecord>();
  savedView.update.mockReturnValue(answer.promise);
  const { result, names } = setup();
  await waitFor(() => expect(names()).toEqual(["Urgent"]));

  act(() => result.current.rename("1", "Later"));
  await waitFor(() => expect(names()).toEqual(["Later"]));

  // The connection is gone, so the views can't be read again either.
  savedView.list.mockRejectedValue(new Error("offline"));
  act(() => answer.reject(new Error("offline")));
  await waitFor(() => expect(names()).toEqual(["Urgent"]));
  render(<IntlProvider locale="en">{result.current.failure}</IntlProvider>);
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save the view");
});

it("keeps the form open when a new view isn't saved", async () => {
  savedView.create.mockRejectedValue(new Error("offline"));
  const { result, names } = setup();
  await waitFor(() => expect(names()).toEqual(["Urgent"]));
  act(() => {
    result.current.startView();
    result.current.setDetails({ name: "Done" });
  });
  await act(() => saveViewDraft(result.current));
  expect(result.current.draft?.details.name).toBe("Done");
  render(<IntlProvider locale="en">{result.current.failure}</IntlProvider>);
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save the view");
});

it("says why a new view wasn't saved, until the form is closed", async () => {
  savedView.create.mockRejectedValue(
    new GoSvcClientError({ code: "saved_view_limit_reached", message: "Limit", status: 409 }),
  );
  const { result, names } = setup();
  await waitFor(() => expect(names()).toEqual(["Urgent"]));
  act(() => {
    result.current.startView();
    result.current.setDetails({ name: "Done" });
  });
  await act(() => saveViewDraft(result.current));
  const { container } = render(<IntlProvider locale="en">{result.current.failure}</IntlProvider>);
  expect(container).toHaveTextContent("This list holds 50 saved views.");

  act(() => result.current.cancelDraft());
  await waitFor(() => expect(result.current.failure).toBeNull());
});

it("brings a deleted view back with Undo", async () => {
  savedView.delete.mockResolvedValue(undefined);
  savedView.create.mockResolvedValue({ ...urgent, id: "2" });
  const { result, names } = setup();
  await waitFor(() => expect(names()).toEqual(["Urgent"]));

  act(() => result.current.remove("1"));
  await waitFor(() => expect(result.current.result).not.toBeNull());
  expect(names()).toEqual([]);

  render(<IntlProvider locale="en">{result.current.result}</IntlProvider>);
  expect(screen.getByText("Deleted “Urgent”")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(names()).toEqual(["Urgent"]));
  expect(savedView.create).toHaveBeenCalledWith("acme", {
    list: "jobs",
    projectId: undefined,
    name: "Urgent",
    description: "Due today",
    icon: urgent.icon,
    state: { status: "urgent" },
  });
});

it("says that a view was updated, not that it was renamed", async () => {
  savedView.update.mockResolvedValue(urgent);
  const { result, names } = setup();
  await waitFor(() => expect(names()).toEqual(["Urgent"]));
  act(() => result.current.rename("1", "Urgent"));
  await waitFor(() => expect(savedView.update).toHaveBeenCalledTimes(1));
  expect(result.current.result).toBeNull();

  act(() => result.current.update("1"));
  await waitFor(() => expect(result.current.result).not.toBeNull());
  render(<IntlProvider locale="en">{result.current.result}</IntlProvider>);
  expect(screen.getByText("Updated")).toBeInTheDocument();
});

it("asks for no views and offers none to someone in a vendor team", () => {
  session.isVendor = true;
  try {
    const { result } = setup();
    expect(savedView.list).not.toHaveBeenCalled();
    expect(result.current.canStartView).toBe(false);
    expect(result.current.canRetry).toBe(false);
  } finally {
    session.isVendor = false;
  }
});
