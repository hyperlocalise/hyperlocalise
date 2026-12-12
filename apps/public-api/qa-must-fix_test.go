package main

import (
	"testing"

	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
	"github.com/stretchr/testify/require"
)

const mustFixPlaceholderPolicy = `{"placeholder_mismatch":{"enabled":true,"severity":"error","dismissible":false}}`

func TestTranslationWritesRefuseMustFixFailures(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.exec(t, `UPDATE projects SET qa_check_policy = $2::jsonb WHERE id = $1`, f.project, mustFixPlaceholderPolicy)
	f.sourceFile(t, "en.json")
	greet := f.createString(t, "en.json", "greet", "Hello {name}", nil)
	bye := f.createString(t, "en.json", "bye", "Bye {name}", nil)

	_, err := f.store.putTranslation(ctx, f.actor, f.project, greet.ID, "fr", translationWrite{Text: "Bonjour", Status: "draft"})
	require.ErrorIs(t, err, errQAMustFixFailed)
	_, err = f.store.putTranslation(ctx, f.actor, f.project, greet.ID, "fr", translationWrite{Text: "Bonjour {name}", Status: "draft"})
	require.NoError(t, err)

	// Bulk approve leaves a failing translation waiting for review.
	f.translation(t, bye.ID, "fr", "Au revoir", "needs_review")
	approved, err := f.store.reviewTranslations(ctx, f.actor, f.project, stringSelector{Keys: []string{"greet", "bye"}}, nil, reviewApprove)
	require.NoError(t, err)
	require.Equal(t, 1, approved)
	require.Equal(t, "approved", f.status(t, greet.ID, "fr"))
	require.Equal(t, "needs_review", f.status(t, bye.ID, "fr"))

	counts, err := f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale:   "de",
		FilePath: ptr("en.json"),
		Rows:     []editor_export.Row{{Key: "greet", TargetText: "Hallo {name}"}, {Key: "bye", TargetText: "Tschüss"}},
	})
	require.NoError(t, err)
	require.Equal(t, 1, counts.Imported)
	require.Equal(t, 1, counts.QAMustFix)
	require.Equal(t, 1, counts.Skipped)
	_, err = f.store.getStringTranslation(ctx, f.actor, f.project, bye.ID, "de")
	require.ErrorIs(t, err, errTranslationNotFound)
}

func TestChangingAnApprovedTranslationNeedsApprove(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	home := f.createString(t, "", "home", "Home", nil)
	_, err := f.store.putTranslation(ctx, f.actor, f.project, home.ID, "fr", translationWrite{Text: "Accueil", Status: "approved"})
	require.NoError(t, err)

	editor := f.actor
	editor.Permissions = []string{"strings:read", "strings:write"}
	_, err = f.store.putTranslation(ctx, editor, f.project, home.ID, "fr", translationWrite{Text: "Maison", Status: "approved"})
	require.ErrorIs(t, err, errApprovalForbidden)
	_, err = f.store.putTranslation(ctx, editor, f.project, home.ID, "fr", translationWrite{Text: "Accueil", Status: "needs_review"})
	require.ErrorIs(t, err, errApprovalForbidden)
	require.Equal(t, "approved", f.status(t, home.ID, "fr"))

	// Unapproved translations stay open to editors.
	_, err = f.store.putTranslation(ctx, editor, f.project, home.ID, "de", translationWrite{Text: "Start", Status: "draft"})
	require.NoError(t, err)
	_, err = f.store.putTranslation(ctx, editor, f.project, home.ID, "de", translationWrite{Text: "Startseite", Status: "needs_review"})
	require.NoError(t, err)
}
