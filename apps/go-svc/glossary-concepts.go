package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type glossaryNullableString struct {
	Set   bool
	Value *string
}

func (s *glossaryNullableString) UnmarshalJSON(data []byte) error {
	s.Set = true
	if string(data) == "null" {
		s.Value = nil
		return nil
	}
	var value string
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}
	s.Value = &value
	return nil
}

type glossaryConceptPayload struct {
	// ProposalSource says where a contributor's new concept came from. It is ignored for managers,
	// whose concepts need no review.
	ProposalSource       string                      `json:"proposalSource"`
	PrimaryTerm          *string                     `json:"primaryTerm"`
	Subject              *string                     `json:"subject"`
	Definition           *string                     `json:"definition"`
	Translatable         *bool                       `json:"translatable"`
	Note                 *string                     `json:"note"`
	Figure               glossaryNullableString      `json:"figure"`
	URL                  glossaryNullableString      `json:"url"`
	Terms                *[]glossaryConceptTermInput `json:"terms"`
	PreserveOmittedTerms *bool                       `json:"preserveOmittedTerms"`
	DeletedTermIDs       []string                    `json:"deletedTermIds"`
}

type glossaryConceptTermInput struct {
	ID            *string                `json:"id"`
	Locale        string                 `json:"locale"`
	Term          string                 `json:"term"`
	PartOfSpeech  *string                `json:"partOfSpeech"`
	Note          *string                `json:"note"`
	Gender        glossaryNullableString `json:"gender"`
	TermType      glossaryNullableString `json:"termType"`
	URL           glossaryNullableString `json:"url"`
	Lemma         glossaryNullableString `json:"lemma"`
	Pronunciation glossaryNullableString `json:"pronunciation"`
	Status        *string                `json:"status"`
	Description   *string                `json:"description"`
	CaseSensitive *bool                  `json:"caseSensitive"`
	// IncludeWordForms also matches plurals and inflected forms. Nil takes the glossary's default.
	IncludeWordForms *bool `json:"includeWordForms"`
	Forbidden        *bool `json:"forbidden"`
	// proposal stores the term for review instead of approved.
	proposal *glossaryProposalOrigin
}

// glossaryProposalOrigin says where a proposed term came from and why it is needed.
type glossaryProposalOrigin struct {
	source, reason string
}

type glossaryConceptTermRecord struct {
	ID           string  `json:"id"`
	GlossaryID   string  `json:"glossaryId"`
	ConceptID    string  `json:"conceptId"`
	Locale       string  `json:"locale"`
	Term         string  `json:"term"`
	IsPrimary    bool    `json:"isPrimary"`
	Description  string  `json:"description"`
	Note         string  `json:"note"`
	PartOfSpeech string  `json:"partOfSpeech"`
	Gender       *string `json:"gender"`
	TermType     *string `json:"termType"`
	URL          *string `json:"url,omitempty"`
	Lemma        *string `json:"lemma,omitempty"`
	// Pronunciation spells the term out the way speech should say it.
	Pronunciation *string `json:"pronunciation,omitempty"`
	Status        string  `json:"status"`
	CaseSensitive bool    `json:"caseSensitive"`
	// IncludeWordForms also matches plurals and inflected forms of the term.
	IncludeWordForms bool   `json:"includeWordForms"`
	Forbidden        bool   `json:"forbidden"`
	Provenance       string `json:"provenance"`
	ReviewStatus     string `json:"reviewStatus"`
	CreatedAt        string `json:"createdAt"`
	UpdatedAt        string `json:"updatedAt"`
	version          int
}

type glossaryConceptRecord struct {
	ID           string                      `json:"id"`
	GlossaryID   string                      `json:"glossaryId"`
	PrimaryTerm  string                      `json:"primaryTerm"`
	Subject      string                      `json:"subject"`
	Definition   string                      `json:"definition"`
	Translatable bool                        `json:"translatable"`
	Note         string                      `json:"note"`
	URL          *string                     `json:"url"`
	Figure       *string                     `json:"figure,omitempty"`
	CreatedAt    string                      `json:"createdAt"`
	UpdatedAt    string                      `json:"updatedAt"`
	ReviewStatus string                      `json:"reviewStatus"`
	Terms        []glossaryConceptTermRecord `json:"terms"`
	version      int
}

const (
	glossaryConceptColumns = `c.id, c.glossary_id, c.primary_term, c.subject, c.definition, c.translatable, c.note, c.url, c.figure, c.review_status, c.version, c.created_at, c.updated_at`
	glossaryTermColumns    = `t.id, t.glossary_id, t.concept_id, coalesce(t.locale,''), coalesce(t.term,''), t.description, t.note, t.part_of_speech, t.gender, t.term_type, t.url, t.lemma, t.pronunciation, t.status, t.case_sensitive, t.include_word_forms, t.forbidden, t.provenance, t.review_status, t.version, t.created_at, t.updated_at`
)

func scanGlossaryConcept(row pgx.Row) (glossaryConceptRecord, error) {
	var c glossaryConceptRecord
	var created, updated time.Time
	err := row.Scan(&c.ID, &c.GlossaryID, &c.PrimaryTerm, &c.Subject, &c.Definition, &c.Translatable, &c.Note, &c.URL, &c.Figure, &c.ReviewStatus, &c.version, &created, &updated)
	c.CreatedAt = formatGlossaryTime(created)
	c.UpdatedAt = formatGlossaryTime(updated)
	c.Terms = []glossaryConceptTermRecord{}
	return c, err
}

func scanGlossaryTerm(row pgx.Row, sourceLocale string) (glossaryConceptTermRecord, error) {
	var t glossaryConceptTermRecord
	var created, updated time.Time
	err := row.Scan(&t.ID, &t.GlossaryID, &t.ConceptID, &t.Locale, &t.Term, &t.Description, &t.Note, &t.PartOfSpeech, &t.Gender, &t.TermType, &t.URL, &t.Lemma, &t.Pronunciation, &t.Status, &t.CaseSensitive, &t.IncludeWordForms, &t.Forbidden, &t.Provenance, &t.ReviewStatus, &t.version, &created, &updated)
	t.IsPrimary = t.Locale == sourceLocale
	t.CreatedAt = formatGlossaryTime(created)
	t.UpdatedAt = formatGlossaryTime(updated)
	return t, err
}

func (api *glossaryAPI) listConceptsHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	return api.cachedGlossaryJSON(r.Context(), actor, g, GLOSSARY_COLLECTION_CACHE_TTL, []string{"concepts"}, func() (any, int, error) {
		return api.listConcepts(r.Context(), g)
	})
}

func (api *glossaryAPI) createConceptHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	return api.createConcept(r, actor, g)
}

func (api *glossaryAPI) pageGlossaryConceptsHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	return api.cachedGlossaryJSON(r.Context(), actor, g, GLOSSARY_COLLECTION_CACHE_TTL, []string{"concepts-page", glossaryPageDigest(r)}, func() (any, int, error) {
		return api.pageGlossaryConcepts(r, g)
	})
}

func (api *glossaryAPI) listGlossaryConceptAuthorsHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	return api.cachedGlossaryJSON(r.Context(), actor, g, GLOSSARY_AUTHORS_CACHE_TTL, []string{"authors"}, func() (any, int, error) {
		return api.listGlossaryConceptAuthors(r.Context(), g)
	})
}

func (api *glossaryAPI) importGlossaryConceptsHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	// Keep accepting the pre-interchange inline payload for existing API clients.
	// Native UI uploads use the S3/SQS flow and do not include content.
	body, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, 0, invalidGlossary()
	}
	r.Body = io.NopCloser(bytes.NewReader(body))
	if bytes.Contains(body, []byte(`"content"`)) {
		return api.importGlossaryConcepts(r, actor, g)
	}
	return api.importGlossaryConceptsAsync(r, actor, g)
}

func (api *glossaryAPI) getConceptHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	conceptID := r.PathValue("conceptId")
	if !validGlossaryID(conceptID) {
		return nil, 0, missingGlossary()
	}
	includeTerms := true
	if raw := strings.TrimSpace(r.URL.Query().Get("includeTerms")); raw != "" {
		parsed, _, err := parseGlossaryQueryBool(raw)
		if err != nil {
			return nil, 0, err
		}
		includeTerms = parsed
	}
	cacheParts := []string{"concept", conceptID}
	if !includeTerms {
		cacheParts = append(cacheParts, "no-terms")
	}
	return api.cachedGlossaryJSON(r.Context(), actor, g, GLOSSARY_COLLECTION_CACHE_TTL, cacheParts, func() (any, int, error) {
		return api.getConcept(r.Context(), g, conceptID, includeTerms)
	})
}

func (api *glossaryAPI) patchConceptHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	conceptID := r.PathValue("conceptId")
	if !validGlossaryID(conceptID) {
		return nil, 0, missingGlossary()
	}
	return api.patchConcept(r, actor, g, conceptID)
}

func (api *glossaryAPI) deleteConceptHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	conceptID := r.PathValue("conceptId")
	if !validGlossaryID(conceptID) {
		return nil, 0, missingGlossary()
	}
	return api.deleteConcept(r.Context(), actor, g, conceptID)
}

func (api *glossaryAPI) listConceptTermsHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	conceptID := r.PathValue("conceptId")
	if !validGlossaryID(conceptID) {
		return nil, 0, missingGlossary()
	}
	return api.cachedGlossaryJSON(r.Context(), actor, g, GLOSSARY_COLLECTION_CACHE_TTL, []string{"concept", conceptID, "terms"}, func() (any, int, error) {
		terms, err := api.listConceptTerms(r.Context(), api.pool, g, conceptID)
		if err != nil {
			return nil, 0, err
		}
		return map[string]any{"terms": terms, "total": len(terms)}, 200, nil
	})
}

func (api *glossaryAPI) createConceptTermHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if err := api.requireConceptWrite(r.Context(), actor, g); err != nil {
		return nil, 0, err
	}
	conceptID := r.PathValue("conceptId")
	if !validGlossaryID(conceptID) {
		return nil, 0, missingGlossary()
	}
	var exists string
	err := api.pool.QueryRow(r.Context(), `select id from glossary_concepts where id=$1 and glossary_id=$2 and archived_at is null`, conceptID, g.ID).Scan(&exists)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingGlossary()
	}
	if err != nil {
		return nil, 0, err
	}
	var payload glossaryConceptTermInput
	if err := readGlossaryBody(r, []string{"locale", "term", "partOfSpeech", "note", "gender", "termType", "url", "lemma", "pronunciation", "status", "description", "caseSensitive", "includeWordForms", "forbidden"}, &payload); err != nil {
		return nil, 0, err
	}
	if err := validateGlossaryTermEnums(payload); err != nil {
		return nil, 0, err
	}
	if payload.proposal, err = contributorProposal(actor, g); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	term, err := insertGlossaryTerm(ctx, tx, g, conceptID, actor.userID, payload)
	if err != nil {
		return nil, 0, err
	}
	if err := appendGlossaryTermHistory(ctx, tx, actor, term, glossaryTermAddedEvent(term), "", false); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.bumpGlossaryCache(r.Context(), actor, g.ID)
	return map[string]any{"term": term}, 201, nil
}

func (api *glossaryAPI) pageConceptTermsHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	conceptID := r.PathValue("conceptId")
	if !validGlossaryID(conceptID) {
		return nil, 0, missingGlossary()
	}
	return api.cachedGlossaryJSON(r.Context(), actor, g, GLOSSARY_COLLECTION_CACHE_TTL, []string{"concept", conceptID, "terms-page", glossaryPageDigest(r)}, func() (any, int, error) {
		return api.pageConceptTerms(r, g, conceptID)
	})
}

func (api *glossaryAPI) patchTermHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	conceptID := r.PathValue("conceptId")
	termID := r.PathValue("termId")
	if !validGlossaryID(conceptID) || !validGlossaryID(termID) {
		return nil, 0, missingGlossary()
	}
	return api.patchTerm(r, actor, g, conceptID, termID)
}

func (api *glossaryAPI) deleteTermHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if err := api.requireConceptWrite(r.Context(), actor, g); err != nil {
		return nil, 0, err
	}
	conceptID := r.PathValue("conceptId")
	termID := r.PathValue("termId")
	if !validGlossaryID(conceptID) || !validGlossaryID(termID) {
		return nil, 0, missingGlossary()
	}
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	existing, err := scanGlossaryTerm(tx.QueryRow(ctx, `select `+glossaryTermColumns+` from glossary_terms t where t.id=$1 and t.concept_id=$2 and t.glossary_id=$3`, termID, conceptID, g.ID), g.SourceLocale)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingGlossary()
	}
	if err != nil {
		return nil, 0, err
	}
	tag, err := tx.Exec(ctx, `delete from glossary_terms where id=$1 and concept_id=$2 and glossary_id=$3`, termID, conceptID, g.ID)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, missingGlossary()
	}
	if err := appendGlossaryHistoryEvent(ctx, tx, actor.organizationID, g.ID, &conceptID, &existing.ID, "term", "deleted", actor.userID, existing.version, diffGlossaryHistoryFields(glossaryTermHistorySnapshot(existing), nil, glossaryTermHistoryFields)); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.bumpGlossaryCache(r.Context(), actor, g.ID)
	return nil, 204, nil
}

func (api *glossaryAPI) requireConceptWrite(ctx context.Context, actor glossaryActor, g glossaryRecord) error {
	if err := requireNativeGlossary(g); err != nil {
		return err
	}
	ok, err := api.canContributeGlossary(ctx, actor, g)
	if err != nil {
		return err
	}
	if !ok {
		if actor.role == "translator" && (g.ControlLevel == "org" || g.Source != "native") {
			return glossaryFailure(403, "glossary_org_controlled", "This glossary is org-controlled and cannot be edited by translators")
		}
		return glossaryFailure(403, "forbidden", "Insufficient permissions")
	}
	return nil
}

func (api *glossaryAPI) listConcepts(ctx context.Context, g glossaryRecord) (any, int, error) {
	if g.Source != "native" {
		return map[string]any{"concepts": []glossaryConceptRecord{}, "total": 0}, 200, nil
	}
	rows, err := api.pool.Query(ctx, `select `+glossaryConceptColumns+` from glossary_concepts c where c.glossary_id=$1 and c.archived_at is null order by c.updated_at desc, c.id desc limit 100`, g.ID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	concepts := []glossaryConceptRecord{}
	for rows.Next() {
		c, scanErr := scanGlossaryConcept(rows)
		if scanErr != nil {
			return nil, 0, scanErr
		}
		concepts = append(concepts, c)
	}
	// Give the connection back before the next query asks the pool for one.
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	for i := range concepts {
		if concepts[i].Terms, err = api.listConceptTerms(ctx, api.pool, g, concepts[i].ID); err != nil {
			return nil, 0, err
		}
	}
	var total int
	err = api.pool.QueryRow(ctx, `select count(*) from glossary_concepts where glossary_id=$1 and archived_at is null`, g.ID).Scan(&total)
	return map[string]any{"concepts": concepts, "total": total}, 200, err
}

func (api *glossaryAPI) listConceptTerms(ctx context.Context, db dictionaryDB, g glossaryRecord, conceptID string) ([]glossaryConceptTermRecord, error) {
	rows, err := db.Query(ctx, `select `+glossaryTermColumns+` from glossary_terms t where t.glossary_id=$1 and t.concept_id=$2 and t.archived_at is null and ($3::text[] is null or t.locale=any($3)) order by t.locale, t.term`, g.ID, conceptID, g.readLocales)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	terms := []glossaryConceptTermRecord{}
	for rows.Next() {
		term, scanErr := scanGlossaryTerm(rows, g.SourceLocale)
		if scanErr != nil {
			return nil, scanErr
		}
		terms = append(terms, term)
	}
	return terms, rows.Err()
}

func (api *glossaryAPI) getConcept(ctx context.Context, g glossaryRecord, conceptID string, includeTerms bool) (any, int, error) {
	if g.Source != "native" && g.Source != "external_tms" {
		return nil, 0, missingGlossary()
	}
	c, err := scanGlossaryConcept(api.pool.QueryRow(ctx, `select `+glossaryConceptColumns+` from glossary_concepts c where c.id=$1 and c.glossary_id=$2 and c.archived_at is null`, conceptID, g.ID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingGlossary()
	}
	if err != nil {
		return nil, 0, err
	}
	if includeTerms {
		terms, err := api.listConceptTerms(ctx, api.pool, g, c.ID)
		if err != nil {
			return nil, 0, err
		}
		c.Terms = terms
	}
	return map[string]any{"concept": c}, 200, nil
}

func (api *glossaryAPI) createConcept(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if err := api.requireConceptWrite(r.Context(), actor, g); err != nil {
		return nil, 0, err
	}
	var payload glossaryConceptPayload
	if err := readGlossaryBody(r, []string{"primaryTerm", "subject", "definition", "translatable", "note", "figure", "url", "terms", "proposalSource"}, &payload); err != nil {
		return nil, 0, err
	}
	if payload.PrimaryTerm == nil {
		return nil, 0, invalidGlossary()
	}
	primary := trimGlossaryInput(*payload.PrimaryTerm)
	if primary == "" || utf16Length(primary) > 1000 {
		return nil, 0, invalidGlossary()
	}
	var terms []glossaryConceptTermInput
	if payload.Terms != nil {
		terms = append(terms, (*payload.Terms)...)
	}
	proposal, err := contributorProposal(actor, g)
	if err != nil {
		return nil, 0, err
	}
	if payload.ProposalSource != "" {
		if !slices.Contains(glossaryProposalSources, payload.ProposalSource) {
			return nil, 0, invalidGlossary()
		}
		if proposal != nil {
			proposal.source = payload.ProposalSource
		}
	}
	for i := range terms {
		terms[i].proposal = proposal
	}
	hasSource := false
	for _, term := range terms {
		if strings.ReplaceAll(trimGlossaryInput(term.Locale), "_", "-") == g.SourceLocale {
			hasSource = true
			break
		}
	}
	if !hasSource {
		status := "preferred"
		terms = append([]glossaryConceptTermInput{{Locale: g.SourceLocale, Term: primary, Status: &status, proposal: proposal}}, terms...)
	}
	seenKeys := map[string]bool{}
	for _, term := range terms {
		locale := strings.ReplaceAll(trimGlossaryInput(term.Locale), "_", "-")
		text := trimGlossaryInput(term.Term)
		if locale == "" || text == "" || utf16Length(text) > 1000 {
			return nil, 0, invalidGlossary()
		}
		if err := validateGlossaryTermEnums(term); err != nil {
			return nil, 0, err
		}
		key := locale + "\x00" + strings.ToLower(text)
		if seenKeys[key] {
			return nil, 0, glossaryFailure(409, "duplicate_glossary_concept_term", "A term with the same locale and text already exists in this glossary")
		}
		seenKeys[key] = true
	}
	subject, definition, note := "", "", ""
	if payload.Subject != nil {
		subject = *payload.Subject
	}
	if payload.Definition != nil {
		definition = *payload.Definition
	}
	if payload.Note != nil {
		note = *payload.Note
	}
	translatable := true
	if payload.Translatable != nil {
		translatable = *payload.Translatable
	}
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Lock the glossary row so concurrent concept creates serialize duplicate checks.
	var lockedID string
	if err := tx.QueryRow(ctx, `select id from glossaries where id=$1 and organization_id=$2 for update`, g.ID, actor.organizationID).Scan(&lockedID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, missingGlossary()
		}
		return nil, 0, err
	}

	for _, term := range terms {
		locale := strings.ReplaceAll(trimGlossaryInput(term.Locale), "_", "-")
		text := trimGlossaryInput(term.Term)
		var duplicateID string
		dupErr := tx.QueryRow(ctx, `select id from glossary_terms where glossary_id=$1 and locale=$2 and lower(term)=lower($3) and `+glossaryNotRejectedTermSQL+` limit 1`, g.ID, locale, text).Scan(&duplicateID)
		if dupErr == nil {
			return nil, 0, glossaryFailure(409, "duplicate_glossary_concept_term", "A term with the same locale and text already exists in this glossary")
		}
		if !errors.Is(dupErr, pgx.ErrNoRows) {
			return nil, 0, dupErr
		}
	}

	figure := emptyToNil(payload.Figure.Value)
	if err := checkGlossaryFigure(ctx, tx, g, figure); err != nil {
		return nil, 0, err
	}
	c, err := scanGlossaryConcept(tx.QueryRow(ctx, `insert into glossary_concepts as c (glossary_id, primary_term, subject, definition, translatable, note, url, figure, created_by_user_id, modified_by_user_id, review_status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10) returning `+glossaryConceptColumns, g.ID, primary, subject, definition, translatable, note, emptyToNil(payload.URL.Value), figure, actor.userID, glossaryReviewStatusFor(proposal)))
	if err != nil {
		return nil, 0, err
	}
	createdTerms := make([]glossaryConceptTermRecord, 0, len(terms))
	for _, term := range terms {
		inserted, insertErr := insertGlossaryTerm(ctx, tx, g, c.ID, actor.userID, term)
		if insertErr != nil {
			return nil, 0, insertErr
		}
		createdTerms = append(createdTerms, inserted)
	}
	if err := appendGlossaryHistoryEvent(ctx, tx, actor.organizationID, g.ID, &c.ID, nil, "concept", "created", actor.userID, c.version, diffGlossaryHistoryFields(nil, glossaryConceptHistorySnapshot(c), glossaryConceptHistoryFields)); err != nil {
		return nil, 0, err
	}
	for _, inserted := range createdTerms {
		if err := appendGlossaryTermHistory(ctx, tx, actor, inserted, glossaryTermAddedEvent(inserted), "", true); err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.bumpGlossaryCache(ctx, actor, g.ID)
	value, _, err := api.getConcept(ctx, g, c.ID, true)
	return value, 201, err
}

// glossaryMaxPronunciation bounds a term's pronunciation, in UTF-16 units.
const glossaryMaxPronunciation = 200

// glossaryPronunciationInput trims a pronunciation. Nil leaves the stored
// one as it is; an empty string clears it.
func glossaryPronunciationInput(value *string) (*string, error) {
	if value == nil {
		return nil, nil
	}
	trimmed := trimGlossaryInput(*value)
	if utf16Length(trimmed) > glossaryMaxPronunciation {
		return nil, invalidGlossary()
	}
	return &trimmed, nil
}

func emptyToNil(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := trimGlossaryInput(*value)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func resolveNullableStringUpdate(field glossaryNullableString, existing *string) *string {
	if !field.Set {
		return existing
	}
	return emptyToNil(field.Value)
}

// validateGlossaryTermEnums rejects term values outside the glossary enums, as the
// web app's zod schemas did. Part of speech, gender and term type may be empty to
// clear them; a given status must be one of the linguistic statuses.
func validateGlossaryTermEnums(term glossaryConceptTermInput) error {
	if term.Status != nil && !slices.Contains(glossaryConceptLinguisticStatuses, *term.Status) {
		return invalidGlossary()
	}
	if term.PartOfSpeech != nil {
		if err := glossaryQueryOneOf(*term.PartOfSpeech, glossaryConceptPartsOfSpeech); err != nil {
			return err
		}
	}
	if term.Gender.Value != nil {
		if err := glossaryQueryOneOf(*term.Gender.Value, glossaryConceptGenders); err != nil {
			return err
		}
	}
	if term.TermType.Value != nil {
		if err := glossaryQueryOneOf(*term.TermType.Value, glossaryConceptTermTypes); err != nil {
			return err
		}
	}
	return nil
}

// changedGlossaryTermEnums keeps only the enum fields an update changes. Imports
// still store free-text values, and clients send a term's unchanged fields back on
// save, so a value the term already holds is not checked again.
func changedGlossaryTermEnums(existing glossaryConceptTermRecord, input glossaryConceptTermInput) glossaryConceptTermInput {
	changed := glossaryConceptTermInput{}
	if input.Status != nil && *input.Status != existing.Status {
		changed.Status = input.Status
	}
	if input.PartOfSpeech != nil && *input.PartOfSpeech != existing.PartOfSpeech {
		changed.PartOfSpeech = input.PartOfSpeech
	}
	if input.Gender.Value != nil && (existing.Gender == nil || *input.Gender.Value != *existing.Gender) {
		changed.Gender = input.Gender
	}
	if input.TermType.Value != nil && (existing.TermType == nil || *input.TermType.Value != *existing.TermType) {
		changed.TermType = input.TermType
	}
	return changed
}

func insertGlossaryTerm(ctx context.Context, db dictionaryDB, g glossaryRecord, conceptID, userID string, term glossaryConceptTermInput) (glossaryConceptTermRecord, error) {
	locale := strings.ReplaceAll(trimGlossaryInput(term.Locale), "_", "-")
	text := trimGlossaryInput(term.Term)
	if locale == "" || text == "" || utf16Length(text) > 1000 {
		return glossaryConceptTermRecord{}, invalidGlossary()
	}
	description, note, pos, status := "", "", "", "draft"
	if term.Description != nil {
		description = *term.Description
	}
	if term.Note != nil {
		note = *term.Note
	}
	if term.PartOfSpeech != nil {
		pos = *term.PartOfSpeech
	}
	if term.Status != nil {
		status = *term.Status
	}
	caseSensitive, includeWordForms, forbidden := g.DefaultCaseSensitive, g.DefaultIncludeWordForms, false
	if term.CaseSensitive != nil {
		caseSensitive = *term.CaseSensitive
	}
	if term.IncludeWordForms != nil {
		includeWordForms = *term.IncludeWordForms
	}
	if term.Forbidden != nil {
		forbidden = *term.Forbidden
	}
	var proposalSource, proposalReason *string
	if term.proposal != nil {
		proposalSource, proposalReason = &term.proposal.source, emptyToNil(&term.proposal.reason)
	}
	pronunciation, err := glossaryPronunciationInput(term.Pronunciation.Value)
	if err != nil {
		return glossaryConceptTermRecord{}, err
	}
	// A rejected proposal stays as an archived row that still holds the unique key on concept,
	// locale and term. Adding the same term again replaces it; the history keeps the rejection.
	if _, err := db.Exec(ctx, `delete from glossary_terms where concept_id=$1 and locale=$2 and term=$3 and not `+glossaryNotRejectedTermSQL, conceptID, locale, text); err != nil {
		return glossaryConceptTermRecord{}, err
	}
	return scanGlossaryTerm(db.QueryRow(ctx, `insert into glossary_terms as t (glossary_id, concept_id, locale, term, source_term, target_term, description, note, part_of_speech, gender, term_type, url, lemma, pronunciation, status, case_sensitive, forbidden, provenance, created_by_user_id, modified_by_user_id, include_word_forms, review_status, proposal_source, proposal_reason) values ($1,$2,$3,$4,$4,$4,$5,$6,$7,$8,$9,$10,$11,$16,$12,$13,$14,'manual',$15,$15,$17,$18,$19,$20) returning `+glossaryTermColumns, g.ID, conceptID, locale, text, description, note, pos, emptyToNil(term.Gender.Value), emptyToNil(term.TermType.Value), emptyToNil(term.URL.Value), emptyToNil(term.Lemma.Value), status, caseSensitive, forbidden, userID, emptyToNil(pronunciation), includeWordForms, glossaryReviewStatusFor(term.proposal), proposalSource, proposalReason), g.SourceLocale)
}

func (api *glossaryAPI) patchConcept(r *http.Request, actor glossaryActor, g glossaryRecord, conceptID string) (any, int, error) {
	if err := api.requireConceptWrite(r.Context(), actor, g); err != nil {
		return nil, 0, err
	}
	var payload glossaryConceptPayload
	if err := readGlossaryBody(r, []string{"primaryTerm", "subject", "definition", "translatable", "note", "figure", "url", "terms", "preserveOmittedTerms", "deletedTermIds"}, &payload); err != nil {
		return nil, 0, err
	}
	hasConceptFields := payload.PrimaryTerm != nil || payload.Subject != nil || payload.Definition != nil || payload.Translatable != nil || payload.Note != nil || payload.Figure.Set || payload.URL.Set
	if !hasConceptFields && payload.Terms == nil && len(payload.DeletedTermIDs) == 0 {
		return nil, 0, invalidGlossary()
	}
	var primary *string
	if payload.PrimaryTerm != nil {
		value := trimGlossaryInput(*payload.PrimaryTerm)
		if value == "" || utf16Length(value) > 1000 {
			return nil, 0, invalidGlossary()
		}
		primary = &value
	}
	for _, id := range payload.DeletedTermIDs {
		if !validGlossaryID(id) {
			return nil, 0, invalidGlossary()
		}
	}

	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var lockedID string
	if err := tx.QueryRow(ctx, `select id from glossaries where id=$1 and organization_id=$2 for update`, g.ID, actor.organizationID).Scan(&lockedID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, missingGlossary()
		}
		return nil, 0, err
	}

	current, err := scanGlossaryConcept(tx.QueryRow(ctx, `select `+glossaryConceptColumns+` from glossary_concepts c where c.id=$1 and c.glossary_id=$2 and c.archived_at is null`, conceptID, g.ID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingGlossary()
	}
	if err != nil {
		return nil, 0, err
	}
	existingTerms, err := api.listConceptTerms(ctx, tx, g, conceptID)
	if err != nil {
		return nil, 0, err
	}

	nextPrimary := current.PrimaryTerm
	if primary != nil {
		nextPrimary = *primary
	}
	nextSubject := current.Subject
	if payload.Subject != nil {
		nextSubject = *payload.Subject
	}
	nextDefinition := current.Definition
	if payload.Definition != nil {
		nextDefinition = *payload.Definition
	}
	nextTranslatable := current.Translatable
	if payload.Translatable != nil {
		nextTranslatable = *payload.Translatable
	}
	nextNote := current.Note
	if payload.Note != nil {
		nextNote = *payload.Note
	}
	nextURL := resolveNullableStringUpdate(payload.URL, current.URL)
	nextFigure := resolveNullableStringUpdate(payload.Figure, current.Figure)
	if stringOrEmpty(nextFigure) != stringOrEmpty(current.Figure) {
		if err := checkGlossaryFigure(ctx, tx, g, nextFigure); err != nil {
			return nil, 0, err
		}
	}

	nextConceptPreview := current
	nextConceptPreview.PrimaryTerm = nextPrimary
	nextConceptPreview.Subject = nextSubject
	nextConceptPreview.Definition = nextDefinition
	nextConceptPreview.Translatable = nextTranslatable
	nextConceptPreview.Note = nextNote
	nextConceptPreview.URL = nextURL
	nextConceptPreview.Figure = nextFigure

	conceptChanges := diffGlossaryHistoryFields(
		glossaryConceptHistorySnapshot(current),
		glossaryConceptHistorySnapshot(nextConceptPreview),
		glossaryConceptHistoryFields,
	)
	updatedConcept := current
	if len(conceptChanges) > 0 {
		updatedConcept, err = scanGlossaryConcept(tx.QueryRow(ctx, `update glossary_concepts as c set primary_term=$3, subject=$4, definition=$5, translatable=$6, note=$7, url=$8, figure=$9, modified_by_user_id=$10, version=version+1, updated_at=now() where id=$1 and glossary_id=$2 and archived_at is null returning `+glossaryConceptColumns, conceptID, g.ID, nextPrimary, nextSubject, nextDefinition, nextTranslatable, nextNote, nextURL, nextFigure, actor.userID))
		if err != nil {
			return nil, 0, err
		}
		if err := appendGlossaryHistoryEvent(ctx, tx, actor.organizationID, g.ID, &conceptID, nil, "concept", "updated", actor.userID, updatedConcept.version, conceptChanges); err != nil {
			return nil, 0, err
		}
	}

	if payload.Terms != nil || len(payload.DeletedTermIDs) > 0 {
		deletedSet := map[string]bool{}
		for _, id := range payload.DeletedTermIDs {
			deletedSet[id] = true
		}
		existingByID := map[string]glossaryConceptTermRecord{}
		for _, term := range existingTerms {
			existingByID[term.ID] = term
		}
		retainedIDs := map[string]bool{}

		if payload.Terms != nil {
			for _, input := range *payload.Terms {
				if input.ID != nil {
					if existing, ok := existingByID[*input.ID]; ok {
						if deletedSet[existing.ID] {
							continue
						}
						retainedIDs[existing.ID] = true
						updatedTerm, termChanges, updateErr := updateReconciledGlossaryTerm(ctx, tx, g, existing, input, actor.userID)
						if updateErr != nil {
							return nil, 0, updateErr
						}
						if len(termChanges) > 0 {
							termID := updatedTerm.ID
							if err := appendGlossaryHistoryEvent(ctx, tx, actor.organizationID, g.ID, &conceptID, &termID, "term", "updated", actor.userID, updatedTerm.version, termChanges); err != nil {
								return nil, 0, err
							}
						}
						continue
					}
				}
				if err := validateGlossaryTermEnums(input); err != nil {
					return nil, 0, err
				}
				proposal, proposalErr := contributorProposal(actor, g)
				if proposalErr != nil {
					return nil, 0, proposalErr
				}
				input.proposal = proposal
				createdTerm, insertErr := insertGlossaryTerm(ctx, tx, g, conceptID, actor.userID, input)
				if insertErr != nil {
					return nil, 0, insertErr
				}
				if err := appendGlossaryTermHistory(ctx, tx, actor, createdTerm, glossaryTermAddedEvent(createdTerm), "", false); err != nil {
					return nil, 0, err
				}
			}
		}

		preserveOmitted := payload.PreserveOmittedTerms != nil && *payload.PreserveOmittedTerms
		deleteIDs := []string{}
		for _, existing := range existingTerms {
			shouldDelete := deletedSet[existing.ID] || (payload.Terms != nil && !preserveOmitted && !retainedIDs[existing.ID])
			if shouldDelete {
				deleteIDs = append(deleteIDs, existing.ID)
				termID := existing.ID
				if err := appendGlossaryHistoryEvent(ctx, tx, actor.organizationID, g.ID, &conceptID, &termID, "term", "deleted", actor.userID, existing.version, diffGlossaryHistoryFields(glossaryTermHistorySnapshot(existing), nil, glossaryTermHistoryFields)); err != nil {
					return nil, 0, err
				}
			}
		}
		if len(deleteIDs) > 0 {
			if _, err := tx.Exec(ctx, `delete from glossary_terms where glossary_id=$1 and concept_id=$2 and id=any($3::uuid[])`, g.ID, conceptID, deleteIDs); err != nil {
				return nil, 0, err
			}
		}
	}

	terms, err := api.listConceptTerms(ctx, tx, g, updatedConcept.ID)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	updatedConcept.Terms = terms
	api.bumpGlossaryCache(ctx, actor, g.ID)
	return map[string]any{"concept": updatedConcept}, 200, nil
}

func updateReconciledGlossaryTerm(
	ctx context.Context,
	db dictionaryDB,
	g glossaryRecord,
	existing glossaryConceptTermRecord,
	input glossaryConceptTermInput,
	userID string,
) (glossaryConceptTermRecord, []glossaryHistoryChange, error) {
	if err := validateGlossaryTermEnums(changedGlossaryTermEnums(existing, input)); err != nil {
		return existing, nil, err
	}
	locale := existing.Locale
	if trimmed := strings.ReplaceAll(trimGlossaryInput(input.Locale), "_", "-"); trimmed != "" {
		locale = trimmed
	}
	text := existing.Term
	if input.Term != "" {
		trimmed := trimGlossaryInput(input.Term)
		if trimmed == "" || utf16Length(trimmed) > 1000 {
			return existing, nil, invalidGlossary()
		}
		text = trimmed
	}
	description := existing.Description
	if input.Description != nil {
		description = *input.Description
	}
	note := existing.Note
	if input.Note != nil {
		note = *input.Note
	}
	pos := existing.PartOfSpeech
	if input.PartOfSpeech != nil {
		pos = *input.PartOfSpeech
	}
	status := existing.Status
	if input.Status != nil {
		status = *input.Status
	}
	caseSensitive := existing.CaseSensitive
	if input.CaseSensitive != nil {
		caseSensitive = *input.CaseSensitive
	}
	includeWordForms := existing.IncludeWordForms
	if input.IncludeWordForms != nil {
		includeWordForms = *input.IncludeWordForms
	}
	forbidden := existing.Forbidden
	if input.Forbidden != nil {
		forbidden = *input.Forbidden
	}
	gender := resolveNullableStringUpdate(input.Gender, existing.Gender)
	termType := resolveNullableStringUpdate(input.TermType, existing.TermType)
	urlVal := resolveNullableStringUpdate(input.URL, existing.URL)
	lemma := resolveNullableStringUpdate(input.Lemma, existing.Lemma)
	pronunciation := existing.Pronunciation
	if input.Pronunciation.Set {
		if input.Pronunciation.Value == nil {
			pronunciation = nil
		} else {
			p, err := glossaryPronunciationInput(input.Pronunciation.Value)
			if err != nil {
				return existing, nil, err
			}
			pronunciation = emptyToNil(p)
		}
	}

	preview := existing
	preview.Locale = locale
	preview.Term = text
	preview.Description = description
	preview.Note = note
	preview.PartOfSpeech = pos
	preview.Gender = gender
	preview.TermType = termType
	preview.URL = urlVal
	preview.Lemma = lemma
	preview.Pronunciation = pronunciation
	preview.Status = status
	preview.CaseSensitive = caseSensitive
	preview.IncludeWordForms = includeWordForms
	preview.Forbidden = forbidden

	changes := diffGlossaryHistoryFields(
		glossaryTermHistorySnapshot(existing),
		glossaryTermHistorySnapshot(preview),
		glossaryTermHistoryFields,
	)
	if len(changes) == 0 {
		return existing, nil, nil
	}
	updated, err := scanGlossaryTerm(db.QueryRow(ctx, `update glossary_terms as t set locale=$4, term=$5, source_term=$5, target_term=$5, description=$6, note=$7, part_of_speech=$8, gender=$9, term_type=$10, url=$11, lemma=$12, pronunciation=$13, status=$14, case_sensitive=$15, forbidden=$16, modified_by_user_id=$17, include_word_forms=$18, version=version+1, updated_at=now() where id=$1 and concept_id=$2 and glossary_id=$3 and archived_at is null returning `+glossaryTermColumns, existing.ID, existing.ConceptID, g.ID, locale, text, description, note, pos, gender, termType, urlVal, lemma, pronunciation, status, caseSensitive, forbidden, userID, includeWordForms), g.SourceLocale)
	if isUniqueViolation(err) {
		return existing, nil, glossaryFailure(409, "duplicate_glossary_concept_term", "This concept already has this term in this language")
	}
	return updated, changes, err
}

func (api *glossaryAPI) deleteConcept(ctx context.Context, actor glossaryActor, g glossaryRecord, conceptID string) (any, int, error) {
	if err := api.requireConceptWrite(ctx, actor, g); err != nil {
		return nil, 0, err
	}
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	existing, err := scanGlossaryConcept(tx.QueryRow(ctx, `select `+glossaryConceptColumns+` from glossary_concepts c where c.id=$1 and c.glossary_id=$2`, conceptID, g.ID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingGlossary()
	}
	if err != nil {
		return nil, 0, err
	}
	terms, err := api.listConceptTerms(ctx, tx, g, conceptID)
	if err != nil {
		return nil, 0, err
	}
	for _, term := range terms {
		if err := appendGlossaryHistory(ctx, tx, glossaryHistoryInput{
			organizationID: actor.organizationID, glossaryID: g.ID, conceptID: conceptID, termID: term.ID,
			resourceKind: "term", eventType: "deleted", actorUserID: actor.userID, version: term.version, cascade: true,
			changes: diffGlossaryHistoryFields(glossaryTermHistorySnapshot(term), nil, glossaryTermHistoryFields),
		}); err != nil {
			return nil, 0, err
		}
	}
	if err := appendGlossaryHistoryEvent(ctx, tx, actor.organizationID, g.ID, &conceptID, nil, "concept", "deleted", actor.userID, existing.version, diffGlossaryHistoryFields(glossaryConceptHistorySnapshot(existing), nil, glossaryConceptHistoryFields)); err != nil {
		return nil, 0, err
	}
	tag, err := tx.Exec(ctx, `delete from glossary_concepts where id=$1 and glossary_id=$2`, conceptID, g.ID)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, missingGlossary()
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.bumpGlossaryCache(ctx, actor, g.ID)
	return nil, 204, nil
}

func (api *glossaryAPI) patchTerm(r *http.Request, actor glossaryActor, g glossaryRecord, conceptID, termID string) (any, int, error) {
	if err := api.requireConceptWrite(r.Context(), actor, g); err != nil {
		return nil, 0, err
	}
	var payload glossaryConceptTermInput
	if err := readGlossaryBody(r, []string{"locale", "term", "partOfSpeech", "note", "gender", "termType", "url", "lemma", "pronunciation", "status", "description", "caseSensitive", "includeWordForms", "forbidden"}, &payload); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	existing, err := scanGlossaryTerm(tx.QueryRow(ctx, `select `+glossaryTermColumns+` from glossary_terms t where t.id=$1 and t.concept_id=$2 and t.glossary_id=$3 and t.archived_at is null`, termID, conceptID, g.ID), g.SourceLocale)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingGlossary()
	}
	if err != nil {
		return nil, 0, err
	}
	term, changes, err := updateReconciledGlossaryTerm(ctx, tx, g, existing, payload, actor.userID)
	if err != nil {
		return nil, 0, err
	}
	if len(changes) > 0 {
		if err := appendGlossaryHistoryEvent(ctx, tx, actor.organizationID, g.ID, &conceptID, &term.ID, "term", "updated", actor.userID, term.version, changes); err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.bumpGlossaryCache(r.Context(), actor, g.ID)
	return map[string]any{"term": term}, 200, nil
}
