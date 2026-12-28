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
import { useState } from "react";
import { useIntl } from "react-intl";
import { expect, fn, screen, waitFor } from "storybook/test";

import { useDoneMark } from "@/components/ui/done-mark";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { OptionCheckbox, OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { SaveForm } from "@/components/ui/save-form";
import { useRequired } from "@/components/ui/use-form-mistakes";

const SAVED = { name: "Checkout headline", owner: "Growth team", site: "shop.example.com" };

function TextField({
  label,
  id,
  value,
  saved,
  required,
  onChange,
}: {
  label: string;
  id: string;
  value: string;
  saved: string;
  required?: string;
  onChange: (value: string) => void;
}) {
  const missing = useRequired(value, required);
  return (
    <Field>
      <FieldLabel htmlFor={id} unsaved={value !== saved}>
        {label}
      </FieldLabel>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} />
      <FieldError>{missing}</FieldError>
    </Field>
  );
}

const meta = {
  title: "UI/SaveForm",
  component: SaveForm,
  tags: ["autodocs"],
  args: { changes: 0, onSave: fn(), onDiscard: fn(), children: null },
  render: function Render(args) {
    const intl = useIntl();
    const [saved, setSaved] = useState(SAVED);
    const [draft, setDraft] = useState(SAVED);
    const done = useDoneMark();
    const fields = ["name", "owner", "site"] as const;
    return (
      <SaveForm
        {...args}
        changes={fields.filter((field) => draft[field] !== saved[field]).length}
        done={done.labelAt()}
        onSave={() => {
          args.onSave();
          if (args.failure) return;
          setSaved(draft);
          done.show(intl.formatMessage({ id: "story.saved", defaultMessage: "Saved" }));
        }}
        onDiscard={() => {
          args.onDiscard();
          setDraft(saved);
        }}
      >
        <FieldGroup>
          <TextField
            id="save-form-name"
            label="Name"
            value={draft.name}
            saved={saved.name}
            required="Enter a name."
            onChange={(name) => setDraft({ ...draft, name })}
          />
          <TextField
            id="save-form-owner"
            label="Owner"
            value={draft.owner}
            saved={saved.owner}
            onChange={(owner) => setDraft({ ...draft, owner })}
          />
          <TextField
            id="save-form-site"
            label="Site"
            value={draft.site}
            saved={saved.site}
            required="Enter a site."
            onChange={(site) => setDraft({ ...draft, site })}
          />
        </FieldGroup>
      </SaveForm>
    );
  },
} satisfies Meta<typeof SaveForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The bar shows with the first change, and counts what isn't saved. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByRole("region", { name: "Unsaved changes" })).toBeNull();
    await userEvent.type(canvas.getByLabelText("Name"), " B");
    await userEvent.type(canvas.getByLabelText("Owner"), " 2");
    await expect(canvas.getByRole("region", { name: "Unsaved changes" })).toHaveTextContent(
      "2 unsaved changes",
    );
    await expect(canvas.getAllByText("Not saved")).toHaveLength(2);
  },
};

export const Saves: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const name = canvas.getByLabelText("Name");
    await userEvent.type(name, " B");
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await expect(args.onSave).toHaveBeenCalledOnce();
    await expect(canvas.queryByText("Not saved")).toBeNull();
    // It says "Saved" for a moment. Then the bar goes, and the keyboard is back in the field.
    await waitFor(
      () => expect(canvas.queryByRole("region", { name: "Unsaved changes" })).toBeNull(),
      { timeout: 4000 },
    );
    await expect(name).toHaveFocus();
  },
};

/** ⌘S or Ctrl S saves from inside a field. */
export const SavesFromTheKeyboard: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText("Name"), " B");
    await userEvent.keyboard("{Control>}s{/Control}");
    await expect(args.onSave).toHaveBeenCalledOnce();
  },
};

/** The button counts what is wrong and moves to the first. Nothing was red before. */
export const FieldsToFix: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.clear(canvas.getByLabelText("Site"));
    await userEvent.clear(canvas.getByLabelText("Name"));
    await expect(canvas.queryByText("Enter a name.")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await expect(args.onSave).not.toHaveBeenCalled();
    await expect(canvas.getByText("2 fields to fix")).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByLabelText("Name")).toHaveFocus());

    await userEvent.type(canvas.getByLabelText("Name"), "Checkout");
    await expect(canvas.getByText("1 field to fix")).toBeInTheDocument();
  },
};

/** Discard asks first, and then puts back what is saved. */
export const Discards: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    const name = canvas.getByLabelText("Name");
    await userEvent.type(name, " B");
    await userEvent.click(canvas.getByRole("button", { name: "Discard" }));
    const question = await screen.findByRole("alertdialog", { name: "Discard your change?" });
    await expect(args.onDiscard).not.toHaveBeenCalled();
    await waitFor(() => expect(question).toBeVisible());
    await userEvent.click(
      [...question.querySelectorAll("button")].find((button) => button.textContent === "Discard")!,
    );
    await waitFor(() => expect(name).toHaveValue(SAVED.name));
    await expect(canvas.queryByRole("region", { name: "Unsaved changes" })).toBeNull();
  },
};

/** Why it wasn't saved is in the bar, and what was typed stays. */
export const NotSaved: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't save your changes"
        reason="Someone else is saving this experiment. Try again in a minute."
      />
    ),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText("Name"), " B");
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeEnabled();
  },
};

/** Rows of options say it after their value. */
export const OptionRows: Story = {
  render: (args) => (
    <SaveForm {...args} changes={3}>
      <div>
        <OptionRow label="Branch" help="Empty uses the default branch." unsaved>
          <OptionInput label="Branch" width="full" value="release/2.4" onValueChange={fn()} />
        </OptionRow>
        <OptionRow label="When" unsaved>
          <OptionSelect
            label="When"
            value="daily"
            options={[{ value: "daily", label: "Every day" }]}
            onValueChange={fn()}
          />
        </OptionRow>
        <OptionRow label="On push" unsaved>
          <OptionCheckbox checked onCheckedChange={fn()}>
            Also sync whenever the branch changes
          </OptionCheckbox>
        </OptionRow>
        <OptionRow label="Folder">
          <OptionInput label="Folder" width="full" value="locales/en" onValueChange={fn()} />
        </OptionRow>
      </div>
    </SaveForm>
  ),
};
