package joblifecycle

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/glossarymatch"
	"github.com/jackc/pgx/v5"
)

// What a translation job gave the model, as generation-provenance.ts keeps it: identities and
// counts only. Guideline text, passages, instructions and prompts never belong here, because the
// activity log copies it.

// Credential sources of a generation model.
const (
	CredentialSourceBYOK    = "byok"
	CredentialSourceGateway = "gateway"
)

// GenerationTrigger is who or what started a job.
type GenerationTrigger struct {
	// Kind is automation, api_key, conversation or user.
	Kind          string `json:"kind"`
	AutomationID  string `json:"automationId,omitempty"`
	RunID         string `json:"runId,omitempty"`
	Name          string `json:"name,omitempty"`
	APIKeyID      string `json:"apiKeyId,omitempty"`
	InteractionID string `json:"interactionId,omitempty"`
	UserID        string `json:"userId,omitempty"`
}

// valid follows generationTriggerSchema.
func (t GenerationTrigger) valid() bool {
	switch t.Kind {
	case "automation":
		return t.AutomationID != "" && t.RunID != ""
	case "api_key":
		return t.APIKeyID != ""
	case "conversation":
		return t.InteractionID != ""
	case "user":
		return t.UserID != ""
	}
	return false
}

// normalized drops the fields another kind of trigger has, as the schema's parse does.
func (t GenerationTrigger) normalized() GenerationTrigger {
	switch t.Kind {
	case "automation":
		return GenerationTrigger{Kind: t.Kind, AutomationID: t.AutomationID, RunID: t.RunID, Name: t.Name}
	case "api_key":
		return GenerationTrigger{Kind: t.Kind, APIKeyID: t.APIKeyID}
	case "conversation":
		return GenerationTrigger{Kind: t.Kind, InteractionID: t.InteractionID}
	default:
		return GenerationTrigger{Kind: t.Kind, UserID: t.UserID}
	}
}

// GenerationModel is the model that generated a job's output.
type GenerationModel struct {
	Provider         string `json:"provider"`
	Model            string `json:"model"`
	CredentialSource string `json:"credentialSource"`
}

// LanguageModel is the model that translated some of a job's languages.
type LanguageModel struct {
	GenerationModel
	Locales []string `json:"locales"`
}

// UploadedGuidelineUse is a guideline document revision a job used.
type UploadedGuidelineUse struct {
	DocumentID string `json:"documentId"`
	RevisionID string `json:"revisionId"`
	Version    int    `json:"version"`
	Title      string `json:"title"`
	Mandatory  bool   `json:"mandatory"`
	Locale     string `json:"locale,omitempty"`
	// Omitted is a mandatory guideline left out because it did not fit the context budget.
	Omitted bool `json:"omitted,omitempty"`
}

// GuidelinesUsed is the guideline documents a job used.
type GuidelinesUsed struct {
	Documents []UploadedGuidelineUse `json:"documents"`
}

// GlossaryUse is how many terms of a glossary a job used.
type GlossaryUse struct {
	GlossaryID string `json:"glossaryId"`
	Name       string `json:"name"`
	TermCount  int    `json:"termCount"`
}

// TranslationMemoryUse is how many matches of a translation memory a job used.
type TranslationMemoryUse struct {
	MemoryID   string `json:"memoryId"`
	Name       string `json:"name"`
	MatchCount int    `json:"matchCount"`
}

// GenerationProvenance is jobs.generation_provenance.
type GenerationProvenance struct {
	Trigger *GenerationTrigger `json:"trigger,omitempty"`
	Model   *GenerationModel   `json:"model,omitempty"`
	// LanguageModels is which model translated which languages, when the job used more than one.
	LanguageModels      []LanguageModel        `json:"languageModels,omitempty"`
	Guidelines          GuidelinesUsed         `json:"guidelines"`
	Glossaries          []GlossaryUse          `json:"glossaries"`
	TranslationMemories []TranslationMemoryUse `json:"translationMemories"`
	CustomInstructions  bool                   `json:"customInstructions"`
}

// GenerationModelFromGatewayID splits a gateway model id such as provider/model.
func GenerationModelFromGatewayID(modelID, credentialSource string) GenerationModel {
	if separator := strings.Index(modelID, "/"); separator > 0 {
		return GenerationModel{Provider: modelID[:separator], Model: modelID[separator+1:], CredentialSource: credentialSource}
	}
	return GenerationModel{Provider: "unknown", Model: modelID, CredentialSource: credentialSource}
}

// GlossaryTermRef is a matched glossary term, by the glossary it came from.
type GlossaryTermRef struct {
	GlossaryID   string
	GlossaryName string
}

// GlossaryUses counts terms per glossary, ordered by the first term seen.
func GlossaryUses(terms []GlossaryTermRef) []GlossaryUse {
	uses := []GlossaryUse{}
	index := map[string]int{}
	for _, term := range terms {
		if i, ok := index[term.GlossaryID]; ok {
			uses[i].TermCount++
			continue
		}
		index[term.GlossaryID] = len(uses)
		uses = append(uses, GlossaryUse{GlossaryID: term.GlossaryID, Name: term.GlossaryName, TermCount: 1})
	}
	return uses
}

// MemoryMatchRef is a translation memory match, by the memory it came from.
type MemoryMatchRef struct {
	MemoryID   string
	MemoryName string
}

// TranslationMemoryUses counts matches per memory, ordered by the first match seen.
func TranslationMemoryUses(matches []MemoryMatchRef) []TranslationMemoryUse {
	uses := []TranslationMemoryUse{}
	index := map[string]int{}
	for _, match := range matches {
		if i, ok := index[match.MemoryID]; ok {
			uses[i].MatchCount++
			continue
		}
		index[match.MemoryID] = len(uses)
		uses = append(uses, TranslationMemoryUse{MemoryID: match.MemoryID, Name: match.MemoryName, MatchCount: 1})
	}
	return uses
}

// RecordGenerationProvenance ports recordJobGenerationProvenance: it stores what the job gave the
// model, keeping a trigger recorded when the job was enqueued, or else the job's API key,
// conversation or creator. Provenance.Trigger is ignored. LanguageModels names the model of every
// language of this run; the job's other languages keep the model recorded for them, and the list is
// left out when all of them share one. It returns nil when the job is gone.
func (s *Store) RecordGenerationProvenance(ctx context.Context, jobID string, provenance GenerationProvenance) (*GenerationProvenance, error) {
	var existing, targetLocales []byte
	var apiKeyID, interactionID, createdByUserID *string
	err := s.Pool.QueryRow(ctx, `
        select generation_provenance, api_key_id::text, interaction_id::text, created_by_user_id::text,
            input_payload->'targetLocales'
        from jobs where id = $1`, jobID).Scan(&existing, &apiKeyID, &interactionID, &createdByUserID, &targetLocales)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read job provenance: %w", err)
	}
	stored := provenance
	stored.Trigger = recordedTrigger(existing)
	if stored.Trigger == nil {
		stored.Trigger = triggerFromJobSource(apiKeyID, interactionID, createdByUserID)
	}
	if len(provenance.LanguageModels) > 0 {
		stored.LanguageModels = mergeLanguageModels(existing, targetLocales, provenance.LanguageModels)
		stored.Model = &stored.LanguageModels[0].GenerationModel
		if len(stored.LanguageModels) == 1 {
			stored.LanguageModels = nil
		}
	}
	if stored.Guidelines.Documents == nil {
		stored.Guidelines.Documents = []UploadedGuidelineUse{}
	}
	if stored.Glossaries == nil {
		stored.Glossaries = []GlossaryUse{}
	}
	if stored.TranslationMemories == nil {
		stored.TranslationMemories = []TranslationMemoryUse{}
	}
	encoded, err := encodeJSON(stored)
	if err != nil {
		return nil, err
	}
	// Provenance is no tracked column, so the write records no change event.
	if _, err := s.Pool.Exec(ctx, `update jobs set version = version + 1, generation_provenance = $2::jsonb, updated_at = now() where id = $1`,
		jobID, encoded); err != nil {
		return nil, fmt.Errorf("record job provenance: %w", err)
	}
	return &stored, nil
}

// mergeLanguageModels adds the models of a run to the ones recorded for the job's languages the run
// did not cover, such as when only some languages are retried.
func mergeLanguageModels(existing, targetLocales []byte, run []LanguageModel) []LanguageModel {
	var earlier struct {
		Model          *GenerationModel `json:"model"`
		LanguageModels []LanguageModel  `json:"languageModels"`
	}
	var jobLocales []string
	if json.Unmarshal(existing, &earlier) != nil || json.Unmarshal(targetLocales, &jobLocales) != nil {
		return run
	}
	byLocale := map[string]GenerationModel{}
	if earlier.Model != nil && len(earlier.LanguageModels) == 0 {
		for _, locale := range jobLocales {
			byLocale[locale] = *earlier.Model
		}
	}
	for _, group := range append(slices.Clone(earlier.LanguageModels), run...) {
		for _, locale := range group.Locales {
			byLocale[locale] = group.GenerationModel
		}
	}
	locales := slices.Clone(jobLocales)
	for _, group := range run {
		locales = append(locales, group.Locales...)
	}
	return GroupLanguageModels(locales, func(locale string) (GenerationModel, bool) {
		model, ok := byLocale[locale]
		return model, ok
	})
}

// GroupLanguageModels puts the languages of each model together, in the order they are first used.
// modelOf reports false for a language without a known model, which is left out.
func GroupLanguageModels(locales []string, modelOf func(locale string) (GenerationModel, bool)) []LanguageModel {
	var groups []LanguageModel
	seen := map[string]bool{}
	for _, locale := range locales {
		model, ok := modelOf(locale)
		if !ok || seen[locale] {
			continue
		}
		seen[locale] = true
		index := slices.IndexFunc(groups, func(group LanguageModel) bool { return group.GenerationModel == model })
		if index < 0 {
			groups = append(groups, LanguageModel{GenerationModel: model, Locales: []string{locale}})
			continue
		}
		groups[index].Locales = append(groups[index].Locales, locale)
	}
	return groups
}

func recordedTrigger(provenance []byte) *GenerationTrigger {
	var stored struct {
		Trigger *GenerationTrigger `json:"trigger"`
	}
	if len(provenance) == 0 || json.Unmarshal(provenance, &stored) != nil || stored.Trigger == nil || !stored.Trigger.valid() {
		return nil
	}
	trigger := stored.Trigger.normalized()
	return &trigger
}

// triggerFromJobSource ports generationTriggerFromJobSource.
func triggerFromJobSource(apiKeyID, interactionID, createdByUserID *string) *GenerationTrigger {
	switch {
	case apiKeyID != nil && *apiKeyID != "":
		return &GenerationTrigger{Kind: "api_key", APIKeyID: *apiKeyID}
	case interactionID != nil && *interactionID != "":
		return &GenerationTrigger{Kind: "conversation", InteractionID: *interactionID}
	case createdByUserID != nil && *createdByUserID != "":
		return &GenerationTrigger{Kind: "user", UserID: *createdByUserID}
	}
	return nil
}

// SnapshotProject is the project part of a context snapshot.
type SnapshotProject struct {
	ID                 string  `json:"id"`
	Name               string  `json:"name"`
	OrganizationID     string  `json:"organizationId"`
	TranslationContext *string `json:"translationContext"`
}

// SnapshotJob is the job part of a context snapshot.
type SnapshotJob struct {
	SourceLocale  string            `json:"sourceLocale"`
	TargetLocales []string          `json:"targetLocales"`
	Metadata      map[string]string `json:"metadata,omitempty"`
}

// SnapshotGlossaryTerm is a glossary term the model was given.
type SnapshotGlossaryTerm struct {
	SourceTerm          string                     `json:"sourceTerm"`
	TargetTerm          string                     `json:"targetTerm"`
	TargetLocale        string                     `json:"targetLocale"`
	Description         *string                    `json:"description"`
	Forbidden           bool                       `json:"forbidden"`
	CaseSensitive       bool                       `json:"caseSensitive"`
	ExactFormOnly       bool                       `json:"exactFormOnly,omitempty"`
	AcceptedTargetTerms []string                   `json:"acceptedTargetTerms,omitempty"`
	OverriddenBy        []glossarymatch.SourceTerm `json:"overriddenBy,omitempty"`
}

// ContextSnapshot is jobs.context_snapshot: what the context assembly gave the run.
type ContextSnapshot struct {
	Project       SnapshotProject        `json:"project"`
	Job           SnapshotJob            `json:"job"`
	GlossaryTerms []SnapshotGlossaryTerm `json:"glossaryTerms"`
}

// WriteContextSnapshot stores the context a job was translated with, as
// assembleFileTranslationContextStep does, stamped with when it was assembled.
func (s *Store) WriteContextSnapshot(ctx context.Context, jobID, projectID string, snapshot ContextSnapshot) error {
	if snapshot.GlossaryTerms == nil {
		snapshot.GlossaryTerms = []SnapshotGlossaryTerm{}
	}
	if snapshot.Job.TargetLocales == nil {
		snapshot.Job.TargetLocales = []string{}
	}
	encoded, err := encodeJSON(struct {
		AssembledAt string `json:"assembledAt"`
		ContextSnapshot
	}{AssembledAt: s.now().UTC().Format("2006-01-02T15:04:05.000Z"), ContextSnapshot: snapshot})
	if err != nil {
		return err
	}
	// The snapshot is no tracked column, so the write records no change event.
	if _, err := s.Pool.Exec(ctx, `update jobs set version = version + 1, context_snapshot = $3::jsonb, updated_at = now() where id = $1 and project_id = $2`,
		jobID, projectID, encoded); err != nil {
		return fmt.Errorf("write context snapshot: %w", err)
	}
	return nil
}
