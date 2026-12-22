package contenteditor

import (
	"context"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
)

// WritesOnlyThroughTasks reports whether the actor's translation writes are held to their open
// tasks.
func (a Actor) WritesOnlyThroughTasks() bool {
	return a.Role == "translator"
}

func outsideAssignedTaskFailure() error {
	return Failure(403, "outside_assigned_task",
		"This string is not part of an open task of yours in this language")
}

// TranslatorTaskKeyIDs returns which of the keys an open task the actor owns covers in the
// language, by canonical id. Every key is allowed for an actor whose writes are not held to
// tasks.
func TranslatorTaskKeyIDs(ctx context.Context, db DB, actor Actor, projectID, locale string, keyIDs []string) (map[string]bool, error) {
	allowed := make(map[string]bool, len(keyIDs))
	ids := make([]string, 0, len(keyIDs))
	for _, id := range keyIDs {
		canonical := CanonicalID(id)
		if !actor.WritesOnlyThroughTasks() {
			allowed[canonical] = true
			continue
		}
		if IsUUID36(canonical) {
			ids = append(ids, canonical)
		}
	}
	if len(ids) == 0 {
		return allowed, nil
	}
	rows, err := db.Query(ctx, taskaudience.OwnedTaskKeysSQL(),
		actor.OrganizationID, projectID, actor.UserID, locale, ids)
	if err != nil {
		return nil, fmt.Errorf("read translator task strings: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("scan translator task strings: %w", err)
		}
		allowed[CanonicalID(id)] = true
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read translator task strings: %w", err)
	}
	return allowed, nil
}

// RequireTranslatorTaskKeys refuses a write unless an open task the actor owns covers every key
// in the language.
func RequireTranslatorTaskKeys(ctx context.Context, db DB, actor Actor, projectID, locale string, keyIDs []string) error {
	if !actor.WritesOnlyThroughTasks() {
		return nil
	}
	allowed, err := TranslatorTaskKeyIDs(ctx, db, actor, projectID, locale, keyIDs)
	if err != nil {
		return err
	}
	for _, id := range keyIDs {
		if !allowed[CanonicalID(id)] {
			return outsideAssignedTaskFailure()
		}
	}
	return nil
}

// HoldTranslatorSaveToTasks refuses a save whose own string is outside the actor's open tasks in
// the language, and drops the identical copies of it that are outside them: a save to a group
// changes only the copies the person may change.
func HoldTranslatorSaveToTasks(ctx context.Context, db DB, actor Actor, projectID, locale, keyID string, keyIDs []string) ([]string, error) {
	if !actor.WritesOnlyThroughTasks() {
		return keyIDs, nil
	}
	allowed, err := TranslatorTaskKeyIDs(ctx, db, actor, projectID, locale, append([]string{keyID}, keyIDs...))
	if err != nil {
		return nil, err
	}
	if !allowed[CanonicalID(keyID)] {
		return nil, outsideAssignedTaskFailure()
	}
	kept := make([]string, 0, len(keyIDs))
	for _, id := range keyIDs {
		if allowed[CanonicalID(id)] {
			kept = append(kept, id)
		}
	}
	return kept, nil
}
