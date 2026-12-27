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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CheckIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { FormattedMessage } from "react-intl";

import { isOutsidePluralFormField } from "@/packages/content-editor/translating-plurals/plural-form-field";
import { isCommentInputFocused } from "@/packages/content-editor/using-shortcuts/comment-input-focus";
import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { tmMatchesMessages } from "./tm-matches.messages";
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";

import { TM_MATCH_SHORTCUTS } from "./tm-match-list";
import { requiresLowMatchConfirmation } from "./tm-match-quality";

const TM_MATCH_SHORTCUT_DIGITS = ["Digit1", "Digit2", "Digit3"];

/**
 * Using a TM match: a weak match (under 70%) is confirmed first. With `hotkeys`, 1–3 use the
 * first three matches. Returns how to use a match and the confirmation dialog to render.
 */
export function useContentEditorTmMatchUse({
  matches,
  onUse,
  hotkeys,
}: {
  matches: readonly ContentEditorTranslationMemoryMatch[] | undefined;
  /** Left out where the string can't be edited: matches can't be used. */
  onUse: ((match: ContentEditorTranslationMemoryMatch) => void) | undefined;
  /** Registers the 1–3 shortcuts; off while the matches are loading. */
  hotkeys: boolean;
}): {
  applyMatch: (match: ContentEditorTranslationMemoryMatch) => void;
  confirmDialog: ReactNode;
} {
  const [pendingLowMatch, setPendingLowMatch] =
    useState<ContentEditorTranslationMemoryMatch | null>(null);

  function applyMatch(match: ContentEditorTranslationMemoryMatch) {
    if (!onUse) {
      return;
    }
    if (requiresLowMatchConfirmation(match.matchPercent)) {
      setPendingLowMatch(match);
      return;
    }
    onUse(match);
  }

  const shortcutsOn =
    hotkeys && Boolean(onUse) && pendingLowMatch === null && Boolean(matches?.length);
  useHotkeys(
    TM_MATCH_SHORTCUTS.map((shortcut) => getCatShortcutHotkey(shortcut)).join(", "),
    (event) => {
      if (isCommentInputFocused()) {
        return;
      }
      const index = TM_MATCH_SHORTCUT_DIGITS.indexOf(event.code);
      const match = index >= 0 ? matches?.[index] : undefined;
      if (match) {
        applyMatch(match);
      }
    },
    {
      enabled: shortcutsOn,
      // The translation box is a `textbox`; the fields of a plural are plain text areas.
      enableOnFormTags: ["textbox", "textarea"],
      ignoreEventWhen: (event) => isOutsidePluralFormField(event.target),
      enableOnContentEditable: true,
      preventDefault: true,
    },
    [shortcutsOn, matches, onUse],
  );

  function confirmLowMatchApply() {
    if (pendingLowMatch && onUse) {
      onUse(pendingLowMatch);
    }
    setPendingLowMatch(null);
  }

  const confirmDialog = (
    <ConfirmDialog
      open={pendingLowMatch !== null}
      onOpenChange={(open) => {
        if (!open) {
          setPendingLowMatch(null);
        }
      }}
      title={<FormattedMessage {...tmMatchesMessages.lowMatchConfirmTitle} />}
      description={
        pendingLowMatch ? (
          <FormattedMessage
            {...tmMatchesMessages.lowMatchConfirmDescription}
            values={{ matchPercent: pendingLowMatch.matchPercent }}
          />
        ) : null
      }
      cancelLabel={<FormattedMessage {...tmMatchesMessages.cancel} />}
      confirmLabel={<FormattedMessage {...tmMatchesMessages.lowMatchConfirmAction} />}
      icon={CheckIcon}
      onConfirm={confirmLowMatchApply}
    />
  );

  return { applyMatch, confirmDialog };
}
