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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import type { ContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";
import { DictationContext } from "@/packages/content-editor/dictating-translations/dictation";
import { replaceMicrophone } from "@/packages/content-editor/dictating-translations/microphone.fixture";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorSideBySideVirtualList } from "./row-list";
import {
  ContentEditorSideBySideColumnHeader,
  ContentEditorSideBySideToolbar,
} from "./side-by-side-header";
import { ContentEditorSideBySideRow } from "./string-row";

const string = (
  index: number,
  key: string,
  sourceText: string,
  targetText: string,
  rest: Partial<ContentEditorSegment> = {},
): ContentEditorSegment => ({
  id: key,
  index,
  key,
  sourceText,
  targetText,
  sourceLocale: "en-US",
  targetLocale: "de",
  sourcePath: "locales/en/checkout.json",
  status: targetText ? "reviewed" : "pending",
  ...rest,
});

const strings = [
  string(1, "checkout.title", "Check your order", "Prüfen Sie Ihre Bestellung"),
  string(2, "checkout.pay", "Pay {amount}", "{amount} bezahlen", { status: "needs_review" }),
  string(3, "checkout.address", "Where should we send it?", ""),
  string(4, "checkout.legal", "Terms apply", "Es gelten die AGB", { isLocked: true }),
];

/** Typing and opening rows works as in the editor. Nothing is saved. */
function SideBySide({ density, canEdit }: { density: ContentEditorDensity; canEdit: boolean }) {
  const [segments, setSegments] = useState(strings);
  const [focusedId, setFocusedId] = useState(strings[1]!.id);
  const compact = density === "compact";
  return (
    <div className="@container flex h-svh flex-col bg-background" data-density={density}>
      <ContentEditorSideBySideToolbar
        filename="locales/en/checkout.json"
        totalCount={segments.length}
        position={segments.findIndex((segment) => segment.id === focusedId) + 1}
        onNext={fn()}
      />
      <ContentEditorSideBySideColumnHeader
        sourceLocale="en-US"
        targetLocale="de"
        compact={compact}
        showSegmentNumbers
      />
      <ContentEditorSideBySideVirtualList
        segments={segments}
        focusedSegmentId={focusedId}
        canEdit={canEdit}
        density={density}
        showSegmentNumbers
        onFocusSegment={setFocusedId}
        onVisibleRangeChange={() => undefined}
        onTargetChange={(id, targetText) =>
          setSegments((all) =>
            all.map((segment) => (segment.id === id ? { ...segment, targetText } : segment)),
          )
        }
        onApprove={fn()}
        onSaveDraft={fn()}
      />
    </div>
  );
}

const meta = {
  title: "CAT/Side by side rows",
  component: SideBySide,
  args: { density: "compact", canEdit: true },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof SideBySide>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Compact: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Approve" })).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: "Prüfen Sie Ihre Bestellung" }));
    await expect(await canvas.findByText("1 / 4")).toBeInTheDocument();
  },
};

export const Comfortable: Story = {
  args: { density: "comfortable" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: /^Approve/ })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Save draft" })).toBeInTheDocument();
  },
};

export const ReadOnly: Story = {
  args: { density: "comfortable", canEdit: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Es gelten die AGB")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /^Approve/ })).toBeNull();
  },
};

const dictating: Story = {
  beforeEach: () => replaceMicrophone("sound"),
  decorators: [
    (Story) => (
      <DictationContext value={async () => "Wohin sollen wir liefern?"}>
        <Story />
      </DictationContext>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click((await canvas.findAllByText("Click to translate"))[0]!);
    await waitFor(() => expect(canvas.getByText("3 / 4")).toBeInTheDocument());
    await userEvent.click(canvas.getByRole("button", { name: "Dictate" }));
    const stop = await canvas.findByRole("button", { name: "Stop dictating" });
    await new Promise((resolve) => setTimeout(resolve, 500));
    await userEvent.click(stop);
    await waitFor(() =>
      expect(canvas.getByRole("textbox", { name: "Target translation" })).toHaveTextContent(
        "Wohin sollen wir liefern?",
      ),
    );
  },
};

export const DictatingInCompact: Story = dictating;

export const DictatingInComfortable: Story = { ...dictating, args: { density: "comfortable" } };

/** One row alone, open, with a translation that has a failed check. */
export const OneRow: Story = {
  render: () => (
    <div className="@container" data-density="comfortable">
      <ContentEditorSideBySideRow
        segment={strings[1]!}
        isFocused
        isDirty
        canEdit
        isTargetLoading={false}
        formatChecks={[
          { id: "length", label: "Length", status: "warn", category: "qa", message: "Too long" },
        ]}
        onFocus={fn()}
        onTargetChange={fn()}
        onApprove={fn()}
        onSaveDraft={fn()}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/Too long/)).toBeInTheDocument();
  },
};
