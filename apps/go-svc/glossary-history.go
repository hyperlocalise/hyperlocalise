package main

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"maps"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/languagelog"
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
		"includeWordForms",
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
		"locale":           t.Locale,
		"term":             t.Term,
		"description":      t.Description,
		"note":             t.Note,
		"partOfSpeech":     t.PartOfSpeech,
		"gender":           t.Gender,
		"termType":         t.TermType,
		"url":              t.URL,
		"lemma":            t.Lemma,
		"pronunciation":    t.Pronunciation,
		"status":           t.Status,
		"caseSensitive":    t.CaseSensitive,
		"includeWordForms": t.IncludeWordForms,
		"forbidden":        t.Forbidden,
		"provenance":       t.Provenance,
		"reviewStatus":     t.ReviewStatus,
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
	if icon, ok := v.(*projectIcon); ok && icon == nil {
		return nil
	}
	return v
}

// glossaryHistoryInput is one history event. Events about a term or concept carry its text and
// language in their attributes, so the feed can name it after it is gone.
type glossaryHistoryInput struct {
	organizationID, glossaryID string
	conceptID, termID          string // empty for events about the glossary itself
	resourceKind, eventType    string
	actorUserID                string
	version                    int
	reason                     string
	changes                    []glossaryHistoryChange
	attributes                 map[string]any
	// cascade marks an event that only accompanies another one, such as a term deleted with its
	// concept. The activity feed leaves it out.
	cascade bool
}

// encodedGlossaryHistory is a history event's JSON columns.
type encodedGlossaryHistory struct{ changedFields, changes, attributes string }

func (event glossaryHistoryInput) encode() (encodedGlossaryHistory, error) {
	changes := event.changes
	if changes == nil {
		changes = []glossaryHistoryChange{}
	}
	attributes := map[string]any{"resourceKind": event.resourceKind}
	changedFields := make([]string, 0, len(changes))
	for _, change := range changes {
		changedFields = append(changedFields, change.Field)
		value := change.After
		if value == nil {
			value = change.Before
		}
		if change.Field == "term" || change.Field == "locale" || change.Field == "primaryTerm" {
			attributes[change.Field] = value
		}
	}
	maps.Copy(attributes, event.attributes)
	if event.cascade {
		attributes["cascade"] = true
	}
	changedFieldsJSON, err := json.Marshal(changedFields)
	if err != nil {
		return encodedGlossaryHistory{}, err
	}
	changesJSON, err := json.Marshal(changes)
	if err != nil {
		return encodedGlossaryHistory{}, err
	}
	attributesJSON, err := json.Marshal(attributes)
	if err != nil {
		return encodedGlossaryHistory{}, err
	}
	return encodedGlossaryHistory{string(changedFieldsJSON), string(changesJSON), string(attributesJSON)}, nil
}

// appendGlossaryHistory records an event, and logs a changed concept for the open editors that show
// its terms. Call it in the transaction that writes the change.
func appendGlossaryHistory(ctx context.Context, db dictionaryDB, event glossaryHistoryInput) error {
	if event.eventType == "updated" && len(event.changes) == 0 {
		return nil
	}
	encoded, err := event.encode()
	if err != nil {
		return err
	}
	// The live rows fill in what the changes do not say, such as the text of a term whose status
	// changed.
	_, err = db.Exec(
		ctx,
		`insert into glossary_history_events (organization_id, glossary_id, concept_id, term_id, event_type, actor_kind, actor_user_id, actor_credential_id, version, reason, changed_fields, changes, attributes)
values ($1,$2,nullif($3,'')::uuid,nullif($4,'')::uuid,$5,'user',nullif($6,'')::uuid,null,$7,nullif($8,''),$9::jsonb,$10::jsonb,
  coalesce((select jsonb_build_object('primaryTerm', c.primary_term) from glossary_concepts c where c.id=nullif($3,'')::uuid),'{}'::jsonb)
  || coalesce((select jsonb_build_object('term', t.term, 'locale', t.locale) from glossary_terms t where t.id=nullif($4,'')::uuid),'{}'::jsonb)
  || $11::jsonb)`,
		event.organizationID, event.glossaryID, event.conceptID, event.termID, event.eventType, event.actorUserID, max(event.version, 1), event.reason,
		encoded.changedFields, encoded.changes, encoded.attributes,
	)
	if err != nil || event.conceptID == "" || event.cascade {
		return err
	}
	log := languagelog.Log{OrganizationID: event.organizationID, UserID: event.actorUserID}
	return log.Concepts(ctx, db, event.glossaryID, event.conceptID)
}

// appendAddedGlossaryConceptsHistory records many new concepts and their terms with one statement,
// and logs the concepts for the open editors that show their terms.
func appendAddedGlossaryConceptsHistory(ctx context.Context, db dictionaryDB, actor glossaryActor, glossaryID string, concepts []glossaryConceptRecord) error {
	var conceptIDs, termIDs, eventTypes, changedFields, changes, attributes []string
	added := make([]string, 0, len(concepts))
	add := func(event glossaryHistoryInput) error {
		encoded, err := event.encode()
		if err != nil {
			return err
		}
		conceptIDs = append(conceptIDs, event.conceptID)
		termIDs = append(termIDs, event.termID)
		eventTypes = append(eventTypes, event.eventType)
		changedFields = append(changedFields, encoded.changedFields)
		changes = append(changes, encoded.changes)
		attributes = append(attributes, encoded.attributes)
		return nil
	}
	for _, concept := range concepts {
		added = append(added, concept.ID)
		if err := add(glossaryHistoryInput{
			conceptID: concept.ID, resourceKind: "concept", eventType: "created",
			changes: diffGlossaryHistoryFields(nil, glossaryConceptHistorySnapshot(concept), glossaryConceptHistoryFields),
		}); err != nil {
			return err
		}
		for _, term := range concept.Terms {
			if err := add(glossaryHistoryInput{
				conceptID: concept.ID, termID: term.ID, resourceKind: "term", eventType: glossaryTermAddedEvent(term), cascade: true,
				attributes: map[string]any{"primaryTerm": concept.PrimaryTerm},
				changes:    diffGlossaryHistoryFields(nil, glossaryTermHistorySnapshot(term), glossaryTermHistoryFields),
			}); err != nil {
				return err
			}
		}
	}
	if _, err := db.Exec(ctx, `insert into glossary_history_events (organization_id, glossary_id, concept_id, term_id, event_type, actor_kind, actor_user_id, version, changed_fields, changes, attributes)
select $1::uuid, $2::uuid, e.concept_id::uuid, nullif(e.term_id,'')::uuid, e.event_type, 'user', $3::uuid, 1, e.changed_fields::jsonb, e.changes::jsonb, e.attributes::jsonb
from unnest($4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[]) as e(concept_id, term_id, event_type, changed_fields, changes, attributes)`,
		actor.organizationID, glossaryID, actor.userID, conceptIDs, termIDs, eventTypes, changedFields, changes, attributes); err != nil {
		return err
	}
	return actor.languageLog().Concepts(ctx, db, glossaryID, added...)
}

// appendGlossaryTermHistory records a term that was added, as "created" or "proposed".
func appendGlossaryTermHistory(ctx context.Context, db dictionaryDB, actor glossaryActor, term glossaryConceptTermRecord, eventType, reason string, cascade bool) error {
	return appendGlossaryHistory(ctx, db, glossaryHistoryInput{
		organizationID: actor.organizationID, glossaryID: term.GlossaryID, conceptID: term.ConceptID, termID: term.ID,
		resourceKind: "term", eventType: eventType, actorUserID: actor.userID, version: term.version, reason: reason, cascade: cascade,
		changes: diffGlossaryHistoryFields(nil, glossaryTermHistorySnapshot(term), glossaryTermHistoryFields),
	})
}

// glossaryTermAddedEvent is the event type of a term an actor adds: "proposed" when it waits for
// review.
func glossaryTermAddedEvent(term glossaryConceptTermRecord) string {
	if term.ReviewStatus == "proposed" {
		return "proposed"
	}
	return "created"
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
	return appendGlossaryHistory(ctx, db, glossaryHistoryInput{
		organizationID: organizationID, glossaryID: glossaryID, conceptID: stringFromPtr(conceptID), termID: stringFromPtr(termID),
		resourceKind: resourceKind, eventType: eventType, actorUserID: actorUserID, version: version, changes: changes,
	})
}

func (api *glossaryAPI) pageGlossaryHistoryRoute(r *http.Request, actor glossaryActor) (any, int, error) {
	g, err := api.historyGlossary(r, actor)
	if err != nil {
		return nil, 0, err
	}
	return api.pageGlossaryHistory(r, g)
}

// historyGlossary resolves the glossary whose history a request reads. Managers can still read
// the history of a deleted glossary.
func (api *glossaryAPI) historyGlossary(r *http.Request, actor glossaryActor) (glossaryRecord, error) {
	glossaryID := r.PathValue("glossaryId")
	if !validGlossaryID(glossaryID) {
		return glossaryRecord{}, missingGlossary()
	}
	g, err := ownedGlossary(r.Context(), api.pool, actor, glossaryID)
	if err != nil {
		var failure *glossaryError
		if !errors.As(err, &failure) || failure.status != http.StatusNotFound {
			return glossaryRecord{}, err
		}
		// ownedGlossary returns 404 for both ACL denials and deleted glossaries.
		// A still-present glossary must not fall through to the org-scoped
		// history existence check — that would leak team-private term diffs.
		var existingID string
		checkErr := api.pool.QueryRow(r.Context(), `select id from glossaries where id=$1 and organization_id=$2 limit 1`, glossaryID, actor.organizationID).Scan(&existingID)
		if checkErr == nil {
			return glossaryRecord{}, missingGlossary()
		}
		if !errors.Is(checkErr, pgx.ErrNoRows) {
			return glossaryRecord{}, checkErr
		}
		// Retained history after glossary deletion is operator-only.
		if !actor.orgWideAccess() {
			return glossaryRecord{}, missingGlossary()
		}
		var historyID string
		histErr := api.pool.QueryRow(r.Context(), `select id from glossary_history_events where organization_id=$1 and glossary_id=$2 limit 1`, actor.organizationID, glossaryID).Scan(&historyID)
		if errors.Is(histErr, pgx.ErrNoRows) {
			return glossaryRecord{}, missingGlossary()
		}
		if histErr != nil {
			if strings.Contains(histErr.Error(), "glossary_history_events") {
				return glossaryRecord{}, missingGlossary()
			}
			return glossaryRecord{}, histErr
		}
		g = glossaryRecord{ID: glossaryID, Source: "native"}
	}
	if g.Source != "native" {
		return glossaryRecord{}, glossaryFailure(400, "external_glossary_history_unsupported", "Provider-backed glossaries do not expose local history")
	}
	return g, nil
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

// glossaryHistoryCategorySQL sorts an event (aliased e) into the kinds the activity feed and the
// concept history filter by.
const glossaryHistoryCategorySQL = `case
  when e.event_type='reviewed' then 'review'
  when e.event_type='proposed' then 'proposal'
  when e.event_type='imported' then 'import'
  when e.event_type='projects_changed' then 'projects'
  when e.event_type='settings_changed' then 'settings'
  when e.event_type='deleted' then 'delete'
  when e.term_id is null then 'concept'
  when e.event_type='updated' and jsonb_exists_any(e.changed_fields, array['status','forbidden','reviewStatus']) then 'status'
  else 'term' end`

var glossaryHistoryCategories = []string{"review", "proposal", "import", "projects", "settings", "delete", "concept", "status", "term"}

// glossaryHistoryAttributeSQL reads a term's or concept's name from an event. Events written
// before attributes held it fall back to the live row, then to the event's own changes.
func glossaryHistoryAttributeSQL(field, live string) string {
	return `coalesce(e.attributes->>'` + field + `', ` + live + `,
    (select coalesce(ch->>'after', ch->>'before') from jsonb_array_elements(e.changes) ch where ch->>'field'='` + field + `' limit 1))`
}

var (
	glossaryHistoryLocaleSQL  = glossaryHistoryAttributeSQL("locale", `t.locale`)
	glossaryHistoryTermSQL    = glossaryHistoryAttributeSQL("term", `t.term`)
	glossaryHistoryPrimarySQL = glossaryHistoryAttributeSQL("primaryTerm", `c.primary_term`)
)

// glossaryHistoryReadableSQL leaves out the events of terms outside a reader's languages, given as
// ?. An event that moved a term from one of the other languages holds its text there too.
var glossaryHistoryReadableSQL = `(e.term_id is null or (` + glossaryHistoryLocaleSQL + `=any(?::text[])
  and not exists(select 1 from jsonb_array_elements(e.changes) ch where ch->>'field'='locale' and ch->>'before'<>all(?::text[]))))`

const glossaryHistoryFromSQL = ` from glossary_history_events e
left join users u on u.id=e.actor_user_id
left join glossary_terms t on t.id=e.term_id
left join glossary_concepts c on c.id=e.concept_id`

// glossaryHistoryWhere builds the filters the history page, the activity feed and its CSV export
// share.
func glossaryHistoryWhere(query url.Values, g glossaryRecord) (string, []any, error) {
	where, args := `e.glossary_id=$1`, []any{g.ID}
	add := func(clause string, value any) {
		args = append(args, value)
		where += ` and ` + strings.ReplaceAll(clause, "?", "$"+strconv.Itoa(len(args)))
	}
	if g.readLocales != nil {
		add(glossaryHistoryReadableSQL, g.readLocales)
	}
	for param, clause := range map[string]string{
		"conceptId": `e.concept_id=?`, "termId": `e.term_id=?`, "actorUserId": `e.actor_user_id=?`,
	} {
		if id := trimGlossaryInput(query.Get(param)); id != "" {
			if !validGlossaryID(id) {
				return "", nil, invalidGlossary()
			}
			add(clause, id)
		}
	}
	if eventType := trimGlossaryInput(query.Get("eventType")); eventType != "" {
		add(`e.event_type=?`, eventType)
	}
	if raw := trimGlossaryInput(query.Get("category")); raw != "" {
		categories := strings.Split(raw, ",")
		for _, category := range categories {
			if !slices.Contains(glossaryHistoryCategories, category) {
				return "", nil, invalidGlossary()
			}
		}
		add(`(`+glossaryHistoryCategorySQL+`)=any(?::text[])`, categories)
	}
	if locale := strings.ReplaceAll(trimGlossaryInput(query.Get("locale")), "_", "-"); locale != "" {
		add(glossaryHistoryLocaleSQL+`=?`, locale)
	}
	for param, clause := range map[string]string{"from": `e.occurred_at>=?`, "to": `e.occurred_at<?`} {
		if raw := trimGlossaryInput(query.Get(param)); raw != "" {
			at, err := time.Parse(time.RFC3339Nano, raw)
			if err != nil {
				return "", nil, invalidGlossary()
			}
			add(clause, at)
		}
	}
	topLevel, _, err := parseGlossaryQueryBool(query.Get("topLevel"))
	if err != nil {
		return "", nil, err
	}
	if topLevel {
		where += ` and e.attributes->>'cascade' is distinct from 'true'`
	}
	if search := trimGlossaryInput(query.Get("search")); search != "" {
		add(`(e.event_type ilike ? or e.actor_kind ilike ? or coalesce(e.reason,'') ilike ?
 or coalesce(u.first_name,'') ilike ? or coalesce(u.last_name,'') ilike ?
 or e.changed_fields::text ilike ? or e.changes::text ilike ? or e.attributes::text ilike ?)`, containsPattern(search))
	}
	return where, args, nil
}

type glossaryHistoryEventRow struct {
	ID                string          `json:"id"`
	ConceptID         *string         `json:"conceptId"`
	TermID            *string         `json:"termId"`
	EventType         string          `json:"eventType"`
	Category          string          `json:"category"`
	ActorKind         string          `json:"actorKind"`
	ActorUserID       *string         `json:"actorUserId"`
	ActorCredentialID *string         `json:"actorCredentialId"`
	ActorDisplayName  string          `json:"actorDisplayName"`
	ActorAvatarURL    *string         `json:"actorAvatarUrl"`
	Version           int             `json:"version"`
	Reason            *string         `json:"reason"`
	PrimaryTerm       *string         `json:"primaryTerm"`
	Term              *string         `json:"term"`
	Locale            *string         `json:"locale"`
	ChangedFields     json.RawMessage `json:"changedFields"`
	Changes           json.RawMessage `json:"changes"`
	Attributes        json.RawMessage `json:"attributes"`
	// ConceptExists says whether the concept can still be opened.
	ConceptExists bool `json:"conceptExists"`
	// Restorable says whether this change can be taken back.
	Restorable bool `json:"restorable"`
	// VersionRestorable says whether the values this change made can be put back, because they are
	// not the current ones. Only set in the history of one concept.
	VersionRestorable bool   `json:"versionRestorable"`
	OccurredAt        string `json:"occurredAt"`
}

func (api *glossaryAPI) queryGlossaryHistory(ctx context.Context, where string, args []any, limit int) ([]glossaryHistoryEventRow, error) {
	args = append(args, limit)
	rows, err := api.pool.Query(ctx, `select e.id, e.concept_id, e.term_id, e.event_type, `+glossaryHistoryCategorySQL+`, e.actor_kind, e.actor_user_id, e.actor_credential_id, e.version, e.reason, e.changed_fields, e.changes, e.attributes, e.occurred_at,
  u.first_name, u.last_name, u.email, u.avatar_url, `+glossaryHistoryPrimarySQL+`, `+glossaryHistoryTermSQL+`, `+glossaryHistoryLocaleSQL+`,
  c.id is not null and c.archived_at is null, t.id is not null and t.archived_at is null`+glossaryHistoryFromSQL+` where `+where+` order by e.occurred_at desc, e.id desc limit $`+strconv.Itoa(len(args)), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	events := []glossaryHistoryEventRow{}
	for rows.Next() {
		var event glossaryHistoryEventRow
		var firstName, lastName, email *string
		var changedFields, changes, attributes []byte
		var occurredAt time.Time
		var termExists bool
		if err := rows.Scan(&event.ID, &event.ConceptID, &event.TermID, &event.EventType, &event.Category, &event.ActorKind, &event.ActorUserID, &event.ActorCredentialID, &event.Version, &event.Reason, &changedFields, &changes, &attributes, &occurredAt,
			&firstName, &lastName, &email, &event.ActorAvatarURL, &event.PrimaryTerm, &event.Term, &event.Locale, &event.ConceptExists, &termExists); err != nil {
			return nil, err
		}
		event.ActorDisplayName = glossaryHistoryActorDisplayName(event.ActorKind, event.ActorUserID, firstName, lastName, email)
		event.ChangedFields, event.Changes, event.Attributes = jsonArrayOrEmpty(changedFields), jsonArrayOrEmpty(changes), jsonObjectOrEmpty(attributes)
		event.OccurredAt = formatGlossaryTime(occurredAt)
		event.Restorable = event.ConceptExists && glossaryEventRestorable(event, termExists)
		events = append(events, event)
	}
	return events, rows.Err()
}

func (api *glossaryAPI) pageGlossaryHistory(r *http.Request, g glossaryRecord) (any, int, error) {
	limit, _, err := glossaryPage(r, 50, 100)
	if err != nil {
		return nil, 0, err
	}
	where, args, err := glossaryHistoryWhere(r.URL.Query(), g)
	if err != nil {
		return nil, 0, err
	}
	if cursor := trimGlossaryInput(r.URL.Query().Get("cursor")); cursor != "" {
		occurredAt, id, decodeErr := decodeGlossaryPageCursor(cursor)
		if decodeErr != nil {
			return nil, 0, glossaryFailure(400, "invalid_glossary_history_cursor", "Glossary history cursor is invalid")
		}
		args = append(args, occurredAt, id)
		where += ` and (e.occurred_at, e.id) < ($` + strconv.Itoa(len(args)-1) + `::timestamptz, $` + strconv.Itoa(len(args)) + `::uuid)`
	}
	events, err := api.queryGlossaryHistory(r.Context(), where, args, limit+1)
	if err != nil {
		return nil, 0, err
	}
	hasMore := len(events) > limit
	if hasMore {
		events = events[:limit]
	}
	if conceptID := trimGlossaryInput(r.URL.Query().Get("conceptId")); conceptID != "" {
		if err := api.markRestorableGlossaryVersions(r.Context(), g, conceptID, events); err != nil {
			return nil, 0, err
		}
	}
	var nextCursor any
	if hasMore && len(events) > 0 {
		last := events[len(events)-1]
		nextCursor = encodeGlossaryPageCursor(last.OccurredAt, last.ID)
	}
	return map[string]any{
		"events":     events,
		"nextCursor": nextCursor,
		"pagination": map[string]any{"limit": limit, "returned": len(events), "hasMore": hasMore},
	}, 200, nil
}

// listGlossaryHistoryActorsRoute lists the people in the history, for the person filter.
func (api *glossaryAPI) listGlossaryHistoryActorsRoute(r *http.Request, actor glossaryActor) (any, int, error) {
	g, err := api.historyGlossary(r, actor)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `select u.id, `+glossaryUserNameSQL+`, u.avatar_url from users u where u.id in (select actor_user_id from glossary_history_events where glossary_id=$1) order by 2, 1`, g.ID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	actors := []map[string]any{}
	for rows.Next() {
		var id, name string
		var avatar *string
		if err := rows.Scan(&id, &name, &avatar); err != nil {
			return nil, 0, err
		}
		actors = append(actors, map[string]any{"userId": id, "displayName": name, "avatarUrl": avatar})
	}
	return map[string]any{"actors": actors}, 200, rows.Err()
}

// glossaryHistoryExportLimit is the most events one export holds, newest first.
const glossaryHistoryExportLimit = 10_000

func (api *glossaryAPI) exportGlossaryHistoryRoute(r *http.Request, actor glossaryActor) (any, int, error) {
	g, err := api.historyGlossary(r, actor)
	if err != nil {
		return nil, 0, err
	}
	where, args, err := glossaryHistoryWhere(r.URL.Query(), g)
	if err != nil {
		return nil, 0, err
	}
	events, err := api.queryGlossaryHistory(r.Context(), where, args, glossaryHistoryExportLimit)
	if err != nil {
		return nil, 0, err
	}
	var body bytes.Buffer
	writer := csv.NewWriter(&body)
	if err := writer.Write([]string{"time", "person", "type", "action", "concept", "term", "language", "field", "before", "after", "reason"}); err != nil {
		return nil, 0, err
	}
	for _, event := range events {
		var changes []glossaryHistoryChange
		_ = json.Unmarshal(event.Changes, &changes)
		if len(changes) == 0 {
			changes = []glossaryHistoryChange{{}}
		}
		for _, change := range changes {
			record := []string{
				event.OccurredAt, event.ActorDisplayName, event.Category, event.EventType, stringFromPtr(event.PrimaryTerm),
				stringFromPtr(event.Term), stringFromPtr(event.Locale), change.Field,
				glossaryHistoryValueText(change.Before), glossaryHistoryValueText(change.After), stringFromPtr(event.Reason),
			}
			for i := range record {
				record[i] = escapeGlossaryCSVFormula(record[i])
			}
			if err := writer.Write(record); err != nil {
				return nil, 0, err
			}
		}
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		return nil, 0, err
	}
	name := "glossary"
	if g.Name != "" {
		name = glossaryExportSlug(g.Name)
	}
	return interchangeDownload{contentType: "text/csv; charset=utf-8", filename: name + "-activity.csv", body: body.Bytes()}, 200, nil
}

func glossaryHistoryValueText(value any) string {
	switch v := value.(type) {
	case nil:
		return ""
	case string:
		return v
	default:
		raw, err := json.Marshal(v)
		if err != nil {
			return ""
		}
		return string(raw)
	}
}
