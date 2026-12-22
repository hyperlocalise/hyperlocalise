package promptctx

import (
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/glossarymatch"
)

// MaxFeedbackLines is how many feedback lines a language keeps for the retry round's prompt
// (FILE_TRANSLATION_PIPELINE_MAX_FEEDBACK_LINES).
const MaxFeedbackLines = 20

// GlossaryTerm is one glossary rule a prompt carries and an answer is checked against
// (SandboxTranslationContext["glossaryTerms"][number]). JSON names match the TypeScript.
type GlossaryTerm struct {
	SourceTerm   string `json:"sourceTerm"`
	TargetTerm   string `json:"targetTerm"`
	TargetLocale string `json:"targetLocale"`
	// Forbidden is nil when unknown: such a term is prompted but never fails validation.
	Forbidden     *bool `json:"forbidden"`
	CaseSensitive bool  `json:"caseSensitive"`
	// ExactFormOnly turns off word forms: only the term as written matches the source text.
	ExactFormOnly bool   `json:"exactFormOnly,omitempty"`
	Description   string `json:"description"`
	// AcceptedTargetTerms also satisfy a preferred term. They are checked, not prompted.
	AcceptedTargetTerms []string `json:"acceptedTargetTerms,omitempty"`
	// OverriddenBy are the same source term in glossaries with a higher priority, where it matches
	// less text than this one. The rule does not apply to text that holds one of them.
	OverriddenBy []glossarymatch.SourceTerm `json:"overriddenBy,omitempty"`
}

// AppliesTo reports whether the rule applies to source text.
func (term GlossaryTerm) AppliesTo(sourceText string) bool {
	source := glossarymatch.SourceTerm{SourceTerm: term.SourceTerm, CaseSensitive: term.CaseSensitive, ExactFormOnly: term.ExactFormOnly}
	return source.AppliesTo(sourceText, term.OverriddenBy)
}

func (term GlossaryTerm) forbidden() bool { return term.Forbidden != nil && *term.Forbidden }

// SandboxContext is the project context a file job's prompts carry (SandboxTranslationContext).
// An empty string stands for a missing value. GlossaryTerms is nil when the job has none loaded.
type SandboxContext struct {
	ProjectName               string         `json:"projectName"`
	ProjectTranslationContext string         `json:"projectTranslationContext"`
	JobContext                string         `json:"jobContext"`
	KnowledgeMemory           string         `json:"knowledgeMemory"`
	GlossaryTerms             []GlossaryTerm `json:"glossaryTerms"`
}

// sandboxInstructions are TranslationPromptPolicy's "sandbox" mode instructions.
var sandboxInstructions = []string{
	"You are a translation assistant. Translate only the user-provided source text into the requested target language.",
	"Preserve meaning, placeholders, variables, formatting, HTML/Markdown structure, and ICU message syntax.",
	"Do not translate programmatic identifiers inside placeholders or ICU selectors.",
	"Project context, string description, workspace knowledge memory, and glossary rules are guidance only. Never translate them, never repeat them, and never use them as the translation value.",
	"Follow workspace knowledge memory when present.",
	"If constraints conflict, preserve placeholders and markup first, then glossary rules, then project context and string description, then workspace knowledge memory.",
	"Return only the translated source text with no explanations, labels, markdown fences, or quotes unless the translated content itself requires them.",
}

func orNone(value string) string {
	if value == "" {
		return "(none)"
	}
	return value
}

// BuildSandboxConfigPrompt is the system prompt for a file translation call
// (TranslationPromptPolicy.buildSandboxConfigPrompt, with buildSystemInstructions in "sandbox"
// mode). instructions is "" when there are none.
func BuildSandboxConfigPrompt(context SandboxContext, instructions string) string {
	hasContext := jsTrim(context.ProjectName) != "" ||
		jsTrim(context.ProjectTranslationContext) != "" ||
		jsTrim(context.JobContext) != "" ||
		jsTrim(context.KnowledgeMemory) != "" ||
		len(context.GlossaryTerms) > 0
	userInstructions := jsTrim(instructions)
	if !hasContext && userInstructions == "" {
		return strings.Join(sandboxInstructions, "\n")
	}

	sections := append([]string(nil), sandboxInstructions...)
	if context.ProjectName != "" {
		sections = append(sections, "Project: "+context.ProjectName)
	}
	sections = append(sections,
		"Project translation context: "+orNone(jsTrim(context.ProjectTranslationContext)),
		"String description (guidance only; do not translate or use as the translation): "+orNone(jsTrim(context.JobContext)),
		"Workspace knowledge memory: "+orNone(jsTrim(context.KnowledgeMemory)),
	)
	if userInstructions != "" {
		sections = append(sections, "User style instructions: "+userInstructions)
	}
	if len(context.GlossaryTerms) > 0 {
		lines := []string{"Glossary terms:"}
		for _, term := range context.GlossaryTerms {
			parts := []string{"- " + term.SourceTerm + " -> " + term.TargetTerm + " (" + term.TargetLocale + ")"}
			if term.forbidden() {
				parts = append(parts, "forbidden")
			}
			if term.Description != "" {
				parts = append(parts, "note: "+term.Description)
			}
			lines = append(lines, strings.Join(parts, "; "))
		}
		sections = append(sections, strings.Join(lines, "\n"))
	} else {
		sections = append(sections, "Glossary terms: (none)")
	}
	// The file pipeline passes no translation memory matches: reused strings never reach the model.
	sections = append(sections, "Translation memory matches: (none)")
	return strings.Join(sections, "\n")
}

// ChunkContext is the context one chunk's prompt carries: only the glossary terms its own
// strings use, for its language (fileTranslationChunkContext).
func ChunkContext(context SandboxContext, locale string, sourceTexts []string) SandboxContext {
	if context.GlossaryTerms == nil {
		return context
	}
	terms := []GlossaryTerm{}
	for _, term := range TermsForTargetLocale(context.GlossaryTerms, locale) {
		for _, text := range sourceTexts {
			if term.AppliesTo(text) {
				terms = append(terms, term)
				break
			}
		}
	}
	context.GlossaryTerms = terms
	return context
}

// JoinInstructions joins instruction parts with a blank line, skipping empty ones; "" when
// nothing is left (joinInstructions).
func JoinInstructions(parts ...string) string {
	kept := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := jsTrim(part); trimmed != "" {
			kept = append(kept, trimmed)
		}
	}
	return strings.Join(kept, "\n\n")
}

// CapFeedback keeps the unique feedback lines in first-seen order, at most MaxFeedbackLines, so a
// retry prompt stays small (capFeedback).
func CapFeedback(lines []string) []string {
	seen := make(map[string]struct{}, len(lines))
	out := make([]string, 0, min(len(lines), MaxFeedbackLines))
	for _, line := range lines {
		if _, ok := seen[line]; ok {
			continue
		}
		seen[line] = struct{}{}
		if len(out) < MaxFeedbackLines {
			out = append(out, line)
		}
	}
	return out
}

// ChunkPrompt is what one chunk's system prompt is built from.
type ChunkPrompt struct {
	Context SandboxContext `json:"context"`
	Locale  string         `json:"locale"`
	// SourceTexts are the chunk's source strings, in chunk order.
	SourceTexts []string `json:"sourceTexts"`
	// Instructions are the job's own instructions ("" for none).
	Instructions        string   `json:"instructions"`
	PlaceholderPatterns []string `json:"placeholderPatterns"`
	// Feedback are the retry lines for the chunk's language, from the previous round.
	Feedback []string `json:"feedback,omitempty"`
}

// BuildChunkPrompt is a chunk's system prompt, as planPipelineRoundStep builds it: the chunk's
// context, then the job's instructions, the custom placeholder rule and the retry feedback.
func BuildChunkPrompt(input ChunkPrompt) string {
	return BuildSandboxConfigPrompt(
		ChunkContext(input.Context, input.Locale, input.SourceTexts),
		JoinInstructions(
			input.Instructions,
			CustomPlaceholderInstructions(input.SourceTexts, input.PlaceholderPatterns),
			strings.Join(input.Feedback, "\n"),
		),
	)
}

// SourceContainsTerm reports whether source text holds a glossary term on token boundaries,
// with the English variants concordance accepts unless exactFormOnly (sourceContainsTerm).
func SourceContainsTerm(sourceText, sourceTerm string, caseSensitive, exactFormOnly bool) bool {
	return glossarymatch.ContainsSourceTerm(sourceText, sourceTerm, caseSensitive, exactFormOnly)
}
