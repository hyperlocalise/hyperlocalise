package main

import (
	"testing"

	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
	"github.com/stretchr/testify/require"
)

func TestBilingualRoundTripDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	title := f.createString(t, "en.json", "home.title", "Home", nil)
	short := f.createString(t, "en.json", "home.cta", "Go", ptr(3))
	locked := f.createString(t, "en.json", "home.locked", "Locked", nil)
	loose := f.createString(t, "", "loose", "Loose", nil)
	_, err := f.store.putTranslation(ctx, f.actor, f.project, title.ID, "fr", translationWrite{Text: "Maison", Status: "draft"})
	require.NoError(t, err)
	f.exec(t, `INSERT INTO project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id)
		VALUES ($1, $2, 'fr', $3)`, f.actor.OrganizationID, f.project, locked.ID)

	rows, err := f.store.exportBilingualRows(ctx, f.actor, f.project, bilingualExportQuery{Locale: "fr"})
	require.NoError(t, err)
	require.Equal(t, []editor_export.Row{
		{Key: "loose", SourceText: "Loose", SourceLocale: "en", TargetLocale: "fr"},
		{Key: "home.cta", SourceText: "Go", SourceLocale: "en", TargetLocale: "fr", SourcePath: "en.json"},
		{Key: "home.locked", SourceText: "Locked", SourceLocale: "en", TargetLocale: "fr", SourcePath: "en.json"},
		{Key: "home.title", SourceText: "Home", TargetText: "Maison", SourceLocale: "en", TargetLocale: "fr", SourcePath: "en.json", Origin: "human"},
	}, rows)

	rows, err = f.store.exportBilingualRows(ctx, f.actor, f.project, bilingualExportQuery{Locale: "fr", FilePath: ptr("en.json")})
	require.NoError(t, err)
	require.Len(t, rows, 3)

	_, err = f.store.exportBilingualRows(ctx, f.actor, f.project, bilingualExportQuery{Locale: "ja"})
	require.ErrorIs(t, err, errLocaleNotInProject)

	counts, err := f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale: "fr",
		Rows: []editor_export.Row{
			{Key: "home.title", TargetText: "Accueil", SourcePath: "en.json"},
			{Key: "home.cta", TargetText: "Allez-y", SourcePath: "en.json"},
			{Key: "home.locked", TargetText: "Verrou", SourcePath: "en.json"},
			{Key: "missing", TargetText: "Absent", SourcePath: "en.json"},
			{Key: "loose", TargetText: "Libre"},
			{Key: "home.title", TargetText: "Bonjour", TargetLocale: "de", SourcePath: "en.json"},
		},
	})
	require.NoError(t, err)
	require.Equal(t, bilingualImportCounts{
		Matched:               4,
		Imported:              2,
		Skipped:               4,
		Files:                 2,
		MaxLengthExceeded:     1,
		MaxLengthExceededKeys: []string{"home.cta"},
	}, counts)
	events := f.activities(t, "file_translations_imported")
	require.Len(t, events, 1)
	require.Equal(t, f.project+":en.json", events[0].TargetID)
	require.Equal(t, "file", events[0].TargetKind)
	require.Equal(t, map[string]any{"fileName": "en.json", "name": "en.json", "projectId": f.project, "sourcePath": "en.json", "targetLocale": "fr"}, events[0].Payload)

	saved, err := f.store.getStringTranslation(ctx, f.actor, f.project, title.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Accueil", saved.Text)
	require.Equal(t, "approved", saved.Status)
	require.Equal(t, "import", saved.Provenance)
	require.Equal(t, f.actor.UserID, *saved.ReviewedByUserID)

	saved, err = f.store.getStringTranslation(ctx, f.actor, f.project, loose.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Libre", saved.Text)

	_, err = f.store.getStringTranslation(ctx, f.actor, f.project, short.ID, "fr")
	require.ErrorIs(t, err, errTranslationNotFound)
	_, err = f.store.getStringTranslation(ctx, f.actor, f.project, locked.ID, "fr")
	require.ErrorIs(t, err, errTranslationNotFound)

	var revisions int
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM project_translation_revisions WHERE translation_key_id = $1`, title.ID).Scan(&revisions))
	// putTranslation's revision, then the import's.
	require.Equal(t, 2, revisions)

	// The same file again changes nothing and records no revision.
	counts, err = f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale:   "fr",
		FilePath: ptr("en.json"),
		Rows:     []editor_export.Row{{Key: "home.title", TargetText: "Accueil"}},
	})
	require.NoError(t, err)
	require.Equal(t, bilingualImportCounts{Matched: 1, Unchanged: 1, Files: 1}, counts)
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM project_translation_revisions WHERE translation_key_id = $1`, title.ID).Scan(&revisions))
	require.Equal(t, 2, revisions)

	_, err = f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale:   "fr",
		FilePath: ptr("nope.json"),
		Rows:     []editor_export.Row{{Key: "home.title", TargetText: "Accueil"}},
	})
	require.ErrorIs(t, err, errSourceFileNotFound)
}

// HL-1065: a file with one corrected row approves that row only. Rows whose text matches the
// current translation keep their status and origin, whatever that status is.
func TestBilingualImportLeavesUnchangedRowsAlone(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	title := f.createString(t, "en.json", "home.title", "Home", nil)
	cta := f.createString(t, "en.json", "home.cta", "Start", nil)
	_, err := f.store.putTranslation(ctx, f.actor, f.project, title.ID, "fr", translationWrite{Text: "Maison", Status: "draft"})
	require.NoError(t, err)
	_, err = f.store.putTranslation(ctx, f.actor, f.project, cta.ID, "fr", translationWrite{Text: "Commence", Status: "draft"})
	require.NoError(t, err)

	counts, err := f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale:   "fr",
		FilePath: ptr("en.json"),
		Rows: []editor_export.Row{
			{Key: "home.title", TargetText: "Maison"},
			{Key: "home.cta", TargetText: "Commencer"},
		},
	})
	require.NoError(t, err)
	require.Equal(t, bilingualImportCounts{Matched: 2, Imported: 1, Unchanged: 1, Files: 1}, counts)

	untouched, err := f.store.getStringTranslation(ctx, f.actor, f.project, title.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Maison", untouched.Text)
	require.Equal(t, "draft", untouched.Status)
	require.Nil(t, untouched.ReviewedByUserID)

	corrected, err := f.store.getStringTranslation(ctx, f.actor, f.project, cta.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Commencer", corrected.Text)
	require.Equal(t, "approved", corrected.Status)
}

func TestBilingualImportKeepsWindowsLineBreaks(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	title := f.createString(t, "en.json", "home.title", "Home\r\npage", nil)
	_, err := f.store.putTranslation(ctx, f.actor, f.project, title.ID, "fr", translationWrite{Text: "Page\r\nd'accueil", Status: "needs_review"})
	require.NoError(t, err)

	importText := func(text string, status bilingualImportStatus) bilingualImportCounts {
		t.Helper()
		counts, err := f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
			Locale:   "fr",
			FilePath: ptr("en.json"),
			Status:   status,
			Rows:     []editor_export.Row{{Key: "home.title", TargetText: text}},
		})
		require.NoError(t, err)
		return counts
	}
	requireSaved := func(text, status string) {
		t.Helper()
		saved, err := f.store.getStringTranslation(ctx, f.actor, f.project, title.ID, "fr")
		require.NoError(t, err)
		require.Equal(t, text, saved.Text)
		require.Equal(t, status, saved.Status)
	}

	// The file readers return LF, so an untouched row differs from the stored text only there.
	require.Equal(t, bilingualImportCounts{Matched: 1, Unchanged: 1, Files: 1}, importText("Page\nd'accueil", bilingualImportStatusApproveChanged))
	requireSaved("Page\r\nd'accueil", "needs_review")

	// Approving every row approves the stored text.
	require.Equal(t, bilingualImportCounts{Matched: 1, Imported: 1, Files: 1}, importText("Page\nd'accueil", bilingualImportStatusApproved))
	requireSaved("Page\r\nd'accueil", "approved")

	require.Equal(t, bilingualImportCounts{Matched: 1, Imported: 1, Files: 1}, importText("Accueil\ndu site", bilingualImportStatusApproveChanged))
	requireSaved("Accueil\ndu site", "approved")
}

func TestBilingualImportStatusModesAndMaxLengthOverride(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	title := f.createString(t, "en.json", "home.title", "Home", nil)
	short := f.createString(t, "en.json", "home.cta", "Go", ptr(3))
	_, err := f.store.putTranslation(ctx, f.actor, f.project, title.ID, "fr", translationWrite{Text: "Maison", Status: "needs_review"})
	require.NoError(t, err)

	// status=needs_review saves changed rows as needs_review (no reviewer) and allows maxLength override.
	counts, err := f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale:               "fr",
		FilePath:             ptr("en.json"),
		Status:               bilingualImportStatusNeedsReview,
		AllowExceedMaxLength: true,
		Rows: []editor_export.Row{
			{Key: "home.title", TargetText: "Maison"},
			{Key: "home.cta", TargetText: "Allez-y"},
		},
	})
	require.NoError(t, err)
	require.Equal(t, bilingualImportCounts{Matched: 2, Imported: 1, Unchanged: 1, Files: 1}, counts)

	savedShort, err := f.store.getStringTranslation(ctx, f.actor, f.project, short.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Allez-y", savedShort.Text)
	require.Equal(t, "needs_review", savedShort.Status)
	require.Nil(t, savedShort.ReviewedByUserID)

	// status=approved promotes unchanged needs_review rows to approved, and re-running leaves approved rows unchanged.
	counts, err = f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale:               "fr",
		FilePath:             ptr("en.json"),
		Status:               bilingualImportStatusApproved,
		AllowExceedMaxLength: true,
		Rows: []editor_export.Row{
			{Key: "home.title", TargetText: "Maison"},
			{Key: "home.cta", TargetText: "Allez-y"},
		},
	})
	require.NoError(t, err)
	require.Equal(t, bilingualImportCounts{Matched: 2, Imported: 2, Files: 1}, counts)

	approvedTitle, err := f.store.getStringTranslation(ctx, f.actor, f.project, title.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "approved", approvedTitle.Status)
	require.Equal(t, f.actor.UserID, *approvedTitle.ReviewedByUserID)

	counts, err = f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale:               "fr",
		FilePath:             ptr("en.json"),
		Status:               bilingualImportStatusApproved,
		AllowExceedMaxLength: true,
		Rows: []editor_export.Row{
			{Key: "home.title", TargetText: "Maison"},
			{Key: "home.cta", TargetText: "Allez-y"},
		},
	})
	require.NoError(t, err)
	require.Equal(t, bilingualImportCounts{Matched: 2, Unchanged: 2, Files: 1}, counts)
}

func TestBilingualImportStaysOnNamedBranch(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	main := f.createString(t, "en.json", "home.title", "Home", nil)

	var cloneFile string
	require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO repository_source_files
		(organization_id, project_id, source_path, branch_name)
		VALUES ($1, $2, 'en.json', 'feature-checkout') RETURNING id`,
		f.actor.OrganizationID, f.project).Scan(&cloneFile))
	var clone string
	require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO project_translation_keys
		(organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, branch_name, imported_source_text)
		SELECT organization_id, project_id, $1, key, source_text, normalized_source_text, 'feature-checkout', imported_source_text
		FROM project_translation_keys WHERE id = $2
		RETURNING id`, cloneFile, main.ID).Scan(&clone))

	rows, err := f.store.exportBilingualRows(ctx, f.actor, f.project, bilingualExportQuery{Locale: "fr"})
	require.NoError(t, err)
	require.Equal(t, []editor_export.Row{
		{Key: "home.title", SourceText: "Home", SourceLocale: "en", TargetLocale: "fr", SourcePath: "en.json"},
	}, rows)

	rows, err = f.store.exportBilingualRows(ctx, f.actor, f.project, bilingualExportQuery{Locale: "fr", Branch: "feature-checkout"})
	require.NoError(t, err)
	require.Equal(t, []editor_export.Row{
		{Key: "home.title", SourceText: "Home", SourceLocale: "en", TargetLocale: "fr", SourcePath: "en.json"},
	}, rows)

	counts, err := f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale: "fr",
		Branch: "feature-checkout",
		Rows:   []editor_export.Row{{Key: "home.title", TargetText: "Accueil", SourcePath: "en.json"}},
	})
	require.NoError(t, err)
	require.Equal(t, bilingualImportCounts{Matched: 1, Imported: 1, Files: 1}, counts)

	saved, err := f.store.getStringTranslation(ctx, f.actor, f.project, clone, "fr")
	require.NoError(t, err)
	require.Equal(t, "Accueil", saved.Text)
	_, err = f.store.getStringTranslation(ctx, f.actor, f.project, main.ID, "fr")
	require.ErrorIs(t, err, errTranslationNotFound)

	counts, err = f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale:   "fr",
		FilePath: ptr("en.json"),
		Rows:     []editor_export.Row{{Key: "home.title", TargetText: "Maison"}},
	})
	require.NoError(t, err)
	require.Equal(t, bilingualImportCounts{Matched: 1, Imported: 1, Files: 1}, counts)

	saved, err = f.store.getStringTranslation(ctx, f.actor, f.project, main.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Maison", saved.Text)
	saved, err = f.store.getStringTranslation(ctx, f.actor, f.project, clone, "fr")
	require.NoError(t, err)
	require.Equal(t, "Accueil", saved.Text)

	_, err = f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale:   "fr",
		FilePath: ptr("en.json"),
		Branch:   "missing-branch",
		Rows:     []editor_export.Row{{Key: "home.title", TargetText: "Accueil"}},
	})
	require.ErrorIs(t, err, errSourceFileNotFound)
}

func TestBilingualImportRejectsProtectedBranch(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	title := f.createString(t, "en.json", "home.title", "Home", nil)
	f.exec(t, `UPDATE project_branches SET is_protected = true WHERE project_id = $1 AND name = 'main'`, f.project)

	_, err := f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale: "fr",
		Rows:   []editor_export.Row{{Key: "home.title", TargetText: "Accueil", SourcePath: "en.json"}},
	})
	require.ErrorIs(t, err, errProtectedBranch)
	_, err = f.store.getStringTranslation(ctx, f.actor, f.project, title.ID, "fr")
	require.ErrorIs(t, err, errTranslationNotFound)
}

func TestBilingualInlineTagsDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "terms.html")
	const open, closeTag = "\x1eHLHTPH_0A1B2C3D4E5F_0\x1f", "\x1eHLHTPH_9F8E7D6C5B4A_1\x1f"
	link := f.createString(t, "terms.html", "html.p", "Read the "+open+"terms"+closeTag+".", nil)
	other := f.createString(t, "terms.html", "html.p.2", "See "+open+"more"+closeTag, nil)
	f.exec(t, `UPDATE project_translation_keys SET inline_tags = $2::jsonb WHERE id = $1`,
		link.ID, `{"HLHTPH_0A1B2C3D4E5F_0":"<a href=\"/terms\">","HLHTPH_9F8E7D6C5B4A_1":"</a>"}`)

	rows, err := f.store.exportBilingualRows(ctx, f.actor, f.project, bilingualExportQuery{Locale: "fr"})
	require.NoError(t, err)
	require.Len(t, rows, 2)
	require.Equal(t, map[string]string{"HLHTPH_0A1B2C3D4E5F_0": `<a href="/terms">`, "HLHTPH_9F8E7D6C5B4A_1": "</a>"}, rows[0].InlineTags)
	require.Nil(t, rows[1].InlineTags)

	counts, err := f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale: "fr",
		Rows: []editor_export.Row{
			{Key: "html.p", TargetText: "Lisez les " + open + "conditions" + closeTag + ".", SourcePath: "terms.html"},
			// The closing tag was deleted: the file would show the source, so the row is skipped.
			{Key: "html.p.2", TargetText: "Voir " + open + "plus", SourcePath: "terms.html"},
		},
	})
	require.NoError(t, err)
	require.Equal(t, bilingualImportCounts{Matched: 2, Imported: 1, Skipped: 1, Files: 1, TagMismatch: 1, TagMismatchKeys: []string{"html.p.2"}}, counts)
	saved, err := f.store.getStringTranslation(ctx, f.actor, f.project, link.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Lisez les "+open+"conditions"+closeTag+".", saved.Text)
	_, err = f.store.getStringTranslation(ctx, f.actor, f.project, other.ID, "fr")
	require.ErrorIs(t, err, errTranslationNotFound)
}
