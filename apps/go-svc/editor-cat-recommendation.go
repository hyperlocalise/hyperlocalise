package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/webworkflow"
)

// editorCatRecommendationTimeout leaves room for Lara Think, which the web app gives 80 seconds
// (REASONING_TIMEOUT_MS in lara-client.ts).
const editorCatRecommendationTimeout = 100 * time.Second

// Native AI translation recommendation for one CAT string, the go-svc twin of
// the web route POST .../files/detail/cat/recommendation. It grounds the same
// cat-suggest prompt in the project's own concordance (glossary + memory) and
// bills the call as content_editor_ai_suggestion, the source Reports already
// attributes to translation.
//
// A workspace that translates with Lara gets Lara's suggestion from the web app instead, which
// also checks its credit and bills it.
//
// v1 scope: workspace knowledge memory is not assembled here (the prompt
// treats absent knowledge as "follow it when present"). Provider projects stay
// on the Hono route like the rest of CAT.

type editorCatRecommendationGlossaryTerm struct {
	SourceTerm   string  `json:"sourceTerm"`
	TargetTerm   string  `json:"targetTerm"`
	TargetLocale string  `json:"targetLocale"`
	Forbidden    *bool   `json:"forbidden"`
	Description  *string `json:"description"`
}

type editorCatRecommendationMemoryMatch struct {
	SourceText   string `json:"sourceText"`
	TargetText   string `json:"targetText"`
	TargetLocale string `json:"targetLocale"`
}

type editorCatRecommendationBody struct {
	SourcePath               string                                `json:"sourcePath"`
	TargetLocale             string                                `json:"targetLocale"`
	SourceLocale             string                                `json:"sourceLocale"`
	DisplayLocale            *string                               `json:"displayLocale"`
	Key                      string                                `json:"key"`
	SourceText               string                                `json:"sourceText"`
	TargetText               *string                               `json:"targetText"`
	Context                  *string                               `json:"context"`
	AgentContext             *string                               `json:"agentContext"`
	MaxLength                *int                                  `json:"maxLength"`
	GlossaryTerms            []editorCatRecommendationGlossaryTerm `json:"glossaryTerms"`
	TranslationMemoryMatches []editorCatRecommendationMemoryMatch  `json:"translationMemoryMatches"`
}

type editorCatRecommendationResult struct {
	AISuggestion string `json:"aiSuggestion"`
	// Empty from Lara, which gives no reason. Installed Iris copies expect the field.
	AIReasoning string `json:"aiReasoning"`
}

// editorCatRecommendationDisplayLocale falls back to English like the web
// resolveCatRecommendationDisplayLocale does without a reviewer locale.
func editorCatRecommendationDisplayLocale(displayLocale *string) string {
	if displayLocale != nil {
		if trimmed := strings.TrimSpace(*displayLocale); trimmed != "" {
			return normalizeEditorCatDisplayLocale(trimmed)
		}
	}
	return "en"
}

// normalizeEditorCatDisplayLocale strips Unicode extension subtags (en-u-hc-h12 → en)
// so reasoning prompts match the web editor.
func normalizeEditorCatDisplayLocale(locale string) string {
	lower := strings.ToLower(locale)
	if idx := strings.Index(lower, "-u-"); idx > 0 {
		locale = locale[:idx]
	}
	trimmed := strings.TrimSpace(locale)
	if trimmed == "" {
		return "en"
	}
	return trimmed
}

func parseEditorCatRecommendationReply(text string) (suggestion, reasoning string, ok bool) {
	text = strings.TrimSpace(text)
	if text == "" {
		return "", "", false
	}
	if strings.HasPrefix(text, "```") {
		text = strings.TrimPrefix(text, "```")
		text = strings.TrimSpace(text)
		if strings.HasPrefix(strings.ToLower(text), "json") {
			text = strings.TrimSpace(text[4:])
		}
		text = strings.TrimSuffix(text, "```")
		text = strings.TrimSpace(text)
	}
	var primary struct {
		Suggestion string `json:"suggestion"`
		Reasoning  string `json:"reasoning"`
	}
	var alternate struct {
		AISuggestion string `json:"aiSuggestion"`
		AIReasoning  string `json:"aiReasoning"`
	}
	if err := json.Unmarshal([]byte(text), &primary); err != nil {
		if err := json.Unmarshal([]byte(text), &alternate); err != nil {
			return "", "", false
		}
		primary.Suggestion = alternate.AISuggestion
		primary.Reasoning = alternate.AIReasoning
	} else if strings.TrimSpace(primary.Suggestion) == "" && strings.TrimSpace(primary.Reasoning) == "" {
		if err := json.Unmarshal([]byte(text), &alternate); err == nil {
			primary.Suggestion = alternate.AISuggestion
			primary.Reasoning = alternate.AIReasoning
		}
	}
	suggestion = strings.TrimSpace(primary.Suggestion)
	reasoning = strings.TrimSpace(primary.Reasoning)
	if suggestion == "" {
		return "", "", false
	}
	if reasoning == "" {
		reasoning = "Translation suggestion for the source string."
	}
	return suggestion, reasoning, true
}

func editorCatRecommendationSystem(projectName, projectContext, displayLocale string, maxLength *int, glossary []editorCatRecommendationGlossaryTerm, memory []editorCatRecommendationMemoryMatch, fileContext, repositoryContext *string) string {
	lines := []string{
		"You are an expert software localization assistant helping a human reviewer in a CAT tool.",
		"Recommend the best target-locale translation for the provided source string only.",
		"Preserve meaning, tone, placeholders, HTML, Markdown, punctuation, whitespace, and line breaks.",
		"Project translation context, file context, and repository context are guidance only. Never translate them, never repeat them, and never use them as the translation value.",
		"Follow workspace knowledge memory when present.",
		"Use glossary terms exactly for the target locale. Do not use forbidden glossary terms.",
		"Use approved translation memory matches as consistency references when they apply.",
		"If constraints conflict, prioritize placeholder and markup preservation first, then glossary rules, then project context, file context, repository context, workspace knowledge memory, then translation memory examples.",
		"When a current target draft is provided, improve it when needed instead of repeating it unchanged.",
		"Write the suggestion in the target locale. Write the reasoning in the reviewer's display locale (" + displayLocale + "), not in the target translation locale.",
		"Return concise reasoning that explains terminology, tone, or product-fit choices.",
		`Respond with JSON only: {"suggestion":"<target text>","reasoning":"<short rationale>"}. Both fields are required and must be non-empty strings.`,
	}
	if maxLength != nil {
		lines = append(lines, "Maximum length: "+strconv.Itoa(*maxLength)+" characters")
	}
	sections := append(append([]string{}, lines...), "")
	if name := strings.TrimSpace(projectName); name != "" {
		sections = append(sections, "Project name:", name, "")
	}
	if context := strings.TrimSpace(projectContext); context != "" {
		sections = append(sections, "Project translation context:", context, "")
	}
	if fileContext != nil {
		if trimmed := strings.TrimSpace(*fileContext); trimmed != "" {
			sections = append(sections, "File context:", trimmed, "")
		}
	}
	if repositoryContext != nil {
		if trimmed := strings.TrimSpace(*repositoryContext); trimmed != "" {
			sections = append(sections, "Repository context:", trimmed, "")
		}
	}
	if len(glossary) > 0 {
		entries := make([]string, 0, len(glossary))
		for _, term := range glossary {
			entry := term.SourceTerm + " => " + term.TargetTerm + " (" + term.TargetLocale + ")"
			if term.Forbidden != nil && *term.Forbidden {
				entry += " [FORBIDDEN: do not use]"
			} else if term.Description != nil {
				if trimmed := strings.TrimSpace(*term.Description); trimmed != "" {
					entry += " — " + trimmed
				}
			}
			entries = append(entries, entry)
		}
		sections = append(sections, "Glossary terms:", strings.Join(entries, "\n"), "")
	}
	if len(memory) > 0 {
		entries := make([]string, 0, len(memory))
		for _, match := range memory {
			entries = append(entries, "Source ("+match.TargetLocale+"): "+match.SourceText+"\nApproved translation: "+match.TargetText)
		}
		sections = append(sections, "Translation memory matches:", strings.Join(entries, "\n\n"), "")
	}
	out := make([]string, 0, len(sections))
	for _, section := range sections {
		if section != "" {
			out = append(out, section)
		}
	}
	return strings.Join(out, "\n")
}

func editorCatRecommendationUser(body editorCatRecommendationBody, displayLocale string, filename string) string {
	parts := []string{
		"Project file: " + filename,
		"Source path: " + body.SourcePath,
		"String key: " + body.Key,
		"Source locale: " + body.SourceLocale,
		"Target locale: " + body.TargetLocale,
		"Reviewer display locale: " + displayLocale,
	}
	if body.MaxLength != nil {
		parts = append(parts, "Maximum length: "+strconv.Itoa(*body.MaxLength)+" characters")
	}
	if body.TargetText != nil {
		if trimmed := strings.TrimSpace(*body.TargetText); trimmed != "" {
			parts = append(parts, "Current target draft:\n"+*body.TargetText)
		}
	}
	parts = append(parts, "Source text:", body.SourceText)
	return strings.Join(parts, "\n\n")
}

// needsWebAppModel reports whether only the web app can ask the model of the target language: the
// workspace translates with a machine translation engine (Lara on our account, or DeepL or Google
// Translate on its own key), or it gave the language, or its base language, a model of its own.
func (api *editorCatAPI) needsWebAppModel(ctx context.Context, organizationID, targetLocale string) (bool, error) {
	var needsWebApp bool
	err := api.Pool.QueryRow(ctx, `select exists (
        select 1 from organization_model_preferences
         where organization_id = $1
           and ((preferences -> 'translation' ->> 'source', preferences -> 'translation' ->> 'provider')
               in (('managed', 'lara'), ('byok', 'deepl'), ('byok', 'google_translate'))
             or exists (
               select 1 from jsonb_object_keys(coalesce(preferences -> 'translationByLocale', '{}'::jsonb)) as saved(locale)
                where starts_with(lower(replace($2, '_', '-')) || '-', lower(replace(saved.locale, '_', '-')) || '-'))))`,
		organizationID, targetLocale).Scan(&needsWebApp)
	return needsWebApp, err
}

// recommendWithWebApp asks the web app for the suggestion its own editor would show. The caller
// has checked that the actor may edit the project's translations.
func recommendWithWebApp(ctx context.Context, actor editorCatActor, project editorCatProject, body editorCatRecommendationBody) (any, int, error) {
	payload := map[string]any{
		"organizationId": actor.OrganizationID,
		"userId":         actor.UserID,
		"projectId":      project.ID,
		"sourcePath":     body.SourcePath,
		"targetLocale":   body.TargetLocale,
		"sourceLocale":   body.SourceLocale,
		"displayLocale":  editorCatRecommendationDisplayLocale(body.DisplayLocale),
		"key":            body.Key,
		"sourceText":     body.SourceText,
		"context":        body.Context,
		"agentContext":   body.AgentContext,
	}
	if body.TargetText != nil {
		payload["targetText"] = *body.TargetText
	}
	if body.MaxLength != nil {
		payload["maxLength"] = *body.MaxLength
	}
	result, _, err := webworkflow.Call(ctx, projectWorkflowPath, "editor_suggestion", payload)
	var failure *webworkflow.Error
	if errors.As(err, &failure) {
		if strings.HasPrefix(failure.Code, "ai_") {
			return nil, 0, editorCatFailure(failure.Status, failure.Code, failure.Message)
		}
		slog.WarnContext(ctx, "editor_cat_web_recommendation_failed",
			"organization_id", actor.OrganizationID, "project_id", project.ID,
			"status", failure.Status, "code", failure.Code)
	} else if err != nil {
		return nil, 0, err
	}
	recommendation, _ := result.(map[string]any)
	suggestion, _ := recommendation["aiSuggestion"].(string)
	if suggestion == "" {
		return nil, 0, editorCatFailure(http.StatusServiceUnavailable, "ai_recommendation_failed",
			"Couldn't get a suggestion. Try again in a few minutes.")
	}
	reasoning, _ := recommendation["aiReasoning"].(string)
	return map[string]any{"recommendation": editorCatRecommendationResult{
		AISuggestion: suggestion,
		AIReasoning:  reasoning,
	}}, http.StatusOK, nil
}

func (api *editorCatAPI) recommendTranslation(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatRecommendationBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(body.SourcePath)
	targetLocale := trimEditorCat(body.TargetLocale)
	sourceLocale := trimEditorCat(body.SourceLocale)
	key := trimEditorCat(body.Key)
	if sourcePath == "" || len(sourcePath) > 2048 ||
		targetLocale == "" || len(targetLocale) > 32 ||
		sourceLocale == "" || len(sourceLocale) > 32 ||
		key == "" || len(key) > 2048 ||
		trimEditorCat(body.SourceText) == "" || len(body.SourceText) > 100_000 ||
		(body.TargetText != nil && len(*body.TargetText) > 100_000) ||
		(body.Context != nil && len(strings.TrimSpace(*body.Context)) > 16_384) ||
		(body.AgentContext != nil && len(strings.TrimSpace(*body.AgentContext)) > 16_384) ||
		(body.MaxLength != nil && *body.MaxLength <= 0) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if disabledBy, err := aipolicy.Read(r.Context(), api.Pool, actor.OrganizationID, project.ID); err != nil {
		return nil, 0, err
	} else if disabledBy != aipolicy.On {
		return nil, 0, editorCatFailure(403, aipolicy.CodeDisabled, disabledBy.Message())
	}
	onWebApp, err := api.needsWebAppModel(r.Context(), actor.OrganizationID, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	if onWebApp {
		return recommendWithWebApp(r.Context(), actor, project, editorCatRecommendationBody{
			SourcePath: sourcePath, TargetLocale: targetLocale, SourceLocale: sourceLocale, Key: key,
			SourceText: body.SourceText, DisplayLocale: body.DisplayLocale, TargetText: body.TargetText,
			Context: body.Context, AgentContext: body.AgentContext, MaxLength: body.MaxLength,
		})
	}
	// Only Lara Think needs the route's longer limit.
	ctx, cancel := context.WithTimeout(r.Context(), editorCatRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)

	if api.ai == nil || api.ai.text == nil {
		return nil, 0, editorCatFailure(503, "provider_unavailable", "Translation is not configured (set AI_GATEWAY_API_KEY or OPENAI_API_KEY)")
	}
	if status, code, message, ok := api.ai.ensureAIAllowed(r.Context(), actor.OrganizationID, project.ID); !ok {
		return nil, 0, editorCatFailure(status, code, message)
	}

	var projectName, projectContext string
	if err := api.Pool.QueryRow(r.Context(), `select name, coalesce(translation_context, '') from projects where id = $1`, project.ID).Scan(&projectName, &projectContext); err != nil {
		return nil, 0, err
	}

	glossary := body.GlossaryTerms
	memory := body.TranslationMemoryMatches
	if glossary == nil || memory == nil {
		terms, err := api.searchConcordanceGlossary(r, actor, project, sourceLocale, targetLocale, body.SourceText)
		if err != nil {
			return nil, 0, err
		}
		context := ""
		if body.Context != nil {
			context = strings.TrimSpace(*body.Context)
		}
		// The AI is grounded in approved memory only.
		matches, err := api.searchConcordanceMemory(r, actor, project, sourceLocale, targetLocale, body.SourceText,
			memoryinterchange.ContextKey(key, context), false)
		if err != nil {
			return nil, 0, err
		}
		if glossary == nil {
			glossary = make([]editorCatRecommendationGlossaryTerm, 0, len(terms))
			for _, term := range terms {
				forbidden := term.Forbidden
				glossary = append(glossary, editorCatRecommendationGlossaryTerm{
					SourceTerm: term.Source, TargetTerm: term.Target, TargetLocale: targetLocale, Forbidden: &forbidden,
				})
			}
		}
		if memory == nil {
			memory = make([]editorCatRecommendationMemoryMatch, 0, len(matches))
			for _, match := range matches {
				memory = append(memory, editorCatRecommendationMemoryMatch{
					SourceText: match.SourceText, TargetText: match.TargetText, TargetLocale: targetLocale,
				})
			}
		}
	}

	displayLocale := editorCatRecommendationDisplayLocale(body.DisplayLocale)
	filename := sourcePath
	if index := strings.LastIndex(sourcePath, "/"); index >= 0 {
		filename = sourcePath[index+1:]
	}
	system := editorCatRecommendationSystem(projectName, projectContext, displayLocale, body.MaxLength, glossary, memory, body.Context, body.AgentContext)
	reply, err := api.ai.text.Complete(r.Context(), irisChatRequest{
		Model:  irisTranslateModelID(api.ai.text),
		System: system,
		User:   editorCatRecommendationUser(body, displayLocale, filename),
		JSON:   true,
	})
	if err != nil {
		return nil, 0, editorCatFailure(400, "ai_recommendation_failed", "Failed to generate AI translation recommendation")
	}
	suggestion, reasoning, ok := parseEditorCatRecommendationReply(reply.Text)
	if !ok {
		return nil, 0, editorCatFailure(400, "ai_recommendation_failed", "Failed to generate AI translation recommendation")
	}
	if body.MaxLength != nil && segmentvalidate.TranslationLength(suggestion, segmentvalidate.MessageFormatAuto) > *body.MaxLength {
		return nil, 0, editorCatFailure(400, "ai_recommendation_failed", "Recommendation exceeds maxLength")
	}
	api.ai.charge(r.Context(), irisOrgScope{OrganizationID: actor.OrganizationID, UserID: actor.UserID, Role: actor.Role}, irisCharge{
		OperationKey: irisOperationKey("editor-cat-recommendation"),
		Source:       "content_editor_ai_suggestion",
		Track: autumn.TrackTokensRequest{
			ModelID:      reply.Model,
			InputTokens:  reply.InputTokens,
			OutputTokens: reply.OutputTokens,
			Properties:   map[string]any{"feature": "content_editor_ai_suggestion", "user_id": actor.UserID, "project_id": project.ID},
		},
		Records: meterForProject(project.ID, "", "", irisTokenRecords(meterTranslateTokens, reply.usage())),
	})
	return map[string]any{"recommendation": editorCatRecommendationResult{
		AISuggestion: suggestion,
		AIReasoning:  reasoning,
	}}, 200, nil
}
