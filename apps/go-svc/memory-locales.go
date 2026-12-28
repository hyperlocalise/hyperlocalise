package main

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
)

// memoryLocales are the languages a person chose for a native memory. Both are unset for memories
// from before they could be chosen, and entries may use other languages.
type memoryLocales struct {
	source  *string
	targets []string
}

// normalizeMemoryLocales canonicalizes the languages of a request. A field left out stays nil.
func normalizeMemoryLocales(rawSource *string, rawTargets *[]string) (memoryLocales, error) {
	var locales memoryLocales
	if rawSource != nil {
		source, ok := parseCanonicalLocale(*rawSource)
		if !ok {
			return locales, memoryFailure(400, "invalid_source_locale", "Invalid source locale")
		}
		locales.source = &source
	}
	if rawTargets != nil {
		locales.targets = []string{}
		if len(*rawTargets) > 0 {
			targets, ok := canonicalizeTargetLocales(*rawTargets)
			if !ok {
				return locales, memoryFailure(400, "invalid_target_locales", "Invalid target locales")
			}
			locales.targets = targets
		}
	}
	return locales, locales.validate()
}

func (l memoryLocales) validate() error {
	if l.source != nil && sourceLocaleInTargets(*l.source, l.targets) {
		return memoryFailure(400, "source_in_targets", "The source locale cannot also be a target locale")
	}
	return nil
}

// targetsJSON is the stored form of the target languages, or nil when the request left them out.
func (l memoryLocales) targetsJSON() (*string, error) {
	if l.targets == nil {
		return nil, nil
	}
	body, err := json.Marshal(l.targets)
	if err != nil {
		return nil, err
	}
	text := string(body)
	return &text, nil
}

// checkMemoryLocaleChange refuses a new source language for a memory that has entries, and one that
// is also a target. It locks the memory, so no entry can be added before the change is saved.
func checkMemoryLocaleChange(ctx context.Context, tx pgx.Tx, m memoryRecord, change memoryLocales) error {
	var current memoryLocales
	var targets []byte
	err := tx.QueryRow(ctx, `select source_locale, target_locales from memories where id=$1 and organization_id=$2 for update`, m.ID, m.OrganizationID).Scan(&current.source, &targets)
	if errors.Is(err, pgx.ErrNoRows) {
		return missingMemory()
	}
	if err != nil {
		return err
	}
	if len(targets) > 0 {
		if err := json.Unmarshal(targets, &current.targets); err != nil {
			return err
		}
	}
	if change.source != nil && (current.source == nil || *current.source != *change.source) {
		var hasEntries bool
		if err := tx.QueryRow(ctx, `select exists(select 1 from memory_entries where memory_id=$1)`, m.ID).Scan(&hasEntries); err != nil {
			return err
		}
		if hasEntries {
			return memoryFailure(409, "memory_source_locale_fixed", "The source locale can't change after entries are added")
		}
		current.source = change.source
	}
	if change.targets != nil {
		current.targets = change.targets
	}
	return current.validate()
}

// addChosenLocales adds the languages a person chose to those of the entries.
func (m *memoryRecord) addChosenLocales() {
	chosen := make([]string, 0, len(m.TargetLocales)+1)
	if m.SourceLocale != nil {
		chosen = append(chosen, *m.SourceLocale)
	}
	for _, locale := range m.TargetLocales {
		if m.readLocales == nil || slices.Contains(m.readLocales, locale) {
			chosen = append(chosen, locale)
		}
	}
	for _, locale := range chosen {
		if !slices.ContainsFunc(m.LocaleCoverage, func(covered string) bool { return strings.EqualFold(covered, locale) }) {
			m.LocaleCoverage = append(m.LocaleCoverage, locale)
		}
	}
	slices.Sort(m.LocaleCoverage)
}

// maxNewMemoryProjects bounds the projects a request can attach to a new memory.
const maxNewMemoryProjects = 100

// normalizeNewMemoryProjects returns the distinct projects to attach to a new memory.
func normalizeNewMemoryProjects(raw []string) ([]string, error) {
	ids := make([]string, 0, len(raw))
	for _, value := range raw {
		id := normalizeMemoryProjectID(value)
		if id == "" || utf16Length(id) > 128 {
			return nil, missingMemoryProject()
		}
		if !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	if len(ids) > maxNewMemoryProjects {
		return nil, invalidMemory()
	}
	return ids, nil
}

// attachNewMemory attaches a new memory to projects as a reference memory, searched after the
// memories each project already has.
func attachNewMemory(ctx context.Context, tx pgx.Tx, actor memoryActor, memoryID string, projectIDs []string) error {
	if len(projectIDs) == 0 {
		return nil
	}
	tag, err := tx.Exec(ctx, `insert into project_memories (organization_id, project_id, memory_id, priority)
select p.organization_id, p.id, $3, least(coalesce((select max(a.priority)+1 from project_memories a where a.project_id=p.id), 0), $6)
from projects p where p.id=any($1) and `+memoryProjectAccessSQL(2, 4, 5), projectIDs, actor.organizationID, memoryID, actor.orgWideAccess(), actor.userID, maxMemoryPriority)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != int64(len(projectIDs)) {
		return missingMemoryProject()
	}
	return nil
}
