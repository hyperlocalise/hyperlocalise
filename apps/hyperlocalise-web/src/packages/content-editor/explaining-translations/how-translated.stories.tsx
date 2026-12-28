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
import { expect, fn, userEvent, within } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { MatchScore } from "@/components/ui/match-score";

import { AiMark } from "./ai-mark";
import { HowTranslated } from "./how-translated";
import { HowTranslatedSkeleton } from "./how-translated-skeleton";
import { howTranslated, MISSED_TERM } from "./how-translated.fixture";

const meta = {
  title: "Content editor/How it was translated",
  component: HowTranslated,
  args: { how: MISSED_TERM, sourceLocale: "en-US", targetLocale: "vi" },
  decorators: [
    (Story) => (
      <div style={{ width: 352 }}>
        <Box padding="2u">
          <Story />
        </Box>
      </div>
    ),
  ],
} satisfies Meta<typeof HowTranslated>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MissedATerm: Story = {};

export const MissedSeveralTerms: Story = {
  args: {
    how: howTranslated({
      checks: ["glossary_term"],
      glossaryTerms: [
        { source: "review", target: "lượt duyệt", forbidden: false, followed: false },
        { source: "user", target: "người dùng", forbidden: true, followed: false },
        { source: "client", target: "khách", forbidden: true, followed: true },
      ],
    }),
  },
};

export const OnlyTheText: Story = {
  args: {
    how: howTranslated({ checks: ["text_only"] }),
    contextActions: (
      <>
        <Button variant="outline" size="xs">
          Find context
        </Button>
        <Button variant="outline" size="xs">
          New query
        </Button>
      </>
    ),
  },
};

export const ChangedByAPerson: Story = {
  args: {
    how: howTranslated({
      origin: "machine_post_edited",
      originalText: "Chép nguồn",
      edit: { name: "Linh Tran", at: "2026-12-27T09:02:00Z" },
      glossaryTerms: [{ source: "source", target: "nguồn", forbidden: false, followed: true }],
      guidelines: [{ title: "Product voice", version: 3, mandatory: true }],
      projectContext: "A tool where teams review and approve translations.",
    }),
  },
};

export const SourceChangedAfter: Story = {
  args: {
    how: howTranslated({
      checks: ["source_changed"],
      earlierSourceText: "Download invoice",
      glossaryTerms: [{ source: "invoice", target: "hóa đơn", forbidden: false, followed: true }],
    }),
  },
};

export const TranslationEngine: Story = {
  args: {
    how: howTranslated({
      machineTranslation: true,
      model: { provider: "lara", model: "lara" },
    }),
  },
};

export const NotSaved: Story = { args: { how: howTranslated({ saved: false, model: null }) } };

export const FromMemory: Story = {
  args: { how: howTranslated({ origin: "memory", model: null, memoryMatchPercent: 100 }) },
};

export const ByAPerson: Story = { args: { how: howTranslated({ origin: "human", model: null }) } };

export const NoTranslation: Story = { args: { how: null } };

export const Loading: Story = { render: () => <HowTranslatedSkeleton /> };

const LONG = "Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichenverordnung";

export const LongText: Story = {
  args: {
    targetLocale: "de",
    how: howTranslated({
      checks: ["glossary_term"],
      glossaryTerms: [{ source: LONG, target: LONG, forbidden: false, followed: false }],
      matches: [{ source: LONG, target: LONG, matchPercent: 71, memoryName: LONG }],
      guidelines: [{ title: LONG, version: 12, mandatory: true, omitted: true }],
      projectContext: `${LONG} `.repeat(6).trim(),
    }),
  },
};

const onOpen = fn();

/** The mark in a row's Match column, for each state. */
export const RowMark: Story = {
  render: () => (
    <Box display="flex" spacing="2u">
      {(["plain", "edited", "check"] as const).map((state) => (
        <div key={state} className="relative flex h-10 w-12 justify-center">
          <span>
            <MatchScore percent={92} size="xs" />
          </span>
          <AiMark state={state} inTabOrder onOpen={onOpen} />
        </div>
      ))}
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const mark = within(canvasElement).getByRole("button", { name: /something to check/ });
    await userEvent.click(mark);
    await expect(onOpen).toHaveBeenCalled();
  },
};
