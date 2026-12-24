package main

import (
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/stretchr/testify/require"
)

func (f dbFixture) translation(t *testing.T, stringID, locale, text, status string) {
	t.Helper()
	f.exec(t, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
		VALUES ($1, $2, $3, $4, $5, $6)`, f.actor.OrganizationID, f.project, stringID, locale, text, status)
}

func (f dbFixture) status(t *testing.T, stringID, locale string) string {
	t.Helper()
	var status string
	require.NoError(t, f.pool.QueryRow(t.Context(), `SELECT status::text FROM project_translations
		WHERE translation_key_id = $1 AND target_locale = $2`, stringID, locale).Scan(&status))
	return status
}

// keyJob inserts an open key job on the given strings and returns its id.
func (f dbFixture) keyJob(t *testing.T, locales string, stringIDs ...string) string {
	t.Helper()
	id := "job_" + uuid.NewString()
	f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, created_by_user_id, kind, status, input_payload)
		VALUES ($1, $2, $3, $4, 'proofread', 'waiting_for_review', jsonb_build_object('sourceLocale', 'en', 'targetLocales', $5::jsonb))`,
		id, f.actor.OrganizationID, f.project, f.actor.UserID, locales)
	f.exec(t, `INSERT INTO translation_job_details (job_id, type) VALUES ($1, 'keys')`, id)
	for _, stringID := range stringIDs {
		f.exec(t, `INSERT INTO translation_job_keys (job_id, translation_key_id) VALUES ($1, $2)`, id, stringID)
	}
	return id
}

func TestBulkUpdateStringsDB(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	a := f.createString(t, "", "checkout.title", "Checkout", nil)
	b := f.createString(t, "", "checkout.cta", "Pay", nil)
	f.createString(t, "", "home.title", "Home", nil)

	link := "https://figma.com/file/abc"
	updated, err := f.store.bulkUpdateStrings(ctx, f.actor, f.project, stringBulkUpdate{
		Select: stringSelector{StringIDs: []string{a.ID, b.ID}}, AddTags: []string{"release-7", "checkout"},
		DesignURL: optionalString{Set: true, Value: &link},
	})
	require.NoError(t, err)
	require.Equal(t, 2, updated)

	items, total, err := f.store.listStrings(ctx, f.actor, f.project, stringFilters{Tags: []string{"checkout", "release-7"}, Limit: 10})
	require.NoError(t, err)
	require.Equal(t, 2, total)
	require.Equal(t, []string{"checkout", "release-7"}, items[0].Tags)
	require.Equal(t, link, *items[0].DesignURL)

	// Nothing changes the second time, so nothing is counted or logged.
	updated, err = f.store.bulkUpdateStrings(ctx, f.actor, f.project, stringBulkUpdate{
		Select: stringSelector{Tags: []string{"checkout"}}, AddTags: []string{"checkout"},
	})
	require.NoError(t, err)
	require.Zero(t, updated)
	require.Len(t, f.activities(t, "project_strings_updated"), 1)

	updated, err = f.store.bulkUpdateStrings(ctx, f.actor, f.project, stringBulkUpdate{
		Select: stringSelector{Keys: []string{"checkout.cta"}}, RemoveTags: []string{"checkout"},
		DesignURL: optionalString{Set: true},
	})
	require.NoError(t, err)
	require.Equal(t, 1, updated)
	got, err := f.store.getString(ctx, f.actor, f.project, b.ID)
	require.NoError(t, err)
	require.Equal(t, []string{"release-7"}, got.Tags)
	require.Nil(t, got.DesignURL)

	_, err = f.store.bulkUpdateStrings(ctx, f.actor, f.project, stringBulkUpdate{
		Select: stringSelector{Keys: []string{"missing"}}, AddTags: []string{"x"},
	})
	require.ErrorIs(t, err, errNoStringsMatched)

	// A tag can pick more strings than a call may change.
	f.exec(t, `INSERT INTO project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text, tags)
		SELECT $1, $2, 'bulk.' || n, 'x', 'x', '{bulk}' FROM generate_series(1, $3::int) n`,
		f.actor.OrganizationID, f.project, maxSelectedStrings+1)
	_, err = f.store.bulkUpdateStrings(ctx, f.actor, f.project, stringBulkUpdate{
		Select: stringSelector{Tags: []string{"bulk"}}, AddTags: []string{"x"},
	})
	require.ErrorIs(t, err, errTooManyStringsSelected)
}

func TestReviewTranslationsDB(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	maxLength := 5
	a := f.createString(t, "", "a", "A", nil)
	b := f.createString(t, "", "b", "B", &maxLength)
	c := f.createString(t, "", "c", "C", nil)
	d := f.createString(t, "", "d", "D", nil)
	f.exec(t, `UPDATE project_translation_keys SET tags = '{release-7}' WHERE id = ANY($1::uuid[])`, []string{a.ID, b.ID, c.ID, d.ID})
	f.translation(t, a.ID, "fr", "Un", "needs_review")
	f.translation(t, a.ID, "de", "Ein", "draft")
	f.translation(t, b.ID, "fr", "Beaucoup trop long", "needs_review")
	f.translation(t, c.ID, "fr", "Ce", "rejected")
	f.translation(t, c.ID, "de", "   ", "draft")
	f.translation(t, d.ID, "fr", " ", "needs_review")

	approved, err := f.store.reviewTranslations(ctx, f.actor, f.project, stringSelector{Tags: []string{"release-7"}}, nil, reviewApprove)
	require.NoError(t, err)
	require.Equal(t, 2, approved)
	require.Equal(t, "approved", f.status(t, a.ID, "fr"))
	require.Equal(t, "approved", f.status(t, a.ID, "de"))
	require.Equal(t, "needs_review", f.status(t, b.ID, "fr"), "over max length")
	require.Equal(t, "rejected", f.status(t, c.ID, "fr"))
	require.Equal(t, "draft", f.status(t, c.ID, "de"), "blank draft")
	require.Equal(t, "needs_review", f.status(t, d.ID, "fr"), "blank translation waiting for review")
	var reviewer string
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT reviewed_by_user_id::text FROM project_translations
		WHERE translation_key_id = $1 AND target_locale = 'fr'`, a.ID).Scan(&reviewer))
	require.Equal(t, f.actor.UserID, reviewer)

	f.exec(t, `INSERT INTO project_cat_segment_locks (organization_id, project_id, external_string_id, target_locale, locked_by_user_id)
		VALUES ($1, $2, $3, 'de', $4)`, f.actor.OrganizationID, f.project, a.ID, f.actor.UserID)
	sentBack, err := f.store.reviewTranslations(ctx, f.actor, f.project, stringSelector{Keys: []string{"a"}}, nil, reviewSendToReview)
	require.NoError(t, err)
	require.Equal(t, 1, sentBack)
	require.Equal(t, "needs_review", f.status(t, a.ID, "fr"))
	require.Equal(t, "approved", f.status(t, a.ID, "de"), "locked segment")

	var revisions int
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM project_translation_revisions
		WHERE translation_key_id = $1 AND target_locale = 'fr'`, a.ID).Scan(&revisions))
	require.Equal(t, 3, revisions, "baseline, approve, send to review")

	_, err = f.store.reviewTranslations(ctx, f.actor, f.project, stringSelector{Keys: []string{"a"}}, []string{"ja"}, reviewApprove)
	require.ErrorIs(t, err, errLocaleNotInProject)

	approved, err = f.store.reviewTranslations(ctx, f.actor, f.project, stringSelector{Keys: []string{"a"}}, []string{"FR"}, reviewApprove)
	require.NoError(t, err)
	require.Equal(t, 1, approved)
	require.Equal(t, "approved", f.status(t, a.ID, "fr"))
}

func TestKeyJobsDB(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	a := f.createString(t, "en.json", "a", "A", nil)
	b := f.createString(t, "en.json", "b", "B", nil)
	c := f.createString(t, "en.json", "c", "C", nil)
	// A string in no file can't join a key job: the content editor can't show it.
	f.createString(t, "", "loose", "Loose", nil)
	f.exec(t, `UPDATE project_translation_keys SET is_hidden = true WHERE id = $1`, c.ID)
	jobID := f.keyJob(t, `["fr"]`, a.ID)
	f.translation(t, a.ID, "fr", "Un", "approved")
	f.translation(t, b.ID, "fr", "Bé", "needs_review")

	added, err := f.store.addJobStrings(ctx, f.actor, jobID, stringSelector{Keys: []string{"a", "b", "c", "loose"}})
	require.NoError(t, err)
	require.Equal(t, 1, added, "a is already in, c is hidden, loose has no file")

	f.translation(t, a.ID, "de", "Abgelehnt", "rejected")
	locales, err := f.store.addJobLocale(ctx, f.actor, jobID, "de")
	require.NoError(t, err)
	require.Equal(t, []jobLocaleProgress{
		{Locale: "fr", TotalStrings: 2, TranslatedStrings: 2, ApprovedStrings: 1, NeedsReviewStrings: 1},
		{Locale: "de", TotalStrings: 2},
	}, locales)
	_, err = f.store.addJobLocale(ctx, f.actor, jobID, "ja")
	require.ErrorIs(t, err, errLocaleNotInProject)

	// A key hidden after joining stays in the job but leaves its progress.
	f.exec(t, `UPDATE project_translation_keys SET is_hidden = true WHERE id = $1`, b.ID)
	locales, err = f.store.jobLocales(ctx, f.actor, jobID)
	require.NoError(t, err)
	require.Equal(t, 1, locales[0].TotalStrings)
	items, total, err := f.store.listJobStrings(ctx, f.actor, jobID, 10, 0)
	require.NoError(t, err)
	require.Equal(t, 2, total)
	require.Len(t, items, 2)

	removed, err := f.store.removeJobStrings(ctx, f.actor, jobID, stringSelector{StringIDs: []string{b.ID}})
	require.NoError(t, err)
	require.Equal(t, 1, removed)
	_, err = f.store.removeJobStrings(ctx, f.actor, jobID, stringSelector{StringIDs: []string{a.ID}})
	require.ErrorIs(t, err, errKeyJobNeedsStrings)

	locales, err = f.store.removeJobLocale(ctx, f.actor, jobID, "fr")
	require.NoError(t, err)
	require.Equal(t, "de", locales[0].Locale)
	_, err = f.store.removeJobLocale(ctx, f.actor, jobID, "de")
	require.ErrorIs(t, err, errKeyJobNeedsLocale)

	f.exec(t, `UPDATE jobs SET status = 'succeeded' WHERE id = $1`, jobID)
	_, err = f.store.addJobStrings(ctx, f.actor, jobID, stringSelector{Keys: []string{"b"}})
	require.ErrorIs(t, err, errKeyJobClosed)
	_, err = f.store.jobLocales(ctx, f.actor, jobID)
	require.NoError(t, err, "a finished job can still be read")

	_, err = f.store.jobLocales(ctx, f.actor, "job_missing")
	require.ErrorIs(t, err, errJobNotFound)
}

func TestAddJobStringsKeepsToTheJobsBranch(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	branchFile := f.sourceFile(t, "feature-checkout/en.json")
	onMain := f.createString(t, "en.json", "a", "A", nil)
	b := f.createString(t, "en.json", "b", "B", nil)
	branchString := func(key string) string {
		var id string
		require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO project_translation_keys
			(organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, branch_name, imported_source_text)
			VALUES ($1, $2, $3, $4, 'X', 'x', 'feature-checkout', 'X') RETURNING id`,
			f.actor.OrganizationID, f.project, branchFile, key).Scan(&id))
		return id
	}
	branchA, branchB := branchString("a"), branchString("b")

	mainJob := f.keyJob(t, `["fr"]`, onMain.ID)
	added, err := f.store.addJobStrings(ctx, f.actor, mainJob, stringSelector{Keys: []string{"b"}})
	require.NoError(t, err)
	require.Equal(t, 1, added, "b on main only")
	_, err = f.store.addJobStrings(ctx, f.actor, mainJob, stringSelector{StringIDs: []string{branchB}})
	require.ErrorIs(t, err, errNoStringsMatched)

	// This job records no branch, as jobs made before the branch was recorded do.
	branchJob := f.keyJob(t, `["fr"]`, branchA)
	added, err = f.store.addJobStrings(ctx, f.actor, branchJob, stringSelector{Keys: []string{"b"}})
	require.NoError(t, err)
	require.Equal(t, 1, added)
	items, _, err := f.store.listJobStrings(ctx, f.actor, branchJob, 10, 0)
	require.NoError(t, err)
	require.ElementsMatch(t, []string{branchA, branchB}, []string{items[0].ID, items[1].ID})
	require.NotContains(t, []string{items[0].ID, items[1].ID}, b.ID)
}

func TestKeyTaskChangesRefuseStringsOfAnotherTask(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	a := f.createString(t, "en.json", "a", "A", nil)
	b := f.createString(t, "en.json", "b", "B", nil)
	first := f.keyJob(t, `["fr"]`, a.ID)
	second := f.keyJob(t, `["fr"]`, b.ID)
	third := f.keyJob(t, `["de"]`, a.ID)

	var clash nativejob.StringsInActiveTaskError
	_, err := f.store.addJobStrings(ctx, f.actor, second, stringSelector{Keys: []string{"a"}})
	require.ErrorAs(t, err, &clash)
	require.Equal(t, []string{first}, clash.JobIDs)
	_, total, err := f.store.listJobStrings(ctx, f.actor, second, 10, 0)
	require.NoError(t, err)
	require.Equal(t, 1, total, "nothing was added")

	_, err = f.store.addJobLocale(ctx, f.actor, third, "fr")
	require.ErrorAs(t, err, &clash)
	require.Equal(t, []string{first}, clash.JobIDs)
	locales, err := f.store.jobLocales(ctx, f.actor, third)
	require.NoError(t, err)
	require.Len(t, locales, 1, "no language was added")

	// Once the other task is finished, both changes go through.
	f.exec(t, `UPDATE jobs SET status = 'succeeded' WHERE id = $1`, first)
	added, err := f.store.addJobStrings(ctx, f.actor, second, stringSelector{Keys: []string{"a"}})
	require.NoError(t, err)
	require.Equal(t, 1, added)
}

func TestRemoveJobStringsIgnoresUnselectedProjectMatches(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	keep := f.createString(t, "en.json", "keep", "Keep", nil)
	tagged := f.createString(t, "en.json", "tagged", "Tagged", nil)
	f.exec(t, `UPDATE project_translation_keys SET tags = '{wide}' WHERE id = $1`, tagged.ID)
	f.exec(t, `INSERT INTO project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text, tags)
		SELECT $1, $2, 'wide.' || n, 'x', 'x', '{wide}' FROM generate_series(1, $3::int) n`,
		f.actor.OrganizationID, f.project, maxSelectedStrings+1)
	jobID := f.keyJob(t, `["fr"]`, keep.ID, tagged.ID)

	removed, err := f.store.removeJobStrings(ctx, f.actor, jobID, stringSelector{Tags: []string{"wide"}})
	require.NoError(t, err)
	require.Equal(t, 1, removed)
	items, total, err := f.store.listJobStrings(ctx, f.actor, jobID, 10, 0)
	require.NoError(t, err)
	require.Equal(t, 1, total)
	require.Equal(t, keep.ID, items[0].ID)
}

func TestJobLocaleMatchesProjectSpelling(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "en.json")
	a := f.createString(t, "en.json", "a", "A", nil)
	jobID := f.keyJob(t, `["fr"]`, a.ID)

	locales, err := f.store.addJobLocale(ctx, f.actor, jobID, "DE")
	require.NoError(t, err)
	require.Equal(t, []string{"fr", "de"}, []string{locales[0].Locale, locales[1].Locale})

	locales, err = f.store.removeJobLocale(ctx, f.actor, jobID, "FR")
	require.NoError(t, err)
	require.Equal(t, "de", locales[0].Locale)
}

func TestLocaleIn(t *testing.T) {
	locales := []string{"en-US", "fr"}
	spelling, ok := localeIn(locales, "en-us")
	require.True(t, ok)
	require.Equal(t, "en-US", spelling)
	spelling, ok = localeIn(locales, "FR")
	require.True(t, ok)
	require.Equal(t, "fr", spelling)
	_, ok = localeIn(locales, "de")
	require.False(t, ok)
}

func TestTranslationWritesRejectProtectedBranch(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	a := f.createString(t, "", "a", "A", nil)
	f.translation(t, a.ID, "fr", "Un", "needs_review")
	var branchKey string
	require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO project_translation_keys
		(organization_id, project_id, key, source_text, normalized_source_text, branch_name, imported_source_text)
		VALUES ($1, $2, 'b', 'B', 'b', 'feature-checkout', 'B') RETURNING id`,
		f.actor.OrganizationID, f.project).Scan(&branchKey))
	f.translation(t, branchKey, "fr", "Bé", "needs_review")
	f.exec(t, `UPDATE project_branches SET is_protected = true WHERE project_id = $1 AND name = 'main'`, f.project)

	_, err := f.store.putTranslation(ctx, f.actor, f.project, a.ID, "fr", translationWrite{Text: "Une", Status: "approved"})
	require.ErrorIs(t, err, errProtectedBranch)
	_, err = f.store.reviewTranslations(ctx, f.actor, f.project, stringSelector{Keys: []string{"a"}}, nil, reviewApprove)
	require.ErrorIs(t, err, errProtectedBranch)
	// One protected string in the selection refuses the whole batch.
	_, err = f.store.reviewTranslations(ctx, f.actor, f.project, stringSelector{StringIDs: []string{a.ID, branchKey}}, nil, reviewApprove)
	require.ErrorIs(t, err, errProtectedBranch)
	saved, err := f.store.getStringTranslation(ctx, f.actor, f.project, a.ID, "fr")
	require.NoError(t, err)
	require.Equal(t, "Un", saved.Text)
	require.Equal(t, "needs_review", saved.Status)
	require.Equal(t, "needs_review", f.status(t, branchKey, "fr"))

	// Strings on an unprotected branch stay writable.
	approved, err := f.store.reviewTranslations(ctx, f.actor, f.project, stringSelector{StringIDs: []string{branchKey}}, nil, reviewApprove)
	require.NoError(t, err)
	require.Equal(t, 1, approved)
	put, err := f.store.putTranslation(ctx, f.actor, f.project, branchKey, "fr", translationWrite{Text: "Bée", Status: "approved"})
	require.NoError(t, err)
	require.Equal(t, "Bée", put.Text)
}
