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
import { CheckIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { FormattedMessage } from "react-intl";

import { isCommentInputFocused } from "@/components/content-editor/editor/content-editor-editor-hotkeys";
import { getCatShortcutHotkey } from "@/components/content-editor/editor/content-editor-keyboard-shortcuts";
import { contentEditorIntelligencePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorTranslationMemoryMatch } from "@/components/content-editor/shared/types";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import { TM_MATCH_SHORTCUTS } from "./content-editor-tm-match-list";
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
      enableOnFormTags: ["textbox"],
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
    <AlertDialog
      open={pendingLowMatch !== null}
      onOpenChange={(open) => {
        if (!open) {
          setPendingLowMatch(null);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <FormattedMessage {...contentEditorIntelligencePanelMessages.lowMatchConfirmTitle} />
          </AlertDialogTitle>
          <AlertDialogDescription>
            {pendingLowMatch ? (
              <FormattedMessage
                {...contentEditorIntelligencePanelMessages.lowMatchConfirmDescription}
                values={{ matchPercent: pendingLowMatch.matchPercent }}
              />
            ) : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            <FormattedMessage {...contentEditorIntelligencePanelMessages.cancel} />
          </AlertDialogCancel>
          <AlertDialogAction onClick={confirmLowMatchApply}>
            <CheckIcon data-icon="inline-start" />
            <FormattedMessage {...contentEditorIntelligencePanelMessages.lowMatchConfirmAction} />
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { applyMatch, confirmDialog };
}
