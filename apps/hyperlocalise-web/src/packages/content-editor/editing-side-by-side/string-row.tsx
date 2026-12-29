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
import type { UploadMediaFile } from "@/packages/content-editor/translating-media/upload-media-file";
import { contentLang, needsLargerText } from "@/lib/i18n/content-language";
import { formatLockedStringReason } from "@/packages/strings/describing-strings/locked-string-reason";
import { LockedIcon, LockedMark, LockedNote } from "@/components/ui/locked";
import { PadlockIcon, OpenPadlockIcon } from "@/components/ui/app-icons";
import {
  stringOverLimit,
  withCurrentLength,
} from "@/packages/strings/describing-strings/length-limit";
import { withoutSaveFailureChecks } from "@/packages/strings/describing-strings/string-types";
import { useSplitAndJoinShortcuts } from "@/packages/content-editor/changing-strings/use-split-and-join-shortcuts";
import { ContentEditorSideBySideAiSuggestion } from "@/packages/content-editor/suggesting-translations/row-ai-suggestion";
import { useContentEditorLiveEditing } from "@/packages/content-editor/working-together/live-editing";
import type { ContentEditorGroupVariantsAi } from "@/packages/content-editor/translating-identical-strings/different-translations";
import {
  DictateButton,
  useCanDictate,
} from "@/packages/content-editor/dictating-translations/dictate-button";
import type { InsertSpokenText } from "@/packages/content-editor/dictating-translations/dictation";
import { dictationPhrases } from "@/packages/content-editor/dictating-translations/spoken-text";
import type { WordCompletionSource } from "@/packages/content-editor/writing-translations/word-completion-source";
import {
  CheckIcon,
  CopyIcon,
  EraserIcon,
  FloppyDiskIcon,
  ImageIcon,
  TranslateIcon,
  VideoIcon,
} from "@phosphor-icons/react";
import { useContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";
import { ContentEditorStringFailure } from "@/packages/content-editor/showing-failures/failure-notices";
import { ContentEditorStringResult } from "@/packages/content-editor/showing-results/result-notices";
import { Column } from "@/components/ui/layout/column";
import { contentEditorPluralFormsMessages } from "@/packages/content-editor/translating-plurals/plural-forms.messages";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { observer } from "mobx-react-lite";
import { useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { FormattedMessage, useIntl } from "react-intl";

import { useSegmentActivityOpener } from "@/packages/content-editor/viewing-activity/activity-opener";
import { ContentEditorDifferentTranslationsBadge } from "@/packages/content-editor/translating-identical-strings/different-translations";
import { ContentEditorOccurrenceBadge } from "@/packages/strings/describing-strings/occurrence-badge";
import { contentEditorRepeatCount } from "@/packages/strings/describing-strings/repeat-count";
import { differentTranslationsMessages } from "@/packages/content-editor/translating-identical-strings/different-translations.messages";

import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { useIsMac } from "@/hooks/use-is-mac";
import { cn } from "@/lib/primitives/cn";

import {
  ContentEditorEditorImageSourceSection,
  ContentEditorEditorImageTargetSection,
} from "@/packages/content-editor/translating-media/image-sections";
import {
  ContentEditorEditorVideoSourceSection,
  ContentEditorEditorVideoTargetSection,
} from "@/packages/content-editor/translating-media/video-sections";
import { isCommentInputFocused } from "@/packages/content-editor/using-shortcuts/comment-input-focus";
import { ContentEditorEditorShortcutKbd } from "@/packages/content-editor/using-shortcuts/shortcut-kbd";
import { ContentEditorImagePreview } from "@/packages/content-editor/showing-files/image-preview";
import { ContentEditorVideoPreview } from "@/packages/content-editor/showing-files/video-preview";
import { ContentEditorIcuStructureSummary } from "@/packages/content-editor/writing-translations/icu-structure";
import { ContentEditorTargetEditor } from "@/packages/content-editor/writing-translations/translation-field";
import { ContentEditorMessagePreview } from "@/packages/strings/showing-messages/message-preview";
import { analyzeCatMessageFormat } from "@/packages/strings/showing-messages/message-format";
import { parsePluralMessage } from "@/packages/strings/showing-messages/plural-forms";
import { ContentEditorPluralSourceForms } from "@/packages/content-editor/translating-plurals/plural-source-forms";
import { PLURAL_FORM_FIELD_ATTRIBUTE } from "@/packages/content-editor/translating-plurals/plural-form-field";
import { ContentEditorPluralFormsGate } from "@/packages/content-editor/translating-plurals/plural-forms-gate";
import {
  ContentEditorKeyPluralSourceForms,
  ContentEditorKeyPluralTargetForms,
} from "@/packages/content-editor/translating-plurals/key-plural-forms";
import { ContentEditorHiddenStringBadge } from "@/packages/strings/describing-strings/hidden-string-badge";
import { ContentEditorLockedStringBadge } from "@/packages/strings/describing-strings/locked-string-badge";
import { ContentEditorOutsideTaskBadge } from "@/packages/strings/describing-strings/outside-task-badge";
import {
  ContentEditorApproveSourceButton,
  ContentEditorSourceReviewBadge,
  useContentEditorSourceReview,
} from "@/packages/strings/describing-strings/source-review";
import { isContentEditorSegmentReadOnly } from "@/packages/strings/describing-strings/read-only";
import { ContentEditorSourceChangedBadge } from "@/packages/strings/describing-strings/source-changed-badge";
import {
  getSegmentStatusMessage,
  SegmentStatusMark,
  SegmentStatusBadge,
  shouldShowSegmentStatusBadge,
} from "@/packages/strings/describing-strings/string-status";
import {
  CONTENT_EDITOR_SEGMENT_CHECKBOX_ATTRIBUTE,
  ContentEditorSegmentCheckbox,
} from "@/packages/content-editor/changing-strings/string-checkbox";
import { MatchPlace, useMatchPlace } from "@/packages/strings/describing-strings/match-place";
import { ContentEditorSegmentKeyMeta } from "@/packages/strings/describing-strings/string-key";
import { ContentEditorSegmentTags } from "@/packages/strings/describing-strings/string-tags";
import { ContentEditorSegmentActionsMenu } from "@/packages/content-editor/changing-strings/string-actions-menu";
import { useContentEditorSegmentEditing } from "@/packages/content-editor/changing-strings/split-and-join";
import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { ContentEditorSegmentLockToggle } from "@/packages/content-editor/changing-strings/lock-toggle";
import { sideBySideMessages } from "./side-by-side.messages";
import { translationActionsMessages } from "@/packages/content-editor/writing-translations/translation-actions.messages";
import { translatingMediaMessages } from "@/packages/content-editor/translating-media/media.messages";
import { stringTextActionsMessages } from "@/packages/content-editor/changing-strings/string-actions.messages";
import { suggestionsMessages } from "@/packages/content-editor/suggesting-translations/suggestions.messages";
import { contentEditorSourceReviewMessages } from "@/packages/strings/describing-strings/source-review.messages";
import { contentEditorOutsideTaskMessages } from "@/packages/strings/describing-strings/outside-task-badge.messages";
import { contentEditorLockedStringMessages } from "@/packages/strings/describing-strings/locked-string.messages";
import { contentEditorSourceChangedMessages } from "@/packages/strings/describing-strings/source-changed-badge.messages";
import { contentEditorHiddenStringMessages } from "@/packages/strings/describing-strings/hidden-string-badge.messages";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
  ContentEditorSegmentIntelligence,
  ContentEditorSegmentStatus,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";
import type { ContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";

import { ContentEditorSideBySideTmSuggestion } from "@/packages/content-editor/suggesting-translations/row-memory-suggestion";
import { glossarySourceTermsToHighlight } from "@/packages/content-editor/using-glossaries/glossary-checks";
import { SmallAiActionLabel } from "@/packages/ai/pricing-small-actions/small-ai-action-label";
import { useSmallAiCost } from "@/packages/ai/pricing-small-actions/small-ai-costs";
import { isOutOfCredit } from "@/components/ui/ai-cost";
import { MatchScore } from "@/components/ui/match-score";
import {
  AiMark,
  type AiMarkState,
} from "@/packages/content-editor/explaining-translations/ai-mark";
import { bestInlineTmMatch } from "@/packages/content-editor/reusing-translations/tm-match-quality";
import { useMemoryDifference } from "@/packages/content-editor/reusing-translations/use-memory-difference";
import {
  SIDE_BY_SIDE_CHECK_AREA_CLASS_NAME,
  SIDE_BY_SIDE_INDEX_AREA_CLASS_NAME,
  SIDE_BY_SIDE_SCREENSHOT_AREA_CLASS_NAME,
  SIDE_BY_SIDE_SOURCE_AREA_CLASS_NAME,
  SIDE_BY_SIDE_STATUS_AREA_CLASS_NAME,
  SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME,
  sideBySideGrid,
  sideBySideMatchAreaClassName,
} from "@/packages/content-editor/editing-side-by-side/columns";
import { RowContextNote } from "@/packages/content-editor/describing-keys/row-context-note";
import {
  StringScreenshotThumbnail,
  type StringScreenshot,
} from "@/packages/content-editor/previewing-strings/string-screenshot-thumbnail";
import {
  ContentEditorChangedSource,
  ContentEditorConflictMark,
  ContentEditorRowNotes,
} from "@/packages/content-editor/working-together/conflict-notice";
import { ContentEditorKeptHereMark } from "@/packages/content-editor/working-together/kept-here-mark";
import { contentEditorKeptHereMessages } from "@/packages/content-editor/working-together/kept-here-mark.messages";
import { ContentEditorPresenceField } from "@/packages/content-editor/working-together/presence-field";
import { ContentEditorPresenceMarker } from "@/packages/content-editor/working-together/presence-marker";
import {
  ContentEditorSideBySideInlineQa,
  ContentEditorSideBySideQaLines,
  ContentEditorSideBySideQaChecking,
} from "@/packages/content-editor/showing-checks/row-checks";
import {
  actionableFormatChecks,
  qaHighlightTokens,
  replacesQaTermAsWholeWord,
} from "@/packages/content-editor/showing-checks/check-fixes";
import { ContentEditorSideBySideQaStatus } from "@/packages/content-editor/showing-checks/row-check-status";

// Comfortable only: matches the compact target editor so source and translation line up.
// Compact rows drop the box and the footer and show plain cells between column rules.
/** Media in a row you are not editing: one height while loading, empty or loaded. */
const LIST_MEDIA_FRAME_CLASS_NAME = "h-40";
/** One array, so that rows without checks do not draw again for a new one. */
const NO_FORMAT_CHECKS: ContentEditorFormatCheck[] = [];
const CELL_BOX_CLASS_NAME = "rounded-lg border border-border bg-background px-3 py-1.5";
/**
 * Marks a button that only opens the row. Shift- and Cmd-clicks on it select the row instead,
 * as they do anywhere else on the row that is not a control.
 */
export const CONTENT_EDITOR_ROW_PREVIEW_ATTRIBUTE = "data-row-preview";
const ROW_PREVIEW_PROPS = { [CONTENT_EDITOR_ROW_PREVIEW_ATTRIBUTE]: "" };

const CELL_FOOTER_CLASS_NAME =
  "flex min-h-7 items-center gap-2 border-t border-border-faint px-3 py-0.5";
/**
 * Marks source and target text. With One line per segment on, the workspace root's
 * `data-one-line` clips it to one line on every row but the focused one (`globals.css`);
 * the full text stays in the DOM for screen readers.
 */
const SEGMENT_TEXT_SLOT = "segment-text";
/** Cell text follows the density's font size and line height. */
const CELL_TEXT_CLASS_NAME = "text-(length:--editor-font-size) leading-(--editor-line-height)";

/**
 * Stands in for a translation still loading. It takes the height the source text
 * takes in the same box, since a translation is usually about as long, so the row
 * barely moves when the translation arrives.
 */
function TargetTextPlaceholder({
  sourceText,
  boxClassName,
}: {
  sourceText: string;
  boxClassName?: string;
}) {
  return (
    <div className={cn(boxClassName, "relative")} aria-busy="true">
      <div
        aria-hidden
        className={cn(CELL_TEXT_CLASS_NAME, "invisible break-words whitespace-pre-wrap")}
      >
        {sourceText || " "}
      </div>
      <div className="absolute inset-1 animate-skeleton-reveal">
        <Skeleton shape="tile" width="full" height="full" />
      </div>
    </div>
  );
}

function isImageEditorSegment(segment: ContentEditorSegment) {
  return segment.contentKind === "image_file" || segment.contentKind === "image_url";
}

function isVideoEditorSegment(segment: ContentEditorSegment) {
  return segment.contentKind === "video_file" || segment.contentKind === "video_url";
}

function isAssetEditorSegment(segment: ContentEditorSegment) {
  return isImageEditorSegment(segment) || isVideoEditorSegment(segment);
}

function hasAssetTarget(segment: ContentEditorSegment) {
  return Boolean(segment.targetAssetUrl || segment.targetText.trim());
}

/**
 * Whether the keyboard is in the row that is still open: in its text box, or on a button that a
 * person reached with Tab. Not after a click on a button, so that a tap on Approve does not open a
 * phone's or tablet's keyboard.
 */
function isKeyboardInOpenRow() {
  if (typeof document === "undefined") return false;
  const active = document.activeElement;
  return Boolean(
    active?.closest("[data-segment-row][data-focused]") && active.matches(":focus-visible"),
  );
}

/** What the app gives a row for the open file. A part that it leaves out is not shown. */
export type ContentEditorSideBySideRowNeeds = {
  /** The saved translation and the one being typed, so a missing tag is marked in the source. */
  translationsToCompare?: readonly string[];
  /** The words that the field offers while typing. */
  completion?: WordCompletionSource;
  /** Shown in place of the AI suggestion where the plan has no AI. */
  upgradeButton?: ReactNode;
  /** The row stands for identical strings whose translations differ. */
  hasTranslationVariants?: boolean;
  /** Puts the translations of identical strings in place of the one field, which is `children`. */
  renderTranslationVariants?: (props: {
    ai?: ContentEditorGroupVariantsAi;
    actions?: ReactNode;
    compact: boolean;
    children: ReactNode;
  }) => ReactNode;
  /** What changed in the translation, shown under the field of the open row. */
  translationChanges?: ReactNode;
  /** The menu of the string, for an app that adds to it. */
  renderActionsMenu?: (props: ComponentProps<typeof ContentEditorSegmentActionsMenu>) => ReactNode;
  /** Shows the checks of the string in a panel. */
  onOpenChecks?: () => void;
  /** Opens the first of the new strings after a split or a join. */
  onSelectString?: (segmentId: string) => void;
};

export const ContentEditorSideBySideRow = observer(function ContentEditorSideBySideRow({
  segment: rowSegment,
  pluralForms,
  onPluralFormFocus,
  onPluralFormChange,
  isFocused,
  isHovered,
  isDirty,
  canEdit,
  needsReviewer = false,
  isTargetLoading,
  isApproving = false,
  isSavingDraft = false,
  isAiSuggestionLoading = false,
  isFormatChecksLoading = false,
  isImageBusy = false,
  isImageGenerating = false,
  canUseAiRecommendation = false,
  intelligence = null,
  aiRecommendationError,
  aiRecommendationCreditExhausted = false,
  formatChecks: allFormatChecks = NO_FORMAT_CHECKS,
  primaryActionLabel,
  segmentShareUrl = null,
  onFocus,
  onTargetChange,
  onApprove,
  onSaveDraft,
  onAddToIssueSheet,
  onUseAiSuggestion,
  onUseTmMatch,
  onExplainGuideline,
  explainingGuidelineCheckId = null,
  onGenerateAiRecommendation,
  onTreatAsImage,
  onTreatAsVideo,
  onRegenerateImage,
  onUploadImage,
  onToggleLocked,
  checkedSegmentIds,
  onCheckedChange,
  density = "comfortable",
  showSegmentNumber = false,
  showTmMatch = false,
  tmMatchPercent,
  aiMark,
  onShowHowTranslated,
  showScreenshot = false,
  screenshot,
  showContextNote = false,
  translationsToCompare,
  completion,
  upgradeButton,
  hasTranslationVariants = false,
  renderTranslationVariants = ({ children }) => children,
  translationChanges,
  renderActionsMenu = (props) => <ContentEditorSegmentActionsMenu {...props} />,
  onOpenChecks,
  onSelectString,
}: ContentEditorSideBySideRowNeeds & {
  segment: ContentEditorSegment;
  isFocused: boolean;
  isHovered?: boolean;
  isDirty: boolean;
  canEdit: boolean;
  /** The translation is approved, and only someone who can approve may replace its file. */
  needsReviewer?: boolean;
  isTargetLoading: boolean;
  isApproving?: boolean;
  isSavingDraft?: boolean;
  isPostingComment?: boolean;
  isLookingUpContext?: boolean;
  isAiSuggestionLoading?: boolean;
  isFormatChecksLoading?: boolean;
  isImageBusy?: boolean;
  isImageGenerating?: boolean;
  canUseAiRecommendation?: boolean;
  intelligence?: ContentEditorSegmentIntelligence | null;
  aiRecommendationError?: string;
  aiRecommendationCreditExhausted?: boolean;
  formatChecks?: ContentEditorFormatCheck[];
  primaryActionLabel?: string;
  segmentShareUrl?: string | null;
  onFocus: () => void;
  onTargetChange: (value: string) => void;
  onApprove?: () => void;
  onSaveDraft?: () => void;
  onAddToIssueSheet?: () => void;
  onUseAiSuggestion?: () => void;
  /** Applies a translation memory match, such as the best one shown in the row. */
  onUseTmMatch?: (match: ContentEditorTranslationMemoryMatch) => void;
  onExplainGuideline?: (check: ContentEditorFormatCheck) => void;
  explainingGuidelineCheckId?: string | null;
  onGenerateAiRecommendation?: () => void;
  onTreatAsImage?: (treatAsImage: boolean) => void;
  onTreatAsVideo?: (treatAsVideo: boolean) => void;
  onRegenerateImage?: () => void;
  onUploadImage?: UploadMediaFile;
  onToggleLocked?: () => void | Promise<void>;
  checkedSegmentIds?: ReadonlySet<string>;
  /** Shows the bulk-selection tick box when set (Select mode). */
  onCheckedChange?: (checked: boolean, extendRange: boolean) => void;
  /** Compact flattens the cells, narrows the status column and floats the row toolbar. */
  density?: ContentEditorDensity;
  /** Shows the # column with the segment's number (wide panes only). */
  showSegmentNumber?: boolean;
  /** Shows the match % column after Status; the header must agree. */
  showTmMatch?: boolean;
  /** This string's best translation memory match %, when it has one. */
  tmMatchPercent?: number;
  /** Set when AI wrote this string's translation, which shows under the match %. */
  aiMark?: AiMarkState;
  /** Opens the panel that says how this string was translated. */
  onShowHowTranslated?: () => void;
  /** Shows the screenshot column before the source; the header must agree. */
  showScreenshot?: boolean;
  /** Where this string appears, when it has a screenshot. */
  screenshot?: StringScreenshot;
  /** Shows the string's context note under its source. */
  showContextNote?: boolean;
  /**
   * The forms of a plural stored as a key per form (Android `<plurals>`), shown in this one
   * row. `segment` is then the form being edited.
   */
  pluralForms?: readonly ContentEditorSegment[];
  /** Selects a form of `pluralForms`, so Approve, QA and the menu act on it. */
  onPluralFormFocus?: (formId: string) => void;
  onPluralFormChange?: (formId: string, value: string) => void;
}) {
  // A plural row is named by the key its forms share and shows their least complete status.
  // Built on each render, not memoised: segments are observable and their text changes in place.
  const segment =
    pluralForms && rowSegment.pluralBase
      ? { ...rowSegment, key: rowSegment.pluralBase, status: leastCompleteStatus(pluralForms) }
      : rowSegment;
  const intl = useIntl();
  const isMac = useIsMac();
  const openActivity = useSegmentActivityOpener();
  const [isPointerHovered, setIsPointerHovered] = useState(false);
  // The person pressed the translation to open the row, or went on to it from the row before with
  // the keyboard. Its input then takes the focus of what it replaces, so they can type, and others
  // see them on the string. A row opened any other way, such as the first one when the file opens,
  // leaves the focus where it is.
  const [opensWithFocus, setOpensWithFocus] = useState(() => isFocused && isKeyboardInOpenRow());
  const [wasFocused, setWasFocused] = useState(isFocused);
  if (wasFocused !== isFocused) {
    setWasFocused(isFocused);
    if (!isFocused) setOpensWithFocus(false);
    else if (isKeyboardInOpenRow()) setOpensWithFocus(true);
  }
  const resolvedPrimaryActionLabel =
    primaryActionLabel ?? intl.formatMessage(translationActionsMessages.approve);
  const isActive = isFocused || (isHovered ?? isPointerHovered);
  const isCompact = density === "compact";
  const liveEditing = useContentEditorLiveEditing();
  const hasLiveSync = liveEditing !== null;
  const cellBoxClassName = isCompact ? undefined : CELL_BOX_CLASS_NAME;
  const actionButtonSize = isCompact ? "xs" : "sm";
  const isImageSegment = isImageEditorSegment(segment);
  const isVideoSegment = isVideoEditorSegment(segment);
  const isAssetSegment = isAssetEditorSegment(segment);
  const sourceMessageAnalysis = useMemo(
    () =>
      isAssetSegment
        ? null
        : analyzeCatMessageFormat(segment.sourceText, {
            messageFormat: segment.messageFormat,
            placeholderPatterns: segment.placeholderPatterns,
          }),
    [isAssetSegment, segment.messageFormat, segment.placeholderPatterns, segment.sourceText],
  );
  // A lone ICU plural edits one form per line while the row is focused (HL-1374).
  const canDictate = useCanDictate();
  const spokenTextRef = useRef<InsertSpokenText | null>(null);
  const isPluralSource = useMemo(
    () => !isAssetSegment && parsePluralMessage(segment.sourceText, segment.messageFormat) !== null,
    [isAssetSegment, segment.messageFormat, segment.sourceText],
  );
  const showPluralForms = isFocused && canEdit && isPluralSource;
  const pluralSuggestionTarget = isPluralSource
    ? {
        sourceText: segment.sourceText,
        messageFormat: segment.messageFormat,
        locale: segment.targetLocale,
      }
    : undefined;
  const savedSegmentIds = pluralForms?.map((form) => form.id) ?? [segment.id];
  const pluralSourceForms = pluralForms ? (
    <ContentEditorKeyPluralSourceForms forms={pluralForms} />
  ) : showPluralForms ? (
    <ContentEditorPluralSourceForms
      sourceText={segment.sourceText}
      messageFormat={segment.messageFormat}
      locale={segment.targetLocale}
    />
  ) : null;
  const hasApprovingTarget = isAssetSegment
    ? hasAssetTarget(segment)
    : segment.targetText.trim().length > 0;
  const isActionBlocked = isApproving || isSavingDraft || isTargetLoading || isImageBusy;
  const isReadOnly = isContentEditorSegmentReadOnly(segment);
  // Show Approve whenever the focused row has a target to approve — including clean
  // "Needs review" drafts (AI/job-written) that the reviewer has not edited yet.
  const canTriggerReview = canEdit && hasApprovingTarget && !isActionBlocked && !isReadOnly;
  const canTriggerApprove = Boolean(onApprove) && canTriggerReview;
  // Someone on a post-edit task edits without approving: they get Save draft on its own.
  const showReviewActions =
    isFocused && canEdit && !isReadOnly && Boolean(onApprove || onSaveDraft) && hasApprovingTarget;
  const showIssueSheetAction =
    isFocused && canEdit && !isAssetSegment && Boolean(onAddToIssueSheet);
  const canEditTarget = canEdit && !isImageBusy && !isReadOnly;
  const showCopyClearActions = canEditTarget && !isAssetSegment;
  const showTreatAsImageAction = Boolean(
    canEditTarget &&
    onTreatAsImage &&
    segment.contentKind !== "image_file" &&
    segment.contentKind !== "video_file" &&
    segment.contentKind !== "video_url" &&
    (segment.contentKind === "image_url" || segment.looksLikeImageUrl),
  );
  const showTreatAsVideoAction = Boolean(
    canEditTarget &&
    onTreatAsVideo &&
    segment.contentKind !== "video_file" &&
    segment.contentKind !== "image_file" &&
    segment.contentKind !== "image_url" &&
    (segment.contentKind === "video_url" || segment.looksLikeVideoUrl),
  );
  const treatAsImage = segment.contentKind === "image_url";
  const treatAsVideo = segment.contentKind === "video_url";
  const showAiSuggestion =
    isFocused &&
    canEditTarget &&
    !isAssetSegment &&
    (canUseAiRecommendation || Boolean(upgradeButton)) &&
    Boolean(intelligence) &&
    Boolean(onUseAiSuggestion);
  const bestTmMatch =
    isFocused && canEditTarget && !isAssetSegment && onUseTmMatch
      ? bestInlineTmMatch(intelligence?.translationMemoryMatches)
      : undefined;
  // Copies with different translations have their own badge, and no one text to compare.
  const differentMatchIds = useMemoryDifference({
    matches: bestTmMatch ? intelligence?.translationMemoryMatches : undefined,
    translation: hasTranslationVariants
      ? undefined
      : {
          text: segment.targetText,
          sourceText: segment.sourceText,
          targetLocale: segment.targetLocale,
          messageFormat: segment.messageFormat,
          isPluralForm: Boolean(rowSegment.pluralCategory),
        },
    scope: `${segment.id}:${segment.targetLocale}`,
  });
  const translationUnlikeMatch =
    bestTmMatch && differentMatchIds.has(bestTmMatch.id) ? segment.targetText : undefined;
  // A failed save has its own notice under the translation. A closed Compact row has no room for
  // it, so its QA mark turns red instead.
  const showsFailure = !isCompact || isFocused;
  const { targetText, maxLength, messageFormat } = segment;
  const isPluralGroup = pluralForms !== undefined;
  const formatChecks = useMemo(() => {
    const checks = showsFailure ? withoutSaveFailureChecks(allFormatChecks) : allFormatChecks;
    // The checks of a plural can be about any of its forms.
    return isPluralGroup
      ? checks
      : withCurrentLength(checks, { targetText, maxLength, messageFormat }, intl);
  }, [allFormatChecks, intl, isPluralGroup, maxLength, messageFormat, showsFailure, targetText]);
  const overLimit = isAssetSegment ? 0 : stringOverLimit({ targetText, maxLength, messageFormat });
  // Of a plural with a string per form, the form that is the furthest over its own limit.
  const mostOverLimit = isAssetSegment
    ? null
    : (pluralForms ?? [segment])
        .map((form) => ({ over: stringOverLimit(form), maxLength: form.maxLength ?? 0 }))
        .reduce((most, form) => (form.over > most.over ? form : most));
  // The open row says it under its field.
  const rowOverLimit =
    !isFocused && mostOverLimit && mostOverLimit.over > 0
      ? { count: mostOverLimit.maxLength + mostOverLimit.over, maxLength: mostOverLimit.maxLength }
      : undefined;
  const qaIssues = useMemo(() => actionableFormatChecks(formatChecks), [formatChecks]);
  const firstQaIssue = isFormatChecksLoading ? undefined : qaIssues[0];
  const highlightWholeTerm = replacesQaTermAsWholeWord(firstQaIssue);
  const highlightTokens = useMemo(
    () => qaHighlightTokens(firstQaIssue, segment.targetText),
    [firstQaIssue, segment.targetText],
  );
  const highlightStatus = firstQaIssue?.status === "fail" ? "fail" : "warn";
  // The open string's glossary terms, marked in its source once its lookup has loaded.
  const glossarySourceTerms = useMemo(
    () => (intelligence ? glossarySourceTermsToHighlight(intelligence) : []),
    [intelligence],
  );
  const showCollapsedQaStatus =
    (!isFocused || isCompact) &&
    !isAssetSegment &&
    (isFormatChecksLoading || formatChecks.length > 0 || rowOverLimit !== undefined);
  // The QA line appears only for an issue. A clean row being checked shows its status
  // over the editor instead, so checking after each edit does not move the rows below.
  const showInlineQa = isFocused && !isCompact && !isAssetSegment && qaIssues.length > 0;
  const showFloatingQaChecking =
    isFocused && !isCompact && !isAssetSegment && isFormatChecksLoading && !showInlineQa;
  const segmentEditing = useContentEditorSegmentEditing();
  const sourceReview = useContentEditorSourceReview();
  const canApproveSource = Boolean(sourceReview && segment.sourceReviewPending);
  useSplitAndJoinShortcuts(isFocused ? segment : null, onSelectString);
  const showStringMenu =
    isFocused &&
    (Boolean(segmentShareUrl) ||
      showIssueSheetAction ||
      Boolean(openActivity) ||
      Boolean(segmentEditing?.canEdit(segment)));
  const showLockToggle = isFocused && canEdit && Boolean(onToggleLocked);
  const isLockedTextTarget = isReadOnly && !isAssetSegment;
  // A locked text row keeps its toggle in the banner under it; every other row in the toolbar.
  const showToolbarLockToggle = showLockToggle && !(segment.isLocked && !isAssetSegment);
  const showActionBar = showReviewActions || showStringMenu || showToolbarLockToggle;
  const copySourceLabel = intl.formatMessage(stringTextActionsMessages.copySource);
  const clearTargetLabel = intl.formatMessage(stringTextActionsMessages.clearTarget);
  const segmentTags = segment.tags ?? [];
  const isKeptHere = liveEditing?.edits.isKeptHere(savedSegmentIds, segment.targetLocale) ?? false;
  const statusBadges = (
    <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      {isTargetLoading || !shouldShowSegmentStatusBadge(segment.status, segment.isHidden) ? null : (
        <SegmentStatusBadge status={segment.status} />
      )}
      {hasTranslationVariants ? <ContentEditorDifferentTranslationsBadge /> : null}
      {segment.isHidden ? <ContentEditorHiddenStringBadge /> : null}
      {segment.isLocked ? <ContentEditorLockedStringBadge /> : null}
      {segment.outsideTask && !segment.isLocked ? <ContentEditorOutsideTaskBadge /> : null}
      {segment.sourceReviewPending ? <ContentEditorSourceReviewBadge /> : null}
      {segment.sourceOutdated ? <ContentEditorSourceChangedBadge /> : null}
      {isKeptHere ? <ContentEditorKeptHereMark /> : null}
    </Row>
  );
  const statusCell = isCompact ? (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="relative flex h-(--editor-line-height) items-center justify-center" />
        }
      >
        <SegmentStatusMark status={segment.status} />
        {/* Under the circle: the column has room for one icon. */}
        {isKeptHere ? (
          <span className="absolute top-full flex">
            <ContentEditorKeptHereMark />
          </span>
        ) : null}
      </TooltipTrigger>
      {/* Plain text: a dark tooltip around coloured pills reads as noise. */}
      <TooltipContent>
        {[
          isTargetLoading ? null : getSegmentStatusMessage(segment.status),
          hasTranslationVariants ? differentTranslationsMessages.differentTranslations : null,
          segment.isHidden ? contentEditorHiddenStringMessages.hidden : null,
          segment.isLocked ? contentEditorLockedStringMessages.locked : null,
          segment.outsideTask && !segment.isLocked ? contentEditorOutsideTaskMessages.badge : null,
          segment.sourceReviewPending ? contentEditorSourceReviewMessages.badge : null,
          segment.sourceOutdated ? contentEditorSourceChangedMessages.badge : null,
          isKeptHere ? contentEditorKeptHereMessages.keptHere : null,
        ]
          .filter((message) => message !== null)
          .map((message) => intl.formatMessage(message))
          .join(" · ")}
      </TooltipContent>
    </Tooltip>
  ) : (
    statusBadges
  );
  const showMediaSourceEditor = isFocused && canEdit && isAssetSegment;
  // Text sources render in a card whose footer holds the key, path, tags and copy/clear.
  const treatAsImageButton =
    showTreatAsImageAction && canEditTarget && !showMediaSourceEditor ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant={treatAsImage ? "secondary" : "outline"}
              size="xs"
              disabled={isImageBusy}
              onClick={() => onTreatAsImage?.(!treatAsImage)}
            />
          }
        >
          <ImageIcon aria-hidden />
          <FormattedMessage
            {...(treatAsImage
              ? translatingMediaMessages.treatAsText
              : translatingMediaMessages.treatAsImage)}
          />
        </TooltipTrigger>
        <TooltipContent>
          {intl.formatMessage(translatingMediaMessages.treatAsImageTitle)}
        </TooltipContent>
      </Tooltip>
    ) : null;
  const treatAsVideoButton =
    showTreatAsVideoAction && canEditTarget && !showMediaSourceEditor ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant={treatAsVideo ? "secondary" : "outline"}
              size="xs"
              disabled={isImageBusy}
              onClick={() => onTreatAsVideo?.(!treatAsVideo)}
            />
          }
        >
          <VideoIcon aria-hidden />
          <FormattedMessage
            {...(treatAsVideo
              ? translatingMediaMessages.treatAsText
              : translatingMediaMessages.treatAsVideo)}
          />
        </TooltipTrigger>
        <TooltipContent>
          {intl.formatMessage(translatingMediaMessages.treatAsVideoTitle)}
        </TooltipContent>
      </Tooltip>
    ) : null;
  const copyClearButtons = showCopyClearActions ? (
    <>
      <IconActionButton
        label={copySourceLabel}
        disabled={isTargetLoading}
        onClick={() => onTargetChange(segment.sourceText)}
      >
        <CopyIcon className="size-3.5" aria-hidden />
      </IconActionButton>
      <IconActionButton
        label={clearTargetLabel}
        disabled={isTargetLoading || segment.targetText.length === 0}
        onClick={() => onTargetChange("")}
      >
        <EraserIcon className="size-3.5" aria-hidden />
      </IconActionButton>
    </>
  ) : null;
  // Compact rows show these in the floating row toolbar instead.
  const copyClearActions =
    copyClearButtons && !isCompact ? (
      <div
        className={cn(
          "flex shrink-0 items-center",
          // Over the end of the line while the row is closed, so they take no room from the key.
          isFocused
            ? "ms-auto"
            : // oxlint-disable-next-line hyperlocalise/no-hover-only -- a tap opens the row, which shows them
              "absolute inset-y-0 end-1 bg-background opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100",
        )}
      >
        {copyClearButtons}
      </div>
    ) : null;
  const occurrenceBadge =
    contentEditorRepeatCount(segment) > 0 ? (
      <ContentEditorOccurrenceBadge
        count={contentEditorRepeatCount(segment)}
        divergent={hasTranslationVariants}
      />
    ) : null;
  const sourceMeta = (
    <ContentEditorSegmentKeyMeta
      segmentKey={segment.key}
      sourcePath={segment.sourcePath}
      inline
      // Tags arrive with comments; they share the line and give way to the key.
      className="min-w-1/2"
    />
  );
  const sourceTags =
    segmentTags.length > 0 ? (
      <ContentEditorSegmentTags
        tags={segmentTags}
        // A cell too narrow for a readable chip drops them; the type and counts are in the side panels.
        className="hidden min-w-0 shrink-[1000] flex-nowrap overflow-hidden @[16rem]/source-footer:flex"
        size="sm"
      />
    ) : null;

  useHotkeys(
    "mod+enter",
    (event) => {
      const activeElement = document.activeElement;
      if (
        isCommentInputFocused() ||
        (activeElement instanceof HTMLElement &&
          activeElement.hasAttribute(CONTENT_EDITOR_SEGMENT_CHECKBOX_ATTRIBUTE))
      ) {
        return;
      }

      event.preventDefault();
      onApprove?.();
    },
    {
      enabled: isFocused && canTriggerApprove,
      enableOnFormTags: true,
      // TipTap uses contenteditable; without this, ⌘↵ / Ctrl+Enter is ignored while typing.
      enableOnContentEditable: true,
      preventDefault: true,
    },
    [canTriggerApprove, isFocused, onApprove],
  );

  // ⌘S / Ctrl+S saves the open row as a draft, as its Save draft button does.
  useHotkeys(
    getCatShortcutHotkey("saveDraft"),
    (event) => {
      if (isCommentInputFocused()) {
        return;
      }
      event.preventDefault();
      if (canTriggerReview) {
        onSaveDraft?.();
      }
    },
    {
      // Swallow ⌘S even when saving is unavailable, so the browser's save dialog never opens.
      enabled: isFocused && Boolean(onSaveDraft) && !isAssetSegment,
      enableOnFormTags: true,
      enableOnContentEditable: true,
      preventDefault: true,
    },
    [canTriggerReview, isAssetSegment, isFocused, onSaveDraft],
  );

  const primaryActions = showReviewActions ? (
    <>
      {onApprove ? (
        <Button
          type="button"
          variant="default"
          size={actionButtonSize}
          onClick={onApprove}
          pending={isApproving}
          disabled={!canTriggerApprove}
        >
          {resolvedPrimaryActionLabel}
          <ContentEditorEditorShortcutKbd shortcut="approve" isMac={isMac} tone="onPrimary" />
        </Button>
      ) : null}
      {onSaveDraft && !isAssetSegment ? (
        <Button
          type="button"
          variant="outline"
          size={actionButtonSize}
          onClick={onSaveDraft}
          pending={isSavingDraft}
          disabled={!canTriggerReview}
        >
          <FloppyDiskIcon data-icon="inline-start" />
          <FormattedMessage {...translationActionsMessages.draftAction} />
        </Button>
      ) : null}
    </>
  ) : null;
  const secondaryActions = showStringMenu
    ? renderActionsMenu({
        segment,
        segmentShareUrl,
        onAddToIssueSheet: showIssueSheetAction ? onAddToIssueSheet : undefined,
        isAddToIssueSheetDisabled: isActionBlocked,
        activity: {
          segmentId: segment.id,
          sourcePath: segment.sourcePath,
          targetLocale: segment.targetLocale,
          label: segment.key,
        },
      })
    : null;
  const toolbarLockToggle =
    showToolbarLockToggle && onToggleLocked ? (
      <ContentEditorSegmentLockToggle
        segmentId={segment.id}
        isLocked={Boolean(segment.isLocked)}
        onToggle={onToggleLocked}
        disabled={isActionBlocked}
      />
    ) : null;
  const dictateButton =
    canDictate &&
    isFocused &&
    canEditTarget &&
    !isAssetSegment &&
    !isPluralSource &&
    !pluralForms &&
    !hasTranslationVariants ? (
      <DictateButton
        look={isCompact ? "smallIcon" : "icon"}
        segment={segment}
        insertRef={spokenTextRef}
        getPhrases={() => dictationPhrases(intelligence?.glossaryTerms ?? [])}
        disabled={isTargetLoading}
      />
    ) : null;
  const renderTargetToolbar = (trigger: ReactNode) => {
    if (!trigger && !showActionBar && !dictateButton) {
      return null;
    }

    return (
      <div
        data-slot="target-toolbar"
        className={cn("flex flex-wrap items-center", isCompact ? "gap-1" : "gap-1.5")}
      >
        {primaryActions}
        <Row spacing="0.25u" pushToEnd alignY="center" width="auto">
          {trigger}
          {dictateButton}
          {toolbarLockToggle}
          {secondaryActions}
        </Row>
      </div>
    );
  };
  const reviewActions = renderTargetToolbar(null);
  // Rows you are not editing show copy and clear on hover, floated over the end of the
  // translation cell so the row keeps its height.
  const hasRowToolbar = isCompact && !isFocused && Boolean(copyClearButtons);
  const rowToolbar = hasRowToolbar ? (
    <div
      data-slot="row-toolbar"
      className="pointer-events-none absolute end-0 top-0 z-10 flex items-center gap-0.5 rounded-md border border-border bg-background opacity-0 shadow-resting transition-opacity group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100"
    >
      {copyClearButtons}
    </div>
  ) : null;
  // Compact edits in the cell: Approve and a menu sit at the end of the row, and the rest of
  // the string's edits move into that menu, so the row you are on keeps its height.
  // Compact rows offer the AI suggestion from the ⋯ menu: generate it, then use it.
  const aiCost = useSmallAiCost("suggestion");
  const aiSuggestionText = intelligence?.aiSuggestion?.trim() ?? "";
  const compactAiItem =
    isCompact && showAiSuggestion && onUseAiSuggestion && !upgradeButton ? (
      isAiSuggestionLoading ? (
        <DropdownMenuItem disabled>
          <Spinner />
          <FormattedMessage {...suggestionsMessages.generatingAiSuggestion} />
        </DropdownMenuItem>
      ) : aiSuggestionText ? (
        <DropdownMenuItem disabled={isTargetLoading} onClick={onUseAiSuggestion}>
          <UnicornIcon aria-hidden />
          <FormattedMessage {...translationActionsMessages.useAiSuggestion} />
        </DropdownMenuItem>
      ) : onGenerateAiRecommendation ? (
        <DropdownMenuItem
          align="start"
          disabled={isOutOfCredit(aiCost)}
          onClick={onGenerateAiRecommendation}
        >
          <UnicornIcon aria-hidden />
          <SmallAiActionLabel cost={aiCost}>
            <FormattedMessage {...suggestionsMessages.generateAiSuggestion} />
          </SmallAiActionLabel>
        </DropdownMenuItem>
      ) : null
    ) : null;
  const stringFailure = showsFailure ? (
    <ContentEditorStringFailure
      segmentId={segment.id}
      targetLocale={segment.targetLocale}
      formatChecks={allFormatChecks}
      isFloating={isCompact}
    />
  ) : null;
  const failures = useContentEditorFailures();
  const toggleLockedFromMenu = async () => {
    if (!onToggleLocked) {
      return;
    }
    await failures.attempt(
      segment.id,
      intl.formatMessage(
        segment.isLocked
          ? contentEditorLockedStringMessages.unlockFailed
          : contentEditorLockedStringMessages.lockFailed,
      ),
      onToggleLocked,
    );
  };
  const compactMenuItems = (
    <>
      {showCopyClearActions ? (
        <>
          <DropdownMenuItem
            disabled={isTargetLoading}
            onClick={() => onTargetChange(segment.sourceText)}
          >
            <CopyIcon aria-hidden />
            {copySourceLabel}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isTargetLoading || segment.targetText.length === 0}
            onClick={() => onTargetChange("")}
          >
            <EraserIcon aria-hidden />
            {clearTargetLabel}
          </DropdownMenuItem>
        </>
      ) : null}
      {showReviewActions && onSaveDraft ? (
        <DropdownMenuItem disabled={!canTriggerReview} onClick={onSaveDraft}>
          <FloppyDiskIcon aria-hidden />
          <FormattedMessage {...translationActionsMessages.draftAction} />
        </DropdownMenuItem>
      ) : null}
      {compactAiItem}
      {canApproveSource ? (
        <DropdownMenuItem
          disabled={isActionBlocked || sourceReview?.isPending}
          onClick={() => void sourceReview?.approve([segment.id])}
        >
          <CheckIcon aria-hidden />
          <FormattedMessage {...contentEditorSourceReviewMessages.approve} />
        </DropdownMenuItem>
      ) : null}
      {showToolbarLockToggle && onToggleLocked ? (
        <DropdownMenuItem disabled={isActionBlocked} onClick={() => void toggleLockedFromMenu()}>
          {segment.isLocked ? <OpenPadlockIcon aria-hidden /> : <PadlockIcon aria-hidden />}
          <FormattedMessage
            {...(segment.isLocked
              ? contentEditorLockedStringMessages.unlock
              : contentEditorLockedStringMessages.lock)}
          />
        </DropdownMenuItem>
      ) : null}
    </>
  );
  const hasCompactMenuItems =
    canApproveSource ||
    showCopyClearActions ||
    (showReviewActions && Boolean(onSaveDraft)) ||
    showToolbarLockToggle ||
    Boolean(compactAiItem);
  // An empty string that can't be translated says so, and doesn't invite a click.
  const emptyReadOnlyMessage = segment.isLocked
    ? contentEditorLockedStringMessages.locked
    : segment.sourceReviewPending
      ? contentEditorSourceReviewMessages.badge
      : segment.outsideTask
        ? contentEditorOutsideTaskMessages.badge
        : sideBySideMessages.noTranslation;
  const lockReason = isReadOnly
    ? formatLockedStringReason(intl, segment, canEdit && Boolean(onToggleLocked))
    : null;
  // Compact marks the row with a padlock. Opening the row says why in a note that floats, so the
  // row keeps its height.
  const compactLock = lockReason ? <LockedMark kind="locked" reason={lockReason} /> : null;
  const unlockButton =
    segment.isLocked && showLockToggle && onToggleLocked ? (
      <ContentEditorSegmentLockToggle
        segmentId={segment.id}
        isLocked
        showLabel
        onToggle={onToggleLocked}
        disabled={isActionBlocked}
      />
    ) : null;
  const compactLockNote =
    isCompact && isFocused && isLockedTextTarget ? (
      <LockedNote kind="locked" placement="floating" action={unlockButton}>
        {lockReason}
      </LockedNote>
    ) : null;
  const compactEditActions = (
    <div
      data-slot="cell-actions"
      className="flex h-(--editor-line-height) shrink-0 items-center gap-0.5"
    >
      <ContentEditorApproveSourceButton segment={segment} />
      {compactLock}
      {dictateButton}
      {showReviewActions && onApprove ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="default"
                size="icon-2xs"

                onClick={onApprove}
                disabled={!canTriggerApprove}
                aria-label={resolvedPrimaryActionLabel}
              />
            }
          >
            {isApproving ? <Spinner size="sm" /> : <CheckIcon weight="bold" aria-hidden />}
          </TooltipTrigger>
          <TooltipContent>
            {resolvedPrimaryActionLabel}
            <ContentEditorEditorShortcutKbd shortcut="approve" isMac={isMac} />
          </TooltipContent>
        </Tooltip>
      ) : null}
      {renderActionsMenu({
        size: "icon-2xs",
        segment,
        segmentShareUrl,
        onAddToIssueSheet: showIssueSheetAction ? onAddToIssueSheet : undefined,
        isAddToIssueSheetDisabled: isActionBlocked,
        activity: {
          segmentId: segment.id,
          sourcePath: segment.sourcePath,
          targetLocale: segment.targetLocale,
          label: segment.key,
        },
        leadingItems: hasCompactMenuItems ? compactMenuItems : undefined,
      })}
    </div>
  );
  const showCompactEditActions = isCompact && isFocused && canEdit && !isAssetSegment;
  const openQa = () => {
    onFocus();
    onOpenChecks?.();
  };
  // Under the translation, level with the key line of the source card, so that the result of a
  // check changes neither the width of the text nor, for one issue, the height of the row.
  const showQaBelow = showCollapsedQaStatus && !isCompact;
  const collapsedQaStatus = (
    // Compact centres the 24px mark on the first text line, like the row's other marks.
    <div
      className={cn(
        "shrink-0",
        isCompact ? "flex h-(--editor-line-height) items-center" : "px-1 pt-0.5",
      )}
    >
      <ContentEditorSideBySideQaStatus
        formatChecks={formatChecks}
        overLimit={rowOverLimit}
        isLoading={isFormatChecksLoading}
        onActivate={openQa}
      />
    </div>
  );
  // A Compact plural row moves Approve, the menu and the QA mark under its forms, beside the
  // Forms/ICU switch, so each form line gets the cell's full width.
  const pluralFooterActions =
    isCompact &&
    ((showPluralForms && !isLockedTextTarget) || (pluralForms && isFocused && canEdit)) ? (
      <>
        {showCompactEditActions ? compactEditActions : null}
        {showCollapsedQaStatus ? collapsedQaStatus : null}
      </>
    ) : null;
  const lockedText = (
    <div className={cn(cellBoxClassName, !isCompact && "bg-muted-faint")}>
      {segment.targetText.trim() ? (
        <Text
          size="editor"
          dir="auto"
          lang={contentLang(segment.targetLocale)}
          breakBehavior="word"
          wrapStyle="pretty"
        >
          <ContentEditorMessagePreview
            message={segment.targetText}
            locale={segment.targetLocale}
            placeholderPatterns={segment.placeholderPatterns}
            companionMessage={segment.sourceText}
            source={segment.sourceText}
            overLimit={overLimit}
          />
        </Text>
      ) : (
        <Text size={isCompact ? "editor" : "small"} tone="subtle">
          <FormattedMessage {...sideBySideMessages.noTranslation} />
        </Text>
      )}
    </div>
  );
  // Compact says it with the lock at the end of the row, so the row keeps its height.
  const lockedTextTarget = isCompact ? (
    lockedText
  ) : (
    <Rows spacing="1.5u">
      {lockedText}
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <LockedIcon kind="locked" size="sm" />
        <Text size="xsmall">{lockReason}</Text>
        <Row spacing="0.25u" pushToEnd alignY="center" width="auto">
          {unlockButton}
          <ContentEditorApproveSourceButton segment={segment} />
          {secondaryActions}
        </Row>
      </Row>
    </Rows>
  );

  // Identical strings whose translations differ show a text box each, with nothing to compare.
  // Compact keeps its row height: the Activity panel shows the changes.
  const changes =
    isFocused && !isCompact && !isAssetSegment && !isTargetLoading && !hasTranslationVariants
      ? translationChanges
      : null;
  // Comfortable shows it right under the text box, above the suggestions and Approve.
  const showChangesUnderEditor = !pluralForms && canEdit && !isLockedTextTarget;
  // Read only when it shows, so that a row without it does not draw again for a changed note.
  const note = showContextNote ? segment.contextLabel?.trim() : undefined;
  // Compact cuts it to one line in the open row too, which keeps its height.
  const contextNote = note ? (
    <RowContextNote note={note} lineClamp={isCompact ? 1 : isFocused ? 6 : 2} />
  ) : null;
  const matchPlace = useMatchPlace([segment.sourceText, segment.targetText, segment.key], () =>
    note ? {} : { context: segment.contextLabel },
  );
  const grid = sideBySideGrid({
    compact: isCompact,
    selection: Boolean(onCheckedChange),
    index: showSegmentNumber,
    match: showTmMatch,
    screenshot: showScreenshot,
  });

  return (
    <div
      className={cn(
        grid.className,
        "group/row relative gap-y-(--editor-row-gap) border-b border-border px-(--editor-cell-px) py-(--editor-row-py) transition-colors",
        isFocused ? "bg-primary-muted" : isActive && "bg-muted-faint",
        // The line box follows the row's own line height, so Compact sets it here too.
        isCompact && CELL_TEXT_CLASS_NAME,
      )}
      style={grid.style}
      data-density={density}
      data-larger-text={
        needsLargerText(segment.sourceLocale) || needsLargerText(segment.targetLocale)
          ? ""
          : undefined
      }
      data-segment-row=""
      data-focused={isFocused ? "true" : undefined}
      onMouseEnter={() => setIsPointerHovered(true)}
      onMouseLeave={() => setIsPointerHovered(false)}
      onFocus={(event) => {
        // A plural form's field selects its own form. Selecting the row as well would move the
        // selection back to the form that was selected before.
        if (pluralForms && event.target.closest(`[${PLURAL_FORM_FIELD_ATTRIBUTE}]`)) return;
        // Nor does focus in something that opened over the page, such as the full-size screenshot.
        if (!event.currentTarget.contains(event.target)) return;
        onFocus();
      }}
    >
      {onCheckedChange ? (
        <ContentEditorSegmentCheckbox
          className={cn(SIDE_BY_SIDE_CHECK_AREA_CLASS_NAME, "h-(--editor-line-height)")}
          segmentId={segment.id}
          segmentKey={segment.key}
          checkedSegmentIds={checkedSegmentIds}
          onCheckedChange={onCheckedChange}
        />
      ) : null}
      {showSegmentNumber ? (
        <div
          className={cn(
            SIDE_BY_SIDE_INDEX_AREA_CLASS_NAME,
            "truncate text-end font-mono text-muted-foreground tabular-nums",
            // Comfortable lines the number up with the first line inside the bordered cell.
            // It keeps its own size when a person enlarges the text, on the line of the first words.
            isCompact
              ? "h-(--editor-line-height) text-[0.8125rem]"
              : "pt-[calc(0.375rem+1px)] text-sm",
            "leading-(--editor-line-height)",
          )}
          data-slot="segment-number"
        >
          {segment.index}
        </div>
      ) : null}
      <div className={SIDE_BY_SIDE_STATUS_AREA_CLASS_NAME}>{statusCell}</div>
      {showTmMatch ? (
        <div
          className={cn(
            sideBySideMatchAreaClassName(isCompact),
            // As high as the row, so that the AI mark lies inside it and adds no height. The
            // match % keeps to the first line.
            "relative justify-items-center self-stretch",
            isCompact
              ? "grid grid-rows-[var(--editor-line-height)] items-center"
              : "grid-rows-[--spacing(6)] items-center @3xl:grid",
          )}
          data-slot="tm-match"
        >
          {tmMatchPercent === undefined ? null : (
            // Fits the compact line box, so the one-line row keeps its height.
            <MatchScore percent={tmMatchPercent} size="xs" />
          )}
          {aiMark ? (
            <AiMark
              state={aiMark}
              place={isCompact ? "bottom" : "second-line"}
              inTabOrder={isFocused}
              onOpen={onShowHowTranslated}
            />
          ) : null}
        </div>
      ) : null}

      {showScreenshot && screenshot ? (
        <StringScreenshotThumbnail
          screenshot={screenshot}
          inTabOrder={isFocused}
          className={SIDE_BY_SIDE_SCREENSHOT_AREA_CLASS_NAME}
        />
      ) : null}
      <div className={SIDE_BY_SIDE_SOURCE_AREA_CLASS_NAME}>
        <Rows spacing="1u">
          {showMediaSourceEditor && isVideoSegment ? (
            <ContentEditorEditorVideoSourceSection
              showKey={false}
              segment={segment}
              canEdit={canEditTarget}
              isBusy={isImageBusy}
              onTreatAsVideo={onTreatAsVideo}
              onRegenerate={needsReviewer ? undefined : onRegenerateImage}
            />
          ) : showMediaSourceEditor && isImageSegment ? (
            <ContentEditorEditorImageSourceSection
              showKey={false}
              segment={segment}
              canEdit={canEditTarget}
              isBusy={isImageBusy}
              onTreatAsImage={onTreatAsImage}
              onRegenerate={needsReviewer ? undefined : onRegenerateImage}
            />
          ) : isVideoSegment ? (
            <button
              type="button"
              className="w-full text-start"
              onClick={onFocus}
              {...ROW_PREVIEW_PROPS}
            >
              <ContentEditorVideoPreview
                src={
                  segment.contentKind === "video_file"
                    ? segment.sourceAssetUrl
                    : (segment.sourceAssetUrl ?? segment.sourceText)
                }
                emptyLabel={intl.formatMessage(translatingMediaMessages.videoSourceEmpty)}
                className={LIST_MEDIA_FRAME_CLASS_NAME}
                fixedFrame
              />
            </button>
          ) : isImageSegment ? (
            <button
              type="button"
              className="w-full text-start"
              onClick={onFocus}
              {...ROW_PREVIEW_PROPS}
            >
              <ContentEditorImagePreview
                src={
                  segment.contentKind === "image_file"
                    ? segment.sourceAssetUrl
                    : (segment.sourceAssetUrl ?? segment.sourceText)
                }
                alt={intl.formatMessage(translatingMediaMessages.imageSourceAlt)}
                emptyLabel={intl.formatMessage(translatingMediaMessages.imageSourceEmpty)}
                className={LIST_MEDIA_FRAME_CLASS_NAME}
                fixedFrame
              />
            </button>
          ) : isCompact ? (
            <>
              <Rows spacing="0.25u">
                <Tooltip>
                  <TooltipTrigger render={<Row spacing="1u" alignY="start" />}>
                    <Text
                      size="editor"
                      minWidth="0"
                      flexSize="grow"
                      dir={pluralSourceForms ? undefined : "auto"}
                      lang={contentLang(segment.sourceLocale)}
                      breakBehavior="word"
                      wrapStyle="pretty"
                      data-slot={SEGMENT_TEXT_SLOT}
                    >
                      <ContentEditorChangedSource
                        segmentId={segment.id}
                        sourceLocale={segment.sourceLocale}
                        targetLocale={segment.targetLocale}
                      >
                        {pluralSourceForms ?? (
                          <ContentEditorMessagePreview
                            message={segment.sourceText}
                            locale={segment.sourceLocale}
                            placeholderPatterns={segment.placeholderPatterns}
                            companionMessage={segment.targetText}
                            translations={translationsToCompare}
                            highlightTokens={glossarySourceTerms}
                            highlightStatus="glossary"
                            highlightWholeTerm
                          />
                        )}
                      </ContentEditorChangedSource>
                    </Text>
                    {occurrenceBadge}
                  </TooltipTrigger>
                  <TooltipContent>{segment.key}</TooltipContent>
                </Tooltip>
                {contextNote}
              </Rows>
              {/* Always shown, so a row is as tall before and after it is opened. */}
              <ContentEditorSegmentKeyMeta
                segmentKey={segment.key}
                sourcePath={segment.sourcePath}
                inline
                keyClassName="text-muted-foreground"
                // In place of the path, because the line can't make a compact row taller.
                detail={
                  matchPlace ? (
                    <Box minWidth="0" paddingStart="1u">
                      <MatchPlace {...matchPlace} />
                    </Box>
                  ) : undefined
                }
              />
            </>
          ) : (
            <Box overflow="hidden" borderRadius="medium" border="standard" background="canvas">
              {/* As high as in CELL_BOX_CLASS_NAME, so source and target lines sit side by side. */}
              {/* oxlint-disable-next-line hyperlocalise/spacing-steps */}
              <Box paddingX="1.5u" paddingY="0.75u">
                <Text
                  size="editor"
                  dir={pluralSourceForms ? undefined : "auto"}
                  lang={contentLang(segment.sourceLocale)}
                  breakBehavior="word"
                  wrapStyle="pretty"
                  data-slot={SEGMENT_TEXT_SLOT}
                >
                  <ContentEditorChangedSource
                    segmentId={segment.id}
                    sourceLocale={segment.sourceLocale}
                    targetLocale={segment.targetLocale}
                  >
                    {pluralSourceForms ?? (
                      <ContentEditorMessagePreview
                        message={segment.sourceText}
                        locale={segment.sourceLocale}
                        placeholderPatterns={segment.placeholderPatterns}
                        companionMessage={segment.targetText}
                        translations={translationsToCompare}
                        highlightTokens={glossarySourceTerms}
                        highlightStatus="glossary"
                        highlightWholeTerm
                      />
                    )}
                  </ContentEditorChangedSource>
                </Text>
                {contextNote}
                {matchPlace ? <MatchPlace {...matchPlace} /> : null}
              </Box>
              <div className={cn(CELL_FOOTER_CLASS_NAME, "@container/source-footer relative")}>
                {sourceMeta}
                {sourceTags}
                {occurrenceBadge}
                {copyClearActions}
              </div>
            </Box>
          )}
          {isAssetSegment ? (
            <>
              {contextNote}
              {matchPlace ? <MatchPlace {...matchPlace} /> : null}
              <ContentEditorSegmentKeyMeta
                segmentKey={segment.key}
                sourcePath={segment.sourcePath}
                keyClassName="text-xs font-medium text-foreground"
                trailing={occurrenceBadge}
              />
              {segmentTags.length > 0 ? <ContentEditorSegmentTags tags={segmentTags} /> : null}
            </>
          ) : null}
          {treatAsImageButton || treatAsVideoButton ? (
            <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
              {treatAsImageButton}
              {treatAsVideoButton}
            </Row>
          ) : null}
        </Rows>
      </div>

      <div
        className={cn(
          SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME,
          "relative",
          isCompact && "border-s border-border-faint ps-(--editor-cell-px)",
          // Room for the name flag under a wrapped translation. Kept while nobody is here, so that
          // rows do not move as people come and go.
          isCompact && hasLiveSync && "mb-2",
        )}
      >
        {isFocused && canEdit && (!isAssetSegment || isImageSegment || isVideoSegment) ? null : (
          <ContentEditorPresenceMarker
            segmentIds={savedSegmentIds}
            targetLocale={segment.targetLocale}
          />
        )}
        {/* In a narrow cell the editor keeps a readable width and its controls drop below it. */}
        <Row
          spacing="1u"
          spacingY="0.5u"
          alignY="start"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <Column minWidth="6rem" alignY="start">
            {pluralForms ? (
              isFocused && canEdit ? (
                <Rows spacing="1u">
                  <ContentEditorKeyPluralTargetForms
                    notes="none"
                    forms={pluralForms}
                    locale={segment.targetLocale}
                    focusedFormId={segment.id}
                    editable
                    disabled={isTargetLoading}
                    framed={!isCompact}
                    footerActions={pluralFooterActions}
                    onFocusForm={(formId) => onPluralFormFocus?.(formId)}
                    onFormChange={(formId, value) => onPluralFormChange?.(formId, value)}
                  />
                  {/* TM and AI work on the form being edited: each form is its own string. */}
                  {(bestTmMatch && onUseTmMatch) ||
                  (!isCompact && showAiSuggestion && intelligence && onUseAiSuggestion) ? (
                    <Text size="xsmall" tone="subtle">
                      <FormattedMessage
                        {...contentEditorPluralFormsMessages.suggestionForForm}
                        values={{ form: segment.pluralCategory ?? "" }}
                      />
                    </Text>
                  ) : null}
                  {bestTmMatch && onUseTmMatch ? (
                    <ContentEditorSideBySideTmSuggestion
                      locale={segment.targetLocale}
                      key={`${segment.id}:${bestTmMatch.id}`}
                      match={bestTmMatch}
                      differentTranslation={translationUnlikeMatch}
                      onUse={() => onUseTmMatch(bestTmMatch)}
                    />
                  ) : null}
                  {isCompact ? null : showAiSuggestion && intelligence && onUseAiSuggestion ? (
                    <ContentEditorSideBySideAiSuggestion
                      locale={segment.targetLocale}
                      upgradeButton={upgradeButton}
                      key={segment.id}
                      intelligence={intelligence}
                      isLoading={isAiSuggestionLoading}
                      error={aiRecommendationError}
                      aiCreditExhausted={aiRecommendationCreditExhausted}
                      onUseAiSuggestion={onUseAiSuggestion}
                      onGenerateAiRecommendation={onGenerateAiRecommendation}
                      renderToolbar={renderTargetToolbar}
                    />
                  ) : (
                    reviewActions
                  )}
                </Rows>
              ) : (
                // Opens the row, like an ordinary row's preview. A list can't go inside a <button>.
                <div
                  role="button"
                  tabIndex={0}
                  className={cn("cursor-text", cellBoxClassName)}
                  onClick={onFocus}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    onFocus();
                  }}
                  {...ROW_PREVIEW_PROPS}
                >
                  <ContentEditorKeyPluralTargetForms
                    notes="none"
                    forms={pluralForms}
                    locale={segment.targetLocale}
                    focusedFormId={segment.id}
                    editable={false}
                    onFocusForm={() => onFocus()}
                    onFormChange={() => undefined}
                  />
                </div>
              )
            ) : isFocused && canEdit ? (
              isVideoSegment ? (
                <Rows spacing="1u">
                  <ContentEditorPresenceField
                    segmentIds={[segment.id]}
                    targetLocale={segment.targetLocale}
                    notes="none"
                    isOpen
                  >
                    <ContentEditorEditorVideoTargetSection
                      segment={segment}
                      canEdit={canEditTarget}
                      needsReviewer={needsReviewer}
                      isBusy={isImageBusy}
                      isLoading={isTargetLoading}
                      onUpload={onUploadImage}
                      onRegenerate={onRegenerateImage}
                    />
                  </ContentEditorPresenceField>
                  {reviewActions}
                </Rows>
              ) : isImageSegment ? (
                <Rows spacing="1u">
                  <ContentEditorPresenceField
                    segmentIds={[segment.id]}
                    targetLocale={segment.targetLocale}
                    notes="none"
                    isOpen
                  >
                    <ContentEditorEditorImageTargetSection
                      segment={segment}
                      canEdit={canEditTarget}
                      needsReviewer={needsReviewer}
                      isBusy={isImageBusy}
                      isGenerating={isImageGenerating}
                      isLoading={isTargetLoading}
                      onUpload={onUploadImage}
                      onRegenerate={onRegenerateImage}
                    />
                  </ContentEditorPresenceField>
                  {reviewActions}
                </Rows>
              ) : isTargetLoading && !segment.targetText.trim() ? (
                <TargetTextPlaceholder
                  sourceText={segment.sourceText}
                  boxClassName={CELL_BOX_CLASS_NAME}
                />
              ) : isLockedTextTarget ? (
                lockedTextTarget
              ) : (
                renderTranslationVariants({
                  ai:
                    intelligence && (canUseAiRecommendation || Boolean(upgradeButton))
                      ? {
                          intelligence,
                          isLoading: Boolean(isAiSuggestionLoading),
                          error: aiRecommendationError,
                          aiCreditExhausted: aiRecommendationCreditExhausted,
                          onGenerateAiRecommendation,
                        }
                      : undefined,
                  // Compact rows already end in the string menu; a second ⋯ would repeat it.
                  actions: isCompact ? undefined : secondaryActions,
                  compact: isCompact,
                  children: isCompact ? (
                    // Edits in the cell. QA opens from the row's status mark and the AI
                    // suggestion from the ⋯ menu, so the row stays one string tall.
                    <ContentEditorPresenceField
                      segmentIds={[segment.id]}
                      targetLocale={segment.targetLocale}
                      notes="none"
                    >
                      <ContentEditorPluralFormsGate
                        key={`${segment.id}:${segment.targetLocale}`}
                        layout="condensed"
                        sourceText={segment.sourceText}
                        messageFormat={segment.messageFormat}
                        value={segment.targetText}
                        maxLength={segment.maxLength}
                        locale={segment.targetLocale}
                        autoFocus={opensWithFocus}
                        onChange={onTargetChange}
                        footerActions={pluralFooterActions}
                        renderRaw={() => (
                          <ContentEditorTargetEditor
                            locale={segment.targetLocale}
                            sourceText={segment.sourceText}
                            value={segment.targetText}
                            maxLength={segment.maxLength}
                            messageFormat={segment.messageFormat}
                            placeholderPatterns={segment.placeholderPatterns}
                            bare
                            autoFocus={opensWithFocus}
                            highlightTokens={highlightTokens}
                            highlightStatus={highlightStatus}
                            highlightWholeTerm={highlightWholeTerm}
                            completion={completion}
                            spokenTextRef={spokenTextRef}
                            onChange={onTargetChange}
                          />
                        )}
                      />
                    </ContentEditorPresenceField>
                  ) : (
                    <Rows spacing="1.5u">
                      <Box position="relative">
                        <ContentEditorPresenceField
                          segmentIds={[segment.id]}
                          targetLocale={segment.targetLocale}
                          notes="none"
                        >
                          <ContentEditorPluralFormsGate
                            key={`${segment.id}:${segment.targetLocale}`}
                            layout="condensed"
                            sourceText={segment.sourceText}
                            messageFormat={segment.messageFormat}
                            value={segment.targetText}
                            maxLength={segment.maxLength}
                            locale={segment.targetLocale}
                            autoFocus={opensWithFocus}
                            onChange={onTargetChange}
                            // The box matches the source card, so form lines sit level with it.
                            framed
                            renderRaw={() => (
                              <ContentEditorTargetEditor
                                locale={segment.targetLocale}
                                sourceText={segment.sourceText}
                                value={segment.targetText}
                                maxLength={segment.maxLength}
                                messageFormat={segment.messageFormat}
                                placeholderPatterns={segment.placeholderPatterns}
                                compact
                                autoFocus={opensWithFocus}
                                highlightTokens={highlightTokens}
                                highlightStatus={highlightStatus}
                                highlightWholeTerm={highlightWholeTerm}
                                completion={completion}
                                spokenTextRef={spokenTextRef}
                                onChange={onTargetChange}
                              />
                            )}
                          />
                        </ContentEditorPresenceField>
                        {showFloatingQaChecking ? (
                          <ContentEditorSideBySideQaChecking className="pointer-events-none absolute end-1.5 top-1.5 rounded-sm bg-background/90 px-1" />
                        ) : null}
                      </Box>
                      {showInlineQa ? (
                        <ContentEditorSideBySideInlineQa
                          formatChecks={formatChecks}
                          isLoading={isFormatChecksLoading}
                          targetText={segment.targetText}
                          onFix={onTargetChange}
                          explainingCheckId={explainingGuidelineCheckId}
                          onExplain={onExplainGuideline}
                        />
                      ) : null}
                      {sourceMessageAnalysis && !isPluralSource ? (
                        <ContentEditorIcuStructureSummary
                          blocks={sourceMessageAnalysis.icuBlocks}
                        />
                      ) : null}
                      {changes}
                      {bestTmMatch && onUseTmMatch ? (
                        <ContentEditorSideBySideTmSuggestion
                          locale={segment.targetLocale}
                          key={`${segment.id}:${bestTmMatch.id}`}
                          match={bestTmMatch}
                          differentTranslation={translationUnlikeMatch}
                          pluralTarget={pluralSuggestionTarget}
                          onUse={() => onUseTmMatch(bestTmMatch)}
                        />
                      ) : null}
                      {showAiSuggestion && intelligence && onUseAiSuggestion ? (
                        <ContentEditorSideBySideAiSuggestion
                          locale={segment.targetLocale}
                          upgradeButton={upgradeButton}
                          key={segment.id}
                          pluralTarget={pluralSuggestionTarget}
                          intelligence={intelligence}
                          isLoading={isAiSuggestionLoading}
                          error={aiRecommendationError}
                          aiCreditExhausted={aiRecommendationCreditExhausted}
                          onUseAiSuggestion={onUseAiSuggestion}
                          onGenerateAiRecommendation={onGenerateAiRecommendation}
                          renderToolbar={renderTargetToolbar}
                        />
                      ) : (
                        renderTargetToolbar(null)
                      )}
                    </Rows>
                  ),
                })
              )
            ) : (
              <button
                type="button"
                className="w-full bg-transparent text-start pointer-coarse:min-h-11"
                onFocus={() => setOpensWithFocus(true)}
                onClick={() => {
                  // Safari does not focus a button that is clicked.
                  setOpensWithFocus(true);
                  onFocus();
                }}
                {...ROW_PREVIEW_PROPS}
              >
                {isVideoSegment ? (
                  isTargetLoading && !hasAssetTarget(segment) ? (
                    <Skeleton shape="control" width="full" height={40} />
                  ) : hasAssetTarget(segment) ? (
                    <ContentEditorVideoPreview
                      src={
                        segment.targetAssetUrl ??
                        (segment.contentKind === "video_url" &&
                        /^https?:\/\//i.test(segment.targetText)
                          ? segment.targetText
                          : null)
                      }
                      emptyLabel={intl.formatMessage(translatingMediaMessages.videoTargetEmpty)}
                      className={LIST_MEDIA_FRAME_CLASS_NAME}
                      fixedFrame
                    />
                  ) : (
                    <Row spacing="1u" alignY="center">
                      <VideoIcon className="size-4" aria-hidden />
                      <Text size="small" tone="subtle">
                        <FormattedMessage {...sideBySideMessages.clickToLocalizeVideo} />
                      </Text>
                    </Row>
                  )
                ) : isImageSegment ? (
                  isTargetLoading && !hasAssetTarget(segment) ? (
                    <Skeleton shape="control" width="full" height={40} />
                  ) : hasAssetTarget(segment) ? (
                    <ContentEditorImagePreview
                      src={
                        segment.targetAssetUrl ??
                        (segment.contentKind === "image_url" &&
                        /^https?:\/\//i.test(segment.targetText)
                          ? segment.targetText
                          : null)
                      }
                      alt={intl.formatMessage(translatingMediaMessages.imageTargetAlt)}
                      emptyLabel={intl.formatMessage(translatingMediaMessages.imageTargetEmpty)}
                      className={LIST_MEDIA_FRAME_CLASS_NAME}
                      fixedFrame
                    />
                  ) : (
                    <Row spacing="1u" alignY="center">
                      <ImageIcon className="size-4" aria-hidden />
                      <Text size="small" tone="subtle">
                        <FormattedMessage {...sideBySideMessages.clickToLocalizeImage} />
                      </Text>
                    </Row>
                  )
                ) : isTargetLoading && !segment.targetText.trim() ? (
                  <TargetTextPlaceholder
                    sourceText={segment.sourceText}
                    boxClassName={cellBoxClassName}
                  />
                ) : segment.targetText.trim() ? (
                  <div className={cellBoxClassName}>
                    <Text
                      size="editor"
                      dir="auto"
                      lang={contentLang(segment.targetLocale)}
                      breakBehavior="word"
                      wrapStyle="pretty"
                      data-slot={SEGMENT_TEXT_SLOT}
                    >
                      <ContentEditorMessagePreview
                        message={segment.targetText}
                        locale={segment.targetLocale}
                        placeholderPatterns={segment.placeholderPatterns}
                        companionMessage={segment.sourceText}
                        source={segment.sourceText}
                        overLimit={overLimit}
                        highlightTokens={highlightTokens}
                        highlightStatus={highlightStatus}
                        highlightWholeTerm={highlightWholeTerm}
                      />
                    </Text>
                  </div>
                ) : (
                  <div className={cn(cellBoxClassName, !isCompact && "border-dashed")}>
                    <Row spacing="1u" alignY="center">
                      {isReadOnly || !canEdit ? null : (
                        <TranslateIcon className="size-4" aria-hidden />
                      )}
                      <Text size="editor" tone="subtle">
                        {isReadOnly || !canEdit ? (
                          <FormattedMessage {...emptyReadOnlyMessage} />
                        ) : (
                          <FormattedMessage
                            defaultMessage="Click to translate"
                            id="G3IbmWT2r1"
                            description="Placeholder when a side-by-side row has no translation yet"
                          />
                        )}
                      </Text>
                    </Row>
                  </div>
                )}
              </button>
            )}
            {changes && !showChangesUnderEditor ? changes : null}
            {!showQaBelow ? null : !isFormatChecksLoading && qaIssues.length > 0 ? (
              <ContentEditorSideBySideQaLines formatChecks={formatChecks} onActivate={openQa} />
            ) : (
              collapsedQaStatus
            )}
            {isCompact ? null : stringFailure}
          </Column>
          {isFocused ? null : (
            <ContentEditorConflictMark
              segmentIds={savedSegmentIds}
              targetLocale={segment.targetLocale}
            />
          )}
          {isCompact && !showCompactEditActions ? compactLock : null}
          {showCompactEditActions && !pluralFooterActions ? compactEditActions : null}
          {showCollapsedQaStatus && !pluralFooterActions && !showQaBelow ? collapsedQaStatus : null}
        </Row>
        {rowToolbar}
        {compactLockNote}
        {isCompact ? stringFailure : null}
        <ContentEditorStringResult segmentId={segment.id} />
        {isDirty ? (
          <span
            className="absolute end-1 bottom-1 size-1.5 rounded-full bg-category-3-solid"
            aria-hidden
          />
        ) : null}
      </div>
      {isFocused ? (
        <ContentEditorRowNotes segmentIds={savedSegmentIds} targetLocale={segment.targetLocale} />
      ) : null}
    </div>
  );
});

function IconActionButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"

            disabled={disabled}
            onClick={onClick}
            aria-label={label}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

const STATUS_COMPLETENESS: Record<ContentEditorSegmentStatus, number> = {
  pending: 0,
  needs_review: 1,
  skipped: 2,
  reviewed: 3,
};

/** A plural row is only as done as its least done form. */
function leastCompleteStatus(forms: readonly ContentEditorSegment[]): ContentEditorSegmentStatus {
  return forms.reduce<ContentEditorSegmentStatus>(
    (least, form) =>
      STATUS_COMPLETENESS[form.status] < STATUS_COMPLETENESS[least] ? form.status : least,
    "reviewed",
  );
}
