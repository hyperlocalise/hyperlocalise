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
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { JobTemplatesPageContent } from "./job-templates-page-content";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  get: vi.fn(),
  patch: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
  members: vi.fn(),
  teams: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      member: { list: mocks.members },
      team: { list: mocks.teams },
      jobTemplate: {
        list: mocks.list,
        create: mocks.create,
        get: mocks.get,
        update: mocks.patch,
        archive: mocks.archive,
        restore: mocks.restore,
      },
    },
    loading: false,
  }),
}));

const mtpe = {
  id: "8c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
  name: "MTPE (post-edit, proofread)",
  description: "Our default",
  revision: 3,
  head: "ai_translate",
  steps: [
    { id: "pe", step: "post_edit", assignment: { mode: "at_apply" }, differentReviewer: "none" },
    {
      id: "pr",
      step: "proofread",
      title: "Final check",
      assignment: { mode: "at_apply" },
      differentReviewer: "all_earlier",
    },
  ],
  archivedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

function renderPage(canManage: boolean) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <JobTemplatesPageContent organizationSlug="acme" canManage={canManage} />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("JobTemplatesPageContent", () => {
  beforeEach(() => {
    mocks.list.mockResolvedValue({ jobTemplates: [mtpe] });
    mocks.members.mockResolvedValue({
      members: [
        {
          workosUserId: "user_mina",
          displayName: "Mina Chen",
          email: "mina@example.com",
          status: "active",
        },
      ],
    });
    mocks.teams.mockResolvedValue({ teams: [] });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("lists templates with their steps, and is read-only for members", async () => {
    const user = userEvent.setup();
    renderPage(false);

    expect(await screen.findByText("MTPE (post-edit, proofread)")).toBeInTheDocument();
    const steps = screen.getByRole("list", { name: "Steps" });
    expect(steps).toHaveTextContent("Starts with AI translation");
    expect(steps).toHaveTextContent("Post-edit");
    expect(steps).toHaveTextContent("Final check");
    expect(screen.getByText("Revision 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New template" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archive" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "View" }));
    const dialog = await screen.findByRole("dialog", { name: "Job template" });
    expect(within(dialog).getByLabelText("Name")).toBeDisabled();
    expect(within(dialog).queryByRole("button", { name: "Save template" })).not.toBeInTheDocument();
  });

  it("makes a template from the TEP starting point", async () => {
    mocks.create.mockResolvedValue({ jobTemplate: { ...mtpe, id: "new" } });
    const user = userEvent.setup();
    renderPage(true);

    await user.click(await screen.findByRole("button", { name: "New template" }));
    const dialog = await screen.findByRole("dialog", { name: "New job template" });
    expect(within(dialog).getByLabelText("Name")).toHaveValue("MTPE (post-edit, proofread)");
    await user.click(within(dialog).getByRole("combobox", { name: "Start from" }));
    await user.click(await screen.findByRole("option", { name: /^TEP/ }));
    expect(within(dialog).getByLabelText("Name")).toHaveValue("TEP (edit, proofread)");
    expect(
      within(dialog).getByRole("checkbox", { name: "Start with AI translation" }),
    ).not.toBeChecked();
    mocks.list.mockResolvedValue({ jobTemplates: [mtpe, { ...mtpe, id: "new", name: "TEP" }] });
    await user.click(within(dialog).getByRole("button", { name: "Save template" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0]?.[0]).toBe("acme");
    expect(mocks.create.mock.calls[0]?.[1]).toEqual({
      name: "TEP (edit, proofread)",
      description: "",
      head: "none",
      steps: [
        {
          id: "pe",
          step: "post_edit",
          assignment: { mode: "at_apply" },
          differentReviewer: "none",
        },
        {
          id: "pr",
          step: "proofread",
          assignment: { mode: "at_apply" },
          differentReviewer: "all_earlier",
        },
      ],
    });
    expect(await screen.findByText("Added")).toBeInTheDocument();
  });

  it("makes a template from the two-step review starting point", async () => {
    mocks.create.mockResolvedValue({ jobTemplate: { ...mtpe, id: "new" } });
    const user = userEvent.setup();
    renderPage(true);

    await user.click(await screen.findByRole("button", { name: "New template" }));
    const dialog = await screen.findByRole("dialog", { name: "New job template" });
    await user.click(within(dialog).getByRole("combobox", { name: "Start from" }));
    await user.click(await screen.findByRole("option", { name: /^Two-step review/ }));
    expect(
      within(dialog).getByRole("checkbox", { name: "Start with AI translation" }),
    ).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Save template" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0]?.[1]).toMatchObject({
      name: "Two-step review",
      head: "ai_translate",
      steps: [
        { step: "proofread", title: "First review", differentReviewer: "none" },
        { step: "proofread", title: "Second review", differentReviewer: "all_earlier" },
      ],
    });
  });

  it("says under the name that another template has it", async () => {
    mocks.create.mockRejectedValue(
      new GoSvcClientError({
        code: "job_template_name_taken",
        message: "The name is taken.",
        status: 409,
      }),
    );
    const user = userEvent.setup();
    renderPage(true);

    await user.click(await screen.findByRole("button", { name: "New template" }));
    const dialog = await screen.findByRole("dialog", { name: "New job template" });
    await user.click(within(dialog).getByRole("button", { name: "Save template" }));
    const error = await within(dialog).findByText("Another job template already has this name.");
    await user.type(within(dialog).getByLabelText("Name"), " 2");
    expect(error).not.toBeInTheDocument();
  });

  it("says in the dialog that saving failed, and keeps what was filled in", async () => {
    mocks.create.mockRejectedValue(new Error("offline"));
    const user = userEvent.setup();
    renderPage(true);

    await user.click(await screen.findByRole("button", { name: "New template" }));
    const dialog = await screen.findByRole("dialog", { name: "New job template" });
    await user.clear(within(dialog).getByLabelText("Name"));
    await user.type(within(dialog).getByLabelText("Name"), "House steps");
    await user.click(within(dialog).getByRole("button", { name: "Save template" }));
    expect(await within(dialog).findByText("Couldn't save the job template")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Name")).toHaveValue("House steps");
  });

  it("reorders steps and reloads the template after a revision conflict", async () => {
    mocks.patch.mockRejectedValue(
      new GoSvcClientError({
        code: "job_template_revision_conflict",
        message: "The job template changed.",
        status: 409,
        details: { revision: 4 },
      }),
    );
    mocks.get.mockResolvedValue({ jobTemplate: { ...mtpe, name: "MTPE v4", revision: 4 } });
    const user = userEvent.setup();
    renderPage(true);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit job template" });
    await user.click(within(dialog).getByRole("button", { name: "Move Final check up" }));
    await user.click(within(dialog).getByRole("button", { name: "Save template" }));

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(mocks.patch.mock.calls[0]?.slice(0, 2)).toEqual(["acme", mtpe.id]);
    const body = mocks.patch.mock.calls[0]?.[2];
    expect(body.expectedRevision).toBe(3);
    expect(body.steps.map((step: { id: string }) => step.id)).toEqual(["pr", "pe"]);
    expect(body.steps[0].differentReviewer).toBe("none");

    expect(
      await within(dialog).findByText(/^Someone else saved this template/),
    ).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByLabelText("Name")).toHaveValue("MTPE v4"));
  });

  it("archives a template", async () => {
    mocks.archive.mockResolvedValue({
      jobTemplate: { ...mtpe, archivedAt: "2026-12-07T00:00:00.000Z" },
    });
    const user = userEvent.setup();
    renderPage(true);

    const archive = await screen.findByRole("button", { name: "Archive" });
    mocks.list.mockResolvedValue({ jobTemplates: [] });
    await user.click(archive);
    await waitFor(() => expect(mocks.archive).toHaveBeenCalledWith("acme", mtpe.id));
    await waitFor(() => expect(mocks.archive).toHaveBeenCalledTimes(1));
    // It stays where it was, although the list no longer has it, until people undo it or leave.
    const row = (await screen.findByText(mtpe.name)).closest("li")!;
    expect(within(row).getByText("Archived")).toBeInTheDocument();
    mocks.restore.mockResolvedValue({ jobTemplate: mtpe });
    mocks.list.mockResolvedValue({ jobTemplates: [mtpe] });
    await user.click(await within(row).findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(mocks.restore).toHaveBeenCalledWith("acme", mtpe.id));
    expect(await within(row).findByText("Restored")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Archive" })).toBeInTheDocument();
  });
});
