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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { PlusIcon } from "@phosphor-icons/react";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { ProjectsIcon } from "./app-icons";
import { FormDialog, FormDialogName, FormDialogSteps, FormDialogText } from "./form-dialog";
import { NameSummary } from "./name-summary";
import { PropertyMenu } from "./property-menu";
import { TabsContent } from "./tabs";

const PROJECTS = ["Checkout", "Help centre", "Marketing site", "Mobile app"];

const meta = {
  title: "UI/Form Dialog",
  component: FormDialog,
  subcomponents: { FormDialogName, FormDialogText },
  tags: ["autodocs"],
  args: {
    open: true,
    onOpenChange: fn(),
    title: "Create glossary",
    description: "Add a glossary. You can import and edit terms after creation.",
    submitLabel: "Create glossary",
    submitIcon: <PlusIcon data-icon="inline-start" />,
    onSubmit: fn(),
  },
  argTypes: { properties: { control: false }, submitIcon: { control: false } },
  render: function CreateSomething(args) {
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [projects, setProjects] = useState<string[]>([]);
    return (
      <FormDialog
        {...args}
        properties={
          <PropertyMenu
            multiple
            name="Projects"
            icon={<ProjectsIcon />}
            empty={projects.length === 0}
            value={projects.length > 0 ? <NameSummary names={projects} /> : "Assign to projects"}
            searchPlaceholder="Search projects"
            groups={[
              {
                id: "projects",
                options: PROJECTS.map((project) => ({
                  value: project,
                  label: project,
                  checked: projects.includes(project),
                  onSelect: () =>
                    setProjects((current) =>
                      current.includes(project)
                        ? current.filter((other) => other !== project)
                        : [...current, project],
                    ),
                })),
              },
            ]}
          />
        }
      >
        <FormDialogName
          label="Name"
          placeholder="Glossary name"
          value={name}
          onValueChange={setName}
        />
        <FormDialogText
          label="Description"
          placeholder="Add a description…"
          value={description}
          onValueChange={setDescription}
        />
      </FormDialog>
    );
  },
} satisfies Meta<typeof FormDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog", { name: "Create glossary" }));
    const name = dialog.getByRole("textbox", { name: "Name" });
    await waitFor(() => expect(name).toHaveFocus());
    await userEvent.type(name, "Terms");
    await userEvent.click(dialog.getByRole("textbox", { name: "Description" }));
    await userEvent.keyboard("First line{Enter}second line");
    await expect(args.onSubmit).not.toHaveBeenCalled();
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect(args.onSubmit).toHaveBeenCalledOnce();
  },
};

/**
 * The button can always be pressed. Every field that is empty or wrong then says what to enter, and
 * people start at the first one.
 */
export const FieldsToFix: Story = {
  args: { missing: ["Choose a project."] },
  render: function CreateWithRequired({ missing, ...args }) {
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    return (
      <FormDialog {...args} missing={missing}>
        <FormDialogName
          label="Name"
          placeholder="Glossary name"
          required="Enter a name."
          value={name}
          onValueChange={setName}
        />
        <FormDialogText
          label="Description"
          placeholder="What is it for?"
          required="Say what it is for."
          value={description}
          onValueChange={setDescription}
        />
      </FormDialog>
    );
  },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog", { name: "Create glossary" }));
    const name = dialog.getByRole("textbox", { name: "Name" });
    await waitFor(() => expect(name).toHaveFocus());
    await expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Create glossary" }));
    await waitFor(() => expect(dialog.getByText("3 fields to fix")).toBeVisible());
    await expect(name).toHaveFocus();
    await expect(name).toBeInvalid();
    await userEvent.type(name, "Terms");
    await expect(dialog.queryByText("Enter a name.")).not.toBeInTheDocument();
    await waitFor(() => expect(dialog.getByText("2 fields to fix")).toBeVisible());
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

/** Closing asks first once something is typed. Nothing is asked when it is as it was before. */
export const AsksBeforeClosing: Story = {
  tags: ["!autodocs"],
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog", { name: "Create glossary" }));
    const name = dialog.getByRole("textbox", { name: "Name" });
    await waitFor(() => expect(name).toHaveFocus());
    await userEvent.type(name, "Terms");
    await userEvent.keyboard("{Escape}");
    await expect(args.onOpenChange).not.toHaveBeenCalled();
    const question = within(
      await screen.findByRole("alertdialog", { name: "Discard your changes?" }),
    );
    await userEvent.click(question.getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await expect(name).toHaveValue("Terms");

    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await userEvent.click(await screen.findByRole("button", { name: "Discard" }));
    await expect(args.onOpenChange).toHaveBeenCalledExactlyOnceWith(false);

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await userEvent.clear(name);
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await expect(args.onOpenChange).toHaveBeenCalledTimes(2);
  },
};

/** A pasted name becomes one line, and keeps wrapping. */
export const PastedName: Story = {
  play: async () => {
    const name = await screen.findByRole("textbox", { name: "Name" });
    await userEvent.click(name);
    await userEvent.paste("Medical device terms\n  for all European markets");
    await expect(name).toHaveValue("Medical device terms for all European markets");
  },
};

/** The warning and the note stay in view with the buttons. */
export const WarningAndNote: Story = {
  args: {
    warning: "212 files have no reviewed translations yet and will be left out.",
    note: "57,735 files in a zip",
  },
};

export const Pending: Story = {
  args: { pending: true },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await userEvent.type(dialog.getByRole("textbox", { name: "Name" }), "Terms{Enter}");
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

/** Settings that don't fit on one page and are saved together. */
export const WithTabs: Story = {
  args: { title: "QA settings", submitLabel: "Save changes" },
  render: function SettingsInTabs(args) {
    const [tab, setTab] = useState("checks");
    return (
      <FormDialog
        {...args}
        tabs={{
          value: tab,
          onValueChange: setTab,
          items: [
            { value: "checks", label: "Checks" },
            { value: "score", label: "Quality score" },
          ],
        }}
      >
        <TabsContent value="checks">17 checks</TabsContent>
        <TabsContent value="score">Off</TabsContent>
      </FormDialog>
    );
  },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("tab", { name: "Quality score" }));
    await expect(dialog.getByRole("tabpanel", { name: "Quality score" })).toHaveTextContent("Off");
  },
};

/** A few steps, each on its own page. Back keeps what was filled in. */
export const WithSteps: Story = {
  args: { title: "Add a domain", submitLabel: "Continue" },
  render: function Steps(args) {
    const [step, setStep] = useState("verify");
    return (
      <FormDialog
        {...args}
        top={
          <FormDialogSteps
            label="Steps"
            current={step}
            steps={[
              { id: "domain", label: "Domain" },
              { id: "verify", label: "Verify" },
              { id: "markets", label: "Markets" },
            ]}
          />
        }
        onSubmit={() => setStep("markets")}
      >
        {step}
      </FormDialog>
    );
  },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Continue" }));
    const steps = dialog.getAllByRole("listitem");
    await expect(steps[1]).toHaveTextContent("VerifyCompleted");
    await expect(steps[2]).toHaveAttribute("aria-current", "step");
  },
};

const AI_CREDIT = {
  level: "left",
  enough: true,
  leftUsd: 14.3,
  grantedUsd: 50,
  resetAt: Date.UTC(2027, 0, 1, 12),
  wayOut: { can: "change", href: "/org/acme/settings/billing/plans" },
} as const;

/** A dialog that starts AI work says what it costs and what is left. */
export const AiWork: Story = {
  args: {
    submitLabel: "Translate",
    aiCost: { state: "ready", costUsd: 1.86, credit: AI_CREDIT },
  },
};

/** The work may cost more than what is left, so the button says that people know. */
export const AiWorkOverCredit: Story = {
  args: {
    submitLabel: "Translate",
    aiCost: { state: "ready", costUsd: 18.4, credit: { ...AI_CREDIT, enough: false } },
  },
  play: async () => {
    await waitFor(() =>
      expect(screen.getByText(/more than your workspace has left/)).toBeVisible(),
    );
    await expect(screen.getByRole("button", { name: "Start anyway" })).toHaveAccessibleDescription(
      /Other AI work will stop until Jan 1/,
    );
  },
};

/** Nothing can start, so the way out takes the place of the button. */
export const AiWorkWithoutCredit: Story = {
  args: {
    submitLabel: "Translate",
    aiCost: {
      state: "ready",
      costUsd: 1.86,
      credit: { ...AI_CREDIT, level: "none", enough: false, leftUsd: 0 },
    },
  },
  play: async () => {
    await expect(await screen.findByRole("link", { name: "Change plan" })).toHaveAttribute(
      "href",
      "/org/acme/settings/billing/plans",
    );
    await expect(screen.queryByRole("button", { name: "Translate" })).toBeNull();
  },
};
