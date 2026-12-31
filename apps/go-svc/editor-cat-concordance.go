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
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryadapt"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
)

type editorCatGlossaryTerm struct {
	ID        string `json:"id"`
	Source    string `json:"source"`
	Target    string `json:"target"`
	Approved  bool   `json:"approved"`
	Forbidden bool   `json:"forbidden"`
	// What the glossary says about the term: the concept's definition and note, and the notes on
	// the source and the target term themselves. Each is left out when it is empty.
	Definition string `json:"definition,omitempty"`
	Note       string `json:"note,omitempty"`
	SourceNote string `json:"sourceNote,omitempty"`
	TargetNote string `json:"targetNote,omitempty"`
	// PictureFileID is the stored picture of the term's concept, served by GET .../files/{fileId}.
	PictureFileID string `json:"pictureFileId,omitempty"`
	// The glossary the term comes from. GlossaryIcon is left out when the glossary keeps its
	// automatic icon, which apps pick from GlossaryID.
	GlossaryID   string       `json:"glossaryId"`
	GlossaryName string       `json:"glossaryName"`
	GlossaryIcon *projectIcon `json:"glossaryIcon,omitempty"`
	// The term's concept, and its translation when it has one. ID is the source term's.
	ConceptID    string `json:"conceptId,omitempty"`
	TargetTermID string `json:"targetTermId,omitempty"`
	// CanEdit says that the person may change or delete the terms, as on the glossary's own page.
	CanEdit bool `json:"canEdit,omitempty"`
}

type editorCatTmSegmentRef struct {
	Kind     string `json:"kind"`
	MemoryID string `json:"memoryId,omitempty"`
	EntryID  string `json:"entryId,omitempty"`
}

type editorCatMemoryMatch struct {
	ID         string `json:"id"`
	SourceText string `json:"sourceText"`
	TargetText string `json:"targetText"`
	// OriginalTargetText is the entry's translation as the memory has it, when TargetText has the
	// string's own numbers, tags or placeholders swapped in.
	OriginalTargetText string `json:"originalTargetText,omitempty"`
	MatchPercent       int    `json:"matchPercent"`
	// MatchPenalty is how much was taken off MatchPercent: the project's match penalty for the
	// memory, and for an entry that needs review the memory's penalty for drafts.
	MatchPenalty int    `json:"matchPenalty,omitempty"`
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
	// Counted for the memory's usage. The write is grouped and comes later.
	suggested := make([]string, len(memoryMatches))
	for i, match := range memoryMatches {
		suggested[i] = match.ID
	}
	memorySuggestions.Add(r.Context(), api.Pool, memorySuggestionViewer{
		UserID: actor.UserID, ProjectID: project.ID, TargetLocale: targetLocale,
		Key: body.Key, Context: body.Context, SourceText: sourceText,
	}.id(), suggested)
	for i, match := range memoryMatches {
		if adapted, ok := memoryadapt.Adapt(sourceText, match.SourceText, match.TargetText); ok {
			memoryMatches[i].TargetText, memoryMatches[i].OriginalTargetText = adapted, match.TargetText
		}
	}
	// Parts of the string help only when no match covers all of it.
	fragments := []editorCatMemoryFragment{}
	if !slices.ContainsFunc(memoryMatches, func(match editorCatMemoryMatch) bool {
		return match.MatchPercent >= editorCatExactMatchPercent
	}) {
		fragments, err = findEditorCatMemoryFragments(r.Context(), api.Pool, actor.OrganizationID, project.ID, sourceLocale, targetLocale, sourceText)
		if err != nil {
			return nil, 0, err
		}
	}
	return map[string]any{"concordance": map[string]any{
		"glossaryTerms":              glossaryTerms,
		"translationMemoryMatches":   memoryMatches,
		"translationMemoryFragments": fragments,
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
        select st.id::text, st.term, coalesce(tt.term, ''), coalesce(tt.forbidden, false), st.case_sensitive, not st.include_word_forms, pg.priority,
               coalesce(c.definition, ''), coalesce(c.note, ''), st.note, coalesce(tt.note, ''), coalesce(c.figure, ''),
               g.id::text, g.name, g.icon, coalesce(st.concept_id::text, ''), coalesce(tt.id::text, ''),
               st.concept_id is not null and ($10::boolean or ($11::boolean and g.control_level='team' and exists (
                   select 1 from team_memberships m where m.team_id=g.team_id and m.user_id=$8)))
        from project_glossaries pg
        join glossaries g on g.id = pg.glossary_id
        join glossary_terms st on st.glossary_id = g.id and st.locale=$3 and st.archived_at is null
            and st.review_status='approved' and ($7::boolean or `+glossaryTermReadPredicate("g", "st", 1, 8, 9)+`)
        left join glossary_terms tt on tt.glossary_id = g.id and tt.concept_id = st.concept_id
            and tt.locale=$4 and tt.archived_at is null and tt.review_status='approved'
        left join glossary_concepts c on c.id = st.concept_id
        where pg.project_id=$2 and g.organization_id=$1 and g.status='active' and g.source='native'
          and st.term <> ''
          and $5 ilike '%' || replace(replace(replace(st.term, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%' escape '\'
        order by pg.priority, st.term
        limit $6`, actor.OrganizationID, project.ID, sourceLocale, targetLocale, sourceText, editorCatGlossaryCandidateLimit,
		grantReadsSource(actor, project, sourceLocale), actor.UserID, false,
		// Keep in step with canContributeGlossary.
		!actor.IsVendor() && actor.CanManageGlossaries(), !actor.IsVendor() && actor.Role == "translator")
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
		var icon []byte
		var figure string
		if err := rows.Scan(&term.ID, &term.Source, &term.Target, &term.Forbidden, &caseSensitive, &exactFormOnly, &priority,
			&term.Definition, &term.Note, &term.SourceNote, &term.TargetNote, &figure,
			&term.GlossaryID, &term.GlossaryName, &icon, &term.ConceptID, &term.TargetTermID, &term.CanEdit); err != nil {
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
		for _, text := range []*string{&term.Definition, &term.Note, &term.SourceNote, &term.TargetNote} {
			*text = strings.TrimSpace(*text)
		}
		term.PictureFileID = uploadedPictureID(figure)
		term.GlossaryIcon = storedProjectIcon(icon)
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

// editorCatMatchableReviewStatusSQL selects the memory entries the editor offers as matches:
// approved ones, and pending ones flagged as needing review. Rejected entries are never offered.
const editorCatMatchableReviewStatusSQL = `e.review_status in ('approved', 'pending')`

// searchConcordanceMemory returns the project's approved and pending memory entries closest to the source
// text, best first. Each is scored against the string the way pre-translation and Reports score
// it (memoryinterchange.MatchScore): 100 only for the identical source, 101 when that unit was
// also translated in the string's context (contextKey), less the memory's match penalty in this
// project. Entries under the lowest band are left out.
//
// forEditor also offers entries pending review, flagged NeedsReview, less the memory's penalty for
// drafts, and leaves out matches under the memory's minimum score. The editor's match list sets it
// so a translator can reuse imported memory; the AI recommendation keeps to approved entries. The
// web editor also borrows from a memory's fallback languages (TranslationMemoryConcordancePipeline).
func (api *editorCatAPI) searchConcordanceMemory(r *http.Request, actor editorCatActor, project editorCatProject, sourceLocale, targetLocale, sourceText, contextKey string, forEditor bool) ([]editorCatMemoryMatch, error) {
	reviewStatusSQL := `e.review_status = 'approved'`
	if forEditor {
		reviewStatusSQL = editorCatMatchableReviewStatusSQL
	}
	memories, err := loadEditorCatMemories(r.Context(), api.Pool, actor.OrganizationID, project.ID)
	if err != nil || len(memories.ids) == 0 {
		return []editorCatMemoryMatch{}, err
	}
	queries, err := memorymatch.LoadWordQueries(r.Context(), api.Pool, memories.ids, []string{sourceText})
	if err != nil {
		return nil, err
	}
	// The units with the string's normalized source come first, then the entries sharing the most
	// of its words. Recency only breaks ties.
	rows, err := api.Pool.Query(r.Context(), `
        select id, memory_id, source_text, target_text, context_key, name, needs_review
        from (`+memorymatch.CloseFirstSQL("$5::text::tsquery", "$6::text::tsquery", func(query string) string {
		return `
            select e.id::text, e.memory_id::text, e.source_text, e.target_text, e.context_key, m.name,
                   e.review_status <> 'approved' as needs_review
            from memory_entries e
            join memories m on m.id = e.memory_id
            where e.memory_id = any($1::uuid[])
              and e.source_locale=$2 and e.target_locale=$3
              and ` + reviewStatusSQL + `
              and (e.normalized_source_text = $4 or ` + memorymatch.WordCandidateSQL(query, "$8::int") + `)
            order by (e.normalized_source_text = $4) desc, ts_rank(e.search_vector, $7::text::tsquery) desc,
                (e.review_status = 'approved') desc, e.updated_at desc, e.id
            limit $9`
	})+`) candidates
        order by place`, memories.ids, sourceLocale, targetLocale, normalizeMemorySourceText(sourceText),
		queries.Close[0], queries.Search[0], queries.Rank[0], utf8.RuneCountInString(sourceText), editorCatMemoryCandidateLimit)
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
		settings := memories.settings(memoryID)
		match.MatchPenalty = settings.penalty
		if match.NeedsReview {
			match.MatchPenalty += settings.draftPenalty
		}
		match.MatchPercent = memoryinterchange.PenalizedMatchScore(
			memoryinterchange.MatchScoreInContext(sourceText, match.SourceText, contextKey, entryContextKey), match.MatchPenalty)
		minScore := memoryinterchange.LowestBandScore
		if forEditor {
			minScore = settings.minScore
		}
		if match.MatchPercent < minScore {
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
	// Equal scores put approved entries before pending ones, then the memory that comes first in the
	// project's order, as pre-translation picks. Past that, stable keeps the query's order: the entry
	// sharing the most words, then the most recently updated.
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
		return slices.Index(memories.ids, left.SegmentRef.MemoryID) - slices.Index(memories.ids, right.SegmentRef.MemoryID)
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
		for part := range strings.SplitSeq(raw, ",") {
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
		"string_segment_source_approved",
		"string_segment_source_review_requested",
		"string_segment_locked",
		"string_segment_unlocked",
		"string_segment_commented",
		"string_segment_comments_deleted",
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
	withDetails := query.Get("include") == "details"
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
	window := api.history.window(r.Context(), actor.OrganizationID)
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
	olderHidden := false
	for rows.Next() {
		var row eventRow
		var payloadRaw []byte
		if err := rows.Scan(
			&row.actorCredentialID, &row.actorKind, &row.actorUserID, &row.createdAt, &row.eventType, &row.id,
			&payloadRaw, &row.targetID, &row.targetKind, &row.userFirstName, &row.userLastName, &row.userEmail,
		); err != nil {
			return nil, 0, err
		}
		// Newest first, so everything from here on is older than the plan shows.
		if olderHidden = window.hides(row.createdAt); olderHidden {
			break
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
	rows.Close()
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

	items := make([]editorCatActivityItem, 0, len(page))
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
		items = append(items, editorCatActivityItem{activityLogListItem: activityLogListItem{
			Actor:     activityLogActorViewFromRow(row.actorKind, row.actorUserID, row.actorCredentialID, row.userFirstName, row.userLastName, row.userEmail, credential),
			CreatedAt: formatActivityLogTime(row.createdAt),
			EventType: row.eventType,
			ID:        row.id,
			Payload:   row.payload,
			Target:    target,
		}})
	}
	if withDetails {
		if err := api.addEditorCatActivityDetails(r.Context(), actor.OrganizationID, project.ID, items); err != nil {
			return nil, 0, err
		}
	}
	var nextCursor *string
	if hasNext && len(page) > 0 {
		last := page[len(page)-1]
		encoded := encodeActivityLogCursor(activityLogCursor{createdAt: last.createdAt, id: last.id}, fingerprint)
		nextCursor = &encoded
	}
	return map[string]any{
		"activityLogs": items, "nextCursor": nextCursor, "historyDays": window.days, "olderHidden": olderHidden,
	}, 200, nil
}
