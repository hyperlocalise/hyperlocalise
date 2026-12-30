package main

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/memoryentries"
	"github.com/jackc/pgx/v5"
)

const (
	memoryDifferingPageSize    = 20
	memoryDifferingPageSizeMax = 50
	memoryArchiveBatchSize     = 2000
)

// suggestedMemoryEntrySQL selects the entries (alias e) of a memory ($1) that the editor suggests, in the
// languages the reader may see ($2, or null for all).
const suggestedMemoryEntrySQL = `e.memory_id=$1 and e.review_status in ('approved', 'pending') and e.target_text <> ''
	and ($2::text[] is null or e.target_locale=any($2))`

// memoryDifferingTextsSQL lists the texts of a memory that have more than one suggested translation in
// a language. Entries with the same translation under different keys are no difference: they give
// each string its exact match. where narrows the entries down.
//
// It reads each entry once and joins nothing: right after an import PostgreSQL has the statistics of
// the smaller table, and a join can then read the whole memory for each text.
func memoryDifferingTextsSQL(where string) string {
	return `select source_locale, target_locale, normalized_source_text, min(id) as id,
		md5(string_agg(target_text, e'\x1f' order by target_text)) as translations_hash,
		count(*) filter (where approved) as approved_translations,
		-- What differs from the approved translation, when there is one.
		string_agg(draft_ids, ',') filter (where not approved) as draft_ids
	from (
		select e.source_locale, e.target_locale, e.normalized_source_text, e.target_text collate "C" as target_text,
			min(e.id::text) as id, bool_or(e.review_status='approved') as approved,
			string_agg(e.id::text, ',') filter (where e.review_status='pending') as draft_ids
		from memory_entries e
		where ` + suggestedMemoryEntrySQL + where + `
		group by e.source_locale, e.target_locale, e.normalized_source_text, e.target_text collate "C"
	) translation
	group by source_locale, target_locale, normalized_source_text
	having count(*) > 1`
}

// memoryArchiveRequestSize is how many entries one request archives or brings back, well inside its
// time limit. A test makes it smaller.
var memoryArchiveRequestSize = 20000

// memoryNotKeptSQL leaves out the texts (alias g) whose present translations somebody decided to keep.
const memoryNotKeptSQL = `not exists (
	select 1 from memory_kept_translations k
	where k.memory_id=$1 and k.source_locale=g.source_locale and k.target_locale=g.target_locale
		and k.source_hash=md5(g.normalized_source_text) and k.translations_hash=g.translations_hash)`

// memoryDifferingSummary counts what a clean up of a memory would ask about.
type memoryDifferingSummary struct {
	// Texts have more than one translation.
	Texts int `json:"texts"`
	// DraftTexts are the ones with one approved translation, where only drafts differ from it.
	DraftTexts int `json:"draftTexts"`
	// Drafts are the entries that differ from it.
	Drafts int `json:"drafts"`
	// Languages has every target language with such a text, also when the texts are of one.
	Languages []memoryDifferingLanguage `json:"languages"`
}

type memoryDifferingLanguage struct {
	TargetLocale string `json:"targetLocale"`
	Texts        int    `json:"texts"`
}

// memoryDifferingText is a text with its different translations.
type memoryDifferingText struct {
	// ID is an entry with the text. It names the text in the other requests.
	ID           string `json:"id"`
	SourceLocale string `json:"sourceLocale"`
	TargetLocale string `json:"targetLocale"`
	SourceText   string `json:"sourceText"`
	// Revision changes with any entry of the text, so that nobody decides on what they did not see.
	Revision     string                       `json:"revision"`
	Translations []memoryDifferingTranslation `json:"translations"`
}

// memoryDifferingTranslation is one translation of a text, and the entry that stands for the ones that
// have it: an approved one if there is one, then the one suggested most.
type memoryDifferingTranslation struct {
	Entry memoryEntryRecord `json:"entry"`
	// EntryCount and SuggestedCount are of every entry with the translation.
	EntryCount     int     `json:"entryCount"`
	SuggestedCount int64   `json:"suggestedCount"`
	CreatedByName  *string `json:"createdByName"`
}

type memoryDecisionPayload struct {
	ID       string `json:"id"`
	Revision string `json:"revision"`
	// KeepEntryID is an entry with the translation to keep. Without it, all are kept.
	KeepEntryID *string `json:"keepEntryId"`
}

type memoryUndoPayload struct {
	// ID names the text the decision was about. It is empty for an undo of archived drafts.
	ID string `json:"id"`
	// ArchivedAt names a clean up of this person: its entries share the time. It is empty when all
	// translations of the text were kept.
	ArchivedAt string `json:"archivedAt"`
}

type memoryArchiveDraftsPayload struct {
	TargetLocale string `json:"targetLocale"`
	// ArchivedAt goes on with a clean up that had more drafts than one request archives.
	ArchivedAt string `json:"archivedAt"`
}

type memoryArchiveResult struct {
	Archived int `json:"archived"`
	// ArchivedAt is what an undo sends back. It is null when nothing was archived.
	ArchivedAt *string `json:"archivedAt"`
	// HasMore says to send the request again with ArchivedAt, for the other drafts.
	HasMore bool `json:"hasMore,omitempty"`
}

func invalidMemoryDecision() error {
	return memoryFailure(http.StatusConflict, "stale_memory_entry", "The translations of this text changed after they were loaded")
}

// inLocale narrows the memory down to one target language, if the reader may see it.
func (m memoryRecord) inLocale(targetLocale string) memoryRecord {
	if targetLocale == "" {
		return m
	}
	if m.readLocales == nil || slices.Contains(m.readLocales, targetLocale) {
		m.readLocales = []string{targetLocale}
	} else {
		m.readLocales = []string{}
	}
	return m
}

// memoryDifferingTextsHandler serves GET …/entries/differing-translations: the texts with more than
// one translation, in order of language and text. The first page has the counts too.
func (api *memoryAPI) memoryDifferingTextsHandler(r *http.Request, _ memoryActor, m memoryRecord) (any, int, error) {
	ctx := r.Context()
	targetLocale := r.URL.Query().Get("targetLocale")
	whole := m
	m = m.inLocale(targetLocale)
	limit := memoryDifferingPageSize
	if raw := r.URL.Query().Get("limit"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > memoryDifferingPageSizeMax {
			return nil, 0, invalidMemory()
		}
		limit = parsed
	}
	where, args := "", []any{m.ID, m.readLocales, limit + 1}
	cursor := r.URL.Query().Get("cursor")
	if cursor != "" {
		if !validMemoryID(cursor) {
			return nil, 0, invalidMemoryEntryCursor()
		}
		after, err := api.memoryTextKeyOf(ctx, m, cursor)
		if err != nil {
			return nil, 0, err
		}
		if after == nil {
			return nil, 0, invalidMemoryEntryCursor()
		}
		where = ` and (source_locale, target_locale, normalized_source_text) > ($4, $5, $6)`
		args = append(args, after.SourceLocale, after.TargetLocale, after.Normalized)
	}
	rows, err := api.pool.Query(ctx, `select g.id, g.source_locale, g.target_locale, g.normalized_source_text from (`+memoryDifferingTextsSQL(where)+`) g
		where `+memoryNotKeptSQL+`
		order by g.source_locale, g.target_locale, g.normalized_source_text limit $3`, args...)
	if err != nil {
		return nil, 0, err
	}
	keys, err := pgx.CollectRows(rows, pgx.RowToStructByPos[memoryTextKey])
	if err != nil {
		return nil, 0, err
	}
	var nextCursor *string
	if len(keys) > limit {
		keys = keys[:limit]
		nextCursor = &keys[limit-1].ID
	}
	texts, err := api.memoryDifferingTexts(ctx, m, keys)
	if err != nil {
		return nil, 0, err
	}
	response := map[string]any{"texts": texts, "nextCursor": nextCursor}
	if cursor == "" {
		summary, err := api.memoryDifferingSummary(ctx, whole, targetLocale)
		if err != nil {
			return nil, 0, err
		}
		response["summary"] = summary
	}
	return response, http.StatusOK, nil
}

// memoryDifferingSummary counts the texts of one target language, or of all when it is empty.
func (api *memoryAPI) memoryDifferingSummary(ctx context.Context, m memoryRecord, targetLocale string) (memoryDifferingSummary, error) {
	summary := memoryDifferingSummary{Languages: []memoryDifferingLanguage{}}
	rows, err := api.pool.Query(ctx, `select g.target_locale, count(*), count(*) filter (where approved_translations=1),
			coalesce(sum(cardinality(string_to_array(draft_ids, ','))) filter (where approved_translations=1), 0)
		from (`+memoryDifferingTextsSQL("")+`) g where `+memoryNotKeptSQL+`
		group by g.target_locale order by g.target_locale`, m.ID, m.readLocales)
	if err != nil {
		return summary, err
	}
	var language memoryDifferingLanguage
	var draftTexts, drafts int
	_, err = pgx.ForEachRow(rows, []any{&language.TargetLocale, &language.Texts, &draftTexts, &drafts}, func() error {
		summary.Languages = append(summary.Languages, language)
		if targetLocale == "" || targetLocale == language.TargetLocale {
			summary.Texts += language.Texts
			summary.DraftTexts += draftTexts
			summary.Drafts += drafts
		}
		return nil
	})
	return summary, err
}

// memoryTextKey names a text and its languages.
type memoryTextKey struct {
	ID, SourceLocale, TargetLocale, Normalized string
}

// memoryTextKeyOf is the text of an entry, or nil when the entry is gone.
func (api *memoryAPI) memoryTextKeyOf(ctx context.Context, m memoryRecord, id string) (*memoryTextKey, error) {
	key := memoryTextKey{ID: id}
	err := api.pool.QueryRow(ctx, `select source_locale, target_locale, normalized_source_text from memory_entries where id=$1 and memory_id=$2`,
		id, m.ID).Scan(&key.SourceLocale, &key.TargetLocale, &key.Normalized)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &key, nil
}

// memoryDifferingTexts reads the translations of texts.
func (api *memoryAPI) memoryDifferingTexts(ctx context.Context, m memoryRecord, keys []memoryTextKey) ([]memoryDifferingText, error) {
	texts := make([]memoryDifferingText, len(keys))
	if len(keys) == 0 {
		return texts, nil
	}
	var sourceLocales, targetLocales, normalized []string
	for _, key := range keys {
		sourceLocales = append(sourceLocales, key.SourceLocale)
		targetLocales = append(targetLocales, key.TargetLocale)
		normalized = append(normalized, key.Normalized)
	}
	// The lists are compared with any() besides the join, so that the index finds the entries even
	// with old statistics.
	rows, err := api.pool.Query(ctx, `with wanted as (
			select * from unnest($3::text[], $4::text[], $5::text[]) with ordinality
				as w(source_locale, target_locale, normalized_source_text, position)
		), found as (
			select w.position, e.id, e.version, e.target_text,
				count(*) over translation as entry_count,
				sum(coalesce(u.suggested_count, 0)) over translation as suggested_count,
				row_number() over (partition by w.position, e.target_text
					order by (e.review_status='approved') desc, coalesce(u.suggested_count, 0) desc, e.updated_at desc, e.id) as place
			from wanted w
			join memory_entries e on e.source_locale=w.source_locale and e.target_locale=w.target_locale
				and e.normalized_source_text=w.normalized_source_text
			left join memory_entry_usage u on u.memory_entry_id=e.id
			where `+suggestedMemoryEntrySQL+` and e.source_locale=any($3) and e.target_locale=any($4) and e.normalized_source_text=any($5)
			window translation as (partition by w.position, e.target_text)
		)
		select f.position::int, (select `+memoryTextRevisionSQL+` from found r where r.position=f.position),
			f.entry_count::int, f.suggested_count::bigint,
			nullif(trim(concat_ws(' ', nullif(u.first_name, ''), nullif(u.last_name, ''))), ''), `+memoryEntryColumns+`
		from found f
		join memory_entries e on e.id=f.id
		left join users u on u.id=e.created_by_user_id
		where f.place=1
		order by f.position, (e.review_status='approved') desc, f.suggested_count desc, e.updated_at desc, e.id`,
		m.ID, m.readLocales, sourceLocales, targetLocales, normalized)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var position int
		var revision string
		var translation memoryDifferingTranslation
		translation.Entry, err = scanMemoryEntry(leadingColumns{rows, []any{
			&position, &revision, &translation.EntryCount, &translation.SuggestedCount, &translation.CreatedByName,
		}})
		if err != nil {
			return nil, err
		}
		if m.hideProvenance {
			translation.Entry, translation.CreatedByName = translation.Entry.withoutProvenance(), nil
		}
		text := &texts[position-1]
		if text.ID == "" {
			text.ID, text.Revision = keys[position-1].ID, revision
			text.SourceLocale, text.TargetLocale = translation.Entry.SourceLocale, translation.Entry.TargetLocale
			text.SourceText = translation.Entry.SourceText
		}
		text.Translations = append(text.Translations, translation)
	}
	// Somebody can archive or delete the entries of a text between the two queries.
	texts = slices.DeleteFunc(texts, func(text memoryDifferingText) bool { return len(text.Translations) < 2 })
	return texts, rows.Err()
}

// memoryTextRevisionSQL changes with any entry of a text.
const memoryTextRevisionSQL = `md5(string_agg(id::text || ':' || version, ',' order by id))`

// leadingColumns scans a row's first columns into dest, and the rest into what the caller names.
type leadingColumns struct {
	row  pgx.Row
	dest []any
}

func (l leadingColumns) Scan(dest ...any) error {
	return l.row.Scan(append(slices.Clone(l.dest), dest...)...)
}

// decideMemoryTranslationsHandler serves POST …/entries/differing-translations/decide. It archives
// the entries with another translation than the one to keep, or remembers that all are kept.
func (api *memoryAPI) decideMemoryTranslationsHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireMemoryCapability(ctx, actor, m, "review"); err != nil {
		return nil, 0, err
	}
	var payload memoryDecisionPayload
	if err := readMemoryBody(r, []string{"id", "revision", "keepEntryId"}, &payload); err != nil {
		return nil, 0, err
	}
	if !validMemoryID(payload.ID) || payload.Revision == "" || payload.KeepEntryID != nil && !validMemoryID(*payload.KeepEntryID) {
		return nil, 0, invalidMemory()
	}
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	entries, err := lockMemoryText(ctx, tx, m, payload.ID)
	if err != nil {
		return nil, 0, err
	}
	ids := make([]string, 0, len(entries))
	for id := range entries {
		ids = append(ids, id)
	}
	var revision *string
	if err := tx.QueryRow(ctx, `select `+memoryTextRevisionSQL+` from memory_entries where id=any($1::uuid[])`, ids).Scan(&revision); err != nil {
		return nil, 0, err
	}
	if revision == nil || *revision != payload.Revision {
		return nil, 0, invalidMemoryDecision()
	}
	if payload.KeepEntryID == nil {
		if _, err := tx.Exec(ctx, `insert into memory_kept_translations
				(memory_id, source_locale, target_locale, source_hash, translations_hash, kept_by_user_id)
			select memory_id, source_locale, target_locale, md5(normalized_source_text),
				md5(string_agg(distinct target_text collate "C", e'\x1f' order by target_text collate "C")), $2
			from memory_entries where id=any($1::uuid[])
			group by memory_id, source_locale, target_locale, normalized_source_text
			on conflict (memory_id, source_locale, target_locale, source_hash) do update set
				translations_hash=excluded.translations_hash, kept_by_user_id=excluded.kept_by_user_id, kept_at=now()`,
			ids, actor.userID); err != nil {
			return nil, 0, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, 0, err
		}
		return map[string]any{"archive": memoryArchiveResult{}}, http.StatusOK, nil
	}
	kept, ok := entries[*payload.KeepEntryID]
	if !ok {
		return nil, 0, invalidMemory()
	}
	ids = ids[:0]
	for id, targetText := range entries {
		if targetText != kept {
			ids = append(ids, id)
		}
	}
	at := memoryArchiveTime()
	archived, err := archiveMemoryEntries(ctx, tx, m.ID, ids, actor.userID, at)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	return map[string]any{"archive": newMemoryArchiveResult(archived, at)}, http.StatusOK, nil
}

// lockMemoryText locks the suggested entries with the same text as entry id, in its languages, and
// returns their translations by id.
func lockMemoryText(ctx context.Context, tx pgx.Tx, m memoryRecord, id string) (map[string]string, error) {
	rows, err := tx.Query(ctx, `select id::text, target_text from memory_entries e
		where `+suggestedMemoryEntrySQL+`
			and (source_locale, target_locale, normalized_source_text) =
				(select source_locale, target_locale, normalized_source_text from memory_entries where id=$3 and memory_id=$1)
		order by id for update`, m.ID, m.readLocales, id)
	if err != nil {
		return nil, err
	}
	entries := map[string]string{}
	var entryID, targetText string
	_, err = pgx.ForEachRow(rows, []any{&entryID, &targetText}, func() error {
		entries[entryID] = targetText
		return nil
	})
	return entries, err
}

// archiveMemoryDraftsHandler serves POST …/entries/differing-translations/archive-drafts. Where a text
// has one approved translation, it archives the drafts that differ from it.
func (api *memoryAPI) archiveMemoryDraftsHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireMemoryCapability(ctx, actor, m, "review"); err != nil {
		return nil, 0, err
	}
	var payload memoryArchiveDraftsPayload
	if err := readMemoryBody(r, []string{"targetLocale", "archivedAt"}, &payload); err != nil {
		return nil, 0, err
	}
	at := memoryArchiveTime()
	if payload.ArchivedAt != "" {
		earlier, err := time.Parse(time.RFC3339Nano, payload.ArchivedAt)
		if err != nil || earlier.After(at) || at.Sub(earlier) > time.Hour {
			return nil, 0, invalidMemory()
		}
		at = earlier
	}
	m = m.inLocale(payload.TargetLocale)
	rows, err := api.pool.Query(ctx, `select unnest(string_to_array(draft_ids, ',')) from (`+memoryDifferingTextsSQL("")+`) g
		where approved_translations=1 and `+memoryNotKeptSQL, m.ID, m.readLocales)
	if err != nil {
		return nil, 0, err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, 0, err
	}
	// Everybody locks the entries in the same order.
	slices.Sort(ids)
	hasMore := len(ids) > memoryArchiveRequestSize
	if hasMore {
		ids = ids[:memoryArchiveRequestSize]
	}
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	archived := 0
	for batch := range slices.Chunk(ids, memoryArchiveBatchSize) {
		count, err := archiveMemoryEntries(ctx, tx, m.ID, batch, actor.userID, at, "pending")
		if err != nil {
			return nil, 0, err
		}
		archived += count
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	result := newMemoryArchiveResult(archived, at)
	result.HasMore = hasMore && archived > 0
	return map[string]any{"archive": result}, http.StatusOK, nil
}

// memoryArchiveTime is now, as exact as the database keeps it.
func memoryArchiveTime() time.Time {
	return time.Now().UTC().Truncate(time.Microsecond)
}

func newMemoryArchiveResult(archived int, at time.Time) memoryArchiveResult {
	if archived == 0 {
		return memoryArchiveResult{}
	}
	formatted := at.Format(time.RFC3339Nano)
	return memoryArchiveResult{Archived: archived, ArchivedAt: &formatted}
}

// archiveMemoryEntries archives entries that are still in one of the statuses (approved or pending
// when none is given). Their events hold the status they had and share the time, for an undo. The
// entries keep who changed and reviewed them and when, so an undo leaves them as they were.
func archiveMemoryEntries(ctx context.Context, tx pgx.Tx, memoryID string, ids []string, actorUserID string, at time.Time, statuses ...string) (int, error) {
	if len(statuses) == 0 {
		statuses = []string{"approved", "pending"}
	}
	var archived int
	err := tx.QueryRow(ctx, `with batch as (
			select id, review_status from memory_entries
			where memory_id=$1 and id=any($2::uuid[]) and review_status=any($5::text[])
			order by id for update
		), archived as (
			update memory_entries e set review_status='`+memoryentries.ReviewStatusArchived+`', version=e.version+1
			from batch where e.id=batch.id
			returning e.id, e.version, batch.review_status as previous
		), events as (
			insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes, occurred_at)
			select id, $1, 'reviewed', 'user', $3, version, '["reviewStatus"]'::jsonb,
				jsonb_build_object('reviewStatus', '`+memoryentries.ReviewStatusArchived+`', 'previousReviewStatus', previous), $4
			from archived
		)
		select count(*) from archived`, memoryID, ids, actorUserID, at, statuses).Scan(&archived)
	return archived, err
}

// undoMemoryDecisionHandler serves POST …/entries/differing-translations/undo. It answers with the
// text as it is now, to decide on again.
func (api *memoryAPI) undoMemoryDecisionHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireMemoryCapability(ctx, actor, m, "review"); err != nil {
		return nil, 0, err
	}
	var payload memoryUndoPayload
	if err := readMemoryBody(r, []string{"id", "archivedAt"}, &payload); err != nil {
		return nil, 0, err
	}
	if payload.ID == "" && payload.ArchivedAt == "" || payload.ID != "" && !validMemoryID(payload.ID) {
		return nil, 0, invalidMemory()
	}
	restored := 0
	if payload.ArchivedAt != "" {
		at, err := time.Parse(time.RFC3339Nano, payload.ArchivedAt)
		if err != nil {
			return nil, 0, invalidMemory()
		}
		if restored, err = api.restoreArchivedMemoryEntries(ctx, m, actor.userID, at); err != nil {
			return nil, 0, err
		}
	} else if _, err := api.pool.Exec(ctx, `delete from memory_kept_translations k using memory_entries e
			where e.id=$1 and e.memory_id=$2 and k.memory_id=$2 and k.source_locale=e.source_locale
				and k.target_locale=e.target_locale and k.source_hash=md5(e.normalized_source_text)
				and ($3::text[] is null or e.target_locale=any($3))`, payload.ID, m.ID, m.readLocales); err != nil {
		return nil, 0, err
	}
	var text *memoryDifferingText
	if payload.ID != "" {
		key, err := api.memoryTextKeyOf(ctx, m, payload.ID)
		if err != nil {
			return nil, 0, err
		}
		if key != nil {
			texts, err := api.memoryDifferingTexts(ctx, m, []memoryTextKey{*key})
			if err != nil {
				return nil, 0, err
			}
			if len(texts) == 1 {
				text = &texts[0]
			}
		}
	}
	return map[string]any{"undo": map[string]any{
		"restored": restored, "text": text, "hasMore": restored == memoryArchiveRequestSize,
	}}, http.StatusOK, nil
}

// restoreArchivedMemoryEntries gives the entries a person archived at a time their status back. An
// entry that changed since stays as it is.
func (api *memoryAPI) restoreArchivedMemoryEntries(ctx context.Context, m memoryRecord, actorUserID string, at time.Time) (int, error) {
	var restored int
	err := api.pool.QueryRow(ctx, `with batch as (
			select e.id, ev.attributes->>'previousReviewStatus' as previous
			from memory_entry_events ev
			join memory_entries e on e.id=ev.memory_entry_id and e.version=ev.version
			where ev.memory_id=$1 and ev.occurred_at=$3 and ev.actor_user_id=$2 and ev.event_type='reviewed'
				and ev.attributes->>'previousReviewStatus' in ('approved', 'pending')
				and e.review_status='`+memoryentries.ReviewStatusArchived+`'
				and ($4::text[] is null or e.target_locale=any($4))
			order by e.id limit $5 for update of e
		), restored as (
			update memory_entries e set review_status=batch.previous, version=e.version+1
			from batch where e.id=batch.id
			returning e.id, e.version, e.review_status
		), events as (
			insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes)
			select id, $1, 'reviewed', 'user', $2, version, '["reviewStatus"]'::jsonb, jsonb_build_object('reviewStatus', review_status)
			from restored
		)
		select count(*) from restored`, m.ID, actorUserID, at, m.readLocales, memoryArchiveRequestSize).Scan(&restored)
	return restored, err
}
