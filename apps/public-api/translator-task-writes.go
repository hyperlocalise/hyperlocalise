package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
	"github.com/jackc/pgx/v5"
)

var errOutsideAssignedTask = errors.New("the string is not part of an open task of this person's")

// requireOwnTask refuses a write to a string's translation when the key's owner is a translator
// and no open task they own covers the string in the language. Other roles are not held to tasks.
// Keep in step with requireTranslatorTaskKeys in apps/go-svc/editor-cat-task-writes.go.
func requireOwnTask(ctx context.Context, tx pgx.Tx, actor principal, scope projectScope, stringID, locale string) error {
	if actor.Role != "translator" {
		return nil
	}
	var covered bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (`+taskaudience.OwnedTaskKeysSQL()+`)`,
		actor.OrganizationID, scope.ID, actor.UserID, locale, []string{stringID}).Scan(&covered); err != nil {
		return fmt.Errorf("check translator task: %w", err)
	}
	if !covered {
		return errOutsideAssignedTask
	}
	return nil
}
