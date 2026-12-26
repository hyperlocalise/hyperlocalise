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
import { expect, fn, userEvent } from "storybook/test";

import { AlignFilesPage } from "./align-files-page";
import { AlignFilesStore } from "./store/align-files-store";

const rows = [
  { source: "Care instructions", target: "Consignes d’entretien", check: false },
  {
    source: "Rinse the filter under warm water every two weeks.",
    target: "Rincez le filtre à l’eau tiède toutes les deux semaines.",
    check: false,
  },
  {
    source: "Do not use soap.",
    target: "",
    check: true,
  },
  {
    source: "Let it dry for 24 hours before you put it back.",
    target: "Laissez-le sécher 24 heures avant de le remettre en place.",
    check: false,
  },
  { source: "Warranty", target: "Garantie de deux ans sur toutes les pièces", check: true },
];

function reviewStore() {
  const store = new AlignFilesStore({ sourceLocale: "en-US", targetLocale: "fr-FR" });
  store.setFile("target", new File(["x"], "manual-fr.docx"));
  store.showPairs({ sourceLocale: "en-US", targetLocale: "fr-FR", rows });
  return store;
}

const meta = {
  title: "Packages/Memories/Aligning files/Page",
  component: AlignFilesPage,
  args: {
    memory: {
      id: "memory-1",
      name: "Product UI",
      localeCoverage: ["en-US", "fr-FR"],
      canEdit: true,
    },
    isLoading: false,
    isRetrying: false,
    onRetry: fn(),
    memoryLink: <a href="#memory" />,
    onAlign: fn(async () => ({ sourceLocale: "en-US", targetLocale: "fr-FR", rows })),
    onImport: fn(async () => undefined),
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof AlignFilesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChooseFiles: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Align files" })).toBeDisabled();
  },
};

export const ReviewPairs: Story = {
  render: (args) => <AlignFilesPage {...args} store={reviewStore()} />,
  play: async ({ args, canvas }) => {
    await userEvent.type(
      canvas.getByLabelText("Translation of pair 3"),
      "N’utilisez pas de savon.",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Import 4 entries" }));
    await expect(args.onImport).toHaveBeenCalled();
  },
};

export const Loading: Story = { args: { memory: null, isLoading: true } };

export const NotLoaded: Story = {
  args: { memory: null, loadError: "The connection was lost." },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("The connection was lost.")).toBeVisible();
  },
};

export const ReadOnly: Story = {
  args: { memory: { id: "memory-1", name: "Product UI", localeCoverage: [], canEdit: false } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Align files" })).toBeNull();
  },
};
