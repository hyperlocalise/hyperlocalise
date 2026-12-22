package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// deleteTranslation removes a string's translation in one locale, so the locale reads as
// untranslated again. The translation's revision history goes with it. A locked string or a
// protected branch refuses the delete, a translator needs an open task on the string, and an approved translation needs translations:approve,
// as editing it does.
func (s *postgresStore) deleteTranslation(ctx context.Context, actor principal, projectID, stringID, locale string) error {
	return s.withSharedNativeProject(ctx, actor, projectID, func(tx pgx.Tx, scope projectScope) error {
		if !scope.allows(projectGrantEdit, locale) {
			return errLocaleForbidden
		}
		if _, err := lockString(ctx, tx, actor, scope, stringID); err != nil {
			return err
		}
		if err := requireOwnTask(ctx, tx, actor, scope, stringID, locale); err != nil {
			return err
		}
		if err := rejectProtectedStrings(ctx, tx, scope, []string{stringID}); err != nil {
			return err
		}
		if err := rejectIfStringLocked(ctx, tx, actor, scope, stringID, locale); err != nil {
			return err
		}
		var translationID, status string
		err := tx.QueryRow(ctx, `SELECT id, status::text FROM project_translations
			WHERE organization_id = $1 AND project_id = $2 AND translation_key_id = $3 AND target_locale = $4
			FOR UPDATE`, actor.OrganizationID, scope.ID, stringID, locale).Scan(&translationID, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return errTranslationNotFound
		}
		if err != nil {
			return fmt.Errorf("lock translation: %w", err)
		}
		if status == "approved" && (!contains(actor.Permissions, "translations:approve") || !scope.allows(projectGrantApprove, locale)) {
			return errApprovalForbidden
		}
		if _, err := tx.Exec(ctx, `DELETE FROM project_translations WHERE id = $1`, translationID); err != nil {
			return fmt.Errorf("delete translation: %w", err)
		}
		return nil
	})
}
