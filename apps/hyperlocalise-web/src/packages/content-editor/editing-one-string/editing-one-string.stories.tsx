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
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorEditorSourceSection } from "./source-section";
import { ContentEditorEditorHeader } from "./string-header";
import { ContentEditorEditorActions } from "./translation-buttons";
import { ContentEditorEditorTargetSection } from "./translation-section";

const segment: ContentEditorSegment = {
  id: "checkout-pay",
  index: 0,
  key: "checkout.pay",
  sourceText: "Pay {amount} now",
  targetText: "Payer {amount} maintenant",
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
  status: "needs_review",
  sourcePath: "app/checkout.json",
};

function form(category: string, sourceText: string, targetText: string): ContentEditorSegment {
  return {
    ...segment,
    id: category,
    key: `items.${category}`,
    sourceText,
    targetText,
    pluralCategory: category,
    pluralBase: "items",
  };
}

type Args = {
  segment: ContentEditorSegment;
  pluralForms?: ContentEditorSegment[];
  canEdit: boolean;
  isLoading: boolean;
  onApprove: () => void;
  onSaveDraft: () => void;
  onNext: () => void;
};

/** The parts as the editor puts them together, without its checks and comments. */
function OneString({ segment: string, pluralForms, canEdit, isLoading, ...actions }: Args) {
  const [text, setText] = useState(string.targetText);
  const current = { ...string, targetText: text };
  return (
    <Rows spacing="2u">
      <ContentEditorEditorHeader
        segment={current}
        segmentPosition={2}
        totalSegments={48}
        isTargetDirty={text !== string.targetText}
        hasPreviousSegment={false}
        hasNextSegment
        isMac
        onPrevious={fn()}
        onNext={actions.onNext}
        canEditTranslations
        onToggleLocked={fn()}
      />
      <ContentEditorEditorSourceSection
        sourceText={string.sourceText}
        targetText={text}
        sourceLocale={string.sourceLocale}
        segmentKey={string.key}
        sourcePath={string.sourcePath}
      />
      <ContentEditorEditorTargetSection
        segment={current}
        canEditTarget={canEdit}
        isLoading={isLoading}
        onTargetChange={setText}
        pluralForms={pluralForms}
        onPluralFormChange={pluralForms ? fn() : undefined}
        onCopySource={() => setText(string.sourceText)}
        onClearTarget={() => setText("")}
      />
      <ContentEditorEditorActions
        primaryActionLabel="Approve"
        isMac
        canTriggerApprove={canEdit && text.length > 0}
        isApproving={false}
        isSavingDraft={false}
        onApprove={actions.onApprove}
        onSaveDraft={actions.onSaveDraft}
      />
    </Rows>
  );
}

const meta = {
  title: "Packages/Content editor/Editing one string",
  component: OneString,
  args: {
    segment,
    canEdit: true,
    isLoading: false,
    onApprove: fn(),
    onSaveDraft: fn(),
    onNext: fn(),
  },
} satisfies Meta<typeof OneString>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText("02 / 48")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Previous segment" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: /^Clear/ }));
    await expect(canvas.getByRole("button", { name: /^Approve/ })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: /^Copy source/ }));
    await userEvent.click(canvas.getByRole("button", { name: /^Approve/ }));
    await expect(args.onApprove).toHaveBeenCalled();
  },
};

export const Locked: Story = {
  args: { segment: { ...segment, isLocked: true, status: "reviewed" }, canEdit: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /^Approve/ })).toBeDisabled();
    // Only the box is grey. The translation is as dark as the source above it.
    const translation = getComputedStyle(canvas.getByRole("textbox")).color;
    await expect(translation).toBe(getComputedStyle(canvas.getByText("Pay")).color);
  },
};

/** Each form of the plural is a key of its own. */
export const PluralForms: Story = {
  args: {
    segment: form("one", "%d item", "%d article"),
    pluralForms: [form("one", "%d item", "%d article"), form("other", "%d items", "")],
  },
};

/** Plural forms that people can read, not change. */
export const LockedPluralForms: Story = {
  args: {
    ...PluralForms.args,
    canEdit: false,
    pluralForms: [form("one", "%d item", "%d article"), form("other", "%d items", "%d articles")],
  },
};

export const Loading: Story = { args: { isLoading: true } };

/** A long key and path, and a text without spaces. */
export const WorstCase: Story = {
  args: {
    canEdit: false,
    segment: {
      ...segment,
      key: "settings.notifications.email.weekly_summary.unsubscribe_confirmation.description_for_administrators",
      sourcePath:
        "packages/customer-portal/src/locales/enterprise/2026/settings/notifications/en-US.json",
      sourceText:
        "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft {companyName}",
      targetText: "",
      isHidden: true,
      isLocked: true,
      sourceReviewPending: true,
    },
  },
};
