package main

import (
	"cmp"
	"context"
	"errors"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// memoryEntryTexts are the texts and locales of one version of an entry.
type memoryEntryTexts struct {
	SourceLocale string `json:"sourceLocale"`
	TargetLocale string `json:"targetLocale"`
	SourceText   string `json:"sourceText"`
	TargetText   string `json:"targetText"`
}

func textsOfMemoryEntry(entry memoryEntryRecord) memoryEntryTexts {
	return memoryEntryTexts{entry.SourceLocale, entry.TargetLocale, entry.SourceText, entry.TargetText}
}

// changedFields names what differs, as history events do.
func (t memoryEntryTexts) changedFields(next memoryEntryTexts) []string {
	fields := []string{}
	for _, field := range []struct{ name, before, after string }{
		{"sourceLocale", t.SourceLocale, next.SourceLocale},
		{"targetLocale", t.TargetLocale, next.TargetLocale},
		{"sourceText", t.SourceText, next.SourceText},
		{"targetText", t.TargetText, next.TargetText},
	} {
		if field.before != field.after {
			fields = append(fields, field.name)
		}
	}
	return fields
}

// memoryEntryReplacedVersion is a row of memory_entry_versions: the last version with these texts.
type memoryEntryReplacedVersion struct {
	version    int
	texts      memoryEntryTexts
	replacedAt time.Time
}

func loadMemoryEntryReplacedVersions(ctx context.Context, db dictionaryDB, entryID string) ([]memoryEntryReplacedVersion, error) {
	rows, err := db.Query(ctx, `select version, source_locale, target_locale, source_text, target_text, replaced_at
		from memory_entry_versions where memory_entry_id=$1 order by version`, entryID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (memoryEntryReplacedVersion, error) {
		var v memoryEntryReplacedVersion
		err := row.Scan(&v.version, &v.texts.SourceLocale, &v.texts.TargetLocale, &v.texts.SourceText, &v.texts.TargetText, &v.replacedAt)
		return v, err
	})
}

// memoryEntryTextsByVersion returns the texts of every version that is known for certain. A
// replaced version is kept only since memory_entry_versions exists. From then on each version has
// the texts of the next one that was replaced, or the current ones. Before that, a version is known
// only as long as each change after it is in the history and left the texts alone.
func memoryEntryTextsByVersion(entry memoryEntryRecord, replaced []memoryEntryReplacedVersion, events []memoryEntryAuditEvent) map[int]memoryEntryTexts {
	known := map[int]memoryEntryTexts{}
	from := 0
	for _, v := range replaced {
		if from == 0 {
			from = v.version
		}
		for ; from <= v.version; from++ {
			known[from] = v.texts
		}
	}
	oldest := entry.Version
	texts := textsOfMemoryEntry(entry)
	if from == 0 {
		known[entry.Version] = texts
	} else {
		for ; from <= entry.Version; from++ {
			known[from] = texts
		}
		oldest = replaced[0].version
	}
	keptTexts := map[int]bool{}
	for _, event := range events {
		kept := len(event.ChangedFields) > 0 && !slices.ContainsFunc(event.ChangedFields, isMemoryEntryTextField)
		if before, ok := keptTexts[event.Version]; ok {
			kept = kept && before
		}
		keptTexts[event.Version] = kept
	}
	for ; oldest > 1 && keptTexts[oldest]; oldest-- {
		known[oldest-1] = known[oldest]
	}
	return known
}

func isMemoryEntryTextField(field string) bool {
	return field == "sourceLocale" || field == "targetLocale" || field == "sourceText" || field == "targetText"
}

// addMemoryEntryVersions adds the texts before and after each change of them to an entry's history,
// and the changes that nobody recorded an event for, such as a translation that was approved again.
func addMemoryEntryVersions(ctx context.Context, db dictionaryDB, m memoryRecord, entry memoryEntryRecord, events []memoryEntryAuditEvent) ([]memoryEntryAuditEvent, error) {
	replaced, err := loadMemoryEntryReplacedVersions(ctx, db, entry.ID)
	if err != nil {
		return nil, err
	}
	known := memoryEntryTextsByVersion(entry, replaced, events)
	recorded := map[int]bool{}
	for _, event := range events {
		if slices.ContainsFunc(event.ChangedFields, isMemoryEntryTextField) && !isMemoryEntryCreation(event) {
			recorded[event.Version] = true
		}
	}
	for _, v := range replaced {
		next, ok := known[v.version+1]
		if !ok || recorded[v.version+1] {
			continue
		}
		events = append(events, memoryEntryAuditEvent{
			ID: entry.ID + ":version:" + itoa(v.version+1), EventType: "updated", ActorKind: "system",
			Version: v.version + 1, ChangedFields: v.texts.changedFields(next),
			Attributes: []byte(`{}`), OccurredAt: formatMemoryTime(v.replacedAt),
		})
	}
	current := textsOfMemoryEntry(entry)
	editable := m.Status != "archived" && memoryEntryEditCapabilitiesFrom(m).CanEdit
	// Someone limited to some languages does not see a version in another one.
	visible := func(texts memoryEntryTexts) bool {
		return m.readLocales == nil || slices.Contains(m.readLocales, texts.TargetLocale)
	}
	for i, event := range events {
		if !slices.ContainsFunc(event.ChangedFields, isMemoryEntryTextField) {
			continue
		}
		after, ok := known[event.Version]
		if !ok || !visible(after) {
			continue
		}
		events[i].After = &after
		events[i].Restorable = editable && after != current
		if before, ok := known[event.Version-1]; ok && !isMemoryEntryCreation(event) && visible(before) {
			events[i].Before = &before
		}
	}
	slices.SortStableFunc(events, func(a, b memoryEntryAuditEvent) int { return cmp.Compare(a.Version, b.Version) })
	return events, nil
}

func isMemoryEntryCreation(event memoryEntryAuditEvent) bool {
	return hasMemoryEntryCreationEvent([]memoryEntryAuditEvent{event})
}

type memoryEntryRestorePayload struct {
	Version         *int `json:"version"`
	ExpectedVersion *int `json:"expectedVersion"`
}

// restoreMemoryEntryHandler gives an entry the texts of an earlier version back, as a new version.
// The versions between stay in the history. The entry goes back to draft, because its last review
// was about other wording.
func (api *memoryAPI) restoreMemoryEntryHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	entryID := r.PathValue("entryId")
	if !validMemoryID(entryID) {
		return nil, 0, missingMemory()
	}
	if !actor.canWriteMemories() {
		return nil, 0, memoryFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeMemory(m); err != nil {
		return nil, 0, api.rejectMemoryAction(r.Context(), actor, m, "edit", "read_only", err)
	}
	if m.Status == "archived" {
		return nil, 0, api.rejectMemoryAction(r.Context(), actor, m, "edit", "archived", memoryFailure(403, "memory_action_archived", "This translation memory is archived"))
	}
	var payload memoryEntryRestorePayload
	if err := readMemoryBody(r, []string{"version", "expectedVersion"}, &payload); err != nil {
		return nil, 0, err
	}
	if payload.Version == nil || *payload.Version < 1 || payload.ExpectedVersion == nil || *payload.ExpectedVersion < 1 {
		return nil, 0, invalidMemory()
	}
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var normalized string
	current, err := scanMemoryEntry(tx.QueryRow(ctx, `select `+memoryEntryColumns+`, e.normalized_source_text from memory_entries e where e.id=$1 and e.memory_id=$2 and ($3::text[] is null or e.target_locale=any($3)) for update`, entryID, m.ID, m.readLocales), &normalized)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingMemory()
	}
	if err != nil {
		return nil, 0, err
	}
	if current.Version != *payload.ExpectedVersion {
		return nil, 0, memoryFailureDetails(409, "stale_memory_entry", "The translation memory entry was updated by someone else", map[string]any{"memoryEntry": current})
	}
	events, err := memoryEntryAuditEvents(ctx, tx, current, nil)
	if err != nil {
		return nil, 0, err
	}
	events, err = addMemoryEntryVersions(ctx, tx, m, current, events)
	if err != nil {
		return nil, 0, err
	}
	at := slices.IndexFunc(events, func(event memoryEntryAuditEvent) bool {
		return event.Version == *payload.Version && event.Restorable
	})
	if at < 0 {
		return nil, 0, memoryFailure(409, "memory_entry_version_unavailable", "This version cannot be restored")
	}
	texts, next := events[at].After, current
	next.SourceLocale, next.TargetLocale, next.SourceText, next.TargetText = texts.SourceLocale, texts.TargetLocale, texts.SourceText, texts.TargetText
	next.ReviewStatus = "pending"
	return api.saveMemoryEntry(ctx, tx, m, actor, current, normalized, next, map[string]any{"restoredFromVersion": *payload.Version})
}

// memoryEntryUsageInfo says since when suggestions are counted. Both are null until the first one.
type memoryEntryUsageInfo struct {
	CountedSince *string `json:"countedSince"`
	// UnusedKnownFrom is when "not suggested in six months" can first be told.
	UnusedKnownFrom *string `json:"unusedKnownFrom"`
}

// loadMemoryEntryUsage sets the suggestion count and last use of the entries.
func loadMemoryEntryUsage(ctx context.Context, db dictionaryDB, entries []memoryEntryRecord) (memoryEntryUsageInfo, error) {
	var info memoryEntryUsageInfo
	var since, knownFrom *time.Time
	if err := db.QueryRow(ctx, `select min(first_suggested_at), min(first_suggested_at) + interval '6 months' from memory_entry_usage`).Scan(&since, &knownFrom); err != nil {
		return info, err
	}
	if since != nil {
		info.CountedSince, info.UnusedKnownFrom = new(formatMemoryTime(*since)), new(formatMemoryTime(*knownFrom))
	}
	at := make(map[string]int, len(entries))
	ids := make([]string, len(entries))
	for i := range entries {
		at[entries[i].ID], ids[i] = i, entries[i].ID
		entries[i].SuggestedCount = new(int64)
	}
	rows, err := db.Query(ctx, `select memory_entry_id::text, suggested_count, last_suggested_at from memory_entry_usage where memory_entry_id=any($1::uuid[])`, ids)
	if err != nil {
		return info, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var count int64
		var last time.Time
		if err := rows.Scan(&id, &count, &last); err != nil {
			return info, err
		}
		entry := &entries[at[id]]
		entry.SuggestedCount, entry.LastSuggestedAt = &count, new(formatMemoryTime(last))
	}
	return info, rows.Err()
}
