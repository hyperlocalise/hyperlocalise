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
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
  ContentEditorSegmentCommentInput,
  ContentEditorSegmentIntelligence,
} from "@/packages/strings/describing-strings/string-types";
import type { QaMqmFormValues } from "@/packages/qa/reviewing-findings/qa-mqm-error-form";

export type ContentEditorEditorPanelProps = {
  segment: ContentEditorSegment;
  segmentPosition: number;
  totalSegments: number;
  formatChecks: ContentEditorFormatCheck[];
  explainingGuidelineCheckId?: string | null;
  onExplainGuideline?: (check: ContentEditorFormatCheck) => void;
  intelligence: ContentEditorSegmentIntelligence;
  isEditorBusy?: boolean;
  isApproving?: boolean;
  isSavingDraft?: boolean;
  isLookingUpContext?: boolean;
  isAiSuggestionLoading?: boolean;
  isFormatChecksLoading?: boolean;
  isCommentsLoading?: boolean;
  isSegmentTargetLoading?: boolean;
  isImageBusy?: boolean;
  isImageGenerating?: boolean;
  canApprove?: boolean;
  /** The translation is approved, and only someone who can approve may replace its file. */
  needsReviewer?: boolean;
  canAddComment?: boolean;
  canEditTranslations?: boolean;
  canLookupContext?: boolean;
  canUseAiRecommendation?: boolean;
  isTargetDirty?: boolean;
  isPostingComment?: boolean;
  isResolvingComment?: boolean;
  resolvingCommentId?: string | null;
  commentPostError?: string;
  onTargetChange: (value: string) => void;
  /**
   * The forms of a plural stored as a key per form (Android `<plurals>`), edited together; the
   * segment is then the form being edited. Approve then approves every form.
   */
  pluralForms?: readonly ContentEditorSegment[];
  /** Selects a form of `pluralForms`, so Approve, QA and the menu act on it. */
  onPluralFormFocus?: (formId: string) => void;
  onPluralFormChange?: (formId: string, value: string) => void;
  onCopySource: () => void;
  onClearTarget: () => void;
  onUseAiSuggestion: () => void;
  onApprove: () => void;
  onSaveDraft?: () => void;
  onAddComment?: (input: ContentEditorSegmentCommentInput) => void | Promise<void>;
  onAddToIssueSheet?: () => void | Promise<void>;
  onResolveComment?: (commentId: string) => void | Promise<void>;
  primaryActionLabel?: string;
  onAskQuestion: () => void;
  onGenerateAiRecommendation?: () => void;
  aiRecommendationError?: string;
  /** The suggestion was refused for used-up AI credit, so it is not offered again. */
  aiRecommendationCreditExhausted?: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onPreviousUntranslated?: () => void;
  onNextUntranslated?: () => void;
  hasPreviousSegment: boolean;
  hasNextSegment: boolean;
  segmentShareUrl?: string | null;
  providerKind?: string | null;
  onTreatAsImage?: (treatAsImage: boolean) => void;
  onTreatAsVideo?: (treatAsVideo: boolean) => void;
  onRegenerateImage?: () => void;
  onUploadImage?: UploadMediaFile;
  onToggleLocked?: () => void | Promise<void>;
  /**
   * Marks an MQM error on the translation in the latest scored QA scan. Offered to reviewers
   * when the project scores scans. Rejects when the error was not added.
   */
  onMarkMqmError?: (values: QaMqmFormValues) => Promise<void>;
  /**
   * When true, renders the keyboard shortcut hint bar below the action buttons.
   */
  showKeyboardHints?: boolean;
};
