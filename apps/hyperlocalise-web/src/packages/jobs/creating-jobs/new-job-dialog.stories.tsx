"use client";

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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { type ComponentProps, useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { jobFieldsFixture } from "@/packages/custom-fields/defining-fields/custom-fields.fixture";
import { FieldRows } from "@/packages/custom-fields/filling-in-fields/field-rows";

import { JobTemplateProperty } from "./job-template-property";
import { NewJobDialog, type NewJobForm } from "./new-job-dialog";

const form: NewJobForm = {
  title: "Spring launch",
  description: "Keep product names in English.",
  kind: "translation",
  scope: "all",
  locales: ["fr-FR", "de-DE"],
  fileIds: ["home"],
  assigneeIds: [],
  agentAssigned: true,
  splitByWords: false,
  withReviewStep: false,
  reviewerId: null,
  dueDate: "",
  referenceFiles: [],
};
const people = [
  { id: "mina", name: "Mina Chen", description: "mina@acme.example" },
  { id: "otto", name: "Otto Berg", description: "otto@acme.example" },
];

/** Keeps what is chosen, as the app does. */
function NewJobDialogWithForm({
  form: initialForm,
  onFormChange,
  ...props
}: ComponentProps<typeof NewJobDialog>) {
  const [current, setCurrent] = useState(initialForm);
  return (
    <NewJobDialog
      {...props}
      form={current}
      onFormChange={(change) => {
        onFormChange(change);
        setCurrent((last) => ({ ...last, ...change }));
      }}
    />
  );
}

const meta = {
  title: "Packages/Jobs/Creating jobs/New Job Dialog",
  component: NewJobDialog,
  render: (args) => <NewJobDialogWithForm {...args} />,
  args: {
    open: true,
    onOpenChange: fn(),
    form,
    onFormChange: fn(),
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE", "ja-JP"],
    descriptionMaxLength: 20_000,
    files: {
      options: [
        { id: "home", label: "marketing/home.json" },
        { id: "pricing", label: "marketing/pricing.json" },
      ],
      meta: new Map([
        ["home", { strings: 42, inOpenJob: false }],
        ["pricing", { strings: 18, inOpenJob: true }],
      ]),
      isLoading: false,
      onRetry: fn(),
    },
    people: { options: people, reviewTeams: [], isLoading: false, loadError: null },
    agentAvailable: true,
    canSplitByWords: false,
    plan: {
      jobs: 1,
      strings: 42,
      allCountsKnown: true,
      nothingToDo: false,
      reviewerTranslates: false,
    },
    pending: false,
    progress: null,
    onSubmit: fn(),
  },
} satisfies Meta<typeof NewJobDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Choosing a person takes the job from the agent. */
export const Default: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Assignees:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Mina Chen/ }));
    await expect(args.onFormChange).toHaveBeenLastCalledWith({
      agentAssigned: false,
      assigneeIds: ["mina"],
    });
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await screen.findByRole("button", { name: "Create job" }));
    await expect(args.onSubmit).toHaveBeenCalled();
  },
};

/** The button says everything that is missing at once. */
export const NothingChosen: Story = {
  args: { form: { ...form, title: "", fileIds: [], locales: [] } },
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Create job" }));
    await waitFor(() => expect(screen.getByText("3 fields to fix")).toBeVisible());
    await expect(screen.getByText("Enter a job title.")).toBeInTheDocument();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

/** One of the files is still in an open job, and one press leaves it out. */
export const FileInOpenJob: Story = {
  args: { form: { ...form, fileIds: ["home", "pricing"] } },
};

/** A connected TMS makes the jobs, so there are fewer things to choose. */
export const ForConnectedTms: Story = {
  args: { forConnectedTms: true, agentAvailable: false, descriptionMaxLength: 2_048 },
};

/** The template makes every job, so the job needs no type and no assignee. */
export const MadeByTemplate: Story = {
  args: {
    form: { ...form, title: "" },
    withTemplate: true,
    madeByTemplate: true,
    templateProperty: (
      <JobTemplateProperty
        templates={[{ id: "mtpe", name: "MTPE" }]}
        isLoading={false}
        loadFailed={false}
        selectedTemplate={{ id: "mtpe", name: "MTPE" }}
        onSelectTemplate={fn()}
      />
    ),
  },
};

export const Creating: Story = {
  args: {
    pending: true,
    progress: {
      making: "jobs_by_file",
      counts: { completed: 2, failed: 0, total: 5 },
      onStop: fn(),
    },
  },
};

export const Stopped: Story = {
  args: { stoppedNote: "2 of 5 jobs created. 3 files are left." },
};

/** The workspace's own fields come last. The job is not made while a required one is empty. */
export const WithFields: Story = {
  args: {
    customFields: <FieldRows fields={jobFieldsFixture} draft={{}} tried={1} onChange={fn()} />,
  },
};

/** A due date before today and a file in an open job warn together. Neither stops the job. */
export const PastDueDate: Story = {
  args: { form: { ...form, fileIds: ["home", "pricing"], dueDate: "2025-12-20" } },
  play: async ({ args }) => {
    const warning = await screen.findByText("The due date, Dec 20, 2025, has already passed.");
    await waitFor(() => expect(warning).toBeVisible());
    await userEvent.click(screen.getByRole("button", { name: "Create job" }));
    await expect(args.onSubmit).toHaveBeenCalled();
  },
};
