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
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import type { MessageFormat } from "@/lib/i18n/message-format";
import type { SourceFileIngestState } from "@/lib/projects/files/source-file-ingest-state";
import type { ContentEditorVisualContext } from "./visual-context";

export type ContentEditorContentKind =
  | "text"
  | "image_file"
  | "image_url"
  | "video_file"
  | "video_url"
  | "office_file"
  | "document";

export type ContentEditorSegmentStatus = "pending" | "needs_review" | "reviewed" | "skipped";

export type ContentEditorTmMatchKind = "exact" | "context" | "fuzzy";

export type ContentEditorRiskLevel = "low" | "medium" | "high" | "good";

export type ContentEditorFormatCheckStatus = "pass" | "warn" | "fail";

export type ContentEditorFormatCheckCategory =
  | "length"
  | "placeholder"
  | "icu"
  | "syntax"
  | "terminology"
  | "glossary"
  | "qa"
  | "spelling";

export type ContentEditorSegmentCommentType = "comment" | "issue";

export type ContentEditorIssueType =
  | "general_question"
  | "translation_mistake"
  | "context_request"
  | "source_mistake"
  | "glossary_violation"
  | "qa_failure";

/** @deprecated Prefer ContentEditorIssueType — kept for Crowdin comment payloads. */
export type CrowdinIssueType = Extract<
  ContentEditorIssueType,
  "general_question" | "translation_mistake" | "context_request" | "source_mistake"
>;

export interface ContentEditorSegmentCommentInput {
  text: string;
  type?: ContentEditorSegmentCommentType;
  issueType?: ContentEditorIssueType;
  /** Reply in this root comment's thread (native projects). */
  parentCommentId?: string;
  /** People mentioned in the text, who are notified (native projects). */
  mentionedUserIds?: string[];
  /** The language the comment belongs to, when not the file's (a Multilingual cell). */
  targetLocale?: string;
}

export interface ContentEditorSegmentComment {
  id: string;
  type: ContentEditorSegmentCommentType;
  status: string | null;
  text: string;
  createdAt: string | null;
  locale: string | null;
  author?: string | null;
  authorUserId?: string | null;
  /** Set on replies: the root comment of their thread. */
  parentId?: string | null;
  /** Set on a resolved root comment. */
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  /** Whether go-svc lets this person resolve or reopen it, in the comment's own language. */
  canResolve?: boolean;
  /** When its author last changed the text. */
  editedAt?: string | null;
  /** Whether go-svc lets this person change the text, which only its author may. */
  canEdit?: boolean;
  canDelete?: boolean;
}

/** One form of a key-per-form plural that is not in the queue's language. */
export type ContentEditorPluralFormRef = { id: string; key: string; pluralCategory: string };

/** Queue list identity — no locale, target, or editor metadata. */
/** A queue row's translation state, as its page reported it. */
export type ContentEditorQueueTargetStatus = "untranslated" | "translated" | "approved";

/** Who locked a string, and when. */
export interface ContentEditorStringLock {
  name: string;
  at: string;
}

export interface ContentEditorQueueSegment {
  id: string;
  index: number;
  key: string;
  sourceText: string;
  contentKind?: ContentEditorContentKind;
  sourceAssetUrl?: string | null;
  targetAssetUrl?: string | null;
  imageVariantId?: string | null;
  looksLikeImageUrl?: boolean;
  looksLikeVideoUrl?: boolean;
  /** The string's file is one whose source text the platform can write back. */
  sourceTextEditable?: boolean;
  /** TMS hidden string — unavailable to translators, still visible to managers. */
  isHidden?: boolean;
  /** Explicit CAT lock. Editors can set and show this independently of approved/hidden. */
  isLocked?: boolean;
  /** Who locked the string, once the queue was read after it was locked. */
  lockedBy?: ContentEditorStringLock;
  /**
   * Translators only: no open task of theirs covers this string in this language, so they can
   * read it but not change it.
   */
  outsideTask?: boolean;
  /**
   * The project reviews source text first and this string's is not approved yet: nobody can
   * translate it until it is.
   */
  sourceReviewPending?: boolean;
  /**
   * Native targets: the source text changed after the translation was written or approved, so
   * it needs re-confirming before approved-only exports ship it.
   */
  sourceOutdated?: boolean;
  /** Set when the queue spans multiple files. */
  sourcePath?: string;
  /** Placeholder syntax of this row's file; set when the queue spans multiple files. */
  messageFormat?: MessageFormat;
  /** Custom placeholder regexes of this row's file; set when the queue spans multiple files. */
  placeholderPatterns?: string[];
  externalResourceId?: string;
  resourceType?: "file" | "key";
  /** Grouped queues: identical source strings this row saves to, including itself. */
  occurrenceCount?: number;
  /** Grouped queues: strictest character limit of the other copies this row saves to. */
  otherCopiesMaxLength?: number;
  /** Grouped queues: least complete status among the occurrences in the queue locale. */
  groupStatus?: "pending" | "needs_review" | "reviewed";
  /**
   * The string's translation in the queue language when its page was read. The editor goes by
   * it until the row's own translation loads, such as to find the next untranslated string.
   */
  targetStatus?: ContentEditorQueueTargetStatus;
  /** Grouped queues: locales whose occurrences do not share one translation. */
  divergentLocales?: string[];
  /** Individual queues: strings in scope that repeat this one's source, including it. */
  repetitionCount?: number;
  /**
   * One form of a plural message stored as a key per form, such as an Android `<plurals>`
   * item: its CLDR category and the key its sibling forms share.
   */
  pluralCategory?: string;
  pluralBase?: string;
  /**
   * On the `other` form: forms added for other target languages that this queue's language
   * does not use, such as `few` for Polish in a German queue. All languages shows them.
   */
  otherLocalePluralForms?: ContentEditorPluralFormRef[];
}

/** File and locale scope for the CAT editor, shared across all segments. */
export interface ContentEditorFileContext {
  sourcePath: string;
  filename: string;
  sourceLocale: string;
  targetLocale: string;
  providerKind: string | null;
  canEditTranslations: boolean;
  /** False when the person may edit but not approve. Missing means approving follows editing. */
  canApproveTranslations?: boolean;
  canAddComments: boolean;
  truncated?: boolean;
  teamGlossaries?: { id: string; name: string; teamId: string }[];
  contributorTeams?: { id: string; name: string; slug: string }[];
  projectTeamId?: string;
  canContributeTeamGlossary?: boolean;
  teamName?: string;
  projectTeamSlug?: string;
  lottieSourceUrl?: string;
  documentView?: {
    externalStringId: string;
    sourceAssetUrl?: string | null;
    targetAssetUrl?: string | null;
    imageVariantId?: string | null;
  };
  /** A string file and its translated copy, to look at while its strings are translated. */
  filePreview?: { sourceAssetUrl: string; targetAssetUrl: string };
  ingestState?: SourceFileIngestState;
  ingestError?: string | null;
  messageFormat?: MessageFormat;
  placeholderPatterns?: string[];
}

export interface ContentEditorSegment {
  id: string;
  index: number;
  key: string;
  sourceText: string;
  targetText: string;
  /** Present when the queue spans multiple files. */
  sourcePath?: string;
  /** Placeholder syntax used for format checks; defaults to auto. */
  messageFormat?: MessageFormat;
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: string[];
  sourceLocale: string;
  targetLocale: string;
  contextLabel?: string;
  status: ContentEditorSegmentStatus;
  hasOpenIssues?: boolean;
  /** TMS hidden string — unavailable to translators, still visible to managers. */
  isHidden?: boolean;
  /** Explicit CAT lock. Editors can set and show this independently of approved/hidden. */
  isLocked?: boolean;
  /** Who locked the string, once the queue was read after it was locked. */
  lockedBy?: ContentEditorStringLock;
  /**
   * Translators only: no open task of theirs covers this string in this language, so they can
   * read it but not change it.
   */
  outsideTask?: boolean;
  /**
   * The project reviews source text first and this string's is not approved yet: nobody can
   * translate it until it is.
   */
  sourceReviewPending?: boolean;
  /** Native targets: the source changed after this translation, so it needs re-confirming. */
  sourceOutdated?: boolean;
  tags?: string[];
  maxLength?: number;
  comments?: ContentEditorSegmentComment[];
  contentKind?: ContentEditorContentKind;
  sourceAssetUrl?: string | null;
  targetAssetUrl?: string | null;
  imageVariantId?: string | null;
  looksLikeImageUrl?: boolean;
  looksLikeVideoUrl?: boolean;
  /** The string's file is one whose source text the platform can write back. */
  sourceTextEditable?: boolean;
  /** Grouped queues: identical source strings this row saves to, including itself. */
  occurrenceCount?: number;
  /** Grouped queues: strictest character limit of the other copies this row saves to. */
  otherCopiesMaxLength?: number;
  /** Grouped queues: least complete status among the occurrences in the queue locale. */
  groupStatus?: "pending" | "needs_review" | "reviewed";
  /**
   * The string's translation in the queue language when its page was read. The editor goes by
   * it until the row's own translation loads, such as to find the next untranslated string.
   */
  targetStatus?: ContentEditorQueueTargetStatus;
  /** Grouped queues: locales whose occurrences do not share one translation. */
  divergentLocales?: string[];
  /** Individual queues: strings in scope that repeat this one's source, including it. */
  repetitionCount?: number;
  /**
   * One form of a plural message stored as a key per form, such as an Android `<plurals>`
   * item: its CLDR category and the key its sibling forms share.
   */
  pluralCategory?: string;
  pluralBase?: string;
  /**
   * On the `other` form: forms added for other target languages that this queue's language
   * does not use, such as `few` for Polish in a German queue. All languages shows them.
   */
  otherLocalePluralForms?: ContentEditorPluralFormRef[];
}

export interface ContentEditorFormatCheck {
  id: string;
  label: string;
  status: ContentEditorFormatCheckStatus;
  message: string;
  category?: ContentEditorFormatCheckCategory;
  relatedTokens?: string[];
  /** The AI request behind this check was refused because the workspace's AI credit is used up. */
  aiCreditExhausted?: boolean;
  /** Translation text this guideline finding was checked against. */
  appliesToText?: string;
  /** Locale this guideline finding was checked against. */
  appliesToLocale?: string;
  /** Classifier findings can be explained on demand. */
  reasoningAvailable?: boolean;
  /** Guideline passage this finding cites. */
  passageId?: string;
  /** The cited guideline text, once the finding is explained. */
  passageText?: string;
  /** A failing check the project marks must fix: the editor offers no way to save past it. */
  mustFix?: boolean;
}

export interface ContentEditorGlossaryTerm {
  id: string;
  source: string;
  target: string;
  approved: boolean;
  forbidden: boolean;
  /**
   * A banned term whose concept is not in this string's source. It is still flagged where the
   * translation uses it, but it is not one of the string's glossary terms.
   */
  outsideSource?: boolean;
}

export interface ContentEditorGlossaryConceptTerm {
  id: string;
  locale: string;
  text: string;
  status?: string | null;
  forbidden?: boolean;
  preferred?: boolean;
  termType?: string | null;
  partOfSpeech?: string | null;
  gender?: string | null;
  /** How to use this term. Left out for people who can't open the glossary. */
  note?: string | null;
}

export interface ContentEditorGlossaryConcept {
  id: string;
  glossaryId: string;
  glossaryName: string;
  /** The icon beside the name. Left out by older services: use the automatic one of `glossaryId`. */
  glossaryIcon?: ProjectIcon;
  glossaryUrl?: string | null;
  conceptUrl?: string | null;
  /** The saved concept, for one of our own glossaries. `id` also holds the glossary. */
  conceptId?: string;
  /** Whether the person may change its terms, as on the glossary's page. */
  canEdit?: boolean;
  primaryTerm: string;
  subject?: string | null;
  definition?: string | null;
  /** What a translator should know about the concept, for every language. */
  note?: string | null;
  /** The picture stored with the concept. A picture on another site is left out. */
  pictureUrl?: string;
  translatable?: boolean;
  sourceTerms: ContentEditorGlossaryConceptTerm[];
  targetTerms: ContentEditorGlossaryConceptTerm[];
}

export type ContentEditorTmSegmentRef =
  | {
      kind: "native";
      memoryId: string;
      entryId: string;
    }
  | {
      kind: "external";
      providerKind: "crowdin";
      resourceId: string;
      externalResourceId: string;
      externalSegmentId: string;
    };

/**
 * Where a memory match comes from. A name is left out when it is not known, or when the memory
 * hides people and projects from this person.
 */
export interface ContentEditorTmMatchProvenance {
  /** When the entry last changed, as an ISO time. */
  lastChangedAt?: string;
  /** Who approved the entry. */
  approvedBy?: string;
  /** Who added the entry, when nobody is known to have approved it. */
  addedBy?: string;
  /** The project the entry was saved from. */
  projectName?: string;
}

export interface ContentEditorTranslationMemoryMatch {
  id: string;
  sourceText: string;
  targetText: string;
  /**
   * The entry's translation as the memory has it, when `targetText` has the string's own numbers,
   * tags or placeholders swapped in.
   */
  originalTargetText?: string;
  matchPercent: number;
  /** Points taken off `matchPercent`: the project's match penalty, and the memory's for drafts. */
  matchPenalty?: number;
  /** The match's language when it is borrowed from the memory's fallback language. */
  matchLocale?: string;
  matchKind?: ContentEditorTmMatchKind;
  contextLabel?: string;
  /** From a memory entry pending review: shown, but marked, and never used to pre-translate. */
  needsReview?: boolean;
  provenance?: ContentEditorTmMatchProvenance;
  canEdit?: boolean;
  canDelete?: boolean;
  segmentRef?: ContentEditorTmSegmentRef;
}

/** A memory entry whose whole source is a part of the string. */
export interface ContentEditorTranslationMemoryFragment {
  id: string;
  sourceText: string;
  targetText: string;
  /** The memory's name. */
  contextLabel?: string;
  needsReview?: boolean;
}

export interface ContentEditorSegmentIntelligence {
  reviewReason?: string;
  reviewRisk?: ContentEditorRiskLevel;
  intent?: string;
  locationBreadcrumb?: string;
  filePath?: string;
  componentName?: string;
  productMeaning?: string;
  segmentType?: string;
  maxLength?: number;
  /** The key's own tags and design link (native projects). */
  keyTags?: string[];
  designUrl?: string;
  agentContext?: string | null;
  reviewerPreference?: string;
  constraints?: string;
  glossaryTerms: ContentEditorGlossaryTerm[];
  glossaryConcepts?: ContentEditorGlossaryConcept[];
  translationMemoryMatches?: ContentEditorTranslationMemoryMatch[];
  translationMemoryFragments?: ContentEditorTranslationMemoryFragment[];
  aiSuggestion?: string;
  aiReasoning?: string;
  visualContext?: ContentEditorVisualContext;
}

export interface ContentEditorWorkspaceState {
  fileContext: ContentEditorFileContext;
  queueSegments: ContentEditorQueueSegment[];
  selectedSegmentId: string;
  formatChecks: ContentEditorFormatCheck[];
  segmentFormatChecks?: Record<string, ContentEditorFormatCheck[]>;
  intelligence: ContentEditorSegmentIntelligence;
  segmentIntelligence?: Record<string, ContentEditorSegmentIntelligence>;
  jobTitle?: string;
  breadcrumbs?: string[];
  primaryActionLabel?: string;
  /** @deprecated Use fileContext.canEditTranslations */
  canEditTranslations?: boolean;
  /** @deprecated Use fileContext.canAddComments */
  canAddComments?: boolean;
  /** @deprecated Use fileContext.providerKind */
  providerKind?: string | null;
  /**
   * @deprecated Legacy hydrate input only. Prefer queueSegments.
   * Full segments are split into queue meta, drafts, and intelligence on ingest.
   */
  segments?: ContentEditorSegment[];
}

export type ContentEditorWorkspaceShell = Omit<
  ContentEditorWorkspaceState,
  "queueSegments" | "segments"
>;

/** The check that keeps a failed save on a string until its text is saved. */
export const isSaveFailureCheck = (check: ContentEditorFormatCheck) =>
  check.id.startsWith("save-failed-");

export const withoutSaveFailureChecks = (checks: ContentEditorFormatCheck[]) =>
  checks.filter((check) => !isSaveFailureCheck(check));
