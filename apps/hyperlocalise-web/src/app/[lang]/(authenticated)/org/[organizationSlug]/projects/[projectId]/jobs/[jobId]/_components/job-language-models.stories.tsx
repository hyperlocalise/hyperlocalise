"use client";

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

import { JobLanguageModels } from "./job-language-models";

const meta = {
  title: "App/Project/Jobs/Language models",
  component: JobLanguageModels,
  parameters: { layout: "padded" },
  args: {
    groups: [
      {
        model: { source: "managed", provider: "openai", id: "gpt-6-luna" },
        locales: ["fr-FR", "de-DE", "es-ES", "it-IT", "nl-NL", "pt-BR", "sv-SE"],
      },
      {
        model: { source: "managed", provider: "anthropic", id: "claude-sonnet-4-6" },
        locales: ["ja-JP", "ko-KR"],
      },
      { model: { source: "byok", provider: "deepl", id: "deepl" }, locales: ["pl-PL"] },
    ],
  },
} satisfies Meta<typeof JobLanguageModels>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
