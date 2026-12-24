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
import { http, HttpResponse } from "msw";
import { expect, userEvent } from "storybook/test";

import { TmAlignStore } from "../store/tm-align-store";
import { TmAlignPageContent } from "./tm-align-page-content";

const memoryId = "11111111-1111-4111-8111-111111111111";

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
  const store = new TmAlignStore({ sourceLocale: "en-US", targetLocale: "fr-FR" });
  store.setFile("target", new File(["x"], "manual-fr.docx"));
  store.showPairs({ sourceLocale: "en-US", targetLocale: "fr-FR", rows });
  return store;
}

const meta = {
  title: "App/TranslationMemories/Align",
  component: TmAlignPageContent,
  args: { organizationSlug: "acme", memoryId },
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true },
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/translation-memories/:memoryId", () =>
          HttpResponse.json({
            memory: {
              id: memoryId,
              name: "Product UI",
              localeCoverage: ["en-US", "fr-FR"],
              capabilities: { edit: { allowed: true, reason: null } },
            },
          }),
        ),
      ],
    },
  },
} satisfies Meta<typeof TmAlignPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChooseFiles: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Align files" })).toBeDisabled();
  },
};

export const ReviewPairs: Story = {
  render: (args) => <TmAlignPageContent {...args} store={reviewStore()} />,
  play: async ({ canvas }) => {
    await userEvent.type(
      await canvas.findByLabelText("Translation of pair 3"),
      "N’utilisez pas de savon.",
    );
    await expect(canvas.getByRole("button", { name: "Import 4 entries" })).toBeEnabled();
  },
};
