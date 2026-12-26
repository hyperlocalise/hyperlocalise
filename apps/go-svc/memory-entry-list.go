package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/url"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/memoryentries"
)

// memoryEntryListFilters are the entry list's filters, which the export worker reads too.
type memoryEntryListFilters = memoryentries.Filters

type memoryEntryCursorPayload struct {
	Sort       string `json:"sort"`
	Dir        string `json:"dir"`
	SortValue  string `json:"sortValue"`
	ID         string `json:"id"`
	FilterHash string `json:"filterHash"`
}

type memoryEntryFilterHashFields struct {
	CreatedByUserID string `json:"createdByUserId"`
	ImportBatchID   string `json:"importBatchId"`
	ModifiedFrom    string `json:"modifiedFrom"`
	ModifiedTo      string `json:"modifiedTo"`
	// Left out when empty, so cursors from before this filter stay valid.
	NeverSuggested string `json:"neverSuggested,omitempty"`
	Origin         string `json:"origin"`
	Provider       string `json:"provider"`
	ReviewStatus   string `json:"reviewStatus"`
	SameAsSource   string `json:"sameAsSource"`
	Search         string `json:"search"`
	Sort           string `json:"sort"`
	SortDir        string `json:"sortDir"`
	SourceLocale   string `json:"sourceLocale"`
	TargetLocale   string `json:"targetLocale"`
}

func (api *memoryAPI) listMemoryEntries(r *http.Request, m memoryRecord) (any, int, error) {
	limit, offset, err := memoryPage(r, 50, 100)
	if err != nil {
		limit, offset = 50, 0
	}
	filters, err := parseMemoryEntryListFilters(r.URL.Query())
	if err != nil {
		return nil, 0, err
	}
	filterWhere, args, err := memoryEntryListWhere(m, filters)
	if err != nil {
		return nil, 0, err
	}
	countArgs := append([]any{}, args...)
	where := filterWhere
	if cursor := trimMemoryInput(r.URL.Query().Get("cursor")); cursor != "" {
		payload, decodeErr := decodeMemoryEntryListCursor(cursor, filters)
		if decodeErr != nil {
			return nil, 0, decodeErr
		}
		args = append(args, payload.SortValue, payload.ID)
		pos := len(args)
		cmp := "<"
		if filters.SortDir == "asc" {
			cmp = ">"
		}
		where += ` and (` + memoryEntryListSortColumn(filters.Sort) + ` ` + cmp + ` $` + itoa(pos-1) + `::timestamptz or (` + memoryEntryListSortColumn(filters.Sort) + ` = $` + itoa(pos-1) + `::timestamptz and e.id ` + cmp + ` $` + itoa(pos) + `::uuid))`
		offset = 0
	}
	args = append(args, limit+1)
	limitPos := len(args)
	query := `select ` + memoryEntryColumns + `, to_char(` + memoryEntryListSortColumn(filters.Sort) + ` at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') from memory_entries e where ` + where + ` order by ` + memoryEntryListSortColumn(filters.Sort) + ` ` + filters.SortDir + `, e.id ` + filters.SortDir + ` limit $` + itoa(limitPos)
	if offset > 0 {
		args = append(args, offset)
		query += ` offset $` + itoa(len(args))
	}
	rows, err := api.pool.Query(r.Context(), query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	entries := []memoryEntryRecord{}
	sortValues := []string{}
	for rows.Next() {
		var sortValue string
		entry, scanErr := scanMemoryEntry(rows, &sortValue)
		if scanErr != nil {
			return nil, 0, scanErr
		}
		entries = append(entries, entry)
		sortValues = append(sortValues, sortValue)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	hasMore := len(entries) > limit
	if hasMore {
		entries = entries[:limit]
		sortValues = sortValues[:limit]
	}
	var nextCursor *string
	if hasMore && len(entries) > 0 {
		encoded := encodeMemoryEntryListCursor(filters, sortValues[len(sortValues)-1], entries[len(entries)-1].ID)
		nextCursor = &encoded
	}
	var total int
	if err := api.pool.QueryRow(r.Context(), `select count(*) from memory_entries e where `+filterWhere, countArgs...).Scan(&total); err != nil {
		return nil, 0, err
	}
	usage, err := loadMemoryEntryUsage(r.Context(), api.pool, entries)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"usage":         usage,
		"memoryEntries": entries,
		"total":         total,
		"nextCursor":    nextCursor,
		"pagination": map[string]any{
			"limit":    limit,
			"returned": len(entries),
			"hasMore":  hasMore,
		},
	}, 200, nil
}

func parseMemoryEntryListFilters(query url.Values) (memoryEntryListFilters, error) {
	trimmed := make(url.Values, len(query))
	for key := range query {
		trimmed.Set(key, trimMemoryInput(query.Get(key)))
	}
	filters, err := memoryentries.ParseFilters(trimmed)
	if err != nil {
		return filters, invalidMemory()
	}
	return filters, nil
}

func memoryEntryListWhere(m memoryRecord, filters memoryEntryListFilters) (string, []any, error) {
	where, args := memoryentries.Where(m.ID, m.readLocales, filters)
	return where, args, nil
}

func memoryEntryListSortColumn(sort string) string {
	if sort == "updated_at" {
		return "e.updated_at"
	}
	return "e.created_at"
}

func hashMemoryEntryListFilters(filters memoryEntryListFilters) string {
	payload, _ := json.Marshal(memoryEntryFilterHashFields{
		CreatedByUserID: filters.CreatedByUserID,
		ImportBatchID:   filters.ImportBatchID,
		ModifiedFrom:    filters.ModifiedFrom,
		ModifiedTo:      filters.ModifiedTo,
		NeverSuggested:  filters.NeverSuggested,
		Origin:          filters.Origin,
		Provider:        filters.Provider,
		ReviewStatus:    filters.ReviewStatus,
		SameAsSource:    filters.SameAsSource,
		Search:          filters.Search,
		Sort:            filters.Sort,
		SortDir:         filters.SortDir,
		SourceLocale:    filters.SourceLocale,
		TargetLocale:    filters.TargetLocale,
	})
	sum := sha256.Sum256(payload)
	return hex.EncodeToString(sum[:])[:16]
}

func encodeMemoryEntryListCursor(filters memoryEntryListFilters, sortValue, id string) string {
	raw, _ := json.Marshal(memoryEntryCursorPayload{
		Sort:       filters.Sort,
		Dir:        filters.SortDir,
		SortValue:  sortValue,
		ID:         id,
		FilterHash: hashMemoryEntryListFilters(filters),
	})
	return base64.RawURLEncoding.EncodeToString(raw)
}

func decodeMemoryEntryListCursor(cursor string, filters memoryEntryListFilters) (memoryEntryCursorPayload, error) {
	raw, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil {
		raw, err = base64.URLEncoding.DecodeString(cursor)
	}
	if err != nil {
		return memoryEntryCursorPayload{}, invalidMemoryEntryCursor()
	}
	var payload memoryEntryCursorPayload
	if json.Unmarshal(raw, &payload) != nil || payload.SortValue == "" || !validMemoryID(payload.ID) {
		return memoryEntryCursorPayload{}, invalidMemoryEntryCursor()
	}
	if payload.Sort != filters.Sort || payload.Dir != filters.SortDir || payload.FilterHash != hashMemoryEntryListFilters(filters) {
		return memoryEntryCursorPayload{}, invalidMemoryEntryCursor()
	}
	if _, parseErr := time.Parse(time.RFC3339Nano, payload.SortValue); parseErr != nil {
		if _, parseErr = time.Parse("2006-01-02T15:04:05.000000Z", payload.SortValue); parseErr != nil {
			return memoryEntryCursorPayload{}, invalidMemoryEntryCursor()
		}
	}
	return payload, nil
}

func invalidMemoryEntryCursor() error {
	return memoryFailure(400, "invalid_cursor", "Cursor is invalid")
}
