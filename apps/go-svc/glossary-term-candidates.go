package main

import (
	"context"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/termextract"
	"github.com/jackc/pgx/v5"
)

// Term candidates are words and phrases that come back often in the source texts of a glossary's
// projects. Each search reads the projects again and saves nothing: a person accepts a candidate,
// which adds it to the glossary, or ignores it, which keeps it out of later searches.

const (
	glossaryMaxTermCandidates        = 200
	glossaryMaxIgnoredTerms          = 1000
	glossaryDefaultCandidateMinimum  = 3
	glossaryMaxCandidateMinimum      = 1000
	glossaryDefaultCandidateMaxWords = 4
	glossaryCandidateContextLength   = 90
	// glossaryMaxCandidateText bounds the source text one search reads, in bytes: about 700,000
	// words, which take a few seconds.
	glossaryMaxCandidateText = 5 << 20
)

type glossaryCandidateExample struct {
	Before      string  `json:"before"`
	Match       string  `json:"match"`
	After       string  `json:"after"`
	ProjectName string  `json:"projectName"`
	SourcePath  *string `json:"sourcePath"`
	Key         string  `json:"key"`
}

type glossaryTermCandidate struct {
	Term        string                     `json:"term"`
	Occurrences int                        `json:"occurrences"`
	Strings     int                        `json:"strings"`
	Examples    []glossaryCandidateExample `json:"examples"`
}

// glossaryCandidateSources is the source text a search reads, and where each text is from.
type glossaryCandidateSources struct {
	texts     []string
	places    []glossaryCandidateExample
	truncated bool
}

func (api *glossaryAPI) findGlossaryTermCandidates(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireConceptWrite(ctx, actor, g); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	minOccurrences, err := glossaryCandidateNumber(query.Get("minOccurrences"), glossaryDefaultCandidateMinimum, 2, glossaryMaxCandidateMinimum)
	if err != nil {
		return nil, 0, err
	}
	maxWords, err := glossaryCandidateNumber(query.Get("maxWords"), glossaryDefaultCandidateMaxWords, 1, termextract.MaxWords)
	if err != nil {
		return nil, 0, err
	}
	projects, err := api.glossaryProjects(ctx, actor, g.ID)
	if err != nil {
		return nil, 0, err
	}
	projectIDs := make([]string, len(projects))
	for i, project := range projects {
		projectIDs[i] = project.ProjectID
	}
	sourcePath := query.Get("sourcePath")
	if projectID := normalizeGlossaryProjectID(query.Get("projectId")); projectID != "" {
		if !slices.Contains(projectIDs, projectID) {
			return nil, 0, missingGlossaryProject()
		}
		projectIDs = []string{projectID}
	} else if sourcePath != "" {
		return nil, 0, invalidGlossary()
	}
	sources, err := api.glossaryCandidateSources(ctx, actor, projectIDs, sourcePath)
	if err != nil {
		return nil, 0, err
	}
	known, ignored, err := api.knownGlossaryTerms(ctx, g)
	if err != nil {
		return nil, 0, err
	}
	found := termextract.Extract(sources.texts, termextract.Options{
		Locale: g.SourceLocale, MinOccurrences: minOccurrences, MaxWords: maxWords, Known: known,
	})
	candidates := []glossaryTermCandidate{}
	for _, candidate := range found[:min(len(found), glossaryMaxTermCandidates)] {
		examples := make([]glossaryCandidateExample, len(candidate.Examples))
		for i, example := range candidate.Examples {
			examples[i] = sources.places[example.Text]
			examples[i].Before, examples[i].Match, examples[i].After = termextract.Context(sources.texts[example.Text], example, glossaryCandidateContextLength)
		}
		candidates = append(candidates, glossaryTermCandidate{Term: candidate.Term, Occurrences: candidate.Occurrences, Strings: candidate.Texts, Examples: examples})
	}
	return map[string]any{
		"candidates": candidates, "total": len(found), "ignoredCount": ignored,
		"scannedStrings": len(sources.texts),
		// Some strings were left out because the projects hold more text than one search reads.
		"truncated": sources.truncated,
	}, 200, nil
}

func glossaryCandidateNumber(raw string, fallback, lowest, highest int) (int, error) {
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < lowest || value > highest {
		return 0, invalidGlossary()
	}
	return value, nil
}

// glossaryCandidateSources reads the source strings people translate in the projects' main branch.
func (api *glossaryAPI) glossaryCandidateSources(ctx context.Context, actor glossaryActor, projectIDs []string, sourcePath string) (glossaryCandidateSources, error) {
	sources := glossaryCandidateSources{}
	if len(projectIDs) == 0 {
		return sources, nil
	}
	rows, err := api.pool.Query(ctx, `select k.source_text, k.key, f.source_path, p.name
from project_translation_keys k
join projects p on p.id = k.project_id
left join repository_source_files f on f.id = k.repository_source_file_id
where k.organization_id = $1 and k.project_id = any($2::text[]) and k.branch_name = 'main'
  and not k.is_hidden and not k.plural_target_only and not coalesce(f.is_hidden, false)
  and ($3 = '' or f.source_path = $3)
order by p.name, k.project_id, f.source_path, k.position, k.key, k.id`, actor.organizationID, projectIDs, sourcePath)
	if err != nil {
		return sources, err
	}
	defer rows.Close()
	size := 0
	for rows.Next() {
		var text string
		var place glossaryCandidateExample
		if err := rows.Scan(&text, &place.Key, &place.SourcePath, &place.ProjectName); err != nil {
			return sources, err
		}
		if size += len(text); size > glossaryMaxCandidateText {
			sources.truncated = true
			break
		}
		sources.texts = append(sources.texts, text)
		sources.places = append(sources.places, place)
	}
	rows.Close()
	return sources, rows.Err()
}

// knownGlossaryTerms returns the source terms a search leaves out, and how many of them people
// ignored: the glossary's terms, those waiting for review, those a manager rejected, and ignored ones.
func (api *glossaryAPI) knownGlossaryTerms(ctx context.Context, g glossaryRecord) ([]string, int, error) {
	rows, err := api.pool.Query(ctx, `select term, false from glossary_terms
where glossary_id=$1 and lower(locale)=lower($2) and term <> '' and (archived_at is null or review_status='rejected')
union all select term, true from glossary_ignored_terms where glossary_id=$1`, g.ID, g.SourceLocale)
	if err != nil {
		return nil, 0, err
	}
	known, ignored := []string{}, 0
	var term string
	var isIgnored bool
	_, err = pgx.ForEachRow(rows, []any{&term, &isIgnored}, func() error {
		known = append(known, term)
		if isIgnored {
			ignored++
		}
		return nil
	})
	return known, ignored, err
}

type glossaryCandidateTermsPayload struct {
	Terms []string `json:"terms"`
}

// readGlossaryCandidateTerms reads the terms a request names, without repeats.
func readGlossaryCandidateTerms(r *http.Request) ([]string, error) {
	var payload glossaryCandidateTermsPayload
	if err := readGlossaryBody(r, []string{"terms"}, &payload); err != nil {
		return nil, err
	}
	terms := []string{}
	seen := map[string]bool{}
	for _, raw := range payload.Terms {
		term := trimGlossaryInput(raw)
		if term == "" || utf16Length(term) > 1000 {
			return nil, invalidGlossary()
		}
		if key := strings.ToLower(term); !seen[key] {
			seen[key] = true
			terms = append(terms, term)
		}
	}
	if len(terms) == 0 || len(terms) > glossaryMaxTermCandidates {
		return nil, invalidGlossary()
	}
	return terms, nil
}

// acceptGlossaryTermCandidates adds each term as a new concept. A manager's are approved at once,
// and a contributor's wait for review. Terms the glossary has by now are skipped.
func (api *glossaryAPI) acceptGlossaryTermCandidates(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireConceptWrite(ctx, actor, g); err != nil {
		return nil, 0, err
	}
	proposal, err := contributorProposal(actor, g)
	if err != nil {
		return nil, 0, err
	}
	terms, err := readGlossaryCandidateTerms(r)
	if err != nil {
		return nil, 0, err
	}
	concepts := make([]glossaryImportConcept, len(terms))
	for i, term := range terms {
		concepts[i] = glossaryImportConcept{PrimaryTerm: term, Terms: []glossaryImportTerm{{Locale: g.SourceLocale, Term: term, Status: "preferred"}}}
	}
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Take turns with imports, as they do with each other, and then with other new concepts.
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1, 0))`, "glossary_import:"+g.ID); err != nil {
		return nil, 0, err
	}
	if err := lockGlossary(ctx, tx, actor, g.ID); err != nil {
		return nil, 0, err
	}
	counts := map[string]int{}
	w := glossaryImportWriter{
		tx: tx, glossary: g, userID: actor.userID, mode: "create", proposal: proposal, counts: counts,
		deduplicate: true, batchSize: glossaryImportBatchSize, newID: uuid.NewString,
	}
	if err := w.apply(ctx, concepts); err != nil {
		return nil, 0, err
	}
	if len(w.appliedIDs) > 0 {
		added, err := importedConcepts(ctx, tx, g, w.appliedIDs)
		if err != nil {
			return nil, 0, err
		}
		if err := appendAddedGlossaryConceptsHistory(ctx, tx, actor, g.ID, added); err != nil {
			return nil, 0, err
		}
		if err := refreshGlossaryLocaleCoverage(ctx, tx, g.ID, g.SourceLocale); err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.bumpGlossaryCache(ctx, actor, g.ID)
	return map[string]any{
		"added": counts["conceptsCreated"], "skipped": counts["conceptsSkipped"],
		// The added terms wait for a manager's review.
		"proposed": proposal != nil,
	}, 200, nil
}

func (api *glossaryAPI) ignoreGlossaryTermCandidates(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if err := api.requireConceptWrite(r.Context(), actor, g); err != nil {
		return nil, 0, err
	}
	terms, err := readGlossaryCandidateTerms(r)
	if err != nil {
		return nil, 0, err
	}
	tag, err := api.pool.Exec(r.Context(), `insert into glossary_ignored_terms (glossary_id, term, created_by_user_id)
select $1::uuid, term, $3::uuid from unnest($2::text[]) as term on conflict (glossary_id, lower(term)) do nothing`, g.ID, terms, actor.userID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"ignored": tag.RowsAffected()}, 200, nil
}

func (api *glossaryAPI) restoreIgnoredGlossaryTerms(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if err := api.requireConceptWrite(r.Context(), actor, g); err != nil {
		return nil, 0, err
	}
	terms, err := readGlossaryCandidateTerms(r)
	if err != nil {
		return nil, 0, err
	}
	tag, err := api.pool.Exec(r.Context(), `delete from glossary_ignored_terms where glossary_id=$1 and lower(term) in (select lower(t) from unnest($2::text[]) as t)`, g.ID, terms)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"restored": tag.RowsAffected()}, 200, nil
}

func (api *glossaryAPI) listIgnoredGlossaryTerms(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if err := api.requireConceptWrite(r.Context(), actor, g); err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `select i.term, i.created_at, case when u.id is null then null else `+glossaryUserNameSQL+` end
from glossary_ignored_terms i left join users u on u.id=i.created_by_user_id
where i.glossary_id=$1 order by i.created_at desc, i.id limit $2`, g.ID, glossaryMaxIgnoredTerms)
	if err != nil {
		return nil, 0, err
	}
	terms := []map[string]any{}
	var term string
	var created time.Time
	var ignoredBy *string
	_, err = pgx.ForEachRow(rows, []any{&term, &created, &ignoredBy}, func() error {
		terms = append(terms, map[string]any{"term": term, "ignoredAt": formatGlossaryTime(created), "ignoredBy": ignoredBy})
		return nil
	})
	return map[string]any{"terms": terms}, 200, err
}
