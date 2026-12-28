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

import { render, screen, waitFor } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorKeyTaskDialog } from "./content-editor-key-task-dialog";

const FRENCH = "French (France) fr-FR";
const GERMAN = "German (Germany) de-DE";

const createJob = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: {
            ":projectId": { jobs: { $post: createJob } },
          },
        },
      },
    },
  },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: null }),
}));

function renderDialog(onSaved = vi.fn(), onAiTranslationStarted = vi.fn()) {
  render(
    <ContentEditorTestProviders>
      <ContentEditorKeyTaskDialog
        open
        onOpenChange={vi.fn()}
        organizationSlug="acme"
        projectId="project-1"
        sourceLocale="en"
        targetLocales={["fr-FR", "de-DE"]}
        defaultLocale="de-DE"
        stringIds={["ticked-1", "ticked-2"]}
        onSaved={onSaved}
        onAiTranslationStarted={onAiTranslationStarted}
        onOpenTask={vi.fn()}
      />
    </ContentEditorTestProviders>,
  );
  return onSaved;
}

/** Opens a property such as "Target languages", ticks or unticks these rows, and closes its list. */
async function toggle(user: UserEvent, property: string, names: string[]) {
  await user.click(screen.getByRole("button", { name: new RegExp(`^${property}:`) }));
  for (const name of names) await user.click(await screen.findByRole("option", { name }));
  await user.keyboard("{Escape}");
}

const chooseAiTranslation = (user: UserEvent) =>
  user.click(screen.getByRole("radio", { name: "AI translation" }));

describe("ContentEditorKeyTaskDialog", () => {
  beforeEach(() => {
    createJob.mockReset();
  });

  it("puts the ticked strings into a new task in the chosen languages", async () => {
    const user = userEvent.setup();
    createJob.mockResolvedValue({
      status: 201,
      json: async () => ({ job: { id: "job-1", keyCount: 2 } }),
    });
    renderDialog();

    expect(screen.getByText(/The 2 ticked strings go into a job/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Title"), "Release 7");
    await toggle(user, "Target languages", [GERMAN]);
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(createJob).toHaveBeenCalledTimes(1));
    expect(createJob.mock.calls[0][0].json.keysInput).toEqual({
      sourceLocale: "en",
      targetLocales: ["fr-FR"],
      stringIds: ["ticked-1", "ticked-2"],
    });
  });

  it("needs a title and a language before creating a task", async () => {
    const user = userEvent.setup();
    renderDialog();

    const create = screen.getByRole("button", { name: "Create job" });
    await user.click(create);
    expect(screen.getByText("Enter a title.")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveFocus();
    await user.type(screen.getByLabelText("Title"), "Release 7");
    expect(screen.queryByText("Enter a title.")).toBeNull();
    await toggle(user, "Target languages", [FRENCH, GERMAN]);
    await user.click(create);
    expect(screen.getByText("Choose at least one target language.")).toBeInTheDocument();
    expect(createJob).not.toHaveBeenCalled();
  });

  it("warns about a due date that has passed, and still creates the task", async () => {
    const user = userEvent.setup();
    createJob.mockResolvedValue({
      status: 201,
      json: async () => ({ job: { id: "job-1", keyCount: 2 } }),
    });
    renderDialog();
    const passed = "The due date, Mar 15, 2020, has already passed.";

    await user.type(screen.getByLabelText("Title"), "Release 7");
    await user.click(screen.getByRole("button", { name: "No due date" }));
    await user.type(await screen.findByRole("textbox", { name: "Due date" }), "3/15/2020{Enter}");
    expect(await screen.findByText(passed)).toBeInTheDocument();
    await chooseAiTranslation(user);
    expect(screen.queryByText(passed)).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "New job" }));
    await user.click(screen.getByRole("button", { name: "Create job" }));

    await waitFor(() => expect(createJob).toHaveBeenCalledTimes(1));
    expect(createJob.mock.calls[0][0].json.dueAt).toMatch(/^2020-03-1/);
  });

  it("starts AI translation in the editor's language, filling only missing translations", async () => {
    const user = userEvent.setup();
    createJob.mockResolvedValue({
      status: 201,
      json: async () => ({ job: { id: "job-1", keyCount: 2 } }),
    });
    const onAiTranslationStarted = vi.fn();
    const onSaved = renderDialog(vi.fn(), onAiTranslationStarted);

    await chooseAiTranslation(user);
    expect(screen.getByText(/The 2 ticked strings are translated with AI/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "No due date" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Target languages: German (Germany)" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Translate" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onAiTranslationStarted).toHaveBeenCalledWith("job-1", ["ticked-1", "ticked-2"]);
    expect(createJob.mock.calls[0][0].json).toEqual({
      type: "keys",
      kind: "translation",
      assignToAgent: true,
      title: "AI translation of 2 strings",
      keysInput: {
        sourceLocale: "en",
        targetLocales: ["de-DE"],
        stringIds: ["ticked-1", "ticked-2"],
      },
    });
  });

  it("asks AI to replace unapproved translations when ticked, and needs a language", async () => {
    const user = userEvent.setup();
    createJob.mockResolvedValue({
      status: 201,
      json: async () => ({ job: { id: "job-1", keyCount: 2 } }),
    });
    renderDialog();

    await chooseAiTranslation(user);
    const translate = screen.getByRole("button", { name: "Translate" });
    await toggle(user, "Target languages", [GERMAN]);
    await user.click(translate);
    expect(screen.getByText("Choose at least one target language.")).toBeInTheDocument();
    expect(createJob).not.toHaveBeenCalled();
    await toggle(user, "Target languages", [FRENCH]);
    await user.click(screen.getByRole("combobox", { name: "Translations" }));
    await user.click(await screen.findByRole("option", { name: "Missing and not approved yet" }));
    await user.click(translate);

    await waitFor(() => expect(createJob).toHaveBeenCalledTimes(1));
    expect(createJob.mock.calls[0][0].json.keysInput).toMatchObject({
      targetLocales: ["fr-FR"],
      overwriteUnapproved: true,
    });
  });

  it("keeps what people typed and says why when the task can't be saved", async () => {
    const user = userEvent.setup();
    createJob.mockResolvedValue(
      new Response(JSON.stringify({ error: "job_queue_unavailable", message: "Queue is down" }), {
        status: 503,
      }),
    );
    const onSaved = renderDialog();

    await user.type(screen.getByLabelText("Title"), "Release 7");
    await user.click(screen.getByRole("button", { name: "Create job" }));

    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Couldn't save the job");
    expect(notice).toHaveTextContent("Queue is down");
    expect(screen.getByLabelText("Title")).toHaveValue("Release 7");
    expect(onSaved).not.toHaveBeenCalled();
  });
});
