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
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { IntlShape } from "react-intl";

import { PLURAL_FORM_FIELD_ATTRIBUTE } from "../editor/content-editor-plural-forms-condensed";
import { multilingualMessages as messages } from "./content-editor-multilingual.messages";

export type CellHighlight = "all" | "missing" | "needs_review" | "variants";
export type CellStatus =
  | "approved"
  | "needs_review"
  | "draft"
  | "rejected"
  | "unsaved"
  | "error"
  | "missing";

export const STATUS_BAR_CLASS_NAME: Record<CellStatus, string | null> = {
  approved: "bg-success-solid",
  needs_review: "bg-warning-solid",
  draft: "bg-muted-foreground/40",
  rejected: "bg-destructive-solid",
  unsaved: "bg-category-3-solid",
  error: "bg-destructive-solid",
  missing: null,
};

/** True when Tab (or Shift+Tab) has another plural form field to go to inside the cell. */
export function pluralFieldTakesTab(event: ReactKeyboardEvent<HTMLElement>) {
  const target = event.target as HTMLElement;
  if (!target.hasAttribute(PLURAL_FORM_FIELD_ATTRIBUTE)) return false;
  const fields = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(`[${PLURAL_FORM_FIELD_ATTRIBUTE}]`),
  ];
  const index = fields.indexOf(target);
  return event.shiftKey ? index > 0 : index < fields.length - 1;
}

export function cellStatus(input: {
  text?: string;
  status?: "draft" | "needs_review" | "approved" | "rejected";
  isApproved?: boolean;
  dirty?: boolean;
  error?: string | null;
}): CellStatus {
  if (input.error) return "error";
  if (input.dirty) return "unsaved";
  if (!input.text) return "missing";
  if (input.isApproved || input.status === "approved") return "approved";
  if (input.status === "rejected") return "rejected";
  if (input.status === "draft") return "draft";
  return "needs_review";
}

export function cellStatusLabel(intl: IntlShape, status: CellStatus) {
  switch (status) {
    case "approved":
      return intl.formatMessage(messages.approved);
    case "needs_review":
      return intl.formatMessage(messages.statusNeedsReview);
    case "draft":
      return intl.formatMessage(messages.statusDraft);
    case "rejected":
      return intl.formatMessage(messages.statusRejected);
    case "unsaved":
      return intl.formatMessage(messages.statusUnsaved);
    case "error":
      return intl.formatMessage(messages.failed);
    case "missing":
      return intl.formatMessage(messages.missing);
  }
}

export function matchesHighlight(highlight: CellHighlight, status: CellStatus, divergent: boolean) {
  switch (highlight) {
    case "all":
      return true;
    case "missing":
      return status === "missing";
    case "needs_review":
      return status === "needs_review" || status === "rejected";
    case "variants":
      return divergent;
  }
}
