package projectmemory

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestApprovedUnitsNameTheirReviewer(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	memoryID := scope.MustMemory(t, "", "Product")
	keyID, translationID := uuid.NewString(), uuid.NewString()
	approvedAt := time.Date(2026, 12, 3, 9, 0, 0, 0, time.UTC)
	_, err := scope.Pool.Exec(t.Context(), `insert into project_translation_keys (id, organization_id, project_id, key, source_text, normalized_source_text)
		values ($1, $2, $3, 'save', 'Save', 'Save')`, keyID, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `insert into project_translations (id, organization_id, project_id, translation_key_id, target_locale, text, status, reviewed_by_user_id, reviewed_at)
		values ($1, $2, $3, $4, 'fr', 'Enregistrer', 'approved', $5, $6)`, translationID, scope.OrganizationID, scope.ProjectID, keyID, scope.UserID, approvedAt)
	require.NoError(t, err)

	type unit struct {
		text                 string
		reviewer, modifiedBy *string
		reviewedAt           *time.Time
	}
	stored := func() (u unit) {
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select target_text, reviewed_by_user_id::text, modified_by_user_id::text, reviewed_at from memory_entries where memory_id = $1`, memoryID).
			Scan(&u.text, &u.reviewer, &u.modifiedBy, &u.reviewedAt))
		return u
	}

	_, entries, err := TranslationEntries(t.Context(), scope.Pool, scope.OrganizationID, scope.ProjectID, []string{translationID})
	require.NoError(t, err)
	_, promoted, err := ApprovedEntries(t.Context(), scope.Pool, scope.OrganizationID, scope.ProjectID, PromoteScope{})
	require.NoError(t, err)
	require.Equal(t, entries, promoted, "a promotion names the same reviewer")
	_, err = UpsertApproved(t.Context(), scope.Pool, memoryID, "en", entries)
	require.NoError(t, err)
	first := stored()
	require.Equal(t, scope.UserID, *first.reviewer)
	require.True(t, approvedAt.Equal(*first.reviewedAt))

	// The next text was approved by nobody we know, so the unit no longer names the first reviewer.
	entries[0].TargetText, entries[0].ReviewedBy, entries[0].ReviewedAt = "Sauvegarder", nil, nil
	_, err = UpsertApproved(t.Context(), scope.Pool, memoryID, "en", entries)
	require.NoError(t, err)
	require.Equal(t, unit{text: "Sauvegarder"}, stored())
}
