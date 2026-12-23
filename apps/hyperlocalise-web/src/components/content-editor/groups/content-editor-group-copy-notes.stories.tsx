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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { expect, fn, within, waitFor } from "storybook/test";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { CatGroupOccurrence, CatGroupVariant } from "@/lib/go-svc/go-svc-cat-groups.types";

import { ContentEditorMergedRowContext } from "./content-editor-group-copy-notes";
import { ContentEditorGroupingProvider } from "./content-editor-grouping-context";

const copy = (
  id: string,
  key: string,
  extra: Partial<CatGroupOccurrence> = {},
): CatGroupOccurrence => ({
  id,
  key,
  sourcePath: "locales/en/common.json",
  isLocked: false,
  ...extra,
});

const untranslated = (occurrences: CatGroupOccurrence[]): CatGroupVariant[] => [
  { text: "", isApproved: false, occurrences },
];

const differentNotes = untranslated([
  copy("k1", "header.cta.start", { context: "Header button. Keep it short.", maxLength: 12 }),
  copy("k2", "footer.links.start", {
    context: "Footer link to the onboarding guide.",
    sourcePath: "locales/en/footer.json",
  }),
  copy("k3", "nav.start", { context: "Header button. Keep it short.", maxLength: 10 }),
]);

const sharedNote = untranslated([
  copy("k1", "header.cta.start", { context: "Header button. Keep it short.", maxLength: 12 }),
  copy("k2", "nav.start", { context: "Header button. Keep it short." }),
]);

const someWithoutNote = untranslated([
  copy("k1", "header.cta.start", { context: "Header button. Keep it short." }),
  copy("k2", "legacy.start"),
  copy("k3", "legacy.start.alt", { maxLength: 20 }),
]);

const manyCopies = untranslated(
  Array.from({ length: 14 }, (_, index) =>
    copy(`k${index + 1}`, `screen${index + 1}.cta.start`, {
      context: index % 2 === 0 ? "Primary call to action." : "Secondary link in body copy.",
      ...(index % 3 === 0 ? { maxLength: 16 } : {}),
    }),
  ),
);

type StoryProps = {
  /** What the variants request answers; `"loading"` never settles, `"error"` rejects. */
  response: CatGroupVariant[] | "loading" | "error";
  occurrenceCount: number;
  view: "grouped" | "individual";
  /** The row's own note, as the Context section shows it. */
  rowNote: string;
};

function MergedRowContextStory({ response, occurrenceCount, view, rowNote }: StoryProps) {
  const groupVariants =
    response === "loading"
      ? fn(() => new Promise<never>(() => {}))
      : response === "error"
        ? fn().mockRejectedValue(new Error("unavailable"))
        : fn().mockResolvedValue({ variants: response });
  const client = { cat: { groupVariants } } as unknown as GoSvcClient;
  // Each story gets its own cache, so stories do not show each other's copies.
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ContentEditorGroupingProvider
        value={{
          view,
          preference: null,
          changeView: fn(),
          client,
          organizationSlug: "acme",
          projectId: "p1",
          sourcePath: "*",
          canEdit: true,
          saveVariant: fn().mockResolvedValue(undefined),
        }}
      >
        <div className="w-[22rem] p-4">
          <ContentEditorMergedRowContext
            segmentId="k1"
            occurrenceCount={occurrenceCount}
            locale="fr-FR"
            note={<p className="text-sm leading-relaxed text-foreground">{rowNote}</p>}
          />
        </div>
      </ContentEditorGroupingProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "CAT/Merged row context",
  component: MergedRowContextStory,
  args: {
    response: differentNotes,
    occurrenceCount: 3,
    view: "grouped",
    rowNote: "Header button. Keep it short.",
  },
  parameters: { controls: { exclude: ["response"] } },
} satisfies Meta<typeof MergedRowContextStory>;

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
  args: { response: sharedNote, occurrenceCount: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Used by 2 copies")).toBeInTheDocument();
    await expect(canvas.getAllByText("Header button. Keep it short.")).toHaveLength(1);
    await expect(canvas.queryByText(/have different context notes/)).toBeNull();
  },
};

export const SomeCopiesWithoutNote: Story = {
  args: { response: someWithoutNote },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No context note")).toBeInTheDocument();
    await expect(canvas.getByText("Used by 2 copies")).toBeInTheDocument();
    await expect(canvas.getByText("20 chars max")).toBeInTheDocument();
  },
};

export const ManyCopies: Story = {
  args: { response: manyCopies, occurrenceCount: 14 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(async () =>
      expect(await canvas.findAllByText("Used by 7 copies")).toHaveLength(2),
    );
  },
};

export const Loading: Story = {
  args: { response: "loading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Header button. Keep it short.")).toBeInTheDocument();
  },
};

export const LoadFailed: Story = {
  args: { response: "error" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Could not load the context notes of the other copies."),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Header button. Keep it short.")).toBeInTheDocument();
  },
};

export const NotMerged: Story = {
  args: { occurrenceCount: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Header button. Keep it short.")).toBeInTheDocument();
    await expect(canvas.queryByRole("list")).toBeNull();
  },
};

export const IndividualView: Story = {
  args: { view: "individual" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("list")).toBeNull();
  },
};
