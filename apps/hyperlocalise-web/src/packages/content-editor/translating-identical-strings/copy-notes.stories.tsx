/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { ContentEditorMergedRowNotes } from "./copy-notes";
import type { StringCopy } from "./string-copies";

const copy = (id: string, key: string, extra: Partial<StringCopy> = {}): StringCopy => ({
  id,
  key,
  sourcePath: "locales/en/common.json",
  isLocked: false,
  ...extra,
});

const differentNotes = [
  copy("k1", "header.cta.start", { context: "Header button. Keep it short.", maxLength: 12 }),
  copy("k2", "footer.links.start", {
    context: "Footer link to the onboarding guide.",
    sourcePath: "locales/en/footer.json",
  }),
  copy("k3", "nav.start", { context: "Header button. Keep it short.", maxLength: 10 }),
];

const sharedNote = [
  copy("k1", "header.cta.start", { context: "Header button. Keep it short.", maxLength: 12 }),
  copy("k2", "nav.start", { context: "Header button. Keep it short." }),
];

const someWithoutNote = [
  copy("k1", "header.cta.start", { context: "Header button. Keep it short." }),
  copy("k2", "legacy.start"),
  copy("k3", "legacy.start.alt", { maxLength: 20 }),
];

const manyCopies = Array.from({ length: 14 }, (_, index) =>
  copy(`k${index + 1}`, `screen${index + 1}.cta.start`, {
    context: index % 2 === 0 ? "Primary call to action." : "Secondary link in body copy.",
    ...(index % 3 === 0 ? { maxLength: 16 } : {}),
  }),
);

const meta = {
  title: "CAT/Merged row context",
  component: ContentEditorMergedRowNotes,
  args: {
    copies: differentNotes,
    note: (
      <Text size="small" lineHeight="relaxed">
        Header button. Keep it short.
      </Text>
    ),
  },
  decorators: [
    (Story) => (
      <Box maxWidth="step" padding="2u">
        <Story />
      </Box>
    ),
  ],
  parameters: { controls: { exclude: ["copies", "note"] } },
} satisfies Meta<typeof ContentEditorMergedRowNotes>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DifferentNotes: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("The 3 copies merged into this row have different context notes."),
    ).toBeInTheDocument();
    await expect(canvas.getAllByText("Header button. Keep it short.")).toHaveLength(1);
    await expect(canvas.getByText("Footer link to the onboarding guide.")).toBeInTheDocument();
    await expect(canvas.getByText("12 chars max")).toBeInTheDocument();
    await expect(canvas.getByText("10 chars max")).toBeInTheDocument();
  },
};

export const SharedNote: Story = {
  args: { copies: sharedNote },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Used by 2 copies")).toBeInTheDocument();
    await expect(canvas.getAllByText("Header button. Keep it short.")).toHaveLength(1);
    await expect(canvas.queryByText(/have different context notes/)).toBeNull();
  },
};

export const SomeCopiesWithoutNote: Story = {
  args: { copies: someWithoutNote },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No context note")).toBeInTheDocument();
    await expect(canvas.getByText("Used by 2 copies")).toBeInTheDocument();
    await expect(canvas.getByText("20 chars max")).toBeInTheDocument();
  },
};

export const ManyCopies: Story = {
  args: { copies: manyCopies },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("Used by 7 copies")).toHaveLength(2);
  },
};

export const Loading: Story = {
  args: { copies: undefined, isLoading: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Header button. Keep it short.")).toBeInTheDocument();
  },
};

export const LoadFailed: Story = {
  args: { copies: undefined, isError: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Couldn't load the context notes of the other copies."),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Header button. Keep it short.")).toBeInTheDocument();
  },
};
