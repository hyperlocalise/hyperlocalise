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

import type { ContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";
import { DictationContext } from "@/packages/content-editor/dictating-translations/dictation";
import { replaceMicrophone } from "@/packages/content-editor/dictating-translations/microphone.fixture";
import { nearbyStringsFixture } from "@/packages/content-editor/browsing-strings/nearby-strings.fixture";
import { stringScreenshotsFixture } from "@/packages/content-editor/previewing-strings/string-screenshot.fixture";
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

/** Three of the four strings have a note, one short and two long. */
const notes: Record<string, string> = {
  "checkout.title": "Heading of the last step before payment.",
  "checkout.pay":
    "Button. Keep it short: it has room for about 20 characters on a phone. The amount already has its currency, so don't add one, and leave out the full stop. The button is also read aloud by the checkout's voice guide.",
  "checkout.legal":
    "Small print under the button.\n\n- Links to the terms of the buyer's country\n- Legal approved this sentence, so ask before you change its meaning",
};

/** Three of the four strings are on a screenshot. */
const screenshots = new Map([
  ["checkout.title", stringScreenshotsFixture.title],
  ["checkout.pay", stringScreenshotsFixture.pay],
  ["checkout.address", stringScreenshotsFixture.address],
]);

const nearbyStrings = nearbyStringsFixture(strings[0]!.id, strings[1]!.id);

/** Typing and opening rows works as in the editor. Nothing is saved. */
function SideBySide({
  density,
  canEdit,
  showScreenshots = false,
  oneLine = false,
  showNearby = false,
  showNotes = false,
}: {
  density: ContentEditorDensity;
  canEdit: boolean;
  showScreenshots?: boolean;
  oneLine?: boolean;
  showNearby?: boolean;
  showNotes?: boolean;
}) {
  const [segments, setSegments] = useState(() =>
    strings.map((segment) => ({ ...segment, contextLabel: notes[segment.id] })),
  );
  const [focusedId, setFocusedId] = useState(strings[1]!.id);
  const compact = density === "compact";
  return (
    <div
      className="@container flex h-svh flex-col bg-background"
      data-density={density}
      data-one-line={oneLine ? "true" : undefined}
    >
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
        showScreenshots={showScreenshots}
      />
      <ContentEditorSideBySideVirtualList
        segments={segments}
        nearbyStrings={showNearby ? nearbyStrings : undefined}
        focusedSegmentId={focusedId}
        canEdit={canEdit}
        density={density}
        oneLine={oneLine}
        showSegmentNumbers
        showScreenshotColumn={showScreenshots}
        screenshotBySegmentId={screenshots}
        showContextNotes={showNotes}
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

/** A look at another string's picture doesn't open that string, and Tab skips it. */
export const ScreenshotsCompact: Story = {
  args: { showScreenshots: true },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const pictures = await canvas.findAllByRole("button", { name: /^Open screenshot/ });
    await expect(pictures).toHaveLength(3);
    await expect(pictures.map((picture) => picture.tabIndex)).toEqual([-1, 0, -1]);

    await step("Look at the first string's screenshot", async () => {
      await userEvent.click(pictures[0]!);
      const viewer = await screen.findByRole("dialog");
      await waitFor(() => expect(viewer).toBeVisible());
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await expect(canvas.getByText("2 / 4")).toBeInTheDocument();
    });
  },
};

export const ScreenshotsComfortable: Story = {
  args: { showScreenshots: true, density: "comfortable" },
};

/** Rows of one line keep their height. */
export const ScreenshotsOneLine: Story = {
  args: { showScreenshots: true, oneLine: true },
  play: async ({ canvas }) => {
    const [picture] = await canvas.findAllByRole("button", { name: /^Open screenshot/ });
    const row = picture!.closest("[data-segment-row]")!;
    await expect(row.getBoundingClientRect().height).toBeLessThanOrEqual(52);
  },
};

/** A filtered list with the strings around its first two. Tab reaches those of the open string. */
export const NearbyStringsCompact: Story = {
  args: { showNearby: true, showScreenshots: true },
  play: async ({ canvas }) => {
    const before = await canvas.findByRole("group", { name: "Strings before checkout.title" });
    await expect(
      within(before)
        .getAllByRole("link")
        .map(({ tabIndex }) => tabIndex),
    ).toEqual([-1, -1]);
    const after = canvas.getByRole("group", { name: "Strings after checkout.pay" });
    const [note] = within(after).getAllByRole("link");
    await expect(note).toHaveAccessibleName("Open checkout.note in a new tab");
    await expect(note!.tabIndex).toBe(0);
    // One string is between the two rows, and it shows once.
    await expect(canvas.getAllByText("Back to the basket")).toHaveLength(1);
    // A click on a nearby string opens no row.
    await userEvent.click(within(before).getByText("Your basket"));
    await expect(canvas.getByText("2 / 4")).toBeInTheDocument();
  },
};

export const NearbyStringsComfortable: Story = {
  args: { showNearby: true, density: "comfortable" },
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

const noteIn = (canvasElement: HTMLElement, text: RegExp) =>
  [...canvasElement.querySelectorAll<HTMLElement>('[data-slot="context-note"]')].find((note) =>
    text.test(note.textContent ?? ""),
  )!;

/** Context notes under View options: one line in Compact, also on the open row. */
export const ContextNotesCompact: Story = {
  args: { showNotes: true },
  play: async ({ canvasElement, step }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="context-note"]')).toHaveLength(3),
    );
    const height = (text: RegExp) => noteIn(canvasElement, text).getBoundingClientRect().height;
    await expect(height(/Button/)).toBe(height(/Heading/));

    await step("Rest on a cut note to read all of it", async () => {
      await userEvent.hover(noteIn(canvasElement, /Button/));
      const all = await screen.findByText(/voice guide/, {
        selector: '[data-slot="hover-card-content"] *',
      });
      await waitFor(() => expect(all).toBeVisible());
      await userEvent.unhover(noteIn(canvasElement, /Button/));
      await waitFor(() => expect(all).not.toBeInTheDocument());
    });

    await step("A note that fits opens nothing", async () => {
      await userEvent.hover(noteIn(canvasElement, /Heading/));
      await new Promise((resolve) => setTimeout(resolve, 600));
      await expect(document.querySelector('[data-slot="hover-card-content"]')).toBeNull();
    });
  },
};

/** Two lines in Comfortable, and up to six on the open row. */
export const ContextNotesComfortable: Story = {
  args: { showNotes: true, density: "comfortable" },
};

export const ContextNotesOneLine: Story = {
  args: { showNotes: true, density: "comfortable", oneLine: true },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(noteIn(canvasElement, /Small print/)).toBeVisible());
    const height = (text: RegExp) => noteIn(canvasElement, text).getBoundingClientRect().height;
    await expect(height(/Small print/)).toBe(height(/Heading/));
  },
};
