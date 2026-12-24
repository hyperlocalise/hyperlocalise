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
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type { UpstreamField } from "@/lib/visual-workflows/editor/visual-workflow-upstream-fields";

import { WorkflowTemplateEditor } from "./workflow-template-editor";

const fieldNames = [
  "project.name",
  "project.sourceLocale",
  "file.name",
  "file.path",
  "file.words",
  "job.name",
  "job.dueDate",
  "job.targetLocale",
  "job.assignee",
  "job.status",
  "qa.errors",
  "qa.warnings",
];

const fields: UpstreamField[] = fieldNames.map((path) => ({
  nodeId: "job",
  trigger: false,
  path,
  type: "string",
  optional: false,
  observed: false,
  sample: "",
}));

function MessageField() {
  const [value, setValue] = useState("");
  return (
    <Rows spacing="1u">
      <Text id="message-label" size="small" weight="medium">
        Message
      </Text>
      <WorkflowTemplateEditor
        id="message"
        labelId="message-label"
        value={value}
        onChange={setValue}
        fields={fields}
        stepTitle={() => "Create job"}
        describeReference={(raw) => ({
          step: "Create job",
          field: raw,
          title: raw,
          nodeId: "job",
          broken: false,
        })}
        renderField={(field) => field.path}
        emptyLabel="No fields"
      />
    </Rows>
  );
}

const meta = {
  title: "App/Automations/Visual Workflow/Template Editor",
  component: MessageField,
} satisfies Meta<typeof MessageField>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The list scrolls to the highlighted field, because focus stays in the text. */
export const LongFieldList: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("textbox", { name: "Message" }));
    await userEvent.keyboard("{{{{");
    const list = await within(document.body).findByRole("listbox");
    const viewport = list.closest("[data-slot=scroll-area-viewport]")!;
    await userEvent.keyboard("{ArrowUp}");
    const last = within(list).getByRole("option", { name: "qa.warnings" });
    await waitFor(() => expect(last).toHaveAttribute("aria-selected", "true"));
    await waitFor(() =>
      expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        viewport.getBoundingClientRect().bottom,
      ),
    );
    await expect(viewport.scrollTop).toBeGreaterThan(0);
  },
};
