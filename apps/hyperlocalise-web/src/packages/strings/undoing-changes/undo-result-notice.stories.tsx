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
import { expect, fn, userEvent, waitFor } from "storybook/test";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";

import type { SkippedString } from "./skipped-string";
import { undoSelectionResult, UndoResultNotice } from "./undo-result-notice";

const STRINGS: SkippedString[] = [
  {
    externalStringId: "s1",
    key: "checkout.title",
    sourceText: "Checkout",
    targetLocale: "de-DE",
    reason: "changed",
  },
  {
    externalStringId: "s2",
    key: "cart.total",
    sourceText: "Total: {amount}",
    targetLocale: "fr-FR",
    reason: "locked",
  },
  {
    externalStringId: "s3",
    key: "checkout.pay",
    sourceText: "Pay now",
    targetLocale: "de-DE",
    reason: "source_review",
  },
];

function Notice({
  restoredCount,
  skippedStrings,
  skippedCount = skippedStrings.length,
}: {
  restoredCount: number;
  skippedStrings: SkippedString[];
  skippedCount?: number;
}) {
  const intl = useIntl();
  return (
    <UndoResultNotice
      result={undoSelectionResult(intl, { restoredCount, skippedCount })}
      skippedStrings={skippedStrings}
      skippedCount={skippedCount}
      onDismiss={fn()}
    />
  );
}

const meta = {
  title: "Packages/Strings/Undoing changes/Undo result",
  component: Notice,
  decorators: [
    (Story) => (
      <Box padding="3u" maxWidth="form">
        <Story />
      </Box>
    ),
  ],
  args: { restoredCount: 337, skippedStrings: STRINGS },
} satisfies Meta<typeof Notice>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each translation that stayed says why. */
export const SomeLeftAlone: Story = {};

export const EverythingWentBack: Story = { args: { skippedStrings: [] } };

/** The server names the first 50. The rest is only a number. */
export const ManyLeftAlone: Story = {
  args: {
    restoredCount: 220,
    skippedStrings: Array.from({ length: 50 }, (_, index) => ({
      ...STRINGS[index % STRINGS.length]!,
      externalStringId: `many-${index}`,
    })),
    skippedCount: 120,
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "117 more" }));
    await waitFor(() => expect(canvas.getByText("And 70 more")).toBeVisible());
  },
};

export const LongText: Story = {
  args: {
    skippedStrings: [
      {
        externalStringId: "long",
        key: "settings.notifications.email.digest.description_when_nothing_happened_this_week",
        sourceText:
          "We send one email each morning with everything that happened in your projects, so you don't have to look for it yourself, unless nothing happened at all in the last seven days.",
        targetLocale: "de-DE",
        reason: "changed",
      },
      { ...STRINGS[1]!, sourceText: "متابعة الدفع", key: "checkout.continue" },
    ],
  },
};
