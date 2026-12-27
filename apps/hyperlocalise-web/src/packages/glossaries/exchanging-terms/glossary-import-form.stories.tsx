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

import { wideInspectionFixture } from "./glossary-exchange.fixture";
import { GlossaryImportForm } from "./glossary-import-form";
import { GlossaryImportStore } from "./glossary-import-store";

function withTmsPicked() {
  const store = new GlossaryImportStore();
  store.setSource("tms");
  store.setTmsGlossaryId("11");
  return store;
}

const meta = {
  title: "Packages/Glossaries/Exchanging terms/Import form",
  component: GlossaryImportForm,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    store: new GlossaryImportStore(),
    glossaryName: "Product terminology",
    conceptCount: 12,
    backLink: <a href="/org/acme/glossaries/glossary-1" />,
    canManage: true,
    tmsGlossaries: {
      provider: "Crowdin",
      glossaries: [
        { externalId: "11", name: "Storefront terms", termCount: 240 },
        { externalId: "12", name: "Legal" },
      ],
    },
    onRetryTms: fn(),
    onUpload: fn(async () => ({ reportId: "run-1", inspection: wideInspectionFixture })),
    onPreview: fn(async () => {}),
  },
} satisfies Meta<typeof GlossaryImportForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => <GlossaryImportForm {...args} store={new GlossaryImportStore()} />,
  play: async ({ args, canvas, canvasElement }) => {
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    // The file input is hidden behind its button.
    await userEvent.upload(input, new File(["en\nCheckout\n"], "terms.csv"), {
      pointerEventsCheck: 0,
    });
    await expect(await canvas.findByText(/^2 columns have no match/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Preview import" }));
    await waitFor(() => expect(args.onPreview).toHaveBeenCalledOnce());
  },
};

/** All of it was sent, and the server reads the columns. */
export const Uploading: Story = {
  args: {
    onUpload: fn(() => new Promise<never>(() => {})),
    uploadProgress: { state: "finishing" },
  },
  render: (args) => <GlossaryImportForm {...args} store={new GlossaryImportStore()} />,
  play: async ({ canvas, canvasElement }) => {
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(input, new File(["en\nCheckout\n"], "terms.csv"), {
      pointerEventsCheck: 0,
    });
    await expect(await canvas.findByText("terms.csv")).toBeInTheDocument();
    await expect(canvas.getByText(/Finishing/)).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Preview import" })).toBeDisabled();
  },
};

export const FromTms: Story = {
  args: {
    store: withTmsPicked(),
    onPreview: fn(async () => {
      throw new Error("Crowdin didn't answer.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Preview import" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Crowdin didn't answer.");
  },
};

export const ReadOnly: Story = { args: { canManage: false } };
