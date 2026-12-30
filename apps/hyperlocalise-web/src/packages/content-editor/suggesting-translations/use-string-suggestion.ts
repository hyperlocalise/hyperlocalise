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
import { useEffect, useRef, useState } from "react";
import { useIntl } from "react-intl";

import { isOutOfCredit, type AiCost } from "@/components/ui/ai-cost";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useSmallAiCost } from "@/packages/ai/pricing-small-actions/small-ai-costs";
import { useContentEditorResults } from "@/packages/content-editor/showing-results/use-results";
import { isOutsidePluralFormField } from "@/packages/content-editor/translating-plurals/plural-form-field";
import { isCommentInputFocused } from "@/packages/content-editor/using-shortcuts/comment-input-focus";
import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import type {
  ContentEditorSegment,
  ContentEditorSegmentIntelligence,
} from "@/packages/strings/describing-strings/string-types";

import {
  AiSuggestionStore,
  type AiSuggestionFailure,
  type AiSuggestionWait,
} from "./suggestion-store";
import { suggestionsMessages as messages } from "./suggestions.messages";

/** The AI suggestion of the open string: how far it is, what it says, and what can be done with it. */
export type StringSuggestion = {
  text: string;
  /** In AI's own words. Not every engine gives one. */
  reason: string;
  matchCount: number;
  termCount: number;
  segment: Pick<
    ContentEditorSegment,
    "targetText" | "targetLocale" | "maxLength" | "messageFormat"
  >;
  /** The string has this text already. */
  isUsed: boolean;
  wait?: AiSuggestionWait;
  failure?: AiSuggestionFailure;
  isOpen: boolean;
  cost: AiCost | null;
  /** Left out where nobody can ask. */
  ask?: () => void;
  use: () => void;
  close: () => void;
  /** The one key and the one button: shows the suggestion, or asks for one. */
  show: () => void;
};

/** For identical strings with different translations, which show their suggestion themselves. */
export function useStringSuggestionState(store: AiSuggestionStore | undefined, segmentId: string) {
  // Reads a store through methods: the React Compiler would cache their answers.
  "use no memo";
  return {
    isWaiting: store?.isWaiting(segmentId) ?? false,
    failure: store?.failureOf(segmentId),
  };
}

/**
 * Null where the string takes no suggestion. While it does, Alt+0 asks for one, and Alt+0 again puts
 * it in.
 */
export function useStringSuggestion({
  enabled,
  store,
  segment,
  intelligence,
  onUse,
  onGenerate,
  onTargetChange,
}: {
  enabled: boolean;
  /** The suggestions of the open file. Without it the string keeps its own. */
  store?: AiSuggestionStore;
  segment: ContentEditorSegment;
  intelligence: ContentEditorSegmentIntelligence | null;
  onUse?: () => void;
  onGenerate?: () => void;
  onTargetChange: (value: string) => void;
}): StringSuggestion | null {
  // Reads a store through methods: the React Compiler would cache their answers.
  "use no memo";
  const intl = useIntl();
  const results = useContentEditorResults();
  const cost = useSmallAiCost("suggestion");
  const [ownStore] = useState(() => new AiSuggestionStore());
  const suggestions = store ?? ownStore;
  const { id: segmentId, targetText } = segment;

  // Undo brings back the text from before, so it goes once someone writes on.
  const changesSinceUse = useRef<number | null>(null);
  useEffect(() => {
    if (changesSinceUse.current === null) return;
    changesSinceUse.current += 1;
    if (changesSinceUse.current > 1) {
      changesSinceUse.current = null;
      results.clear();
    }
  }, [results, targetText]);

  const text = intelligence?.aiSuggestion?.trim() ?? "";
  const wait = suggestions.waitOf(segmentId);
  const failure = suggestions.failureOf(segmentId);
  const isOpen = suggestions.isOpen(segmentId);
  const isUsed = text !== "" && text === targetText.trim();

  const ask = () => {
    suggestions.open(segmentId);
    if (!isOutOfCredit(cost)) onGenerate?.();
  };
  const use = () => {
    suggestions.close(segmentId);
    changesSinceUse.current = 0;
    onUse?.();
    results.showOnString(segmentId, {
      title: intl.formatMessage(messages.suggestionUsed),
      action: {
        label: intl.formatMessage(messages.undoSuggestion),
        onClick: () => {
          changesSinceUse.current = null;
          results.clear();
          onTargetChange(targetText);
        },
      },
    });
  };
  const show = () => {
    if (wait || text || failure || !onGenerate) suggestions.open(segmentId);
    else ask();
  };

  useHotkeys(
    getCatShortcutHotkey("aiSuggestion"),
    () => {
      if (isCommentInputFocused()) return;
      if (isOpen && !wait && text && !isUsed) use();
      else if (isOpen && !wait && onGenerate) ask();
      else show();
    },
    {
      enabled,
      enableOnFormTags: ["textbox", "textarea"],
      ignoreEventWhen: (event) => isOutsidePluralFormField(event.target),
      enableOnContentEditable: true,
      preventDefault: true,
    },
  );

  if (!enabled) return null;
  return {
    text,
    reason: intelligence?.aiReasoning?.trim() ?? "",
    matchCount: intelligence?.translationMemoryMatches?.length ?? 0,
    termCount: intelligence?.glossaryTerms?.length ?? 0,
    segment,
    isUsed,
    wait,
    failure,
    isOpen,
    cost,
    ask: onGenerate ? ask : undefined,
    use,
    close: () => suggestions.close(segmentId),
    show,
  };
}
