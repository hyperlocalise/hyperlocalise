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
import { expect, fn, waitFor } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";

import { TextSetting } from "./text-setting";
import { useTextSetting } from "./use-text-setting";

type DemoProps = {
  label: string;
  description?: string;
  saved: string;
  multiline?: boolean;
  font?: "mono";
  viewOnly?: "plain" | "locked";
  onSave: (value: string) => Promise<unknown>;
};

/** Takes 2 to 6 letters and numbers, or any text in a field of several lines. */
function TextSettingDemo({ saved, onSave, ...props }: DemoProps) {
  const setting = useTextSetting({
    saved,
    check: (value) =>
      props.multiline || /^[a-z][a-z0-9]{1,5}$/i.test(value)
        ? null
        : "Use 2 to 6 letters or numbers, such as CHK.",
    onSave,
    failed: "Couldn't save the project settings",
    refusal: (error) =>
      error instanceof Error && error.message.startsWith("Another") ? error.message : null,
  });
  return <TextSetting id={`setting-${props.label}`} setting={setting} {...props} />;
}

/** Takes any text, so that only the server refuses it. */
function WorstCaseDemo({ saved, onSave, ...props }: DemoProps) {
  const setting = useTextSetting({
    saved,
    onSave,
    failed: "Couldn't save the project settings",
    refusal: (error) => (error instanceof Error ? error.message : null),
  });
  return <TextSetting id="setting-worst" setting={setting} {...props} />;
}

const meta = {
  title: "Components/Text setting",
  component: TextSettingDemo,
  subcomponents: { TextSetting },
  tags: ["autodocs"],
  args: {
    label: "Identifier",
    description: "Starts the ID of each new query, such as CHK-12.",
    saved: "CHK",
    font: "mono",
    onSave: fn(async () => undefined),
  },
} satisfies Meta<typeof TextSettingDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Enter saves too, and says so beside the name. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByRole("textbox", { name: "Identifier" });
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, "SHOP{Enter}");
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(args.onSave).toHaveBeenCalledWith("SHOP");
    await expect(field).toHaveValue("SHOP");
    await expect(field).toHaveFocus();
  },
};

/** The buttons appear inside the field once its text is not what is saved. */
export const Changed: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox"), "S");
    await expect(canvas.getByRole("button", { name: "Save Identifier" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Cancel Identifier" })).toBeEnabled();
  },
};

/** Nothing is red while people type. A wrong text says what to enter once they leave the field. */
export const Wrong: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByRole("textbox");
    await userEvent.type(field, "-CHECKOUT");
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(document.body);
    await expect(canvas.getByRole("alert")).toHaveTextContent("Use 2 to 6 letters");
    await expect(field).toBeInvalid();
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

/** The server's reason is under the field, which keeps what was typed. */
export const Refused: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("Another project uses this identifier."))) },
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole("textbox");
    await userEvent.type(field, "2{Enter}");
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Another project");
    await expect(field).toHaveValue("CHK2");
  },
};

/** When it isn't about the text, the notice says what didn't work and why. */
export const SaveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("Only project managers can change this."))) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox"), "2{Enter}");
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Only project managers");
  },
};

/** Room for the buttons is always there, so nothing below moves. Ctrl or Command with Enter saves. */
export const SeveralLines: Story = {
  args: {
    label: "Description",
    description: undefined,
    font: undefined,
    saved: "The checkout and payment pages.",
    multiline: true,
  },
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByRole("textbox");
    const height = field.parentElement!.offsetHeight;
    await userEvent.type(field, "{Enter}Ask before a release.");
    await expect(field.parentElement!.offsetHeight).toBe(height);
    await userEvent.click(canvas.getByRole("button", { name: "Save Description" }));
    await expect(args.onSave).toHaveBeenCalledWith(
      "The checkout and payment pages.\nAsk before a release.",
    );
  },
};

/** Without a field for people who may not change it. `locked` goes with a `LockedNote` above. */
export const ViewOnly: Story = {
  render: (args) => (
    <Rows spacing="0">
      <TextSettingDemo {...args} viewOnly="plain" />
      <TextSettingDemo {...args} label="Name" description={undefined} viewOnly="locked" />
    </Rows>
  ),
};

export const PutsTheSavedTextBack: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByRole("textbox");
    await userEvent.type(field, "-1");
    await userEvent.click(document.body);
    await userEvent.click(field);
    await userEvent.keyboard("{Escape}");
    await expect(field).toHaveValue("CHK");
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();

    await userEvent.type(field, "2");
    await userEvent.click(canvas.getByRole("button", { name: "Cancel Identifier" }));
    await expect(field).toHaveValue("CHK");
    await expect(field).toHaveFocus();
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

/** Pressing the next row leaves the field. Its message waits, so that the press lands there. */
export const MessageWaitsForThePress: Story = {
  tags: ["!autodocs"],
  render: (args) => (
    <Rows spacing="0">
      <TextSettingDemo {...args} />
      <TextSettingDemo {...args} label="Name" />
    </Rows>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Identifier" }), "-1");
    const next = canvas.getByRole("textbox", { name: "Name" });
    const top = next.getBoundingClientRect().top;
    await userEvent.pointer({ keys: "[MouseLeft>]", target: next });
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
    await expect(next.getBoundingClientRect().top).toBe(top);
    await userEvent.pointer({ keys: "[/MouseLeft]", target: next });
    await expect(await canvas.findByRole("alert")).toBeInTheDocument();
    await expect(next).toHaveFocus();
  },
};

/** An empty field is only wrong once people save it, and the message goes as soon as it is right. */
export const EmptyWaitsForSave: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole("textbox");
    await userEvent.clear(field);
    await userEvent.click(document.body);
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Save Identifier" }));
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
    await userEvent.type(field, "AB");
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};

/**
 * Long words in the name, the text and both messages. The name and the messages take more lines,
 * and the text scrolls inside its field.
 */
export const WorstCase: Story = {
  tags: ["!autodocs"],
  args: {
    label: "Benachrichtigungseinstellungen für Projektverantwortliche",
    description: "Steht am Anfang der Kennung jeder neuen Rückfrage, zum Beispiel CHK-12.",
    font: undefined,
    saved:
      "Benachrichtigungseinstellungen und Bestellbestätigungen, Northwind Industries Holdings (EMEA) v12",
    onSave: fn(() =>
      Promise.reject(
        new Error(
          "Another project uses this identifier: northwind-industries-holdings-emea-customer-notifications-and-order-confirmations.",
        ),
      ),
    ),
  },
  render: (args) => <WorstCaseDemo {...args} />,
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole("textbox");
    await userEvent.type(field, " 🦊{Enter}");
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Another project");
    const save = canvas.getByRole("button", { name: /^Save/ });
    await expect(field.getBoundingClientRect().width).toBeGreaterThan(120);
    await expect(save.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
  },
};
