package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/translationorigin"
	"github.com/jackc/pgx/v5"
)

// How a translation was made: what the AI was given for the string, and what a person should check.
// A file job keeps it in file_translation_segments and file_translation_chunks, a job on chosen
// strings in translation_job_key_inputs, with the score of a memory match. Other AI translations keep nothing.

// What to check in an AI translation.
const (
	// editorCatCheckTerm: a glossary term is not followed as written.
	editorCatCheckTerm = "glossary_term"
	// editorCatCheckTextOnly: the AI had the text and nothing else to go by.
	editorCatCheckTextOnly = "text_only"
	// editorCatCheckSourceChanged: the AI translated an earlier source text.
	editorCatCheckSourceChanged = "source_changed"
	// editorCatCheckQuality: the QA scan's estimate is below the project's threshold.
	editorCatCheckQuality = "low_quality"
)

// editorCatContextTextLimit is the most characters of the project's or the job's context a
// response holds; the panel shows only its start.
const editorCatContextTextLimit = 600

type editorCatHowModel struct {
	Provider string `json:"provider"`
	Model    string `json:"model"`
}

type editorCatHowTerm struct {
	Source    string `json:"source"`
	Target    string `json:"target"`
	Forbidden bool   `json:"forbidden"`
	// Followed is whether the current translation holds the term, or leaves out a forbidden one.
	Followed bool `json:"followed"`
}

type editorCatHowMatch struct {
	Source       string `json:"source"`
	Target       string `json:"target"`
	MatchPercent *int   `json:"matchPercent"`
	MemoryName   string `json:"memoryName,omitempty"`
}

type editorCatHowGuideline struct {
	Title     string `json:"title"`
	Version   int    `json:"version"`
	Mandatory bool   `json:"mandatory"`
	// Omitted is a mandatory guideline that did not fit what the AI can read at once.
	Omitted bool `json:"omitted,omitempty"`
}

type editorCatHowEdit struct {
	Name string `json:"name"`
	At   string `json:"at"`
}

type editorCatHowQuality struct {
	Score       int    `json:"score"`
	Reason      string `json:"reason"`
	EstimatedAt string `json:"estimatedAt"`
}

type editorCatHowTranslated struct {
	Origin string `json:"origin"`
	// TranslatedAt is when the origin's text was written, before anyone edited it.
	TranslatedAt string             `json:"translatedAt"`
	Model        *editorCatHowModel `json:"model"`
	// Saved is whether what the AI was given was kept. Without it only the fields above, the edit,
	// the quality and the checks they allow are known.
	Saved bool `json:"saved"`
	// MachineTranslation is an engine such as Lara, which is sent the text alone.
	MachineTranslation bool `json:"machineTranslation"`
	// OriginalText is the AI's own text, when someone changed it since.
	OriginalText *string           `json:"originalText"`
	Edit         *editorCatHowEdit `json:"edit"`
	// EarlierSourceText is the source the AI translated, when it changed since.
	EarlierSourceText *string                 `json:"earlierSourceText"`
	GlossaryTerms     []editorCatHowTerm      `json:"glossaryTerms"`
	AskedAgain        bool                    `json:"askedAgain"`
	Matches           []editorCatHowMatch     `json:"matches"`
	Guidelines        []editorCatHowGuideline `json:"guidelines"`
	ProjectContext    string                  `json:"projectContext"`
	JobDescription    string                  `json:"jobDescription"`
	StringContext     string                  `json:"stringContext"`
	Screenshot        bool                    `json:"screenshot"`
	// MemoryMatchPercent is the score of the match a translation memory filled the string with.
	MemoryMatchPercent *int                 `json:"memoryMatchPercent"`
	Quality            *editorCatHowQuality `json:"quality"`
	Checks             []string             `json:"checks"`
}

// editorCatHowSummary is what a row of the editor's list shows.
type editorCatHowSummary struct {
	ExternalStringID string   `json:"externalStringId"`
	Origin           string   `json:"origin"`
	Checks           []string `json:"checks"`
}

// editorCatKeyInput is translation_job_key_inputs.input (TranslationJobKeyInput in
// apps/hyperlocalise-web/src/lib/translation/translation-job-key-input.ts).
type editorCatKeyInput struct {
	SourceText     string                              `json:"sourceText"`
	Model          joblifecycle.GenerationModel        `json:"model"`
	Engine         string                              `json:"engine"`
	GlossaryTerms  []promptctx.GlossaryTerm            `json:"glossaryTerms"`
	Matches        []editorCatStoredMatch              `json:"matches"`
	Guidelines     []joblifecycle.UploadedGuidelineUse `json:"guidelines"`
	ProjectContext string                              `json:"projectContext"`
	StringContext  string                              `json:"stringContext"`
	Screenshot     bool                                `json:"screenshot"`
	Retried        bool                                `json:"retried"`
	// MemoryMatchScore is all that is kept of a string the memory filled: no model saw it.
	MemoryMatchScore *int `json:"memoryMatchScore"`
}

type editorCatStoredMatch struct {
	Source     string `json:"source"`
	Target     string `json:"target"`
	Score      int    `json:"score"`
	MemoryName string `json:"memoryName"`
}

// editorCatHowSQL reads, for the strings $4 of the file $5 ('*' for any) in the language $3, the
// revision that wrote the text its origin names, and what its job kept about the string. An
// approval writes a revision too, so the one a job or agent wrote goes first.
const editorCatHowSQL = `
    select k.id::text, k.source_text, t.text, t.origin::text, coalesce(made.text, t.text), coalesce(made.created_at, t.updated_at),
           edited.created_at, coalesce(nullif(trim(concat_ws(' ', eu.first_name, eu.last_name)), ''), eu.email, ''),
           j.generation_provenance, i.input,
           coalesce(s.origin, ''), s.tm_score, coalesce(s.glossary_retried, false), s.examples, st.source_text,
           c.prompt_input #> '{context,glossaryTerms}',
           left(coalesce(c.prompt_input #>> '{context,projectTranslationContext}', ''), $7),
           left(coalesce(c.prompt_input #>> '{context,jobContext}', ''), $7),
           coalesce(c.prompt_input #>> '{context,knowledgeMemory}', '') <> '',
           q.score, coalesce(q.reason, ''), q.updated_at
    from project_translation_keys k
    left join repository_source_files f on f.id = k.repository_source_file_id
    join project_translations t on t.translation_key_id = k.id and t.target_locale = $3
        and t.organization_id = $1 and t.project_id = $2
    left join lateral (
        select r.text, r.created_at, r.source_job_id
        from project_translation_revisions r
        where r.translation_id = t.id
          and r.origin::text = case t.origin::text when 'machine_post_edited' then 'machine' else t.origin::text end
        order by (r.actor_kind = 'user'), r.created_at desc, r.id desc
        limit 1
    ) made on true
    left join lateral (
        select r.created_at, r.actor_user_id
        from project_translation_revisions r
        where r.translation_id = t.id and r.origin = 'machine_post_edited' and r.text = t.text
        order by r.created_at, r.id
        limit 1
    ) edited on t.origin = 'machine_post_edited'
    left join users eu on eu.id = edited.actor_user_id
    left join jobs j on j.id = coalesce(made.source_job_id, t.source_job_id) and j.organization_id = $1 and j.project_id = $2
    left join translation_job_key_inputs i on i.job_id = j.id and i.translation_key_id = k.id and i.target_locale = $3
    left join file_translation_segments s on s.job_id = j.id and s.locale = $3 and s.key = k.key
    left join file_translation_strings st on st.job_id = j.id and st.key = k.key
    left join file_translation_chunks c on c.id = s.chunk_id
    left join translation_quality_estimates q on q.translation_id = t.id
        and q.source_hash = md5(k.source_text) and q.target_hash = md5(t.text)
    where k.id = any($4::uuid[]) and k.organization_id = $1 and k.project_id = $2
      and ($5 = '*' or f.source_path = $5) and ($6 = '' or f.branch_name = $6)
      and trim(t.text) <> ''`

type editorCatHowRequest struct {
	keyIDs       []string
	sourcePath   string
	targetLocale string
}

// loadHowTranslated reads how each string's current translation was made, by string. Strings
// without a translation are left out.
func (api *editorCatAPI) loadHowTranslated(ctx context.Context, actor editorCatActor, project editorCatProject, request editorCatHowRequest) (map[string]*editorCatHowTranslated, error) {
	scoring, err := loadSampleScoring(ctx, api.Pool, actor.OrganizationID, project.ID)
	if err != nil {
		return nil, err
	}
	// A person here through a task is held to the task's branch of the file.
	branch := ""
	if actor.TaskScope != nil {
		branch = actor.Branch
	}
	rows, err := api.Pool.Query(ctx, editorCatHowSQL,
		actor.OrganizationID, project.ID, request.targetLocale, request.keyIDs, request.sourcePath, branch, editorCatContextTextLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make(map[string]*editorCatHowTranslated, len(request.keyIDs))
	for rows.Next() {
		id, how, err := scanHowTranslated(rows, request.targetLocale, scoring.EstimationThreshold)
		if err != nil {
			return nil, err
		}
		if actor.IsVendor() {
			// A vendor may not read guidelines, what the workspace wrote for the AI, or which
			// memories it has.
			how.Guidelines, how.ProjectContext, how.JobDescription = []editorCatHowGuideline{}, "", ""
			for i := range how.Matches {
				how.Matches[i].MemoryName = ""
			}
		}
		result[id] = how
	}
	return result, rows.Err()
}

func scanHowTranslated(rows pgx.Rows, locale string, qualityThreshold float64) (string, *editorCatHowTranslated, error) {
	var (
		id, sourceText, text, madeText, segmentOrigin, editorName string
		madeAt                                                    time.Time
		editedAt, estimatedAt                                     *time.Time
		provenanceRaw, inputRaw, examplesRaw, termsRaw            []byte
		tmScore, score                                            *int
		glossaryRetried, hasGuidelines                            bool
		jobSourceText                                             *string
		qualityReason                                             string
	)
	how := &editorCatHowTranslated{
		GlossaryTerms: []editorCatHowTerm{}, Matches: []editorCatHowMatch{},
		Guidelines: []editorCatHowGuideline{}, Checks: []string{},
	}
	if err := rows.Scan(&id, &sourceText, &text, &how.Origin, &madeText, &madeAt, &editedAt, &editorName,
		&provenanceRaw, &inputRaw, &segmentOrigin, &tmScore, &glossaryRetried, &examplesRaw, &jobSourceText,
		&termsRaw, &how.ProjectContext, &how.JobDescription, &hasGuidelines,
		&score, &qualityReason, &estimatedAt); err != nil {
		return "", nil, err
	}
	how.TranslatedAt = formatActivityLogTime(madeAt)
	byAI := how.Origin == translationorigin.Machine || how.Origin == translationorigin.MachinePostEdited
	if !byAI {
		how.ProjectContext, how.JobDescription = "", ""
		if how.Origin == translationorigin.Memory && segmentOrigin == "memory" {
			how.MemoryMatchPercent = tmScore
		} else if how.Origin == translationorigin.Memory && inputRaw != nil {
			var input editorCatKeyInput
			if err := json.Unmarshal(inputRaw, &input); err != nil {
				return "", nil, fmt.Errorf("read the memory match of a string: %w", err)
			}
			how.MemoryMatchPercent = input.MemoryMatchScore
		}
		return id, how, nil
	}
	if madeText != text {
		how.OriginalText = &madeText
	}
	if editedAt != nil {
		how.Edit = &editorCatHowEdit{Name: editorName, At: formatActivityLogTime(*editedAt)}
	}

	var (
		terms      []promptctx.GlossaryTerm
		matches    []editorCatStoredMatch
		guidelines []joblifecycle.UploadedGuidelineUse
		translated string
	)
	switch {
	case inputRaw != nil:
		var input editorCatKeyInput
		if err := json.Unmarshal(inputRaw, &input); err != nil {
			return "", nil, fmt.Errorf("read what the model was given for a string: %w", err)
		}
		how.Saved = true
		how.Model = &editorCatHowModel{Provider: input.Model.Provider, Model: input.Model.Model}
		how.MachineTranslation = input.Engine == "machine_translation"
		how.AskedAgain = input.Retried
		how.ProjectContext, how.StringContext, how.Screenshot = input.ProjectContext, input.StringContext, input.Screenshot
		terms, matches, guidelines, translated = input.GlossaryTerms, input.Matches, input.Guidelines, input.SourceText
	case provenanceRaw != nil:
		var provenance joblifecycle.GenerationProvenance
		if err := json.Unmarshal(provenanceRaw, &provenance); err != nil {
			return "", nil, fmt.Errorf("read a job's provenance: %w", err)
		}
		how.Model = howModel(provenance, locale)
		// The chunk's terms are missing where the string never reached the model.
		if termsRaw == nil && !hasGuidelines && segmentOrigin != "model" && segmentOrigin != "source" {
			break
		}
		how.Saved, how.AskedAgain = true, glossaryRetried
		if termsRaw != nil {
			if err := json.Unmarshal(termsRaw, &terms); err != nil {
				return "", nil, fmt.Errorf("read a chunk's terms: %w", err)
			}
		}
		if examplesRaw != nil {
			if err := json.Unmarshal(examplesRaw, &matches); err != nil {
				return "", nil, fmt.Errorf("read a string's examples: %w", err)
			}
		}
		if hasGuidelines {
			guidelines = provenance.Guidelines.Documents
		}
		if jobSourceText != nil {
			translated = *jobSourceText
		}
	}
	if !how.Saved {
		how.ProjectContext, how.JobDescription = "", ""
	}
	how.addTerms(translated, sourceText, text, locale, terms)
	for _, match := range matches {
		view := editorCatHowMatch{Source: match.Source, Target: match.Target, MemoryName: match.MemoryName}
		if match.Score > 0 {
			view.MatchPercent = &match.Score
		}
		how.Matches = append(how.Matches, view)
	}
	for _, document := range guidelines {
		if document.Locale == "" || document.Locale == locale {
			how.Guidelines = append(how.Guidelines, editorCatHowGuideline{
				Title: document.Title, Version: document.Version, Mandatory: document.Mandatory, Omitted: document.Omitted,
			})
		}
	}
	if how.Saved && !how.MachineTranslation && len(how.GlossaryTerms) == 0 && len(how.Matches) == 0 &&
		len(how.Guidelines) == 0 && !hasGuidelines && !how.Screenshot &&
		strings.TrimSpace(how.ProjectContext+how.JobDescription+how.StringContext) == "" {
		how.Checks = append(how.Checks, editorCatCheckTextOnly)
	}
	if translated != "" && translated != sourceText {
		how.EarlierSourceText = &translated
		how.Checks = append(how.Checks, editorCatCheckSourceChanged)
	}
	if score != nil && estimatedAt != nil {
		how.Quality = &editorCatHowQuality{Score: *score, Reason: qualityReason, EstimatedAt: formatActivityLogTime(*estimatedAt)}
		if float64(*score) < qualityThreshold {
			how.Checks = append(how.Checks, editorCatCheckQuality)
		}
	}
	return id, how, nil
}

// addTerms lists the glossary terms the AI was given for the string, and whether the translation
// follows them now. Terms that only another string of its chunk holds are left out.
func (how *editorCatHowTranslated) addTerms(translated, sourceText, text, locale string, terms []promptctx.GlossaryTerm) {
	if translated == "" {
		translated = sourceText
	}
	missing := false
	seen := map[[2]string]bool{}
	for _, term := range promptctx.TermsForTargetLocale(terms, locale) {
		pair := [2]string{term.SourceTerm, term.TargetTerm}
		if seen[pair] || !term.AppliesTo(translated) {
			continue
		}
		seen[pair] = true
		followed := len(promptctx.ValidateGlossaryTerms(translated, text, []promptctx.GlossaryTerm{term})) == 0
		missing = missing || !followed
		how.GlossaryTerms = append(how.GlossaryTerms, editorCatHowTerm{
			Source: term.SourceTerm, Target: term.TargetTerm,
			Forbidden: term.Forbidden != nil && *term.Forbidden, Followed: followed,
		})
	}
	if missing {
		how.Checks = append(how.Checks, editorCatCheckTerm)
	}
}

// howModel is the model that translated a language of a job.
func howModel(provenance joblifecycle.GenerationProvenance, locale string) *editorCatHowModel {
	for _, model := range provenance.LanguageModels {
		for _, own := range model.Locales {
			if own == locale {
				return &editorCatHowModel{Provider: model.Provider, Model: model.Model}
			}
		}
	}
	if provenance.Model == nil {
		return nil
	}
	return &editorCatHowModel{Provider: provenance.Model.Provider, Model: provenance.Model.Model}
}

// getHowTranslated answers for the open string.
func (api *editorCatAPI) getHowTranslated(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	sourcePath, err := requireEditorCatQuery(query, "sourcePath", 2048)
	if err != nil {
		return nil, 0, err
	}
	targetLocale, err := requireEditorCatQuery(query, "targetLocale", 64)
	if err != nil {
		return nil, 0, err
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, sourcePath, r.PathValue("externalStringId"))
	if err != nil {
		return nil, 0, err
	}
	found, err := api.loadHowTranslated(r.Context(), actor, project, editorCatHowRequest{
		keyIDs: []string{keyID}, sourcePath: sourcePath, targetLocale: targetLocale,
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"howTranslated": found[keyID]}, http.StatusOK, nil
}

// listHowTranslated answers for a page of the list in one language: who wrote each string, and
// what to check in the AI's. Strings without a translation are left out.
func (api *editorCatAPI) listHowTranslated(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatTargetsBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if err := body.validate(); err != nil {
		return nil, 0, err
	}
	if len(body.TargetLocales) != 1 {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Ask for one language at a time")
	}
	keyIDsByPath := map[string][]string{}
	for _, segment := range body.Segments {
		if !isEditorCatWholeFile(segment.SourcePath) {
			keyIDsByPath[segment.SourcePath] = append(keyIDsByPath[segment.SourcePath], segment.ExternalStringID)
		}
	}
	found := map[string]*editorCatHowTranslated{}
	for sourcePath, keyIDs := range keyIDsByPath {
		page, err := api.loadHowTranslated(r.Context(), actor, project, editorCatHowRequest{
			keyIDs: keyIDs, sourcePath: sourcePath, targetLocale: body.TargetLocales[0],
		})
		if err != nil {
			return nil, 0, err
		}
		for id, how := range page {
			found[id] = how
		}
	}
	summaries := make([]editorCatHowSummary, 0, len(found))
	for _, segment := range body.Segments {
		if how := found[segment.ExternalStringID]; how != nil {
			summaries = append(summaries, editorCatHowSummary{ExternalStringID: segment.ExternalStringID, Origin: how.Origin, Checks: how.Checks})
		}
	}
	noteRequest(r, "segments", len(body.Segments), "translated", len(summaries))
	return map[string]any{"strings": summaries}, http.StatusOK, nil
}
