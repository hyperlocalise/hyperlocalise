package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"time"

	"github.com/google/uuid"
)

// listCursor is where a page of a list ends. The next page starts after that row instead of
// counting rows from the start, so every page takes about the same time, and a row that is added or
// deleted meanwhile does not shift the others. Clients get it as opaque text.
type listCursor struct {
	// List identifies the list and its filters: a position means nothing in another one.
	List string `json:"l"`
	// Total is the size of the list at the first page. Counting it again for each page would take
	// longer than reading the page.
	Total int `json:"t"`
	// Offset is how many rows the pages before this one held.
	Offset int `json:"o"`
	// After holds the last row's values of the columns that order the list.
	After []string `json:"a"`
}

// cursorList is a list that can be read with cursors. filters are the request's, without its page.
type cursorList[T any] struct {
	name, parentID string
	filters        any
	// position is a row's After, and valid checks one that came from a client.
	position func(T) []string
	valid    func(after []string) bool
}

func (l cursorList[T]) id() string {
	// A struct of strings, numbers and times always encodes.
	filters, _ := json.Marshal([]any{l.name, l.parentID, l.filters})
	sum := sha256.Sum256(filters)
	return base64.RawURLEncoding.EncodeToString(sum[:9])
}

// parse reads the request's cursor, or returns nil when it has none. page.Offset becomes the
// cursor's.
func (l cursorList[T]) parse(w http.ResponseWriter, value string, page *pagination) (*listCursor, bool) {
	if value == "" {
		return nil, true
	}
	if page.Offset != 0 {
		writeError(w, http.StatusBadRequest, "invalid_cursor", "Send cursor or offset, not both")
		return nil, false
	}
	var cursor listCursor
	text, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil || json.Unmarshal(text, &cursor) != nil || cursor.List != l.id() ||
		cursor.Total < 0 || cursor.Offset < 0 || !l.valid(cursor.After) {
		writeError(w, http.StatusBadRequest, "invalid_cursor",
			"cursor must be the nextCursor of a request with the same filters")
		return nil, false
	}
	page.Offset = cursor.Offset
	return &cursor, true
}

// limit is how many rows to read for a page: after a cursor, one more tells whether others follow.
func (cursor *listCursor) limit(page pagination) int {
	if cursor == nil {
		return page.Limit
	}
	return page.Limit + 1
}

// finish cuts the page from the rows that were read and sets the cursor of the next one.
func (l cursorList[T]) finish(items []T, total int, page pagination, cursor *listCursor) ([]T, pagination) {
	page.Total = total
	more := page.Offset+len(items) < total
	if cursor != nil {
		more = len(items) > page.Limit
		items = items[:min(len(items), page.Limit)]
	}
	if more && len(items) > 0 {
		// Strings and numbers always encode.
		text, _ := json.Marshal(listCursor{
			List: l.id(), Total: total, Offset: page.Offset + len(items), After: l.position(items[len(items)-1]),
		})
		page.NextCursor = base64.RawURLEncoding.EncodeToString(text)
	}
	return items, page
}

func stringCursors(projectID string, filters stringFilters) cursorList[translationString] {
	return cursorList[translationString]{
		name: "strings", parentID: projectID, filters: filters,
		position: func(item translationString) []string {
			if item.FilePath == nil {
				return []string{item.Key, item.ID}
			}
			return []string{item.Key, item.ID, *item.FilePath}
		},
		valid: func(after []string) bool {
			return (len(after) == 2 || len(after) == 3) && validCursorText(after) && uuid.Validate(after[1]) == nil
		},
	}
}

func translationCursors(projectID string, filters translationFilters) cursorList[translationRecord] {
	return cursorList[translationRecord]{
		name: "translations", parentID: projectID, filters: filters,
		position: func(item translationRecord) []string { return []string{item.Key, item.StringID, item.Locale} },
		valid: func(after []string) bool {
			return len(after) == 3 && validCursorText(after) && uuid.Validate(after[1]) == nil
		},
	}
}

func memoryEntryCursors(memoryID string, filters memoryEntryFilters) cursorList[memoryEntry] {
	return cursorList[memoryEntry]{
		name: "memory-entries", parentID: memoryID, filters: filters,
		position: func(item memoryEntry) []string {
			return []string{item.UpdatedAt.UTC().Format(time.RFC3339Nano), item.ID}
		},
		valid: func(after []string) bool {
			if len(after) != 2 || uuid.Validate(after[1]) != nil {
				return false
			}
			_, err := time.Parse(time.RFC3339Nano, after[0])
			return err == nil
		},
	}
}

// validCursorText refuses the one character that JSON can hold and Postgres text cannot.
func validCursorText(values []string) bool {
	for _, value := range values {
		for _, character := range value {
			if character == 0 {
				return false
			}
		}
	}
	return true
}
