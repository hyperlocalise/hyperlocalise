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
import { expect, fn, waitFor } from "storybook/test";

import {
  blockedReplaceReportFixture,
  previewReportFixture,
  unchangedPreviewReportFixture,
} from "./glossary-exchange.fixture";
import { GlossaryImportReview } from "./glossary-import-review";

const meta = {
  title: "Packages/Glossaries/Exchanging terms/Import review",
  component: GlossaryImportReview,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    run: previewReportFixture.report,
    glossaryName: "Product terminology",
    backLink: <a href="/org/acme/glossaries/glossary-1" />,
    newImportLink: <a href="/org/acme/glossaries/glossary-1/imports/new" />,
    renderRunLink: (runId, props) => (
      <a href={`/org/acme/glossaries/glossary-1/imports/${runId}`} {...props} />
    ),
    onCommit: fn(async () => {}),
  },
} satisfies Meta<typeof GlossaryImportReview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Import 2 concepts" }));
    await waitFor(() => expect(args.onCommit).toHaveBeenCalledOnce());
  },
};

export const NotStarted: Story = {
  args: {
    onCommit: fn(async () => {
      throw new Error("The glossary has changed since this preview.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Import 2 concepts" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(/has changed since/);
    await expect(canvas.getByRole("button", { name: "Import 2 concepts" })).toBeEnabled();
  },
};

export const WithoutChanges: Story = { args: { run: unchangedPreviewReportFixture.report } };

export const BlockedReplace: Story = { args: { run: blockedReplaceReportFixture.report } };

export const Preparing: Story = {
  args: { run: { ...previewReportFixture.report, status: "running", preview: undefined } },
};

export const Failed: Story = {
  args: { run: { ...previewReportFixture.report, status: "failed", errorMessage: "No rows." } },
};

export const AlreadyImported: Story = {
  args: { run: { ...previewReportFixture.report, committedRunId: "run-2" } },
};

/** The terms are imported, but some of their pictures can't be. */
export const PicturesLeftOut: Story = {
  args: {
    run: {
      ...previewReportFixture.report,
      preview: {
        ...previewReportFixture.report.preview!,
        skipped: [],
        pictures: [
          { sourceRow: null, term: "Bezel", code: "picture_missing", message: "Missing." },
          { sourceRow: null, term: "Crown", code: "picture_too_large", message: "Too large." },
        ],
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Pictures left out" })).toBeVisible();
    await expect(canvas.getByText(/^The picture isn't in the file\./)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Import 2 concepts" })).toBeEnabled();
  },
};
