package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"reflect"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type glossaryHistoryChange struct {
	Field  string `json:"field"`
	Before any    `json:"before"`
	After  any    `json:"after"`
}

var (
	glossaryConceptHistoryFields = []string{
		"primaryTerm",
		"subject",
		"definition",
		"translatable",
		"note",
		"url",
		"figure",
	}
	glossaryTermHistoryFields = []string{
		"locale",
		"term",
		"description",
		"note",
		"partOfSpeech",
		"gender",
		"termType",
		"url",
		"lemma",
		"pronunciation",
		"status",
		"caseSensitive",
		"forbidden",
		"provenance",
		"reviewStatus",
	}
)

func glossaryConceptHistorySnapshot(c glossaryConceptRecord) map[string]any {
	return map[string]any{
		"primaryTerm":  c.PrimaryTerm,
		"subject":      c.Subject,
		"definition":   c.Definition,
		"translatable": c.Translatable,
		"note":         c.Note,
		"url":          c.URL,
		"figure":       c.Figure,
	}
}

func glossaryTermHistorySnapshot(t glossaryConceptTermRecord) map[string]any {
	return map[string]any{
		"locale":        t.Locale,
		"term":          t.Term,
		"description":   t.Description,
		"note":          t.Note,
		"partOfSpeech":  t.PartOfSpeech,
		"gender":        t.Gender,
		"termType":      t.TermType,
		"url":           t.URL,
		"lemma":         t.Lemma,
		"pronunciation": t.Pronunciation,
		"status":        t.Status,
		"caseSensitive": t.CaseSensitive,
		"forbidden":     t.Forbidden,
		"provenance":    t.Provenance,
		"reviewStatus":  t.ReviewStatus,
	}
}

func diffGlossaryHistoryFields(before, after map[string]any, fields []string) []glossaryHistoryChange {
	changes := []glossaryHistoryChange{}
	for _, field := range fields {
		var b, a any
		if before != nil {
			b = normalizeHistoryScalar(before[field])
		}
		if after != nil {
			a = normalizeHistoryScalar(after[field])
		}
		if reflect.DeepEqual(b, a) {
			continue
		}
		changes = append(changes, glossaryHistoryChange{Field: field, Before: b, After: a})
	}
	return changes
}

func normalizeHistoryScalar(v any) any {
	if s, ok := v.(*string); ok {
		if s == nil {
			return nil
		}
		return *s
	}
	return v
}

func appendGlossaryHistoryEvent(
	ctx context.Context,
	db dictionaryDB,
	organizationID, glossaryID string,
	conceptID, termID *string,
	resourceKind, eventType, actorUserID string,
	version int,
	changes []glossaryHistoryChange,
) error {
	if eventType == "updated" && len(changes) == 0 {
		return nil
	}
	changedFields := make([]string, 0, len(changes))
	for _, ch := range changes {
		changedFields = append(changedFields, ch.Field)
	}
	changedFieldsJSON, err := json.Marshal(changedFields)
	if err != nil {
		return err
	}
	changesJSON, err := json.Marshal(changes)
	if err != nil {
		return err
	}
	attributesJSON, err := json.Marshal(map[string]any{"resourceKind": resourceKind})
	if err != nil {
		return err
	}
	var actorUser any
	if actorUserID != "" {
		actorUser = actorUserID
	}
	if version < 1 {
		version = 1
	}
	_, err = db.Exec(
		ctx,
		`insert into glossary_history_events (organization_id, glossary_id, concept_id, term_id, event_type, actor_kind, actor_user_id, actor_credential_id, version, reason, changed_fields, changes, attributes) values ($1,$2,$3,$4,$5,'user',$6,null,$7,null,$8::jsonb,$9::jsonb,$10::jsonb)`,
		organizationID, glossaryID, conceptID, termID, eventType, actorUser, version, string(changedFieldsJSON), string(changesJSON), string(attributesJSON),
	)
	if err != nil && strings.Contains(err.Error(), "glossary_history_events") {
		// Table may be absent in older environments.
		return nil
	}
	return err
}

func (api *glossaryAPI) pageGlossaryHistoryRoute(r *http.Request, actor glossaryActor) (any, int, error) {
	glossaryID := r.PathValue("glossaryId")
	if !validGlossaryID(glossaryID) {
		return nil, 0, missingGlossary()
	}
	g, err := ownedGlossary(r.Context(), api.pool, actor, glossaryID)
	if err != nil {
		var failure *glossaryError
		if !errors.As(err, &failure) || failure.status != http.StatusNotFound {
			return nil, 0, err
		}
		// ownedGlossary returns 404 for both ACL denials and deleted glossaries.
		// A still-present glossary must not fall through to the org-scoped
		// history existence check — that would leak team-private term diffs.
		var existingID string
		checkErr := api.pool.QueryRow(r.Context(), `select id from glossaries where id=$1 and organization_id=$2 limit 1`, glossaryID, actor.organizationID).Scan(&existingID)
		if checkErr == nil {
			return nil, 0, missingGlossary()
		}
		if !errors.Is(checkErr, pgx.ErrNoRows) {
			return nil, 0, checkErr
		}
		// Retained history after glossary deletion is operator-only.
		if !actor.orgWideAccess() {
			return nil, 0, missingGlossary()
		}
		var historyID string
		histErr := api.pool.QueryRow(r.Context(), `select id from glossary_history_events where organization_id=$1 and glossary_id=$2 limit 1`, actor.organizationID, glossaryID).Scan(&historyID)
		if errors.Is(histErr, pgx.ErrNoRows) {
			return nil, 0, missingGlossary()
		}
		if histErr != nil {
			if strings.Contains(histErr.Error(), "glossary_history_events") {
				return nil, 0, missingGlossary()
			}
			return nil, 0, histErr
		}
		g = glossaryRecord{ID: glossaryID, Source: "native"}
	}
	return api.pageGlossaryHistory(r, g)
}

func glossaryHistoryActorDisplayName(actorKind string, actorUserID, firstName, lastName, email *string) string {
	first := ""
	if firstName != nil {
		first = strings.TrimSpace(*firstName)
	}
	last := ""
	if lastName != nil {
		last = strings.TrimSpace(*lastName)
	}
	name := strings.TrimSpace(strings.Join([]string{first, last}, " "))
	if name != "" {
		return name
	}
	// ON DELETE SET NULL clears actor_user_id when the user row is removed.
	if actorKind == "user" && actorUserID == nil {
		return "Deleted user"
	}
	if email != nil && strings.TrimSpace(*email) != "" {
		return strings.TrimSpace(*email)
	}
	return actorKind
}

func (api *glossaryAPI) pageGlossaryHistory(r *http.Request, g glossaryRecord) (any, int, error) {
	if g.Source != "native" {
		return nil, 0, glossaryFailure(400, "external_glossary_history_unsupported", "Provider-backed glossaries do not expose local history")
	}
	limit, _, err := glossaryPage(r, 50, 100)
	if err != nil {
		return nil, 0, err
	}
	where := `e.glossary_id=$1`
	args := []any{g.ID}
	if conceptID := trimGlossaryInput(r.URL.Query().Get("conceptId")); conceptID != "" {
		if !validGlossaryID(conceptID) {
			return nil, 0, invalidGlossary()
		}
		args = append(args, conceptID)
		where += ` and e.concept_id=$` + strconv.Itoa(len(args))
	}
	if termID := trimGlossaryInput(r.URL.Query().Get("termId")); termID != "" {
		if !validGlossaryID(termID) {
			return nil, 0, invalidGlossary()
		}
		args = append(args, termID)
		where += ` and e.term_id=$` + strconv.Itoa(len(args))
	}
	if eventType := trimGlossaryInput(r.URL.Query().Get("eventType")); eventType != "" {
		args = append(args, eventType)
		where += ` and e.event_type=$` + strconv.Itoa(len(args))
	}
	if search := trimGlossaryInput(r.URL.Query().Get("search")); search != "" {
		args = append(args, "%"+search+"%")
		pos := strconv.Itoa(len(args))
		where += ` and (e.event_type ilike $` + pos +
			` or e.actor_kind ilike $` + pos +
			` or coalesce(e.reason,'') ilike $` + pos +
			` or coalesce(u.first_name,'') ilike $` + pos +
			` or coalesce(u.last_name,'') ilike $` + pos +
			` or e.changed_fields::text ilike $` + pos +
			` or e.changes::text ilike $` + pos +
			` or e.attributes::text ilike $` + pos + `)`
	}
	cursor := trimGlossaryInput(r.URL.Query().Get("cursor"))
	if cursor != "" {
		occurredAt, id, decodeErr := decodeGlossaryPageCursor(cursor)
		if decodeErr != nil {
			return nil, 0, glossaryFailure(400, "invalid_glossary_history_cursor", "Glossary history cursor is invalid")
		}
		args = append(args, occurredAt, id)
		pos := len(args)
		where += ` and (e.occurred_at, e.id) < ($` + strconv.Itoa(pos-1) + `::timestamptz, $` + strconv.Itoa(pos) + `::uuid)`
	}
	args = append(args, limit+1)
	rows, err := api.pool.Query(r.Context(), `select e.id, e.concept_id, e.term_id, e.event_type, e.actor_kind, e.actor_user_id, e.actor_credential_id, e.version, e.reason, e.changed_fields, e.changes, e.attributes, e.occurred_at, u.first_name, u.last_name, u.email from glossary_history_events e left join users u on u.id=e.actor_user_id where `+where+` order by e.occurred_at desc, e.id desc limit $`+strconv.Itoa(len(args)), args...)
	if err != nil {
		// Table may be absent in older environments; return an empty page.
		if strings.Contains(err.Error(), "glossary_history_events") {
			return map[string]any{
				"events":     []any{},
				"nextCursor": nil,
				"pagination": map[string]any{"limit": limit, "returned": 0, "hasMore": false},
			}, 200, nil
		}
		return nil, 0, err
	}
	defer rows.Close()
	events := []map[string]any{}
	for rows.Next() {
		var (
			id, eventType, actorKind                                                              string
			conceptID, termID, actorUserID, actorCredentialID, reason, firstName, lastName, email *string
			version                                                                               int
			changedFields, changes, attributes                                                    []byte
			occurredAt                                                                            time.Time
		)
		if err := rows.Scan(&id, &conceptID, &termID, &eventType, &actorKind, &actorUserID, &actorCredentialID, &version, &reason, &changedFields, &changes, &attributes, &occurredAt, &firstName, &lastName, &email); err != nil {
			return nil, 0, err
		}
		events = append(events, map[string]any{
			"id": id, "conceptId": conceptID, "termId": termID, "eventType": eventType, "actorKind": actorKind,
			"actorUserId": actorUserID, "actorCredentialId": actorCredentialID,
			"actorDisplayName": glossaryHistoryActorDisplayName(actorKind, actorUserID, firstName, lastName, email),
			"version":          version, "reason": reason,
			"changedFields": jsonArrayOrEmpty(changedFields), "changes": jsonArrayOrEmpty(changes),
			"attributes": jsonObjectOrEmpty(attributes), "occurredAt": formatGlossaryTime(occurredAt),
		})
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	hasMore := len(events) > limit
	if hasMore {
		events = events[:limit]
	}
	var nextCursor any
	if hasMore && len(events) > 0 {
		last := events[len(events)-1]
		nextCursor = encodeGlossaryPageCursor(last["occurredAt"].(string), last["id"].(string))
	}
	return map[string]any{
		"events":     events,
		"nextCursor": nextCursor,
		"pagination": map[string]any{"limit": limit, "returned": len(events), "hasMore": hasMore},
	}, 200, nil
}
