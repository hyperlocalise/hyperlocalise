package main

import (
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/glossarymatch"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
)

type editorCatGlossaryTerm struct {
	ID        string `json:"id"`
	Source    string `json:"source"`
	Target    string `json:"target"`
	Approved  bool   `json:"approved"`
	Forbidden bool   `json:"forbidden"`
}

type editorCatTmSegmentRef struct {
	Kind     string `json:"kind"`
	MemoryID string `json:"memoryId,omitempty"`
	EntryID  string `json:"entryId,omitempty"`
}

type editorCatMemoryMatch struct {
	ID           string `json:"id"`
	SourceText   string `json:"sourceText"`
	TargetText   string `json:"targetText"`
	MatchPercent int    `json:"matchPercent"`
	ContextLabel string `json:"contextLabel,omitempty"`
	// NeedsReview marks a match from a pending (not yet approved) memory entry. The editor shows
	// it so a translator can reuse imported memory, but pre-translation never uses it.
	NeedsReview bool                   `json:"needsReview,omitempty"`
	CanEdit     bool                   `json:"canEdit,omitempty"`
	CanDelete   bool                   `json:"canDelete,omitempty"`
	SegmentRef  *editorCatTmSegmentRef `json:"segmentRef,omitempty"`
}

func (api *editorCatAPI) loadConcordance(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourceLocale string `json:"sourceLocale"`
		TargetLocale string `json:"targetLocale"`
		SourceText   string `json:"sourceText"`
		// Key and Context are the string's key and context note: a memory unit translated
		// under the same ones is an in-context (101%) match.
		Key     string `json:"key"`
		Context string `json:"context"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	sourceLocale := trimEditorCat(body.SourceLocale)
	targetLocale := trimEditorCat(body.TargetLocale)
	sourceText := body.SourceText
	if sourceLocale == "" || targetLocale == "" || trimEditorCat(sourceText) == "" || len(sourceText) > 100_000 ||
		len(body.Key) > 2048 || len(body.Context) > 10_000 {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	glossaryTerms, err := api.searchConcordanceGlossary(r, actor, project, sourceLocale, targetLocale, sourceText)
	if err != nil {
		return nil, 0, err
	}
	memoryMatches, err := api.searchConcordanceMemory(r, actor, project, sourceLocale, targetLocale, sourceText,
		memoryinterchange.ContextKey(body.Key, body.Context), true)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"concordance": map[string]any{
		"glossaryTerms":            glossaryTerms,
		"translationMemoryMatches": memoryMatches,
	}}, 200, nil
}

const (
	// editorCatGlossaryCandidateLimit is how many terms the substring prefilter hands to the
	// token-boundary match; editorCatConcordanceGlossaryLimit is how many the concordance returns.
	editorCatGlossaryCandidateLimit   = 200
	editorCatConcordanceGlossaryLimit = 20
)

// searchConcordanceGlossary returns the project's approved glossary terms found in the source
// text. The query narrows candidates by substring; glossarymatch then keeps only terms on token
// boundaries ("art" is not in "start"), with the term's case sensitivity.
func (api *editorCatAPI) searchConcordanceGlossary(r *http.Request, actor editorCatActor, project editorCatProject, sourceLocale, targetLocale, sourceText string) ([]editorCatGlossaryTerm, error) {
	rows, err := api.Pool.Query(r.Context(), `
        select st.id::text, st.term, coalesce(tt.term, ''), coalesce(tt.forbidden, false), st.case_sensitive, not st.include_word_forms, pg.priority
        from project_glossaries pg
        join glossaries g on g.id = pg.glossary_id
        join glossary_terms st on st.glossary_id = g.id and st.locale=$3 and st.archived_at is null
            and st.review_status='approved' and ($7::boolean or `+glossaryTermReadPredicate("g", "st", 1, 8, 9)+`)
        left join glossary_terms tt on tt.glossary_id = g.id and tt.concept_id = st.concept_id
            and tt.locale=$4 and tt.archived_at is null and tt.review_status='approved'
        where pg.project_id=$2 and g.organization_id=$1 and g.status='active' and g.source='native'
          and st.term <> ''
          and $5 ilike '%' || replace(replace(replace(st.term, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%' escape '\'
        order by pg.priority, st.term
        limit $6`, actor.OrganizationID, project.ID, sourceLocale, targetLocale, sourceText, editorCatGlossaryCandidateLimit,
		grantReadsSource(actor, project, sourceLocale), actor.UserID, false)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	terms := make([]editorCatGlossaryTerm, 0)
	translatedAt := map[string]int{}
	for rows.Next() {
		var term editorCatGlossaryTerm
		var caseSensitive, exactFormOnly bool
		var priority int
		if err := rows.Scan(&term.ID, &term.Source, &term.Target, &term.Forbidden, &caseSensitive, &exactFormOnly, &priority); err != nil {
			return nil, err
		}
		if len(terms) >= editorCatConcordanceGlossaryLimit || !glossarymatch.ContainsSourceTerm(sourceText, term.Source, caseSensitive, exactFormOnly) {
			continue
		}
		// A term with a translation in a higher-priority glossary hides the same term below it.
		key := strings.ToLower(term.Source)
		if rank, ok := translatedAt[key]; ok && rank < priority {
			continue
		}
		if term.Target != "" {
			if _, ok := translatedAt[key]; !ok {
				translatedAt[key] = priority
			}
		}
		term.Approved = !term.Forbidden && term.Target != ""
		terms = append(terms, term)
	}
	return terms, rows.Err()
}

const (
	// editorCatMemoryCandidateLimit is how many memory entries a string's lookup scores.
	editorCatMemoryCandidateLimit = 200
	// editorCatConcordanceMemoryLimit is how many scored matches the concordance returns.
	editorCatConcordanceMemoryLimit = 20
)

// editorCatMemoryCandidateSQL is the filter for the memory entries worth scoring against a
// string: the units with its normalized source (normalized), and the entries of a length that
// can reach the lowest band (queryLength, in characters) sharing a word with it (sourceText).
// Entries are then scored with memoryinterchange.MatchScore, never by a stored score.
func editorCatMemoryCandidateSQL(normalized, sourceText, queryLength string) string {
	return `(e.normalized_source_text = ` + normalized + `
            or ` + editorCatMemoryFuzzyCandidateSQL(sourceText, queryLength) + `)`
}

// editorCatMemoryFuzzyCandidateSQL is the part of editorCatMemoryCandidateSQL for entries whose
// source is not the string's: those of a length that can reach the lowest band sharing a word.
func editorCatMemoryFuzzyCandidateSQL(sourceText, queryLength string) string {
	return `(char_length(e.source_text) between ceil(` + queryLength + `::int * 0.5) and floor(` + queryLength + `::int / 0.5)
                and e.search_vector @@ ` + editorCatMemoryAnyWordQuerySQL(sourceText) + `)`
}

// editorCatMemoryWordRankSQL ranks an entry by how many of sourceText's words it shares.
func editorCatMemoryWordRankSQL(sourceText string) string {
	return `ts_rank(e.search_vector, ` + editorCatMemoryAnyWordQuerySQL(sourceText) + `)`
}

// editorCatMemoryAnyWordQuerySQL is the full-text query matching any word of sourceText.
func editorCatMemoryAnyWordQuerySQL(sourceText string) string {
	return `to_tsquery('simple', array_to_string(array(
                    select quote_literal(lexeme)
                    from unnest(tsvector_to_array(to_tsvector('simple', ` + sourceText + `::text))) as lexeme
                ), ' | '))`
}

// editorCatMemoryCandidateOrderSQL orders the candidates editorCatMemoryCandidateSQL selects
// before they are cut to a limit: the units with the string's normalized source first, then the
// entries sharing the most of its words (ts_rank). Ranking before the limit keeps a close but
// older match from being crowded out by the many recent entries that share only a common word
// such as "the". Recency only breaks ties.
func editorCatMemoryCandidateOrderSQL(normalized, sourceText string) string {
	return `(e.normalized_source_text = ` + normalized + `) desc,
            ` + editorCatMemoryWordRankSQL(sourceText) + ` desc`
}

// editorCatMatchableReviewStatusSQL selects the memory entries the editor offers as matches:
// approved ones, and pending ones flagged as needing review. Rejected entries are never offered.
const editorCatMatchableReviewStatusSQL = `e.review_status in ('approved', 'pending')`

// searchConcordanceMemory returns the project's approved and pending memory entries closest to the source
// text, best first. Each is scored against the string the way pre-translation and Reports score
// it (memoryinterchange.MatchScore): 100 only for the identical source, 101 when that unit was
// also translated in the string's context (contextKey), and entries under the lowest band are
// left out.
//
// includePending also offers entries pending review, flagged NeedsReview: the editor's match list
// sets it so a translator can reuse imported memory, while the AI recommendation keeps to approved
// entries.
func (api *editorCatAPI) searchConcordanceMemory(r *http.Request, actor editorCatActor, project editorCatProject, sourceLocale, targetLocale, sourceText, contextKey string, includePending bool) ([]editorCatMemoryMatch, error) {
	reviewStatusSQL := `e.review_status = 'approved'`
	if includePending {
		reviewStatusSQL = editorCatMatchableReviewStatusSQL
	}
	rows, err := api.Pool.Query(r.Context(), `
        select e.id::text, e.memory_id::text, e.source_text, e.target_text, e.context_key, m.name,
               e.review_status <> 'approved'
        from project_memories pm
        join memories m on m.id = pm.memory_id
        join memory_entries e on e.memory_id = m.id
        where pm.project_id=$2 and m.organization_id=$1 and m.source='native'
          and e.source_locale=$3 and e.target_locale=$4
          and `+reviewStatusSQL+`
          and `+editorCatMemoryCandidateSQL("$5", "$6", "$7")+`
        order by `+editorCatMemoryCandidateOrderSQL("$5", "$6")+`, (e.review_status = 'approved') desc, e.updated_at desc, e.id
        limit $8`, actor.OrganizationID, project.ID, sourceLocale, targetLocale,
		normalizeMemorySourceText(sourceText), sourceText, utf8.RuneCountInString(sourceText), editorCatMemoryCandidateLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	matches := make([]editorCatMemoryMatch, 0)
	for rows.Next() {
		var match editorCatMemoryMatch
		var memoryID, entryContextKey string
		if err := rows.Scan(&match.ID, &memoryID, &match.SourceText, &match.TargetText, &entryContextKey, &match.ContextLabel, &match.NeedsReview); err != nil {
			return nil, err
		}
		match.MatchPercent = memoryinterchange.MatchScoreInContext(sourceText, match.SourceText, contextKey, entryContextKey)
		if match.MatchPercent < memoryinterchange.LowestBandScore {
			continue
		}
		match.CanEdit = actor.CanWriteMemories()
		match.CanDelete = match.CanEdit
		match.SegmentRef = &editorCatTmSegmentRef{Kind: "native", MemoryID: memoryID, EntryID: match.ID}
		matches = append(matches, match)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	// Equal scores put approved entries before pending ones; past that, stable keeps the query's
	// order: the entry sharing the most words, then the most recently updated.
	slices.SortStableFunc(matches, func(left, right editorCatMemoryMatch) int {
		if left.MatchPercent != right.MatchPercent {
			return right.MatchPercent - left.MatchPercent
		}
		if left.NeedsReview != right.NeedsReview {
			if left.NeedsReview {
				return 1
			}
			return -1
		}
		return 0
	})
	if len(matches) > editorCatConcordanceMemoryLimit {
		matches = matches[:editorCatConcordanceMemoryLimit]
	}
	return matches, nil
}

// filterEditorCatActivityEventTypes narrows the editor's event types to the requested ones, which
// may be repeated or comma-separated. Unknown types are rejected.
func filterEditorCatActivityEventTypes(allowed []string, requested []string) ([]string, error) {
	if len(requested) == 0 {
		return allowed, nil
	}
	allowedSet := make(map[string]bool, len(allowed))
	for _, eventType := range allowed {
		allowedSet[eventType] = true
	}
	selected := make([]string, 0, len(allowed))
	seen := map[string]bool{}
	for _, raw := range requested {
		for _, part := range strings.Split(raw, ",") {
			eventType := trimEditorCat(part)
			if eventType == "" {
				continue
			}
			if !allowedSet[eventType] {
				return nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
			}
			if !seen[eventType] {
				seen[eventType] = true
				selected = append(selected, eventType)
			}
		}
	}
	if len(selected) == 0 {
		return allowed, nil
	}
	slices.Sort(selected)
	return selected, nil
}

func (api *editorCatAPI) listActivityLogs(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	query := r.URL.Query()
	sourcePath, err := requireEditorCatQuery(query, "sourcePath", 2048)
	if err != nil {
		return nil, 0, err
	}
	limit, err := parseEditorCatIntQuery(query, "limit", 50, 1, 100)
	if err != nil {
		return nil, 0, err
	}
	eventTypes := []string{
		"file_uploaded",
		"file_translations_imported",
		"string_segment_translation_updated",
		"string_segment_approved",
		"string_segment_status_changed",
		"string_segment_hidden",
		"string_segment_unhidden",
		"string_segment_locked",
		"string_segment_unlocked",
		"string_segment_commented",
		"string_segment_qa_finding_ignored",
		"string_segment_qa_finding_reopened",
		"string_segment_qa_error_marked",
		"string_segment_qa_error_removed",
		"string_segment_qa_finding_reclassified",
	}
	eventTypes, err = filterEditorCatActivityEventTypes(eventTypes, query["eventTypes"])
	if err != nil {
		return nil, 0, err
	}
	actorKind := trimEditorCat(query.Get("actorKind"))
	switch actorKind {
	case "", "user", "agent", "api_key", "system":
	default:
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	actorUserID := trimEditorCat(query.Get("actorUserId"))
	if actorUserID != "" {
		if actorUserID, err = parseEditorCatUUID(actorUserID); err != nil {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
		}
	}
	rawSince := trimEditorCat(query.Get("since"))
	var since time.Time
	if rawSince != "" {
		if since, err = time.Parse(time.RFC3339, rawSince); err != nil {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
		}
	}
	segmentID := query.Get("segmentId")
	targetLocale := query.Get("targetLocale")
	groupID := query.Get("groupId")
	sourcePaths := query.Get("sourcePaths")
	fingerprint := "cat:" + project.ID + ":" + sourcePath
	if segmentID != "" || targetLocale != "" || groupID != "" || sourcePaths != "" {
		fingerprint += ":" + segmentID + ":" + targetLocale + ":" + groupID + ":" + sourcePaths
	}
	if actorKind != "" || actorUserID != "" || len(query["eventTypes"]) > 0 || rawSince != "" {
		fingerprint += ":" + actorKind + ":" + actorUserID + ":" + strings.Join(eventTypes, ",") + ":" + rawSince
	}
	args := []any{actor.OrganizationID, eventTypes, project.ID}
	conditions := []string{
		"e.organization_id = $1",
		"e.event_type = any($2::text[])",
		"(e.payload->>'projectId' = $3 or e.target_id = $3)",
	}
	argN := 4
	if actorKind != "" {
		conditions = append(conditions, "e.actor_kind = $"+strconv.Itoa(argN))
		args = append(args, actorKind)
		argN++
	}
	if actorUserID != "" {
		conditions = append(conditions, "e.actor_user_id = $"+strconv.Itoa(argN)+"::uuid")
		args = append(args, actorUserID)
		argN++
	}
	if rawSince != "" {
		conditions = append(conditions, "e.created_at >= $"+strconv.Itoa(argN))
		args = append(args, since)
		argN++
	}
	if !isEditorCatAllFiles(sourcePath) {
		conditions = append(conditions, "e.payload->>'sourcePath' = $"+strconv.Itoa(argN))
		args = append(args, sourcePath)
		argN++
	}
	if segmentID != "" {
		placeholder := "$" + strconv.Itoa(argN)
		// Each arm matches one partial index: the segment btree, or the GIN index on the
		// segmentIds of bulk events. Keep target_kind and the ? 'segmentIds' guard, or the
		// planner cannot use them and scans the organization's whole stream.
		conditions = append(conditions, `e.target_kind = 'string_segment' and (e.payload->>'segmentId' = `+placeholder+`
			or (e.payload ? 'segmentIds' and e.payload->'segmentIds' ? `+placeholder+`::text))`)
		args = append(args, segmentID)
		argN++
	}
	if targetLocale != "" {
		conditions = append(conditions, "(e.payload->>'targetLocale' = $"+strconv.Itoa(argN)+" or e.payload->>'targetLocale' is null)")
		args = append(args, targetLocale)
		argN++
	}
	if sourcePaths != "" {
		conditions = append(conditions, "e.payload->>'sourcePath' = any($"+strconv.Itoa(argN)+"::text[])")
		args = append(args, strings.Split(sourcePaths, ","))
		argN++
	}
	if groupID != "" {
		groupArg := strconv.Itoa(argN)
		conditions = append(conditions, `(
            e.payload->>'groupId' = $`+groupArg+`
            OR (
                coalesce(nullif(e.payload->>'groupId', ''), '') = ''
                AND exists (
                    select 1
                    from project_translation_keys k
                    join repository_source_files f on f.id = k.repository_source_file_id
                        and f.organization_id = k.organization_id
                        and f.project_id = k.project_id
                    where k.organization_id = e.organization_id
                        and k.project_id = $3
                        -- Cast the event's id, not the key's, so the lookup uses the key index;
                        -- the case keeps a non-uuid id from failing the cast.
                        and k.id = case when coalesce(nullif(e.payload->>'segmentId', ''), e.target_id) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                            then coalesce(nullif(e.payload->>'segmentId', ''), e.target_id)::uuid end
                        and encode(sha256(convert_to(`+editorCatGroupIdentitySQL("k")+`, 'UTF8')), 'hex') = $`+groupArg+`
                )
            )
        )`)
		args = append(args, groupID)
		argN++
	}
	if cursor := trimEditorCat(query.Get("cursor")); cursor != "" {
		decoded, err := decodeActivityLogCursor(cursor, fingerprint)
		if err != nil {
			return nil, 0, editorCatFailure(400, "invalid_activity_log_cursor", "Activity log cursor is invalid")
		}
		conditions = append(conditions,
			"(e.created_at < $"+strconv.Itoa(argN)+" or (e.created_at = $"+strconv.Itoa(argN)+" and e.id < $"+strconv.Itoa(argN+1)+"::uuid))")
		args = append(args, decoded.createdAt, decoded.id)
		argN += 2
	}
	args = append(args, limit+1)
	rows, err := api.Pool.Query(r.Context(), `
        select e.actor_credential_id, e.actor_kind, e.actor_user_id, e.created_at, e.event_type, e.id,
               e.payload, e.target_id, e.target_kind, u.first_name, u.last_name, u.email
        from organization_activity_events e
        left join users u on u.id = e.actor_user_id
        where `+strings.Join(conditions, " and ")+`
        order by e.created_at desc, e.id desc
        limit $`+strconv.Itoa(argN), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	type eventRow struct {
		actorCredentialID *string
		actorKind         string
		actorUserID       *string
		createdAt         time.Time
		eventType         string
		id                string
		payload           map[string]any
		targetID          string
		targetKind        string
		userFirstName     *string
		userLastName      *string
		userEmail         *string
	}
	events := make([]eventRow, 0)
	for rows.Next() {
		var row eventRow
		var payloadRaw []byte
		if err := rows.Scan(
			&row.actorCredentialID, &row.actorKind, &row.actorUserID, &row.createdAt, &row.eventType, &row.id,
			&payloadRaw, &row.targetID, &row.targetKind, &row.userFirstName, &row.userLastName, &row.userEmail,
		); err != nil {
			return nil, 0, err
		}
		row.payload = map[string]any{}
		if len(payloadRaw) > 0 && string(payloadRaw) != "null" {
			_ = json.Unmarshal(payloadRaw, &row.payload)
		}
		events = append(events, row)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	hasNext := len(events) > limit
	page := events
	if hasNext {
		page = events[:limit]
	}
	targetInputs := make([]activityLogTargetInput, 0, len(page))
	credentialIDPtrs := make([]*string, 0, len(page))
	for _, row := range page {
		targetInputs = append(targetInputs, activityLogTargetInput{
			targetID:   row.targetID,
			targetKind: row.targetKind,
			payload:    row.payload,
		})
		credentialIDPtrs = append(credentialIDPtrs, row.actorCredentialID)
	}
	targets, err := loadActivityLogTargetViews(r.Context(), api.Pool, actor.OrganizationID, actor.OrganizationSlug, targetInputs)
	if err != nil {
		return nil, 0, err
	}
	credentials, err := loadActivityLogCredentialViews(r.Context(), api.Pool, actor.OrganizationID, uniqueActivityLogCredentialIDs(credentialIDPtrs))
	if err != nil {
		return nil, 0, err
	}

	items := make([]activityLogListItem, 0, len(page))
	for _, row := range page {
		key := activityLogTargetKey(row.targetKind, row.targetID)
		target, ok := targets[key]
		if !ok {
			target = activityLogTargetView{ID: row.targetID, Kind: row.targetKind}
		}
		var credential *activityLogCredentialView
		if row.actorCredentialID != nil {
			if view, found := credentials[*row.actorCredentialID]; found {
				credential = &view
			}
		}
		items = append(items, activityLogListItem{
			Actor:     activityLogActorViewFromRow(row.actorKind, row.actorUserID, row.actorCredentialID, row.userFirstName, row.userLastName, row.userEmail, credential),
			CreatedAt: formatActivityLogTime(row.createdAt),
			EventType: row.eventType,
			ID:        row.id,
			Payload:   row.payload,
			Target:    target,
		})
	}
	var nextCursor *string
	if hasNext && len(page) > 0 {
		last := page[len(page)-1]
		encoded := encodeActivityLogCursor(activityLogCursor{createdAt: last.createdAt, id: last.id}, fingerprint)
		nextCursor = &encoded
	}
	return map[string]any{"activityLogs": items, "nextCursor": nextCursor}, 200, nil
}
