package main

import (
	"context"
	"fmt"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

// assembledContext is what assembleFileTranslationContextStep returns.
type assembledContext struct {
	Context           promptctx.SandboxContext
	GuidelinesEnabled bool
	GuidelineTrace    *promptctx.GuidelineTrace
}

// contextSourceText is the text that glossary terms and guidelines are looked up in. A Trados or
// memoQ file can be a zip, and holds translations and an embedded copy of the original file, so
// only its source text is used.
func contextSourceText(filename string, content []byte) string {
	if translationfileparser.IsBilingualDocumentPath(filename) {
		if document, err := translationfileparser.ReadBilingualDocument(content); err == nil {
			texts := make([]string, len(document.Segments))
			for i, segment := range document.Segments {
				texts[i] = segment.Source
			}
			return strings.Join(texts, "\n")
		}
	}
	return strings.ToValidUTF8(string(content), "\uFFFD")
}

// jobContext is what the model is told about the job, as fileTranslationJobContext in the web app.
// People write the description as the job's context in New job, and callers of the API can add
// `metadata.context`.
func jobContext(metadata map[string]string) string {
	description, extra := strings.TrimSpace(metadata["description"]), strings.TrimSpace(metadata["context"])
	if description == "" || description == extra {
		return extra
	}
	if extra == "" {
		return description
	}
	return description + "\n\n" + extra
}

// assembleContext ports assembleFileTranslationContextStep for a file on the pipeline: the
// project's name and translation context, the job's context, the uploaded guidelines (when the
// workspace has them) and the glossary terms the file's text holds. It records the job's
// generation provenance and context snapshot.
func (p *preparer) assembleContext(ctx context.Context, job jobRef, project projectRow, input fileJobInput, sourceText string) (assembledContext, error) {
	enabled := autumn.IsBooleanFeatureEnabled(ctx, p.autumn, project.OrganizationID, autumn.Guidelines)
	pairs, err := promptctx.ListGlossaryTermsForProject(ctx, p.pool, promptctx.ProjectGlossaryQuery{
		OrganizationID: project.OrganizationID,
		ProjectID:      job.ProjectID,
		SourceLocale:   input.SourceLocale,
		TargetLocales:  input.TargetLocales,
		MaxPairs:       promptctx.FileTranslationGlossaryPairLimit,
	})
	if err != nil {
		return assembledContext{}, err
	}
	guidelines := promptctx.LoadTranslationGuidelines(ctx, p.guidelines, enabled, promptctx.GuidelineInput{
		OrganizationID: project.OrganizationID,
		ProjectID:      job.ProjectID,
		TargetLocales:  input.TargetLocales,
		SourceText:     promptctx.GuidelineSourceText(sourceText),
	})

	matched := matchedGlossaryPairs(pairs, sourceText)
	glossaryTerms := promptctx.FileJobGlossaryTerms(matched, sourceText)
	translationContext := ""
	if project.TranslationContext != nil {
		translationContext = *project.TranslationContext
	}
	assembled := assembledContext{
		Context: promptctx.SandboxContext{
			ProjectName:               project.Name,
			ProjectTranslationContext: translationContext,
			JobContext:                jobContext(input.Metadata),
			KnowledgeMemory:           guidelines.Text,
			GlossaryTerms:             glossaryTerms,
		},
		GuidelinesEnabled: enabled,
		GuidelineTrace:    guidelines.Trace,
	}

	models := joblifecycle.GroupLanguageModels(input.TargetLocales, func(locale string) (joblifecycle.GenerationModel, bool) {
		plan := pipeline.RunPlan{LocaleModels: input.LocaleModels}
		return joblifecycle.GenerationModelFromGatewayID(plan.ModelFor(locale, p.model), joblifecycle.CredentialSourceGateway), true
	})
	refs := make([]joblifecycle.GlossaryTermRef, len(matched))
	for i, pair := range matched {
		refs[i] = joblifecycle.GlossaryTermRef{GlossaryID: pair.GlossaryID, GlossaryName: pair.GlossaryName}
	}
	documents := make([]joblifecycle.UploadedGuidelineUse, len(guidelines.Documents))
	for i, document := range guidelines.Documents {
		documents[i] = joblifecycle.UploadedGuidelineUse{
			DocumentID: document.DocumentID, RevisionID: document.RevisionID, Version: document.Version,
			Title: document.Title, Mandatory: document.Mandatory, Locale: document.Locale, Omitted: document.Omitted,
		}
	}
	if _, err := p.lifecycle.RecordGenerationProvenance(ctx, job.JobID, joblifecycle.GenerationProvenance{
		LanguageModels:      models,
		Guidelines:          joblifecycle.GuidelinesUsed{Documents: documents},
		Glossaries:          joblifecycle.GlossaryUses(refs),
		TranslationMemories: []joblifecycle.TranslationMemoryUse{},
		CustomInstructions:  strings.TrimSpace(input.Metadata["instructions"]) != "",
	}); err != nil {
		return assembledContext{}, fmt.Errorf("record provenance: %w", err)
	}

	snapshotTerms := make([]joblifecycle.SnapshotGlossaryTerm, len(glossaryTerms))
	for i, term := range glossaryTerms {
		description := term.Description
		snapshotTerms[i] = joblifecycle.SnapshotGlossaryTerm{
			SourceTerm: term.SourceTerm, TargetTerm: term.TargetTerm, TargetLocale: term.TargetLocale,
			Description: &description, Forbidden: term.Forbidden != nil && *term.Forbidden,
			CaseSensitive: term.CaseSensitive, ExactFormOnly: term.ExactFormOnly, AcceptedTargetTerms: term.AcceptedTargetTerms,
			OverriddenBy: term.OverriddenBy,
		}
	}
	if err := p.lifecycle.WriteContextSnapshot(ctx, job.JobID, job.ProjectID, joblifecycle.ContextSnapshot{
		Project: joblifecycle.SnapshotProject{
			ID: project.ID, Name: project.Name, OrganizationID: project.OrganizationID, TranslationContext: project.TranslationContext,
		},
		Job: joblifecycle.SnapshotJob{
			SourceLocale: input.SourceLocale, TargetLocales: input.TargetLocales, Metadata: input.Metadata,
		},
		GlossaryTerms: snapshotTerms,
	}); err != nil {
		return assembledContext{}, err
	}
	return assembled, nil
}

// matchedGlossaryPairs keeps the pairs whose source term the file's text holds, at most
// FileJobGlossaryTermLimit, as FileJobGlossaryTerms does, for provenance.
func matchedGlossaryPairs(pairs []promptctx.GlossaryTermPair, sourceText string) []promptctx.GlossaryTermPair {
	matched := []promptctx.GlossaryTermPair{}
	for _, pair := range pairs {
		if len(matched) == promptctx.FileJobGlossaryTermLimit {
			break
		}
		if pair.AppliesTo(sourceText) {
			matched = append(matched, pair)
		}
	}
	return matched
}

// guidelineContextEvents ports guidelineContextEvents: five events for one context load. Later
// steps are skipped when guidelines are off or retrieval did not succeed.
func guidelineContextEvents(enabled bool, trace *promptctx.GuidelineTrace) []joblifecycle.Event {
	if !enabled {
		trace = nil
	}
	var recorded *promptctx.GuidelineTrace
	if trace != nil && trace.Result == promptctx.GuidelineResultOK {
		recorded = trace
	}
	event := func(payload map[string]any) joblifecycle.Event {
		return joblifecycle.Event{Type: joblifecycle.EventGuidelineContext, Payload: payload}
	}
	retrieve := map[string]any{"step": "retrieve", "status": "skipped", "localeCount": 0}
	result := map[string]any{"step": "result", "status": "skipped", "code": nil, "titles": []string{}}
	if trace != nil {
		retrieve["status"], retrieve["localeCount"] = "called", trace.LocaleCount
		result["status"] = trace.Result
		if trace.ErrorCode != nil {
			result["code"] = *trace.ErrorCode
		}
		if trace.Result == promptctx.GuidelineResultOK {
			result["titles"] = trace.IncludedTitles
		}
	}
	mandatory := map[string]any{"step": "mandatory", "status": "skipped", "includedCount": 0, "omittedCount": 0}
	passages := map[string]any{"step": "passages", "status": "skipped", "passageCount": 0, "documentCount": 0, "searchAvailable": false}
	if recorded != nil {
		mandatory = map[string]any{
			"step": "mandatory", "status": "recorded",
			"includedCount": recorded.MandatoryIncludedCount, "omittedCount": recorded.MandatoryOmittedCount,
		}
		passages = map[string]any{
			"step": "passages", "status": "recorded",
			"passageCount": recorded.PassageCount, "documentCount": recorded.PassageDocumentCount,
			"searchAvailable": recorded.SearchAvailable,
		}
	}
	return []joblifecycle.Event{
		event(map[string]any{"step": "flag", "enabled": enabled}),
		event(retrieve),
		event(result),
		event(mandatory),
		event(passages),
	}
}
