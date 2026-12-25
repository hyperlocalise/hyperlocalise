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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import {
  ContentEditorAddToGlossary,
  type ContentEditorAddToGlossaryRequests,
} from "./add-to-glossary";

const requests = {
  createGlossary: async ({ name }: { name: string }) => ({ id: "glossary-new", name }),
  createConcept: async () => undefined,
} satisfies ContentEditorAddToGlossaryRequests;

const teamProductId = "team-product";
const teamMarketingId = "team-marketing";

const meta = {
  title: "CAT/Add to Team Glossary",
  component: ContentEditorAddToGlossary,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-md text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    requests,
    teamId: teamProductId,
    teamName: "Product",
    sourceLocale: "en",
    targetLocale: "vi",
    sourceTerm: "Dashboard",
    targetTerm: "Bảng điều khiển",
    canContribute: true,
    teamGlossaries: [
      { id: "glossary-team-1", name: "Product team terms", teamId: teamProductId },
      { id: "glossary-team-2", name: "Marketing team terms", teamId: teamMarketingId },
    ],
    onAdded: fn(),
    onTeamGlossaryCreated: fn(),
  },
} satisfies Meta<typeof ContentEditorAddToGlossary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Picker: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { name: "Add concept" })).toBeInTheDocument();
    await expect(canvas.getByText("Shared with Product.")).toBeInTheDocument();
    await expect(canvas.getByRole("textbox", { name: "Primary term" })).toHaveValue("Dashboard");
    await expect(canvas.getByRole("textbox", { name: "Definition" })).toHaveValue("");
    await expect(canvas.getByRole("checkbox", { name: "Translatable" })).toBeChecked();
    await expect(canvas.getByRole("button", { name: /^Team glossary/ })).toHaveTextContent(
      "Product team terms",
    );
    await expect(canvas.getAllByRole("combobox").length).toBeGreaterThan(1);
    await expect(canvas.getAllByRole("combobox", { name: "Status" })[0]).toHaveTextContent(
      "Preferred",
    );
    await expect(canvas.getByRole("button", { name: "Add concept" })).toBeEnabled();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: /^Team glossary/ }));
    await expect(await body.findByRole("option", { name: "Create new" })).toBeInTheDocument();
    await expect(
      body.queryByRole("option", { name: "Marketing team terms" }),
    ).not.toBeInTheDocument();
  },
};

export const SingleTeamGlossary: Story = {
  args: {
    teamGlossaries: [{ id: "glossary-team-1", name: "Product team terms", teamId: teamProductId }],
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { name: "Add concept" })).toBeInTheDocument();
    await expect(canvas.getByText("Shared with Product.")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Team glossary/ })).toHaveTextContent(
      "Product team terms",
    );
    await expect(canvas.getByRole("textbox", { name: "Primary term" })).toHaveValue("Dashboard");
    await expect(canvas.getByRole("textbox", { name: "Target term" })).toHaveValue(
      "Bảng điều khiển",
    );
    await expect(canvas.getByRole("button", { name: "Add concept" })).toBeEnabled();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: /^Team glossary/ }));
    await expect(await body.findByRole("option", { name: "Create new" })).toBeInTheDocument();
  },
};

export const Untranslatable: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("checkbox", { name: "Translatable" })).toBeChecked();
    await expect(canvas.getByRole("textbox", { name: "Target term" })).toHaveValue(
      "Bảng điều khiển",
    );
    const metadataComboboxCount = canvas.getAllByRole("combobox").length;
    await userEvent.click(canvas.getByRole("checkbox", { name: "Translatable" }));
    await expect(canvas.getByRole("checkbox", { name: "Translatable" })).not.toBeChecked();
    await expect(canvas.queryByRole("textbox", { name: "Target term" })).not.toBeInTheDocument();
    await expect(canvas.getAllByRole("combobox").length).toBeLessThan(metadataComboboxCount);
    await expect(canvas.getByRole("button", { name: "Add concept" })).toBeEnabled();
  },
};

export const CreateNew: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: /^Team glossary/ }));
    await userEvent.click(await body.findByRole("option", { name: "Create new" }));
    const dialog = body.getByRole("dialog");
    await expect(dialog).toBeInTheDocument();
    await expect(within(dialog).getByRole("textbox", { name: "Glossary name" })).toHaveValue(
      "Shared with Product.",
    );
    await expect(within(dialog).getByRole("button", { name: "Create" })).toBeEnabled();
    // The open dialog hides the form behind it from assistive tech.
    await expect(
      canvas.getByRole("button", { name: "Add concept", hidden: true }),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await expect(canvas.getByRole("button", { name: /^Team glossary/ })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Add concept" })).toBeEnabled();
  },
};

export const Empty: Story = {
  args: {
    teamGlossaries: [],
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByRole("heading", { name: "Add concept" })).toBeInTheDocument();
    await expect(canvas.getByText("Shared with Product.")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Team glossary/ })).toHaveTextContent(
      "Select team glossary",
    );
    await expect(canvas.getByRole("button", { name: "Add concept" })).toBeDisabled();
    await expect(canvas.queryByRole("textbox", { name: "Glossary name" })).not.toBeInTheDocument();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: /^Team glossary/ }));
    await expect(await body.findByRole("option", { name: "Create new" })).toBeInTheDocument();
  },
};

function SegmentRemountDemo({
  initialSegmentId,
  nextSegmentId,
  sourceTerm,
  targetTerm,
}: {
  initialSegmentId: string;
  nextSegmentId: string;
  sourceTerm: string;
  targetTerm: string;
}) {
  const [segmentId, setSegmentId] = useState(initialSegmentId);

  return (
    <div className="space-y-3">
      <button type="button" onClick={() => setSegmentId(nextSegmentId)}>
        Switch segment
      </button>
      <ContentEditorAddToGlossary
        key={segmentId}
        requests={requests}
        teamId={teamProductId}
        teamName="Product"
        sourceLocale="en"
        targetLocale="vi"
        sourceTerm={sourceTerm}
        targetTerm={targetTerm}
        teamGlossaries={[
          { id: "glossary-team-1", name: "Product team terms", teamId: teamProductId },
        ]}
        canContribute
        onAdded={fn()}
      />
    </div>
  );
}

export const ResetsDraftsOnSegmentChange: Story = {
  render: () => (
    <SegmentRemountDemo
      initialSegmentId="seg-1"
      nextSegmentId="seg-2"
      sourceTerm="Dashboard"
      targetTerm="Bảng điều khiển"
    />
  ),
  play: async ({ canvas, userEvent }) => {
    const definition = canvas.getByRole("textbox", { name: "Definition" });
    await userEvent.type(definition, "Keep this segment-specific");
    await expect(definition).toHaveValue("Keep this segment-specific");
    await userEvent.click(canvas.getByRole("button", { name: "Switch segment" }));
    await expect(canvas.getByRole("textbox", { name: "Definition" })).toHaveValue("");
    await expect(canvas.getByRole("textbox", { name: "Primary term" })).toHaveValue("Dashboard");
  },
};

/** What was typed stays, and the reason shows under the button. */
export const NotAdded: Story = {
  args: {
    requests: {
      ...requests,
      createConcept: async () => {
        throw new Error("Someone locked this glossary. Ask its owner.");
      },
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add concept" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Someone locked this glossary",
    );
    await expect(canvas.getByRole("textbox", { name: "Primary term" })).toHaveValue("Dashboard");
  },
};

/** The form chooses the new glossary, and says that it was created. */
export const GlossaryCreated: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Team glossary/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Create new" }));
    await userEvent.click(await screen.findByRole("button", { name: "Create" }));
    const mark = await canvas.findByText("Created", { selector: "[data-slot=done-mark]" });
    await waitFor(() => expect(mark).toBeVisible());
  },
};

const longGlossary = {
  id: "glossary-team-3",
  name: "Produktbegriffe für Zahlungsabwicklung und Rechnungsstellung (Deutschland, Österreich, Schweiz)",
  teamId: teamProductId,
};

/** For a file open as a page, which has no panel to put the form in. */
export const InDialog: Story = {
  args: {
    onClose: fn(),
    teamName: "Zahlungsabwicklung und Rechnungsstellung",
    sourceTerm: "Payment reconciliation statement",
    targetTerm: "Bảng đối chiếu thanh toán",
    teamGlossaries: [longGlossary],
  },
  play: async ({ args }) => {
    const dialog = await screen.findByRole("dialog", { name: "Add concept" });
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.click(within(dialog).getByRole("button", { name: "Add concept" }));
    await waitFor(() => expect(args.onAdded).toHaveBeenCalled());
  },
};
