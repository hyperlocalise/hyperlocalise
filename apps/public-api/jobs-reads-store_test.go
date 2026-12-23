package main

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestJobAnalysisStore(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	job := f.keyJob(t, `["fr","de"]`)

	empty, err := f.store.jobAnalysis(ctx, f.actor, job, "words")
	require.NoError(t, err)
	require.NotNil(t, empty.Steps)
	require.NotNil(t, empty.Locales)
	require.Contains(t, empty.Bands, "repetition")

	f.exec(t, `INSERT INTO reporting_task_analyses (organization_id, job_id, step, status, incomplete, updated_at) VALUES
		($1, $2, 'review', 'pending', false, now()), ($1, $2, 'translation', 'pending', true, now() - interval '2 hours')`, f.actor.OrganizationID, job)
	word := func(locale, bucket string, words, strings int) {
		f.exec(t, `INSERT INTO reporting_daily_by_task (organization_id, project_id, job_id, source_locale, target_locale, step, bucket, payable, day, arrived_words, arrived_strings)
			VALUES ($1, $2, $3, 'en', $4, 'review', $5, true, '2026-06-01', $6, $7)`, f.actor.OrganizationID, f.project, job, locale, bucket, words, strings)
	}
	word("fr", "new", 10, 2)
	word("fr", "new", 5, 1)
	word("fr", "100", 7, 3)
	word("de", "95-99", 4, 1)

	analysis, err := f.store.jobAnalysis(ctx, f.actor, job, "words")
	require.NoError(t, err)
	require.Len(t, analysis.Steps, 2)
	require.Equal(t, []string{"translation", "failed"}, []string{analysis.Steps[0].Step, analysis.Steps[0].Status}, "an analysis that went quiet has stopped")
	require.True(t, analysis.Steps[0].Incomplete)
	require.Equal(t, []string{"review", "pending"}, []string{analysis.Steps[1].Step, analysis.Steps[1].Status})
	require.Len(t, analysis.Locales, 2)
	totals := map[string]float64{}
	for _, locale := range analysis.Locales {
		require.Len(t, locale.Bands, len(analysis.Bands), "every band is present")
		totals[locale.TargetLocale] = locale.Total
		if locale.TargetLocale == "fr" {
			require.Equal(t, []float64{15, 7, 0}, []float64{locale.Bands["new"], locale.Bands["100"], locale.Bands["95-99"]})
		}
	}
	require.Equal(t, map[string]float64{"fr": 22, "de": 4}, totals)

	byString, err := f.store.jobAnalysis(ctx, f.actor, job, "strings")
	require.NoError(t, err)
	totals = map[string]float64{}
	for _, locale := range byString.Locales {
		totals[locale.TargetLocale] = locale.Total
	}
	require.Equal(t, map[string]float64{"fr": 6, "de": 1}, totals)

	_, err = f.store.jobAnalysis(ctx, newDBFixture(t).actor, job, "words")
	require.ErrorIs(t, err, errJobNotFound)
}

func TestLatestJobStore(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	const path = "locales/en.json"
	fileID := f.sourceFile(t, path)
	version := func(age string) string {
		stored := "file_" + uuid.NewString()
		f.exec(t, `INSERT INTO stored_files (id, organization_id, project_id, role, source_kind, storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256)
			VALUES ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, 'en.json', 'application/json', 10, 'deadbeef')`, stored, f.actor.OrganizationID, f.project)
		var id string
		require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO repository_source_file_versions (repository_source_file_id, organization_id, project_id, source_path, stored_file_id, created_at)
			VALUES ($1, $2, $3, $4, $5, now() - $6::interval) RETURNING id`, fileID, f.actor.OrganizationID, f.project, path, stored, age).Scan(&id))
		return id
	}
	job := func(versionID, status, outcome, age string) string {
		id := "job_" + uuid.NewString()
		f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, kind, status, input_payload, created_at)
			VALUES ($1, $2, $3, 'translation', $4::job_status, '{"sourceLocale":"en","targetLocales":["fr"]}', now() - $5::interval)`, id, f.actor.OrganizationID, f.project, status, age)
		f.exec(t, `INSERT INTO translation_job_details (job_id, type, source_file_version_id, outcome_kind) VALUES ($1, 'file', $2, $3::translation_job_outcome_kind)`, id, versionID, outcome)
		return id
	}
	_, err := f.store.latestJob(ctx, f.actor, f.project, path)
	require.ErrorIs(t, err, errJobNotFound)

	older, newer := version("2 days"), version("1 day")
	// A job of the older upload that ran later does not have the file's current strings.
	job(older, "succeeded", "file_result", "1 minute")
	job(newer, "succeeded", "file_result", "3 hours")
	want := job(newer, "succeeded", "file_result", "2 hours")
	job(newer, "failed", "error", "1 hour")

	latest, err := f.store.latestJob(ctx, f.actor, f.project, path)
	require.NoError(t, err)
	require.Equal(t, want, latest.ID)
	_, err = f.store.latestJob(ctx, f.actor, f.project, "locales/other.json")
	require.ErrorIs(t, err, errJobNotFound)
	_, err = f.store.latestJob(ctx, newDBFixture(t).actor, f.project, path)
	require.Error(t, err)
}
