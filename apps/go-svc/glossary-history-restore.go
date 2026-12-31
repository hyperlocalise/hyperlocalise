package main

import (
	"context"
	"encoding/json"
	"errors"
	"maps"
	"net/http"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
)

// Restoring applies one history event's values as a new version: those from before the change
// (`restore`), or those the change itself made (`restore-version`). It never removes history, and it
// leaves review decisions and provenance alone.

var glossaryRestoreIgnoredFields = []string{"provenance", "reviewStatus"}

func missingGlossaryHistoryEvent() error {
	return glossaryFailure(404, "glossary_history_event_not_found", "History event not found")
}

func glossaryHistoryNotRestorable() error {
	return glossaryFailure(409, "glossary_history_not_restorable", "This change can no longer be restored")
}

// glossaryEventRestorable reports whether an event of a concept that still exists has values to
// go back to: an edit to a concept or to a live term, or a deleted term.
func glossaryEventRestorable(event glossaryHistoryEventRow, termExists bool) bool {
	switch event.EventType {
	case "deleted":
		return event.TermID != nil && !termExists
	case "updated":
		if event.TermID != nil && !termExists {
			return false
		}
		var fields []string
		_ = json.Unmarshal(event.ChangedFields, &fields)
		return slices.ContainsFunc(fields, func(field string) bool { return !slices.Contains(glossaryRestoreIgnoredFields, field) })
	default:
		return false
	}
}

// glossaryEventVersionRestorable reports whether the values an event made can be put back: its
// concept or term still exists, and has other values now. values are the current ones.
func glossaryEventVersionRestorable(event glossaryHistoryEventRow, values map[string]any) bool {
	if values == nil || !slices.Contains([]string{"created", "proposed", "updated"}, event.EventType) {
		return false
	}
	var changes []glossaryHistoryChange
	_ = json.Unmarshal(event.Changes, &changes)
	return slices.ContainsFunc(changes, func(change glossaryHistoryChange) bool {
		return !slices.Contains(glossaryRestoreIgnoredFields, change.Field) &&
			glossaryHistoryValueText(change.After) != glossaryHistoryValueText(values[change.Field])
	})
}

// markRestorableGlossaryVersions sets VersionRestorable on the events of one concept.
func (api *glossaryAPI) markRestorableGlossaryVersions(ctx context.Context, g glossaryRecord, conceptID string, events []glossaryHistoryEventRow) error {
	concept, terms, err := currentGlossaryConceptValues(ctx, api.pool, g, conceptID)
	if err != nil {
		return err
	}
	for i, event := range events {
		if !event.ConceptExists {
			continue
		}
		values := concept
		if event.TermID != nil {
			values = terms[*event.TermID]
		}
		events[i].VersionRestorable = glossaryEventVersionRestorable(event, values)
	}
	return nil
}

func (api *glossaryAPI) conceptHistoryEvent(r *http.Request, g glossaryRecord) (glossaryHistoryEventRow, []glossaryHistoryChange, error) {
	conceptID, eventID := r.PathValue("conceptId"), r.PathValue("eventId")
	if !validGlossaryID(conceptID) || !validGlossaryID(eventID) {
		return glossaryHistoryEventRow{}, nil, missingGlossaryHistoryEvent()
	}
	where, args := `e.glossary_id=$1 and e.concept_id=$2 and e.id=$3`, []any{g.ID, conceptID, eventID}
	if g.readLocales != nil {
		where, args = where+` and `+strings.ReplaceAll(glossaryHistoryReadableSQL, "?", "$4"), append(args, g.readLocales)
	}
	events, err := api.queryGlossaryHistory(r.Context(), where, args, 1)
	if err != nil {
		return glossaryHistoryEventRow{}, nil, err
	}
	if len(events) == 0 {
		return glossaryHistoryEventRow{}, nil, missingGlossaryHistoryEvent()
	}
	var changes []glossaryHistoryChange
	if err := json.Unmarshal(events[0].Changes, &changes); err != nil {
		return glossaryHistoryEventRow{}, nil, err
	}
	return events[0], changes, nil
}

// restoreGlossaryHistoryHandler takes one change back.
func (api *glossaryAPI) restoreGlossaryHistoryHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	return api.restoreGlossaryHistory(r, actor, g, false)
}

// restoreGlossaryVersionHandler puts back what a concept or term had right after one change.
func (api *glossaryAPI) restoreGlossaryVersionHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	return api.restoreGlossaryHistory(r, actor, g, true)
}

func (api *glossaryAPI) restoreGlossaryHistory(r *http.Request, actor glossaryActor, g glossaryRecord, ownVersion bool) (any, int, error) {
	ctx := r.Context()
	if err := api.requireConceptWrite(ctx, actor, g); err != nil {
		return nil, 0, err
	}
	event, changes, err := api.conceptHistoryEvent(r, g)
	if err != nil {
		return nil, 0, err
	}
	if ownVersion {
		if !slices.Contains([]string{"created", "proposed", "updated"}, event.EventType) {
			return nil, 0, glossaryHistoryNotRestorable()
		}
	} else if !event.Restorable {
		return nil, 0, glossaryHistoryNotRestorable()
	}
	values := map[string]any{}
	for _, change := range changes {
		if slices.Contains(glossaryRestoreIgnoredFields, change.Field) {
			continue
		}
		values[change.Field] = change.Before
		if ownVersion {
			values[change.Field] = change.After
		}
	}
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := lockGlossary(ctx, tx, actor, g.ID); err != nil {
		return nil, 0, err
	}
	switch {
	case event.TermID == nil:
		err = restoreGlossaryConcept(ctx, tx, actor, g, event, values)
	case event.EventType == "deleted":
		err = restoreDeletedGlossaryTerm(ctx, tx, actor, g, event, values)
	default:
		err = restoreGlossaryTerm(ctx, tx, actor, g, event, values)
	}
	if isUniqueViolation(err) {
		return nil, 0, glossaryFailure(409, "duplicate_glossary_concept_term", "A term with the same locale and text already exists in this glossary")
	}
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.bumpGlossaryCache(ctx, actor, g.ID)
	return api.getConcept(ctx, g, *event.ConceptID, true)
}

func restoredFrom(event glossaryHistoryEventRow) map[string]any {
	return map[string]any{"restoredFromEventId": event.ID}
}

func restoreGlossaryConcept(ctx context.Context, db dictionaryDB, actor glossaryActor, g glossaryRecord, event glossaryHistoryEventRow, values map[string]any) error {
	current, err := scanGlossaryConcept(db.QueryRow(ctx, `select `+glossaryConceptColumns+` from glossary_concepts c where c.id=$1 and c.glossary_id=$2 and c.archived_at is null`, *event.ConceptID, g.ID))
	if errors.Is(err, pgx.ErrNoRows) {
		return glossaryHistoryNotRestorable()
	}
	if err != nil {
		return err
	}
	next := current
	if err := overlayGlossaryValues(&next, values); err != nil {
		return err
	}
	changes := diffGlossaryHistoryFields(glossaryConceptHistorySnapshot(current), glossaryConceptHistorySnapshot(next), glossaryConceptHistoryFields)
	if len(changes) == 0 {
		return glossaryNothingToRestore()
	}
	updated, err := scanGlossaryConcept(db.QueryRow(ctx, `update glossary_concepts as c set primary_term=$3, subject=$4, definition=$5, translatable=$6, note=$7, url=$8, figure=$9, modified_by_user_id=$10, version=version+1, updated_at=now() where id=$1 and glossary_id=$2 returning `+glossaryConceptColumns,
		current.ID, g.ID, next.PrimaryTerm, next.Subject, next.Definition, next.Translatable, next.Note, next.URL, next.Figure, actor.userID))
	if err != nil {
		return err
	}
	return appendGlossaryHistory(ctx, db, glossaryHistoryInput{
		organizationID: actor.organizationID, glossaryID: g.ID, conceptID: current.ID, resourceKind: "concept",
		eventType: "updated", actorUserID: actor.userID, version: updated.version, changes: changes, attributes: restoredFrom(event),
	})
}

func restoreGlossaryTerm(ctx context.Context, db dictionaryDB, actor glossaryActor, g glossaryRecord, event glossaryHistoryEventRow, values map[string]any) error {
	current, err := scanGlossaryTerm(db.QueryRow(ctx, `select `+glossaryTermColumns+` from glossary_terms t where t.id=$1 and t.glossary_id=$2 and t.archived_at is null`, *event.TermID, g.ID), g.SourceLocale)
	if errors.Is(err, pgx.ErrNoRows) {
		return glossaryHistoryNotRestorable()
	}
	if err != nil {
		return err
	}
	next := current
	if err := overlayGlossaryValues(&next, values); err != nil {
		return err
	}
	changes := diffGlossaryHistoryFields(glossaryTermHistorySnapshot(current), glossaryTermHistorySnapshot(next), glossaryTermHistoryFields)
	if len(changes) == 0 {
		return glossaryNothingToRestore()
	}
	if next.Term == "" || next.Locale == "" {
		return glossaryHistoryNotRestorable()
	}
	updated, err := scanGlossaryTerm(db.QueryRow(ctx, `update glossary_terms as t set locale=$3, term=$4, source_term=$4, target_term=$4, description=$5, note=$6, part_of_speech=$7, gender=$8, term_type=$9, url=$10, lemma=$11, pronunciation=$12, status=$13, case_sensitive=$14, include_word_forms=$15, forbidden=$16, modified_by_user_id=$17, version=version+1, updated_at=now() where id=$1 and glossary_id=$2 returning `+glossaryTermColumns,
		current.ID, g.ID, next.Locale, next.Term, next.Description, next.Note, next.PartOfSpeech, next.Gender, next.TermType, next.URL, next.Lemma, next.Pronunciation, next.Status, next.CaseSensitive, next.IncludeWordForms, next.Forbidden, actor.userID), g.SourceLocale)
	if err != nil {
		return err
	}
	return appendGlossaryHistory(ctx, db, glossaryHistoryInput{
		organizationID: actor.organizationID, glossaryID: g.ID, conceptID: current.ConceptID, termID: current.ID, resourceKind: "term",
		eventType: "updated", actorUserID: actor.userID, version: updated.version, changes: changes, attributes: restoredFrom(event),
	})
}

// restoreDeletedGlossaryTerm adds a deleted term back under its old id, so its history goes on.
// A contributor's restored term waits for review like any other term they add.
func restoreDeletedGlossaryTerm(ctx context.Context, db dictionaryDB, actor glossaryActor, g glossaryRecord, event glossaryHistoryEventRow, before map[string]any) error {
	proposal, err := contributorProposal(actor, g)
	if err != nil {
		return err
	}
	var term glossaryConceptTermRecord
	// Events from before word forms were a setting do not hold it.
	term.IncludeWordForms = true
	if err := overlayGlossaryValues(&term, before); err != nil {
		return err
	}
	if term.Term == "" || term.Locale == "" {
		return glossaryHistoryNotRestorable()
	}
	added, err := insertGlossaryTerm(ctx, db, g, *event.ConceptID, actor.userID, glossaryConceptTermInput{
		Locale: term.Locale, Term: term.Term, Description: &term.Description, Note: &term.Note, PartOfSpeech: &term.PartOfSpeech,
		Gender: glossaryNullableString{Set: true, Value: term.Gender}, TermType: glossaryNullableString{Set: true, Value: term.TermType},
		URL: glossaryNullableString{Set: true, Value: term.URL}, Lemma: glossaryNullableString{Set: true, Value: term.Lemma},
		Pronunciation: glossaryNullableString{Set: true, Value: term.Pronunciation}, Status: &term.Status,
		CaseSensitive: &term.CaseSensitive, IncludeWordForms: &term.IncludeWordForms, Forbidden: &term.Forbidden, proposal: proposal,
	})
	if err != nil {
		return err
	}
	added, err = scanGlossaryTerm(db.QueryRow(ctx, `update glossary_terms as t set id=$2, version=$3 where id=$1 returning `+glossaryTermColumns, added.ID, *event.TermID, event.Version+1), g.SourceLocale)
	if err != nil {
		return err
	}
	return appendGlossaryHistory(ctx, db, glossaryHistoryInput{
		organizationID: actor.organizationID, glossaryID: g.ID, conceptID: added.ConceptID, termID: added.ID, resourceKind: "term",
		eventType: glossaryTermAddedEvent(added), actorUserID: actor.userID, version: added.version, attributes: restoredFrom(event),
		changes: diffGlossaryHistoryFields(nil, glossaryTermHistorySnapshot(added), glossaryTermHistoryFields),
	})
}

func glossaryNothingToRestore() error {
	return glossaryFailure(409, "glossary_history_nothing_to_restore", "The glossary already has these values")
}

// overlayGlossaryValues sets the history fields in values on a concept or term record. History
// fields are named like the record's JSON fields.
func overlayGlossaryValues(record any, values map[string]any) error {
	present := map[string]any{}
	maps.Copy(present, values)
	raw, err := json.Marshal(present)
	if err != nil {
		return err
	}
	// JSON null leaves a plain string or bool as it is, so clear those first. A pointer that is set
	// is written through, which would change the record this one was copied from too.
	switch target := record.(type) {
	case *glossaryConceptRecord:
		for field, clear := range map[string]*string{"subject": &target.Subject, "definition": &target.Definition, "note": &target.Note} {
			if value, ok := values[field]; ok && value == nil {
				*clear = ""
			}
		}
		detachGlossaryValues(values, map[string]**string{"url": &target.URL, "figure": &target.Figure})
	case *glossaryConceptTermRecord:
		for field, clear := range map[string]*string{"description": &target.Description, "note": &target.Note, "partOfSpeech": &target.PartOfSpeech} {
			if value, ok := values[field]; ok && value == nil {
				*clear = ""
			}
		}
		detachGlossaryValues(values, map[string]**string{
			"gender": &target.Gender, "termType": &target.TermType, "url": &target.URL, "lemma": &target.Lemma, "pronunciation": &target.Pronunciation,
		})
	}
	return json.Unmarshal(raw, record)
}

func detachGlossaryValues(values map[string]any, fields map[string]**string) {
	for field, value := range fields {
		if _, ok := values[field]; ok {
			*value = nil
		}
	}
}

type glossarySnapshotEvent struct {
	termID    *string
	eventType string
	changes   []glossaryHistoryChange
}

// glossaryConceptSnapshotHandler returns a concept as it was right after one of its history
// events. It starts from the concept now and takes back every later change, so it covers all
// changes the history holds; file imports are one event for the whole glossary and are not
// taken back.
func (api *glossaryAPI) glossaryConceptSnapshotHandler(r *http.Request, _ glossaryActor, g glossaryRecord) (any, int, error) {
	if err := requireNativeGlossary(g); err != nil {
		return nil, 0, err
	}
	event, _, err := api.conceptHistoryEvent(r, g)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	// One snapshot of the database, so an edit saved between the reads is not half applied.
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `set transaction isolation level repeatable read, read only`); err != nil {
		return nil, 0, err
	}
	concept, terms, err := currentGlossaryConceptValues(ctx, tx, g, *event.ConceptID)
	if err != nil {
		return nil, 0, err
	}
	rows, err := tx.Query(ctx, `select term_id, event_type, changes from glossary_history_events where glossary_id=$1 and concept_id=$2 and occurred_at>$3::timestamptz order by occurred_at desc, id desc`, g.ID, *event.ConceptID, event.OccurredAt)
	if err != nil {
		return nil, 0, err
	}
	later, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (glossarySnapshotEvent, error) {
		var item glossarySnapshotEvent
		var raw []byte
		if err := row.Scan(&item.termID, &item.eventType, &raw); err != nil {
			return item, err
		}
		return item, json.Unmarshal(raw, &item.changes)
	})
	if err != nil {
		return nil, 0, err
	}
	concept = rewindGlossaryConcept(concept, terms, later)
	maps.DeleteFunc(terms, func(_ string, values map[string]any) bool {
		locale, _ := values["locale"].(string)
		return !g.canRead(locale)
	})
	return map[string]any{"eventId": event.ID, "occurredAt": event.OccurredAt, "concept": concept, "terms": sortedSnapshotTerms(terms)}, 200, nil
}

func currentGlossaryConceptValues(ctx context.Context, db dictionaryDB, g glossaryRecord, conceptID string) (map[string]any, map[string]map[string]any, error) {
	terms := map[string]map[string]any{}
	concept, err := scanGlossaryConcept(db.QueryRow(ctx, `select `+glossaryConceptColumns+` from glossary_concepts c where c.id=$1 and c.glossary_id=$2`, conceptID, g.ID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, terms, nil
	}
	if err != nil {
		return nil, nil, err
	}
	rows, err := db.Query(ctx, `select `+glossaryTermColumns+` from glossary_terms t where t.glossary_id=$1 and t.concept_id=$2`, g.ID, conceptID)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	for rows.Next() {
		term, err := scanGlossaryTerm(rows, g.SourceLocale)
		if err != nil {
			return nil, nil, err
		}
		terms[term.ID] = normalizedHistoryValues(glossaryTermHistorySnapshot(term))
	}
	return normalizedHistoryValues(glossaryConceptHistorySnapshot(concept)), terms, rows.Err()
}

func normalizedHistoryValues(values map[string]any) map[string]any {
	for field, value := range values {
		values[field] = normalizeHistoryScalar(value)
	}
	return values
}

// rewindGlossaryConcept takes back later events, newest first. It changes terms in place and
// returns the concept's values, nil when the concept did not exist.
func rewindGlossaryConcept(concept map[string]any, terms map[string]map[string]any, later []glossarySnapshotEvent) map[string]any {
	for _, event := range later {
		added := event.eventType == "created" || event.eventType == "proposed"
		var target map[string]any
		switch {
		case event.termID == nil && added:
			concept = nil
			continue
		case event.termID == nil:
			if concept == nil {
				concept = map[string]any{}
			}
			target = concept
		case added:
			delete(terms, *event.termID)
			continue
		default:
			target = terms[*event.termID]
			if target == nil {
				if event.eventType != "deleted" {
					continue
				}
				target = map[string]any{}
				terms[*event.termID] = target
			}
		}
		for _, change := range event.changes {
			target[change.Field] = change.Before
		}
	}
	return concept
}

func sortedSnapshotTerms(terms map[string]map[string]any) []map[string]any {
	out := []map[string]any{}
	for id, values := range terms {
		if values["reviewStatus"] == "rejected" {
			continue
		}
		values["id"] = id
		out = append(out, values)
	}
	text := func(values map[string]any, field string) string {
		value, _ := values[field].(string)
		return value
	}
	slices.SortFunc(out, func(a, b map[string]any) int {
		for _, field := range []string{"locale", "term", "id"} {
			if x, y := text(a, field), text(b, field); x < y {
				return -1
			} else if x > y {
				return 1
			}
		}
		return 0
	})
	return out
}
