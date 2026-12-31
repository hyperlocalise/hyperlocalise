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
import type { GlossarySourceTerm } from "@/lib/glossary/glossary-term-match";
import type { StringTranslationJobInput } from "@/api/routes/project/job.schema";
import type { LaraCharacters } from "@/lib/billing/lara-characters";
import type * as schema from "@/lib/database/schema";
import type { TranslationOrigin } from "@/lib/translation/answer-check";
import type { MessageFormat } from "@/lib/i18n/message-format";
import type { FailureCause } from "@/lib/job-events/failure-cause";
import type { ContextGlossaryMatch } from "@/lib/providers/contracts/glossary-match";
import type { ContextTranslationMemoryMatch } from "@/lib/providers/contracts/translation-memory-match";

export { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

export type {
  AgentRunGlossaryMatchUsage,
  ContextGlossaryMatch,
  GlossaryMatchSource,
  NormalizedGlossaryMatch,
} from "@/lib/providers/contracts/glossary-match";

export type {
  AgentRunTranslationMemoryMatchUsage,
  ContextTranslationMemoryMatch,
  NormalizedTranslationMemoryMatch,
  TranslationMemoryMatchSource,
} from "@/lib/providers/contracts/translation-memory-match";

export {
  mergeGlossaryMatches,
  toAgentRunGlossaryMatchUsage,
  toContextGlossaryMatch,
} from "@/lib/providers/contracts/glossary-match";

export {
  mergeTranslationMemoryMatches,
  toAgentRunTranslationMemoryMatchUsage,
  toContextTranslationMemoryMatch,
} from "@/lib/providers/contracts/translation-memory-match";

export type TranslationProjectContext = {
  id: string;
  name: string;
  translationContext: string;
};

export type TranslationContextProjectRecord = TranslationProjectContext &
  Pick<
    typeof schema.projects.$inferSelect,
    | "organizationId"
    | "source"
    | "externalProviderKind"
    | "externalProjectId"
    | "externalProviderCredentialId"
    | "providerMetadata"
  >;

export type SourceSegmentContext = StringTranslationJobInput;

export type StringTranslationContextSnapshot = {
  assembledAt: string;
  project: TranslationProjectContext;
  knowledgeMemory?: string;
  job: StringTranslationJobInput;
  glossaryTerms: ContextGlossaryMatch[];
  translationMemoryMatches: ContextTranslationMemoryMatch[];
};

export type SandboxTranslationContext = {
  projectName?: string | null;
  projectTranslationContext?: string | null;
  jobContext?: string | null;
  knowledgeMemory?: string | null;
  glossaryTerms?: Array<{
    sourceTerm: string;
    targetTerm: string;
    targetLocale: string;
    forbidden?: boolean | null;
    caseSensitive?: boolean | null;
    /** Word forms are off: only the term as written matches the source text. */
    exactFormOnly?: boolean;
    description?: string | null;
    /** Admitted terms that also satisfy a preferred term; checked, not prompted. */
    acceptedTargetTerms?: string[];
    /** Higher-priority terms: the rule does not apply to source text that holds one of them. */
    overriddenBy?: GlossarySourceTerm[];
  }>;
};

/** The screenshot a string is bound to, sent with its translation request. */
export type StringTranslationVisualContext = {
  /** Image bytes of the whole screenshot. */
  data: Uint8Array;
  mediaType: `image/${string}`;
  /** Where the string sits on the screenshot, in percent of the image, when known. */
  marker: { left: number; top: number; width: number; height: number } | null;
  /** Set when the screenshot was synced from a Figma frame. */
  figmaFrame: string | null;
};

/** How a string's file writes its messages and placeholders, for the checks on a translation. */
export type TranslationFileSettings = {
  sourcePath?: string | null;
  messageFormat?: MessageFormat | null;
  placeholderPatterns?: readonly string[] | null;
};

export type StringTranslationGeneratorInput = {
  projectName: string;
  projectTranslationContext: string;
  jobInput: StringTranslationJobInput;
  /** The screenshot of the UI the string appears in; only bound strings have one. */
  visualContext?: StringTranslationVisualContext | null;
  /** Lara only: the string's file format and placeholders, for the checks on its answer. */
  fileSettings?: TranslationFileSettings;
  /** Lara only: the caller runs the accept checks itself, so they are not run twice. */
  checkedByCaller?: boolean;
  /** Which feature and string this is, for the logs. */
  origin?: TranslationOrigin;
  contextSnapshot?: {
    knowledgeMemory?: string;
    glossaryTerms?: Array<{
      sourceTerm: string;
      targetTerm: string;
      targetLocale: string;
      forbidden?: boolean | null;
      description?: string | null;
    }>;
    translationMemoryMatches?: Array<{
      sourceText: string;
      targetText: string;
      targetLocale: string;
      provenance?: string | null;
      rank?: number;
    }>;
  };
};

/** A language that got no usable translation, and why. */
export type StringTranslationFailure = { locale: string; cause: FailureCause };

export type StringTranslationJobResult = {
  translations: Array<{ locale: string; text: string }>;
  /** Languages without a usable translation while others worked. */
  failures?: StringTranslationFailure[];
  /**
   * Source characters Lara translated, by target language: the text as sent, with its tags and
   * placeholders, for each language in `translations`. Set only by Lara, which uses no tokens.
   */
  laraCharacters?: LaraCharacters;
  tokenUsage?: StringTranslationTokenUsage;
  /** Tokens of the other models, when the languages use more than one. */
  otherModelUsage?: StringTranslationTokenUsage[];
};

export type StringTranslationTokenUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  modelId?: string;
  credentialSource?: "gateway" | "byok";
};

export type StringTranslationGenerator = (
  input: StringTranslationGeneratorInput,
) => Promise<StringTranslationJobResult>;

export type ContentEditorAiRecommendationInput = {
  projectId: string;
  organizationId: string;
  sourcePath: string;
  filename: string;
  sourceLocale: string;
  targetLocale: string;
  /** Locale for reviewer-facing reasoning text (UI/display locale), not the translation target. */
  displayLocale?: string;
  /**
   * A plain translation of `sourceText` answers the request, so it can run on Lara. Leave it out
   * when the request depends on instructions, the current draft or a reason, which need an LLM.
   */
  acceptsMachineTranslation?: boolean;
  /** Changes `sourceText`, a passage already translated, so it is billed as AI tokens. */
  rewrite?: boolean;
  /** Our user ID, a UUID. */
  actorUserId?: string;
  key: string;
  sourceText: string;
  targetText?: string;
  context?: string | null;
  agentContext?: string | null;
  maxLength?: number;
  glossaryTerms?: Array<{
    sourceTerm: string;
    targetTerm: string;
    targetLocale: string;
    forbidden?: boolean | null;
    description?: string | null;
  }>;
  translationMemoryMatches?: Array<{
    sourceText: string;
    targetText: string;
    targetLocale: string;
  }>;
};

export type ContentEditorAiRecommendationResult = {
  aiSuggestion: string;
  /** Missing from a machine translation: Lara gives no reason for its choices. */
  aiReasoning?: string;
};

export type ContentEditorAiRecommendationError = {
  code:
    | "translation_project_not_found"
    | "provider_credential_invalid"
    | "provider_credential_missing"
    | "machine_translation_not_supported"
    | "translation_context_assembly_failed"
    | "ai_recommendation_failed"
    | "ai_disabled"
    | "ai_features_required"
    | "ai_features_check_failed"
    | "ai_credit_exhausted";
  message: string;
};

export class TranslationContext {
  constructor(
    readonly assembledAt: string,
    readonly project: TranslationProjectContext,
    readonly source: SourceSegmentContext,
    readonly knowledgeMemory: string | null,
    readonly glossaryTerms: readonly ContextGlossaryMatch[],
    readonly translationMemoryMatches: readonly ContextTranslationMemoryMatch[],
  ) {}

  toSnapshot(): StringTranslationContextSnapshot {
    return {
      assembledAt: this.assembledAt,
      project: this.project,
      job: this.source,
      glossaryTerms: [...this.glossaryTerms],
      translationMemoryMatches: [...this.translationMemoryMatches],
      ...(this.knowledgeMemory ? { knowledgeMemory: this.knowledgeMemory } : {}),
    };
  }

  toStringTranslationInput(
    projectName: string,
    projectTranslationContext: string,
  ): StringTranslationGeneratorInput {
    return {
      projectName,
      projectTranslationContext,
      jobInput: this.source,
      contextSnapshot: {
        ...(this.knowledgeMemory ? { knowledgeMemory: this.knowledgeMemory } : {}),
        glossaryTerms: [...this.glossaryTerms],
        translationMemoryMatches: [...this.translationMemoryMatches],
      },
    };
  }

  toSandboxContext(): SandboxTranslationContext {
    return {
      projectName: this.project.name,
      projectTranslationContext: this.project.translationContext,
      jobContext: this.source.context ?? null,
      glossaryTerms: this.glossaryTerms.map((term) => ({
        sourceTerm: term.sourceTerm,
        targetTerm: term.targetTerm,
        targetLocale: term.targetLocale,
        forbidden: term.forbidden,
        description: term.description,
      })),
    };
  }

  toCatRecommendationContext(): Pick<
    ContentEditorAiRecommendationInput,
    "glossaryTerms" | "translationMemoryMatches"
  > {
    return {
      glossaryTerms: this.glossaryTerms.map((term) => ({
        sourceTerm: term.sourceTerm,
        targetTerm: term.targetTerm,
        targetLocale: term.targetLocale,
        forbidden: term.forbidden,
        description: term.description,
      })),
      translationMemoryMatches: this.translationMemoryMatches.map((match) => ({
        sourceText: match.sourceText,
        targetText: match.targetText,
        targetLocale: match.targetLocale,
      })),
    };
  }
}
