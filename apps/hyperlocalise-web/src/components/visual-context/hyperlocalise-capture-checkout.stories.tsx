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
import { useEffect, useInsertionEffect, useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

// A checkout for trying HTML previews from capture to editor. Each story has one thing that is
// hard to copy: a play function, a key shown twice, a key shared with another story, styles made
// at runtime, content outside the story's root, private data and a font that does not load.

const SOURCE_PATH = "lang/checkout.json";

/** Adds a rule the way CSS-in-JS libraries do in production: it is in no style tag's text. */
function useRuntimeStyle(rule: string) {
  useInsertionEffect(() => {
    const style = document.createElement("style");
    document.head.append(style);
    style.sheet?.insertRule(rule);
    return () => style.remove();
  }, [rule]);
}

function Address({ title, titleKey, lines }: { title: string; titleKey: string; lines: string }) {
  return (
    <section className="flex items-start justify-between gap-4 rounded-md border p-4">
      <div>
        <h3 className="text-sm font-medium" data-i18n-key={titleKey}>
          {title}
        </h3>
        <p className="text-muted-foreground text-sm" data-private>
          {lines}
        </p>
      </div>
      <Button size="sm" variant="outline" data-i18n-key="checkout.edit">
        Edit
      </Button>
    </section>
  );
}

function CheckoutPage() {
  const [note, setNote] = useState(false);
  const [shipping, setShipping] = useState<string | null>(null);
  useRuntimeStyle(
    ".checkout-savings { background: rgb(220 252 231); color: rgb(22 101 52); border-radius: 999px; padding: 2px 10px; }",
  );
  useEffect(() => {
    const timer = setTimeout(() => setShipping("Arrives Tuesday"), 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold" data-i18n-key="checkout.title">
        Review your order
      </h1>
      <Address title="Delivery" titleKey="checkout.delivery" lines="Ada Example, 1 Sample St" />
      <Address title="Payment" titleKey="checkout.payment" lines="Card ending 4242" />
      <p className="flex items-center gap-2 text-sm">
        <span className="checkout-savings" data-i18n-key="checkout.savings">
          You save $12
        </span>
        {shipping ? <span data-i18n-key="checkout.arrival">{shipping}</span> : null}
      </p>
      {note ? (
        <label className="flex flex-col gap-1 text-sm">
          <span data-i18n-key="checkout.noteLabel">Gift note</span>
          <Input defaultValue="Happy birthday, Grace" />
        </label>
      ) : (
        <Button variant="ghost" onClick={() => setNote(true)} data-i18n-key="checkout.addNote">
          Add a gift note
        </Button>
      )}
      <div className="w-32">
        <button
          type="button"
          className="h-9 w-full overflow-hidden rounded-md bg-primary-solid px-3 text-sm whitespace-nowrap text-primary-foreground"
          data-i18n-key="checkout.pay"
        >
          Pay now
        </button>
      </div>
      <div className="debug-bar text-xs">build 1234 token=debug-only</div>
    </main>
  );
}

const meta = {
  title: "Visual context/Capture checkout",
  component: CheckoutPage,
  parameters: {
    hyperlocalise: {
      viewports: [375, 1280],
      sourcePath: SOURCE_PATH,
      exclude: [".debug-bar"],
      redact: ["[data-private]"],
    },
  },
} satisfies Meta<typeof CheckoutPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** "Edit" is shown twice, and the delivery day arrives after the first render. */
export const Checkout: Story = {};

/** The play function opens the gift note, so its label is only there once it has run. */
export const WithGiftNote: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add a gift note" }));
    await expect(await canvas.findByText("Gift note")).toBeVisible();
  },
};

/** Shares `checkout.title` with the checkout. */
export const Receipt: Story = {
  render: () => (
    <aside className="w-64 rounded-md border p-4">
      <h2 className="truncate text-base font-semibold" data-i18n-key="checkout.title">
        Review your order
      </h2>
      <p className="text-sm" data-i18n-key="receipt.thanks">
        Thank you
      </p>
    </aside>
  ),
};

/** The dialog renders at the end of the page, outside the story's root. */
export const ConfirmPayment: Story = {
  parameters: {
    hyperlocalise: {
      viewports: [
        { width: 375, height: 667 },
        { width: 1280, height: 720 },
      ],
    },
  },
  render: () => (
    <Dialog open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <span data-i18n-key="confirm.title">Pay for this order?</span>
          </DialogTitle>
          <DialogDescription>
            <span data-i18n-key="confirm.hint">We charge your card once.</span>
          </DialogDescription>
        </DialogHeader>
        <Button data-i18n-key="checkout.pay">Pay now</Button>
      </DialogContent>
    </Dialog>
  ),
};

/** The font file does not exist, so the capture warns and the text uses the fallback. */
export const MissingFont: Story = {
  parameters: { hyperlocalise: { viewports: [375] } },
  render: () => (
    <>
      <style>{`@font-face { font-family: "Missing brand font"; src: url("/missing-brand-font.woff2") format("woff2"); }`}</style>
      <p
        style={{ fontFamily: '"Missing brand font", sans-serif' }}
        data-i18n-key="receipt.thanks"
      >
        Thank you
      </p>
    </>
  ),
};
