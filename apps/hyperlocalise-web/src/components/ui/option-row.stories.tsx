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
import {
  CurrencyDollarIcon,
  FileCodeIcon,
  FileXlsIcon,
  PaperclipIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { expect, screen, userEvent } from "storybook/test";

import { Button } from "./button";
import { PersonAvatar } from "./person-avatar";
import {
  OptionCheckbox,
  OptionEntry,
  OptionInput,
  OptionMultiSelect,
  OptionRow,
  OptionSection,
  OptionSelect,
  OptionText,
} from "./option-row";

const FORMATS = [
  {
    value: "tmx",
    label: "TMX",
    icon: <FileCodeIcon className="size-4 text-primary" aria-hidden />,
    description: "Works with most translation tools.",
  },
  {
    value: "xlsx",
    label: "XLSX",
    icon: <FileXlsIcon className="size-4 text-success" aria-hidden />,
    description: "Opens in Excel.",
  },
] as const;

const DETAILS = [
  { value: "keys", label: "Keys" },
  { value: "context", label: "Context" },
  { value: "author", label: "Author" },
] as const;

type Detail = (typeof DETAILS)[number]["value"];

const meta = {
  title: "UI/Option Row",
  component: OptionRow,
  subcomponents: {
    OptionSelect,
    OptionMultiSelect,
    OptionCheckbox,
    OptionInput,
    OptionText,
    OptionSection,
  },
  tags: ["autodocs"],
  args: { label: "File format", children: null },
  argTypes: { children: { control: false } },
  render: function Options() {
    const [format, setFormat] = useState<(typeof FORMATS)[number]["value"]>("tmx");
    const [details, setDetails] = useState<ReadonlySet<Detail>>(new Set<Detail>(["keys"]));
    const [budget, setBudget] = useState("5000");
    const [skip, setSkip] = useState(true);
    return (
      <div className="max-w-lg">
        <OptionRow
          label="File format"
          help={FORMATS.find(({ value }) => value === format)?.description}
        >
          <OptionSelect
            label="File format"
            value={format}
            options={FORMATS}
            onValueChange={setFormat}
          />
        </OptionRow>
        <OptionRow label="Include">
          <OptionMultiSelect
            label="Include"
            icon={<PaperclipIcon />}
            value={details}
            options={DETAILS}
            empty="Text only"
            onValueChange={setDetails}
          />
        </OptionRow>
        <OptionRow
          label="Budget (USD)"
          error={/^\d*$/.test(budget) ? null : "Enter an amount in US dollars, such as 5000."}
        >
          <OptionInput
            label="Budget (USD)"
            icon={<CurrencyDollarIcon />}
            value={budget}
            invalid={!/^\d*$/.test(budget)}
            onValueChange={setBudget}
          />
        </OptionRow>
        <OptionRow label="Empty files">
          <OptionCheckbox checked={skip} onCheckedChange={setSkip}>
            Skip files with no translations
          </OptionCheckbox>
        </OptionRow>
      </div>
    );
  },
} satisfies Meta<typeof OptionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "File format" }));
    await userEvent.click(await screen.findByRole("option", { name: /^XLSX/ }));
    await expect(await canvas.findByText("Opens in Excel.")).toBeInTheDocument();

    const include = canvas.getByRole("button", { name: "Include: Keys" });
    await userEvent.click(include);
    // The list stays open for more than one change.
    await userEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Author" }));
    await expect(include).toHaveAccessibleName("Include: Keys, Author");
    await userEvent.click(screen.getByRole("menuitemcheckbox", { name: "Keys" }));
    await userEvent.click(screen.getByRole("menuitemcheckbox", { name: "Author" }));
    await expect(include).toHaveAccessibleName("Include: Text only");
    await userEvent.keyboard("{Escape}");
  },
};

/** A row that holds several things, each with a value of its own. A long name goes above it. */
export const Entries: Story = {
  render: () => (
    <div className="max-w-lg">
      <OptionRow label="People">
        {["Ana Ruiz", "Aleksandra Wiśniewska-Kowalczyk, North Wind Industries"].map((name) => (
          <OptionEntry
            key={name}
            icon={<PersonAvatar name={name} size="xs" />}
            name={name}
            removeLabel={`Remove ${name}`}
            onRemove={() => {}}
          >
            <OptionMultiSelect
              label={`Roles for ${name}`}
              value={new Set(["reviewer"])}
              empty="Any role"
              options={[{ value: "reviewer", label: "Reviewer" }]}
              onValueChange={() => {}}
            />
          </OptionEntry>
        ))}
      </OptionRow>
    </div>
  ),
};

/** A checkbox above others stands for all of them. It shows a line while only some are ticked. */
export const CheckboxGroup: Story = {
  render: function Checkboxes() {
    const names = ["App", "Emails"];
    const [chosen, setChosen] = useState<readonly string[]>(["App"]);
    return (
      <div className="max-w-lg">
        <OptionRow label="Sheets">
          <div className="flex w-full flex-col gap-1">
            <OptionCheckbox
              checked={chosen.length === names.length ? true : chosen.length > 0 && "indeterminate"}
              onCheckedChange={(checked) => setChosen(checked ? names : [])}
            >
              All sheets
            </OptionCheckbox>
            {names.map((name) => (
              <OptionCheckbox
                key={name}
                checked={chosen.includes(name)}
                onCheckedChange={(checked) =>
                  setChosen(checked ? [...chosen, name] : chosen.filter((other) => other !== name))
                }
              >
                {name}
              </OptionCheckbox>
            ))}
          </div>
        </OptionRow>
      </div>
    );
  },
  play: async ({ canvas }) => {
    const all = canvas.getByRole("checkbox", { name: "All sheets" });
    await expect(all).toBePartiallyChecked();
    await userEvent.click(all);
    await expect(canvas.getByRole("checkbox", { name: "Emails" })).toBeChecked();
  },
};

/** For a dialog that sets up many things. A section can have a value and buttons of its own. */
export const Sections: Story = {
  render: () => (
    <div className="flex max-w-lg flex-col gap-2">
      <OptionSection
        title="Step 1"
        value={<OptionSelect label="Task" value="tmx" options={FORMATS} onValueChange={() => {}} />}
        actions={
          <Button variant="ghost" size="icon-sm" aria-label="Remove step 1">
            <TrashIcon />
          </Button>
        }
      >
        <OptionRow label="Budget (USD)">
          <OptionInput label="Budget (USD)" value="5000" onValueChange={() => {}} />
        </OptionRow>
      </OptionSection>
      <OptionSection title="Quality">
        <OptionRow label="Empty files">
          <OptionCheckbox checked onCheckedChange={() => {}}>
            Skip files with no translations
          </OptionCheckbox>
        </OptionRow>
        <OptionRow label="Placeholders" help="One regular expression per line.">
          <OptionText
            label="Placeholders"
            font="mono"
            spellCheck={false}
            value={"%\\w+%\n\\{\\w+\\}"}
            onValueChange={() => {}}
          />
        </OptionRow>
      </OptionSection>
    </div>
  ),
};
