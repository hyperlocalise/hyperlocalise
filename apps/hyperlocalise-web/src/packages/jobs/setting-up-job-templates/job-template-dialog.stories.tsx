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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { JobTemplateDialog } from "./job-template-dialog";
import {
  createJobTemplatePreset,
  newStepDraft,
  type JobTemplateFormValues,
} from "./job-template-form";

const people = [
  { id: "user_ana", name: "Ana Ruiz", email: "ana@example.com" },
  { id: "user_jo", name: "Jo" },
  {
    id: "user_aleksandra",
    name: "Aleksandra Wiśniewska-Kowalczyk",
    email: "aleksandra.wisniewska-kowalczyk@northwind-industries.example.com",
  },
  { id: "user_layla", name: "ليلى حداد", email: "layla@example.com" },
];
const teams = [
  { id: "team_legal", name: "Globalisation, Regulatory Affairs and Customer Communications EMEA" },
  { id: "team_de", name: "German reviewers" },
];

const meta = {
  title: "Packages/Jobs/Setting up job templates/Template dialog",
  component: JobTemplateDialog,
  args: {
    open: true,
    mode: "create",
    initialValues: createJobTemplatePreset("mtpe"),
    assigneeOptions: { choices: { people, teams }, loading: false, failed: false },
    isSaving: false,
    conflict: false,
    onOpenChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof JobTemplateDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const step = (index: number) => within(screen.getByRole("listitem", { name: `Step ${index}` }));

async function choose(field: HTMLElement, option: RegExp) {
  await userEvent.click(field);
  await userEvent.click(await screen.findByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("option")).not.toBeInTheDocument());
}

export const Create: Story = {};

/** AI translation, then two proofread steps by different people, told apart by their titles. */
export const TwoStepReview: Story = {
  name: "Two-step review",
  play: async () => {
    await choose(await screen.findByRole("combobox", { name: "Start from" }), /^Two-step review/);
    await expect(screen.getByDisplayValue("First review")).toBeInTheDocument();
    await expect(screen.getByDisplayValue("Second review")).toBeInTheDocument();
  },
};

/** A name that people wrote stays when they start from something else. */
export const KeepsTheName: Story = {
  play: async () => {
    const name = await screen.findByRole("textbox", { name: "Name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Legal pages");
    await choose(screen.getByRole("combobox", { name: "Start from" }), /^TEP/);
    await expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Legal pages");
    await expect(
      screen.getByRole("checkbox", { name: "Start with AI translation" }),
    ).not.toBeChecked();
  },
};

export const GiveOutSteps: Story = {
  play: async ({ args }) => {
    await screen.findByRole("dialog");
    await choose(step(1).getByRole("combobox", { name: "Who does it" }), /^One person/);
    await userEvent.click(screen.getByRole("button", { name: "Save template" }));
    await expect(step(1).getByText("Choose a person.")).toBeInTheDocument();
    await expect(screen.getByText("Step 1 needs a change.")).toBeInTheDocument();
    await choose(step(1).getByRole("button", { name: /^Person:/ }), /Ana Ruiz/);
    await waitFor(() =>
      expect(screen.queryByText("Step 1 needs a change.")).not.toBeInTheDocument(),
    );

    await choose(step(2).getByRole("combobox", { name: "Who does it" }), /^First to claim it/);
    await userEvent.click(step(2).getByRole("button", { name: /^People and teams:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Jo/ }));
    await userEvent.click(screen.getByRole("option", { name: /German reviewers/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.type(step(2).getByRole("textbox", { name: "Due in hours" }), "48");
    await userEvent.click(screen.getByRole("button", { name: "Save template" }));
    await expect(args.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        steps: [
          expect.objectContaining({ assignment: { mode: "direct", workosUserId: "user_ana" } }),
          expect.objectContaining({
            assignment: {
              mode: "claim",
              audience: [
                { kind: "user", workosUserId: "user_jo" },
                { kind: "team", teamId: "team_de" },
              ],
            },
            dueInHours: 48,
          }),
        ],
      }),
    );
  },
};

const translate = newStepDraft("translate", [], {
  title: "Translate for Switzerland, Austria and Liechtenstein",
  assignment: { mode: "direct", workosUserId: "user_gone", audience: [], strategy: "least_busy" },
  dueInHours: "8760",
});
const legal = newStepDraft("post_edit", [translate], {
  title: "Check against the approved regulatory and medical device terminology for all markets",
  assignment: {
    mode: "auto",
    workosUserId: "",
    strategy: "round_robin",
    audience: [
      { key: "a", kind: "user", id: "user_aleksandra", roles: ["reviewer", "translator"] },
      { key: "b", kind: "team", id: "team_legal" },
      { key: "c", kind: "team", id: "team_deleted" },
      { key: "d", kind: "user", id: "user_layla" },
    ],
  },
});
const signOff = newStepDraft("proofread", [translate, legal], {
  assignment: {
    mode: "claim",
    workosUserId: "",
    strategy: "least_busy",
    audience: [{ key: "e", kind: "user", id: "user_jo" }],
  },
  claimWithinHours: "4",
});
const longTemplate: JobTemplateFormValues = {
  name: "Two-step review with legal sign-off, medical content (do not edit without asking Regulatory)",
  description:
    "For the regulatory team in Munich. Every string gets two reviews by different people.",
  startWithAi: false,
  steps: [translate, legal, signOff],
};

export const LongTexts: Story = { args: { mode: "edit", initialValues: longTemplate } };

/** For members who can't change templates. */
export const View: Story = {
  args: { mode: "view", initialValues: longTemplate },
  play: async () => {
    await expect(await screen.findByRole("textbox", { name: "Name" })).toBeDisabled();
    await expect(screen.queryByRole("button", { name: "Save template" })).not.toBeInTheDocument();
  },
};

export const NameTaken: Story = {
  args: {
    mode: "edit",
    initialValues: createJobTemplatePreset("tep", "House steps"),
    takenName: "House steps",
  },
  play: async () => {
    const taken = "Another job template already has this name.";
    await expect(await screen.findByText(taken)).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), " 2");
    await expect(screen.queryByText(taken)).not.toBeInTheDocument();
  },
};

/** Someone else saved a newer version, which the dialog now shows. */
export const Conflict: Story = {
  args: { mode: "edit", initialValues: createJobTemplatePreset("tep", "TEP"), conflict: true },
};

export const NotSaved: Story = {
  args: {
    mode: "edit",
    initialValues: createJobTemplatePreset("tep", "TEP"),
    failure: <FailureNotice title="Couldn't save the job template" />,
  },
};
