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
import { useHotkeys } from "@/hooks/use-hotkeys";

import { CONTENT_EDITOR_SEGMENT_CHECKBOX_ATTRIBUTE } from "@/packages/content-editor/changing-strings/string-checkbox";

import { useContentEditorTmSearch } from "@/components/content-editor/intelligence/content-editor-tm-search-context";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { readSelectedText } from "@/components/content-editor/workspace/use-content-editor-chrome-hotkeys";

import {
  useContentEditorSegmentEditing,
  useContentEditorSegmentEditSelection,
} from "@/components/content-editor/segment/content-editor-segment-edits";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { getCatShortcutHotkey } from "./content-editor-keyboard-shortcuts";

/** The plain comment box carries the mark itself; the mention composer's editor sits inside it. */
export function isCommentInputFocused() {
  const activeElement = document.activeElement;
  return (
    activeElement instanceof HTMLElement &&
    activeElement.closest('[data-cat-comment-input="true"]') !== null
  );
}

/** A ticked string's box keeps focus after a click; approving then would act on another string. */
function isSegmentCheckboxFocused() {
  return Boolean(document.activeElement?.hasAttribute(CONTENT_EDITOR_SEGMENT_CHECKBOX_ATTRIBUTE));
}

/**
 * TipTap renders the target as contenteditable with `role="textbox"`. `react-hotkeys-hook` treats
 * `role="textbox"` as a form tag, so `enableOnFormTags: ["textbox"]` is required alongside
 * `enableOnContentEditable: true` for shortcuts to fire while typing in the target editor without
 * hijacking `<input>` or `<textarea>` fields.
 */
const WHILE_TYPING_OPTIONS = {
  enableOnFormTags: ["textbox"] as const,
  enableOnContentEditable: true,
  preventDefault: true,
};

const OUTSIDE_TEXT_OPTIONS = {
  enableOnFormTags: false,
  preventDefault: true,
} as const;

export function useContentEditorEditorHotkeys({
  hasPreviousSegment,
  hasNextSegment,
  canTriggerApprove,
  canTriggerSaveDraft = canTriggerApprove,
  canTriggerFindContext,
  canEditTarget = false,
  onPrevious,
  onNext,
  onPreviousUntranslated,
  onNextUntranslated,
  onApprove,
  onSaveDraft,
  onCopySource,
  onClearTarget,
  onAskQuestion,
}: {
  hasPreviousSegment: boolean;
  hasNextSegment: boolean;
  canTriggerApprove: boolean;
  /** Defaults to `canTriggerApprove`. A translator saves drafts without approving. */
  canTriggerSaveDraft?: boolean;
  canTriggerFindContext: boolean;
  canEditTarget?: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onPreviousUntranslated?: () => void;
  onNextUntranslated?: () => void;
  onApprove: () => void;
  onSaveDraft?: () => void;
  onCopySource?: () => void;
  onClearTarget?: () => void;
  onAskQuestion: () => void;
}) {
  useHotkeys(
    getCatShortcutHotkey("previous"),
    () => onPrevious(),
    { ...OUTSIDE_TEXT_OPTIONS, enabled: hasPreviousSegment },
    [hasPreviousSegment, onPrevious],
  );

  useHotkeys(
    getCatShortcutHotkey("next"),
    () => onNext(),
    { ...OUTSIDE_TEXT_OPTIONS, enabled: hasNextSegment },
    [hasNextSegment, onNext],
  );

  useHotkeys(
    getCatShortcutHotkey("previousUntranslated"),
    () => onPreviousUntranslated?.(),
    { ...OUTSIDE_TEXT_OPTIONS, enabled: Boolean(onPreviousUntranslated) },
    [onPreviousUntranslated],
  );

  useHotkeys(
    getCatShortcutHotkey("nextUntranslated"),
    () => onNextUntranslated?.(),
    { ...OUTSIDE_TEXT_OPTIONS, enabled: Boolean(onNextUntranslated) },
    [onNextUntranslated],
  );

  useHotkeys(
    getCatShortcutHotkey("approve"),
    (event) => {
      if (isCommentInputFocused() || isSegmentCheckboxFocused()) {
        return;
      }

      event.preventDefault();
      onApprove();
    },
    {
      enabled: canTriggerApprove,
      enableOnFormTags: true,
      enableOnContentEditable: true,
      // The comment box keeps ⌘↵ for itself, so prevent default only once we handle it.
      preventDefault: false,
    },
    [canTriggerApprove, onApprove],
  );

  useHotkeys(
    getCatShortcutHotkey("saveDraft"),
    () => {
      if (canTriggerSaveDraft) {
        onSaveDraft?.();
      }
    },
    // Swallow ⌘S even when saving is unavailable so the browser save dialog never opens.
    { ...WHILE_TYPING_OPTIONS, enableOnFormTags: true, enabled: Boolean(onSaveDraft) },
    [canTriggerSaveDraft, onSaveDraft],
  );

  useHotkeys(
    getCatShortcutHotkey("copySource"),
    () => {
      if (isCommentInputFocused()) {
        return;
      }
      onCopySource?.();
    },
    { ...WHILE_TYPING_OPTIONS, enabled: canEditTarget && Boolean(onCopySource) },
    [canEditTarget, onCopySource],
  );

  useHotkeys(
    getCatShortcutHotkey("clearTarget"),
    () => {
      if (isCommentInputFocused()) {
        return;
      }
      onClearTarget?.();
    },
    { ...WHILE_TYPING_OPTIONS, enabled: canEditTarget && Boolean(onClearTarget) },
    [canEditTarget, onClearTarget],
  );

  const ui = useOptionalCatWorkspace()?.ui;
  const tmSearch = useContentEditorTmSearch();
  const canSearchSelection = Boolean(ui && tmSearch);
  // With words selected, ⌘K searches for them in the Details search box; otherwise it finds context.
  useHotkeys(
    getCatShortcutHotkey("findContext"),
    () => {
      const selectedText = canSearchSelection ? readSelectedText() : "";
      if (selectedText && ui) {
        ui.requestTmSearch(selectedText);
        return;
      }
      if (canTriggerFindContext) {
        onAskQuestion();
      }
    },
    { ...OUTSIDE_TEXT_OPTIONS, enabled: canTriggerFindContext || canSearchSelection },
    [canTriggerFindContext, canSearchSelection, onAskQuestion, ui],
  );
}

/** Split and join the open segment, outside its text so typing is untouched. */
export function useContentEditorSegmentEditHotkeys(segment: ContentEditorSegment | null) {
  const segmentEditing = useContentEditorSegmentEditing();
  const selectSegment = useContentEditorSegmentEditSelection();
  const enabled = Boolean(segment && segmentEditing?.canEdit(segment) && !segmentEditing.isPending);
  useHotkeys(
    getCatShortcutHotkey("splitSegment"),
    () => {
      if (segment) {
        segmentEditing?.requestSplit(segment, selectSegment);
      }
    },
    { ...OUTSIDE_TEXT_OPTIONS, enabled },
    [segment, segmentEditing, selectSegment],
  );
  useHotkeys(
    getCatShortcutHotkey("joinSegmentWithNext"),
    () => {
      if (segment) {
        segmentEditing?.requestJoinNext(segment, selectSegment);
      }
    },
    { ...OUTSIDE_TEXT_OPTIONS, enabled },
    [segment, segmentEditing, selectSegment],
  );
}
