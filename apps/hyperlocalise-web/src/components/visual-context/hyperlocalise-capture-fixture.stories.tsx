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

import { Button } from "@/components/ui/button";

// Fixture for the @hyperlocalise/storybook addon (apps/storybook-addon) and the Storybook
// capture runner. `apps/storybook-addon/scripts/verify-storybook.mjs` checks the settings each
// story resolves to, so update it with these stories.

function CheckoutCard({ withKeys }: { withKeys: boolean }) {
  const key = (name: string) => (withKeys ? { "data-i18n-key": name } : {});
  return (
    <div className="flex max-w-sm flex-col gap-3 rounded-lg border p-6">
      <h2 className="text-lg font-semibold" {...key("checkout.title")}>
        Review your order
      </h2>
      <p className="text-muted-foreground text-sm" {...key("checkout.hint")}>
        Free returns within 30 days
      </p>
      <p className="text-sm" data-testid="order-total">
        Total: $42.00
      </p>
      <Button data-testid="pay-button">Pay now</Button>
    </div>
  );
}

const meta = {
  title: "Visual context/Capture fixture",
  component: CheckoutCard,
  args: { withKeys: true },
  parameters: {
    // Inherited by every story below unless a story overrides it.
    hyperlocalise: {
      viewports: [375, 1280],
      sourcePath: "lang/en.json",
      variants: { dark: { globals: { theme: "dark" } } },
    },
  },
} satisfies Meta<typeof CheckoutCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Keys come from `data-i18n-key`; viewports, file and variants are inherited from the meta. */
export const DataAttributes: Story = {};

/** No data attributes: explicit selectors bind the keys, and the story overrides the viewports. */
export const ExplicitSelectors: Story = {
  args: { withKeys: false },
  parameters: {
    hyperlocalise: {
      viewports: [375, 768, 1440],
      bindings: {
        "checkout.pay": "[data-testid='pay-button']",
        "checkout.total": {
          selector: "[data-testid='order-total']",
          sourcePath: "lang/checkout.json",
        },
      },
      variants: { dark: null },
    },
  },
};

/** Captures two locales through the toolbar's `locale` global. */
export const Locales: Story = {
  parameters: {
    hyperlocalise: { locales: ["en", { locale: "vi", globals: { locale: "vi", theme: "light" } }] },
  },
};

/** Skipped by the capture runner. */
export const Disabled: Story = {
  parameters: { hyperlocalise: { disable: true } },
};

/** Invalid on purpose: the runner reports these problems instead of capturing. */
export const InvalidConfiguration: Story = {
  parameters: {
    hyperlocalise: {
      viewports: ["wide"],
      bindings: { "checkout.pay": "button[" },
    },
  },
};
