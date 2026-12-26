package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

type failingGlossaryImportQueue struct{}

func (failingGlossaryImportQueue) enqueue(context.Context, string) error {
	return errors.New("queue is down")
}

func (f dbFixture) orgGlossary(t *testing.T) string {
	t.Helper()
	id := uuid.NewString()
	f.exec(t, `INSERT INTO glossaries (id, organization_id, name, source_locale, source, control_level)
		VALUES ($1, $2, 'Org terms', 'en', 'native', 'org')`, id, f.actor.OrganizationID)
	return id
}

func TestQueueGlossaryImportStoresAndQueuesTheFile(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	glossaryID := f.orgGlossary(t)
	queue := &recordingGlossaryImportQueue{}
	objects := screenshotObjects(t)
	store := &postgresStore{pool: f.pool, objects: objects, glossaryImports: queue}
	filename := "terms.csv"

	report, err := store.queueGlossaryImport(ctx, f.actor, glossaryID, glossaryImportInput{
		Format: "csv", Mode: "merge", StrictLocale: new(true), Deduplicate: true, SourceFilename: &filename, Body: []byte("en,fr\ncart,panier\n"),
	})
	require.NoError(t, err)
	require.Equal(t, []string{report.ID}, queue.runIDs)
	require.Equal(t, []string{glossaryID, "csv", "merge", "queued"}, []string{report.GlossaryID, report.Format, report.Mode, report.Status})
	require.Empty(t, report.Diagnostics)
	require.Nil(t, report.CompletedAt)

	// The run names what the glossary Lambda reads.
	var location, key, savedName string
	var options []byte
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT source_object_location, source_object_key, source_filename, options FROM glossary_import_runs WHERE id = $1`,
		report.ID).Scan(&location, &key, &savedName, &options))
	require.Equal(t, filename, savedName)
	var decoded map[string]any
	require.NoError(t, json.Unmarshal(options, &decoded))
	require.Equal(t, map[string]any{
		"mode": "merge", "strictLocale": true, "deduplicate": true, "contributor": false,
		"actor": map[string]any{"kind": "api_key", "credentialId": f.actor.TokenID},
	}, decoded)
	saved, err := objects.Resolve(location)
	require.NoError(t, err)
	body, _, err := saved.Get(ctx, key)
	require.NoError(t, err)
	defer func() { _ = body.Close() }()
	content, err := io.ReadAll(body)
	require.NoError(t, err)
	require.Equal(t, "en,fr\ncart,panier\n", string(content))
}

func TestQueueGlossaryImportMarksTranslatorTermsAsProposals(t *testing.T) {
	f := newDBFixture(t)
	glossaryID, translator := translatorTeamGlossary(t, f, true)
	store := &postgresStore{pool: f.pool, objects: screenshotObjects(t), glossaryImports: &recordingGlossaryImportQueue{}}
	report, err := store.queueGlossaryImport(t.Context(), translator, glossaryID, glossaryImportInput{Format: "csv", Mode: "merge", Body: []byte("en\ncart\n")})
	require.NoError(t, err)
	var contributor bool
	require.NoError(t, f.pool.QueryRow(t.Context(), `SELECT (options->>'contributor')::boolean FROM glossary_import_runs WHERE id = $1`, report.ID).Scan(&contributor))
	require.True(t, contributor)
}

func TestQueueGlossaryImportFailures(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	glossaryID := f.orgGlossary(t)
	input := glossaryImportInput{Format: "csv", Mode: "merge", Body: []byte("en\ncart\n")}
	runs := func() (statuses []string) {
		rows, err := f.pool.Query(ctx, `SELECT status FROM glossary_import_runs WHERE organization_id = $1`, f.actor.OrganizationID)
		require.NoError(t, err)
		defer rows.Close()
		for rows.Next() {
			var status string
			require.NoError(t, rows.Scan(&status))
			statuses = append(statuses, status)
		}
		return statuses
	}

	unconfigured := &postgresStore{pool: f.pool, objects: screenshotObjects(t)}
	_, err := unconfigured.queueGlossaryImport(ctx, f.actor, glossaryID, input)
	require.ErrorIs(t, err, errGlossaryImportUnavailable)

	store := &postgresStore{pool: f.pool, objects: screenshotObjects(t), glossaryImports: failingGlossaryImportQueue{}}
	_, err = store.queueGlossaryImport(ctx, f.member(t, "reviewer"), glossaryID, input)
	require.ErrorIs(t, err, errGlossaryWriteForbidden)
	require.Empty(t, runs())

	_, err = store.queueGlossaryImport(ctx, f.actor, glossaryID, input)
	require.ErrorContains(t, err, "queue is down")
	require.Equal(t, []string{"failed"}, runs(), "a run nothing will read does not stay queued")
}

func TestGlossaryImportReport(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	glossaryID, otherGlossary := f.orgGlossary(t), f.orgGlossary(t)
	run := func(operation string) string {
		id := uuid.NewString()
		f.exec(t, `INSERT INTO glossary_import_runs (id, organization_id, glossary_id, operation, format, mode, status, counts, completed_at)
			VALUES ($1, $2, $3, $4, 'tbx', 'merge', 'completed', '{"termsCreated":2}', now())`, id, f.actor.OrganizationID, glossaryID, operation)
		return id
	}
	imported, exported := run("import"), run("export")
	f.exec(t, `INSERT INTO glossary_import_report_entries (run_id, severity, code, message, field, created_at) VALUES
		($1, 'warning', 'second', 'Second', NULL, now()), ($1, 'error', 'first', 'First', 'term', now() - interval '1 minute')`, imported)

	report, err := f.store.getGlossaryImportReport(ctx, f.actor, glossaryID, imported)
	require.NoError(t, err)
	require.Equal(t, "completed", report.Status)
	require.Equal(t, map[string]int{"termsCreated": 2}, report.Counts)
	require.NotNil(t, report.CompletedAt)
	require.Len(t, report.Diagnostics, 2)
	require.Equal(t, "first", report.Diagnostics[0].Code)
	require.Equal(t, "term", *report.Diagnostics[0].Field)
	require.Equal(t, "second", report.Diagnostics[1].Code)

	for name, ids := range map[string][2]string{
		"an export": {glossaryID, exported}, "another glossary": {otherGlossary, imported},
		"an unknown run": {glossaryID, uuid.NewString()}, "not an id": {glossaryID, "latest"},
	} {
		_, err := f.store.getGlossaryImportReport(ctx, f.actor, ids[0], ids[1])
		require.ErrorIs(t, err, errGlossaryImportNotFound, name)
	}
	_, err = f.store.getGlossaryImportReport(ctx, newDBFixture(t).actor, glossaryID, imported)
	require.Error(t, err)
}
