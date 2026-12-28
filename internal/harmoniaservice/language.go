package harmoniaservice

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/acceptedwords"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/languagelog"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
)

// LanguageAuthorizer holds a project's terms and accepted words in one locale to the editor's rules
// for a native project: its team and org-wide roles read every locale, and others the locales
// granted to them. A term in the project's source language is open to all of them. A vendor, or
// someone who only owns a task, is refused and looks terms up over REST.
type LanguageAuthorizer struct{ Files Authorizer }

func (a LanguageAuthorizer) Authorize(ctx context.Context, identity harmoniagateway.Identity, scope *harmoniav1.Scope) error {
	actor, err := a.Files.actor(ctx, identity, scope.GetOrganizationId(), false)
	if err != nil {
		return err
	}
	if !actor.CanRead() {
		return harmoniagateway.ErrPermissionDenied
	}
	project, err := (&contenteditor.Editor{Pool: a.Files.Pool}).OwnedProject(ctx, actor, scope.GetProjectId())
	var missing *contenteditor.Error
	switch {
	case errors.As(err, &missing) && missing.Code == "project_not_found":
		return harmoniagateway.ErrNotFound
	case err != nil:
		return err
	case project.ID != scope.GetProjectId() || project.Source != "native":
		return harmoniagateway.ErrNotFound
	case project.ViaTeam || actor.HasOrgWideProjectAccess():
		return nil
	}
	grants, err := contenteditor.LoadProjectGrantScope(ctx, a.Files.Pool, actor.OrganizationID, actor.UserID, project.ID, actor.Role)
	if err != nil {
		return err
	}
	if grants != nil && !grants.AllowsLocale(contenteditor.ProjectGrantRead, scope.GetLocale()) {
		return harmoniagateway.ErrPermissionDenied
	}
	return nil
}

// maxSyncedConcepts limits the terms a browser holds for one project and locale, which it searches
// for every string. A project with more looks terms up over REST.
const maxSyncedConcepts = 5000

// LanguageStore reads the approved terms and accepted words of a project in one locale.
type LanguageStore struct{ Pool contenteditor.Pool }

// conceptsFromSQL are the source terms the editor looks up: $1 organization, $2 project. Keep the
// rules in step with searchConcordanceGlossary in apps/go-svc/editor-cat-concordance.go.
const conceptsFromSQL = `
        from project_glossaries pg
        join projects p on p.id = pg.project_id
        join glossaries g on g.id = pg.glossary_id
        join glossary_terms st on st.glossary_id = g.id and st.locale = p.source_locale
            and st.archived_at is null and st.review_status = 'approved' and st.term <> ''
        where pg.project_id = $2 and g.organization_id = $1::uuid and g.status = 'active' and g.source = 'native'
            and st.concept_id is not null`

// Topics are the glossaries and dictionaries the project uses, in any state: a dictionary that is
// made active again has its change on its own topic.
func (s LanguageStore) Topics(ctx context.Context, scope *harmoniav1.Scope) ([]string, error) {
	rows, err := s.Pool.Query(ctx, `
        select true, glossary_id::text from project_glossaries where organization_id = $1::uuid and project_id = $2
        union all
        select false, library_id::text from project_spellcheck_word_libraries where organization_id = $1::uuid and project_id = $2`,
		scope.GetOrganizationId(), scope.GetProjectId())
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (string, error) {
		var isGlossary bool
		var id string
		if err := row.Scan(&isGlossary, &id); err != nil {
			return "", err
		}
		if isGlossary {
			return languagelog.GlossaryTopic(id), nil
		}
		return languagelog.DictionaryTopic(id), nil
	})
}

func (s LanguageStore) Snapshot(ctx context.Context, scope *harmoniav1.Scope, pageSize int, emit func([]*harmoniav1.Record) error) (string, error) {
	tx, cursor, err := beginSnapshot(ctx, s.Pool)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	resources, err := readLanguageResources(ctx, tx, scope)
	if err != nil {
		return "", err
	}
	records := []*harmoniav1.Record{resources}
	if !resources.GetLanguageResources().GetGlossaryTooLarge() {
		concepts, err := readConcepts(ctx, tx, scope, nil)
		if err != nil {
			return "", err
		}
		records = append(records, concepts...)
	}
	for page := range slices.Chunk(records, pageSize) {
		if err := emit(page); err != nil {
			return "", err
		}
	}
	return cursor, tx.Commit(ctx)
}

// Changes sends each changed concept once, as it is now, and the scope's own row when a dictionary
// changed. It sends that row for a term too when the glossaries are too large to sync, so that
// clients know to look terms up again, and when a concept is gone, since the glossaries may be small
// enough again: a client that was told otherwise then loads the terms it never got.
func (s LanguageStore) Changes(ctx context.Context, scope *harmoniav1.Scope, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	// Terms and words are read from one point in time, as the snapshot does.
	tx, _, err := beginSnapshot(ctx, s.Pool)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	resources, err := readLanguageResources(ctx, tx, scope)
	if err != nil {
		return nil, err
	}
	tooLarge := resources.GetLanguageResources().GetGlossaryTooLarge()
	last := map[string]harmoniafeed.Change{}
	var ids []string
	var words *harmoniafeed.Change
	for _, c := range changes {
		if c.Kind == harmoniafeed.KindDictionary || tooLarge {
			words = &c
			continue
		}
		if _, seen := last[c.EntityID]; !seen {
			ids = append(ids, c.EntityID)
		}
		last[c.EntityID] = c
	}
	rows := map[string]*harmoniav1.Record{}
	if len(ids) > 0 {
		concepts, err := readConcepts(ctx, tx, scope, ids)
		if err != nil {
			return nil, err
		}
		for _, record := range concepts {
			rows[recordID(record)] = record
		}
	}
	var out []*harmoniav1.Change
	for _, id := range ids {
		change := &harmoniav1.Change{MutationId: last[id].OperationID, Attribution: attribution(last[id].Actor)}
		if record := rows[id]; record != nil {
			change.Change = &harmoniav1.Change_Upsert{Upsert: record}
		} else {
			// Deleted, or it has no approved term in the source language any more.
			if words == nil {
				words = new(last[id])
			}
			change.Change = &harmoniav1.Change_Tombstone{Tombstone: &harmoniav1.Tombstone{
				Kind: harmoniav1.EntityKind_ENTITY_KIND_GLOSSARY_CONCEPT, Id: id,
			}}
		}
		out = append(out, change)
	}
	if words != nil {
		out = append(out, &harmoniav1.Change{
			MutationId: words.OperationID, Attribution: attribution(words.Actor), Change: &harmoniav1.Change_Upsert{Upsert: resources},
		})
	}
	return out, nil
}

func readLanguageResources(ctx context.Context, db contenteditor.DB, scope *harmoniav1.Scope) (*harmoniav1.Record, error) {
	resources := &harmoniav1.LanguageResources{Id: scope.GetLocale()}
	if err := db.QueryRow(ctx, `
        select coalesce((select source_locale from projects where id = $2 and organization_id = $1::uuid), ''),
            (select count(*) from (select distinct st.concept_id `+conceptsFromSQL+` limit $3) found) = $3`,
		scope.GetOrganizationId(), scope.GetProjectId(), maxSyncedConcepts+1).
		Scan(&resources.SourceLocale, &resources.GlossaryTooLarge); err != nil {
		return nil, fmt.Errorf("read language resources: %w", err)
	}
	words, err := acceptedwords.ForProject(ctx, db, scope.GetOrganizationId(), scope.GetProjectId(), scope.GetLocale())
	if err != nil {
		return nil, fmt.Errorf("read accepted words: %w", err)
	}
	resources.AcceptedWords, resources.CaseSensitiveWords = words.Words, words.CaseSensitive
	return &harmoniav1.Record{Entity: &harmoniav1.Record_LanguageResources{LanguageResources: resources}}, nil
}

// readConcepts reads the concepts with these ids, or all of them when ids is nil.
func readConcepts(ctx context.Context, db contenteditor.DB, scope *harmoniav1.Scope, ids []string) ([]*harmoniav1.Record, error) {
	rows, err := db.Query(ctx, `
        select st.concept_id::text, g.id::text, pg.priority,
            jsonb_agg(jsonb_build_object('id', st.id, 'term', st.term, 'caseSensitive', st.case_sensitive,
                'includeWordForms', st.include_word_forms) order by st.term, st.id),
            (select jsonb_agg(jsonb_build_object('term', tt.term, 'forbidden', tt.forbidden) order by tt.created_at, tt.id)
                from glossary_terms tt
                where tt.concept_id = st.concept_id and tt.glossary_id = g.id and tt.locale = $3
                    and tt.archived_at is null and tt.review_status = 'approved')`+
		conceptsFromSQL+` and ($4::uuid[] is null or st.concept_id = any($4::uuid[]))
        group by st.concept_id, g.id, pg.priority
        order by pg.priority, st.concept_id`,
		scope.GetOrganizationId(), scope.GetProjectId(), scope.GetLocale(), ids)
	if err != nil {
		return nil, fmt.Errorf("read glossary concepts: %w", err)
	}
	records, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (*harmoniav1.Record, error) {
		concept := &harmoniav1.GlossaryConcept{}
		var sources, targets []byte
		if err := row.Scan(&concept.Id, &concept.GlossaryId, &concept.Priority, &sources, &targets); err != nil {
			return nil, err
		}
		if err := setConceptTerms(concept, sources, targets); err != nil {
			return nil, err
		}
		return &harmoniav1.Record{Entity: &harmoniav1.Record_GlossaryConcept{GlossaryConcept: concept}}, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read glossary concepts: %w", err)
	}
	return records, nil
}

func setConceptTerms(concept *harmoniav1.GlossaryConcept, sources, targets []byte) error {
	var sourceTerms []struct {
		ID, Term                        string
		CaseSensitive, IncludeWordForms bool
	}
	var targetTerms []struct {
		Term      string
		Forbidden bool
	}
	if err := json.Unmarshal(sources, &sourceTerms); err != nil {
		return err
	}
	// Null when the concept is not translated.
	if targets != nil {
		if err := json.Unmarshal(targets, &targetTerms); err != nil {
			return err
		}
	}
	for _, t := range sourceTerms {
		concept.Sources = append(concept.Sources, &harmoniav1.GlossarySourceTerm{
			Id: t.ID, Term: t.Term, CaseSensitive: t.CaseSensitive, IncludeWordForms: t.IncludeWordForms,
		})
	}
	for _, t := range targetTerms {
		concept.Targets = append(concept.Targets, &harmoniav1.GlossaryTargetTerm{Term: t.Term, Forbidden: t.Forbidden})
	}
	return nil
}
