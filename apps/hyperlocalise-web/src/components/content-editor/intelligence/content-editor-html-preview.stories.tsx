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
import { useState } from "react";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";

import { Textarea } from "@/components/ui/textarea";
import type { ContentEditorVisualContextPreviewLoader } from "@/components/content-editor/shared/dependencies";
import { err, ok } from "@/lib/primitives/result/results";
import type { ContentEditorVisualContextAsset } from "@/packages/strings/describing-strings/visual-context";
import {
  htmlPreviewFileType,
  type HtmlPreviewBundle,
  type HtmlPreviewFile,
} from "@/lib/visual-context/html-preview-bundle";
import type { PreviewBundleManifest } from "@/lib/visual-context/preview-bundle-upload";

import { ContentEditorHtmlPreview } from "./content-editor-html-preview";

// A 4×4 blue PNG, standing in for a captured image.
const PATTERN_PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEklEQVR42mNk+M9Qz0AEYBxVSF8AAJ0nCAHn8VZhAAAAAElFTkSuQmCC",
  ),
  (char) => char.charCodeAt(0),
);

function storyBundle(
  manifest: PreviewBundleManifest,
  files: Record<string, string | Uint8Array>,
): HtmlPreviewBundle {
  const map = new Map<string, HtmlPreviewFile>();
  for (const [name, content] of Object.entries({ "manifest.json": "{}", ...files })) {
    const type = htmlPreviewFileType(name);
    if (!type) continue;
    const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
    map.set(name, { path: name, ...type, bytes });
  }
  return { manifest, files: map };
}

const checkoutCss = `
body { margin: 0; font-family: system-ui, sans-serif; background: #f8fafc; }
.checkout { display: flex; align-items: center; gap: 12px; padding: 24px; }
.btn { padding: 8px 16px; border-radius: 6px; white-space: nowrap; max-width: 160px; overflow: hidden; text-overflow: ellipsis; border: 0; font-size: 14px; }
.btn--primary { background: #2563eb url(images/pattern.png) no-repeat right 4px center; color: #fff; }
.hint { color: #475569; font-size: 13px; margin: 0; }
.mobile .checkout { flex-direction: column; align-items: stretch; }
`;

function checkoutPage(className: string) {
  return `<!DOCTYPE html><html lang="en" dir="ltr"><head><meta charset="utf-8">
<link rel="stylesheet" href="assets/checkout.css">
<script>window.parent.postMessage(document.body.innerText, "*")</script>
</head><body class="${className}"><div class="checkout">
<button class="btn btn--primary" data-hl-node="n1" onclick="steal()">Buy now</button>
<p class="hint" data-hl-node="n2">Free returns within 30 days</p>
<a class="btn" href="https://example.com/checkout" data-hl-node="n3">Buy now</a>
</div></body></html>`;
}

const checkoutNodes = [
  { id: "n1", key: "checkout.cta" },
  { id: "n2", key: "checkout.hint" },
  { id: "n3", key: "checkout.cta" },
];

/** One label whose button is narrow on small screens, captured at two widths. */
function payBundle(width: number) {
  return storyBundle(
    {
      source: { type: "storybook", screenId: "checkout--pay", title: "Checkout / Pay" },
      locale: "en",
      viewport: { width, height: 120 },
      nodes: [{ id: "pay", key: "checkout.cta" }],
    },
    {
      "index.html": `<!DOCTYPE html><html lang="en"><head><style>
body { margin: 0; padding: 24px; font: 16px/1.5 sans-serif; }
button { width: 280px; height: 40px; border: 0; border-radius: 8px; background: #2563eb; color: #fff; font: inherit; overflow: hidden; white-space: nowrap; }
@media (max-width: 600px) { button { width: 130px; } }
</style></head><body><button data-hl-node="pay">Buy now</button></body></html>`,
    },
  );
}

const bundles: Record<string, HtmlPreviewBundle> = {
  "rev-pay-mobile": payBundle(375),
  "rev-pay-desktop": payBundle(1280),
  "rev-desktop": storyBundle(
    {
      source: { type: "storybook", screenId: "checkout--default", title: "Checkout / Default" },
      locale: "en",
      viewport: { width: 1280, height: 200 },
      nodes: checkoutNodes,
    },
    {
      "index.html": checkoutPage("desktop"),
      "assets/checkout.css": checkoutCss,
      "assets/images/pattern.png": PATTERN_PNG,
    },
  ),
  "rev-mobile": storyBundle(
    {
      source: { type: "storybook", screenId: "checkout--default", title: "Checkout / Default" },
      locale: "en",
      viewport: { width: 375, height: 240 },
      nodes: checkoutNodes,
    },
    {
      "index.html": checkoutPage("mobile"),
      "assets/checkout.css": checkoutCss,
      "assets/images/pattern.png": PATTERN_PNG,
    },
  ),
  // Written by hand, not from Storybook: it renders through the same code.
  "rev-pricing": storyBundle(
    {
      source: { type: "html", screenId: "pricing-card", title: "Pricing card" },
      locale: "en",
      viewport: { width: 375, height: 260 },
      nodes: [
        { id: "plan-name", key: "pricing.plan" },
        { id: "plan-cta", key: "checkout.cta" },
      ],
    },
    {
      "index.html": `<!DOCTYPE html><html lang="en"><head><style>
body { margin: 0; font-family: system-ui, sans-serif; }
.card { width: 260px; margin: 24px auto; padding: 16px; border: 1px solid #e2e8f0; border-radius: 12px; background-image: url("images/pattern.png"); background-size: 4px; }
h2 { margin: 0 0 12px; background: #fff; }
button { width: 100%; height: 36px; border: 0; border-radius: 8px; background: #16a34a; color: #fff; overflow: hidden; white-space: nowrap; }
</style></head><body><section class="card"><h2 data-hl-node="plan-name">Pro</h2>
<button data-hl-node="plan-cta">Buy now</button></section></body></html>`,
      "images/pattern.png": PATTERN_PNG,
    },
  ),
  "rev-rich": storyBundle(
    {
      source: { type: "storybook", screenId: "promo--banner", title: "Promo / Banner" },
      locale: "en",
      viewport: { width: 375, height: 120 },
      nodes: [{ id: "n1", key: "checkout.cta" }],
    },
    {
      "index.html": `<p data-hl-node="n1">Buy <strong>now</strong> and save</p>`,
    },
  ),
};

function asset(
  revisionId: string,
  overrides: Partial<ContentEditorVisualContextAsset> = {},
): ContentEditorVisualContextAsset {
  const manifest = bundles[revisionId]!.manifest;
  return {
    captureId: revisionId,
    revisionId,
    revision: 1,
    mediaType: "html",
    source: manifest.source.type === "html" ? "upload" : "storybook",
    screenId: manifest.source.screenId,
    title: manifest.source.title ?? null,
    locale: manifest.locale,
    viewport: manifest.viewport,
    variant: "default",
    imageUrl: null,
    fallbackImageUrl: null,
    durationMs: null,
    occurrences: manifest.nodes
      .filter((node) => node.key === "checkout.cta")
      .map((node) => ({ kind: "html_node" as const, nodeId: node.id })),
    ...overrides,
  };
}

const loadPreview: ContentEditorVisualContextPreviewLoader = async (revisionId) => {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const bundle = bundles[revisionId];
  return bundle ? ok(bundle) : err({ code: "load_failed" });
};

const lookupString = (key: string) =>
  key === "checkout.hint"
    ? { sourceText: "Free returns within 30 days", targetText: "Retours gratuits sous 30 jours" }
    : key === "pricing.plan"
      ? { sourceText: "Pro", targetText: "Pro" }
      : undefined;

function PreviewWithDraft(props: {
  assets: ContentEditorVisualContextAsset[];
  initialDraft: string;
  targetLocale: string;
  loader?: ContentEditorVisualContextPreviewLoader;
}) {
  const [draft, setDraft] = useState(props.initialDraft);
  return (
    <div className="mx-auto max-w-md space-y-3 p-4">
      <Textarea
        aria-label="Draft translation"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <ContentEditorHtmlPreview
        assets={props.assets}
        sourceText="Buy now"
        targetText={draft}
        sourceLocale="en"
        targetLocale={props.targetLocale}
        loadPreview={props.loader ?? loadPreview}
        lookupString={lookupString}
      />
    </div>
  );
}

const meta = {
  title: "CAT/Visual Context/HTML Preview",
  component: PreviewWithDraft,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof PreviewWithDraft>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A key shown in two Storybook stories and a hand-written page, at two viewports. */
export const SharedKey: Story = {
  args: {
    assets: [asset("rev-desktop"), asset("rev-mobile"), asset("rev-pricing")],
    initialDraft: "Acheter maintenant",
    targetLocale: "fr",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText("Checkout / Default · 375×240");
    await waitFor(async () => {
      const doc = canvasElement.querySelector("iframe")?.contentDocument;
      await expect(doc?.querySelector('[data-hl-node="n1"]')?.textContent).toBe(
        "Acheter maintenant",
      );
      await expect(doc?.querySelector('[data-hl-node="n2"]')?.textContent).toBe(
        "Retours gratuits sous 30 jours",
      );
      await expect(doc?.documentElement.getAttribute("lang")).toBe("fr");
    });
  },
};

/** The same label is cut off on mobile and fits on desktop. Shortening it clears the warning. */
export const ClippedOnMobile: Story = {
  args: {
    assets: [asset("rev-pay-desktop"), asset("rev-pay-mobile")],
    initialDraft: "Zahlungspflichtig bestellen",
    targetLocale: "de",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const node = () =>
      canvasElement.querySelector("iframe")?.contentDocument?.querySelector("[data-hl-node]");
    const clipped = /cut off in 1 place in Checkout \/ Pay at 375×120/;

    await canvas.findByText(clipped, undefined, { timeout: 5000 });
    await expect(node()?.hasAttribute("data-hl-preview-warning")).toBe(true);

    // Desktop gets its own answer, and going back to mobile measures again.
    await userEvent.click(canvas.getByRole("button", { name: "1280×120" }));
    await expect(canvas.queryByText(clipped)).toBeNull();
    await canvas.findByText(/fits in 1 place in Checkout \/ Pay at 1280×120/, undefined, {
      timeout: 5000,
    });
    await expect(node()?.hasAttribute("data-hl-preview-warning")).toBe(false);
    await userEvent.click(canvas.getByRole("button", { name: "375×120" }));
    await expect(canvas.queryByText(/translation fits/)).toBeNull();
    await canvas.findByText(clipped, undefined, { timeout: 5000 });

    const draft = canvas.getByRole("textbox", { name: "Draft translation" });
    await userEvent.clear(draft);
    await userEvent.type(draft, "Kaufen");
    await canvas.findByText(/fits in 1 place in Checkout \/ Pay at 375×120/, undefined, {
      timeout: 5000,
    });
    await expect(node()?.hasAttribute("data-hl-preview-warning")).toBe(false);
    await expect(draft).toHaveFocus();

    // An edit drops the last draft's result and outline at once, before the next check.
    await fireEvent.change(draft, { target: { value: "Zahlungspflichtig bestellen" } });
    await expect(canvas.queryByText(/translation fits in/)).toBeNull();
    await canvas.findByText(clipped, undefined, { timeout: 5000 });
    await fireEvent.change(draft, { target: { value: "Zahlungspflichtig bestellen!" } });
    await expect(canvas.queryByText(clipped)).toBeNull();
    await expect(node()?.hasAttribute("data-hl-preview-warning")).toBe(false);
    await canvas.findByText(clipped, undefined, { timeout: 5000 });
  },
};

/** A right-to-left translation of a page written by hand. */
export const RightToLeft: Story = {
  args: {
    assets: [asset("rev-pricing")],
    initialDraft: "اشترِ الآن",
    targetLocale: "ar",
  },
};

/** The string's element holds formatted text, so the screenshot stands in. */
export const RichTextFallback: Story = {
  args: {
    assets: [asset("rev-rich")],
    initialDraft: "Achetez maintenant",
    targetLocale: "fr",
  },
};

/** The bundle could not be downloaded. Editing and approving are untouched. */
export const LoadFailed: Story = {
  args: {
    assets: [asset("rev-desktop")],
    initialDraft: "Acheter maintenant",
    targetLocale: "fr",
    loader: async () => err({ code: "load_failed" }),
  },
};
