package main

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/memoryentries"
	"github.com/jackc/pgx/v5"
)

const (
	memoryOrphansPageSize    = 50
	memoryOrphansPageSizeMax = 100
)

// memoryOrphan is an entry whose source text no project has any more.
type memoryOrphan struct {
	Entry memoryEntryRecord `json:"entry"`
	// ProjectName is null for a deleted project, and for one that the reader can't open.
	ProjectName *string `json:"projectName"`
	// CurrentSourceText is the new text of the string, where it has one that the reader may see.
	CurrentSourceText *string `json:"currentSourceText"`
	LastSuggestedAt   *string `json:"lastSuggestedAt"`
}

// memoryOrphanCount is the number of orphans in a target language, for one reason.
type memoryOrphanCount struct {
	Reason       string `json:"reason"`
	TargetLocale string `json:"targetLocale"`
	Entries      int    `json:"entries"`
}

// memoryOrphansHandler serves GET …/entries/orphans: how many entries there are to delete in a clean
// up, and with ?reason=… a page of them. The filter "orphan" deletes and exports the same entries.
func (api *memoryAPI) memoryOrphansHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireMemoryCapability(ctx, actor, m, "bulk_mutation"); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	reason, targetLocale, cursor := query.Get("reason"), query.Get("targetLocale"), query.Get("cursor")
	limit := memoryOrphansPageSize
	if raw := query.Get("limit"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > memoryOrphansPageSizeMax {
			return nil, 0, invalidMemory()
		}
		limit = parsed
	}
	if reason != "" && !slices.Contains(memoryentries.OrphanReasons, reason) || cursor != "" && !validMemoryID(cursor) {
		return nil, 0, invalidMemory()
	}
	if reason == "" {
		rows, err := api.pool.Query(ctx, `select o.reason, e.target_locale, count(*)
			from (`+memoryentries.OrphansSQL+`) o join memory_entries e on e.id=o.id
			where $2::text[] is null or e.target_locale=any($2)
			group by o.reason, e.target_locale order by e.target_locale, o.reason`, m.ID, m.readLocales)
		if err != nil {
			return nil, 0, err
		}
		counts, err := pgx.CollectRows(rows, pgx.RowToStructByPos[memoryOrphanCount])
		if err != nil {
			return nil, 0, err
		}
		return map[string]any{"counts": append([]memoryOrphanCount{}, counts...)}, http.StatusOK, nil
	}
	m = m.inLocale(targetLocale)
	after, args := "", []any{m.ID, m.readLocales, reason, actor.organizationID, actor.orgWideAccess(), actor.userID, limit + 1}
	if cursor != "" {
		var sourceLocale, locale, normalized string
		err := api.pool.QueryRow(ctx, `select source_locale, target_locale, normalized_source_text from memory_entries where id=$1 and memory_id=$2`,
			cursor, m.ID).Scan(&sourceLocale, &locale, &normalized)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, invalidMemoryEntryCursor()
		}
		if err != nil {
			return nil, 0, err
		}
		after = ` and (e.source_locale, e.target_locale, e.normalized_source_text, e.id) > ($8, $9, $10, $11::uuid)`
		args = append(args, sourceLocale, locale, normalized, cursor)
	}
	rows, err := api.pool.Query(ctx, `select p.name, k.source_text, u.last_suggested_at, `+memoryEntryColumns+`
		from (`+memoryentries.OrphansSQL+`) o
		join memory_entries e on e.id=o.id
		left join projects p on p.id=e.metadata->>'projectId' and `+memoryProjectAccessSQL(4, 5, 6)+`
		left join project_translation_keys k on k.id=o.current_key_id and k.project_id=p.id
		left join memory_entry_usage u on u.memory_entry_id=e.id
		where o.reason=$3 and ($2::text[] is null or e.target_locale=any($2))`+after+`
		order by e.source_locale, e.target_locale, e.normalized_source_text, e.id limit $7`, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	orphans := []memoryOrphan{}
	for rows.Next() {
		var orphan memoryOrphan
		var suggested *time.Time
		orphan.Entry, err = scanMemoryEntry(leadingColumns{rows, []any{&orphan.ProjectName, &orphan.CurrentSourceText, &suggested}})
		if err != nil {
			return nil, 0, err
		}
		orphan.LastSuggestedAt = formatMemoryTimePtr(suggested)
		if m.hideProvenance {
			orphan.Entry, orphan.ProjectName, orphan.CurrentSourceText = orphan.Entry.withoutProvenance(), nil, nil
		}
		orphans = append(orphans, orphan)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	var nextCursor *string
	if len(orphans) > limit {
		orphans = orphans[:limit]
		nextCursor = &orphans[limit-1].Entry.ID
	}
	return map[string]any{"orphans": orphans, "nextCursor": nextCursor}, http.StatusOK, nil
}
