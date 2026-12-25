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

import { Row } from "@/components/ui/layout/row";

import { ProviderLogo, type ModelProvider } from "./provider-logo";

const PROVIDERS: ModelProvider[] = [
  "openai",
  "anthropic",
  "gemini",
  "groq",
  "mistral",
  "lara",
  "deepl",
  "google_translate",
];

const meta = {
  title: "Packages/AI/Choosing models/Provider Logo",
  component: ProviderLogo,
  tags: ["autodocs"],
  args: { provider: "openai", large: false },
} satisfies Meta<typeof ProviderLogo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It is decorative, so write the name beside it. */
export const Default: Story = {};

export const Providers: Story = {
  render: () => (
    <Row spacing="2u">
      {PROVIDERS.map((provider) => (
        <ProviderLogo key={provider} provider={provider} />
      ))}
    </Row>
  ),
};

/** `large` for a list where people choose a provider. */
export const Large: Story = {
  render: () => (
    <Row spacing="2u">
      {PROVIDERS.map((provider) => (
        <ProviderLogo key={provider} provider={provider} large />
      ))}
    </Row>
  ),
};
