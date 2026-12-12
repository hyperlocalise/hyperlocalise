package main

import (
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/stretchr/testify/require"
)

func TestMemoryInterchangeDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	memoryID := uuid.NewString()
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES ($1, $2, 'Product UI', 'native', 'active')`,
		memoryID, f.actor.OrganizationID)

	tmx := `<?xml version="1.0" encoding="UTF-8"?>
<tmx version="1.4"><header srclang="en" datatype="plaintext" segtype="sentence" adminlang="en" creationtool="test" creationtoolversion="1" o-tmf="test"/>
<body>
<tu tuid="home.title"><tuv xml:lang="en"><seg>Home</seg></tuv><tuv xml:lang="fr"><seg>Accueil</seg></tuv></tu>
<tu tuid="home.cta"><tuv xml:lang="en"><seg>Start</seg></tuv><tuv xml:lang="fr"><seg>Commencer</seg></tuv></tu>
</body></tmx>`
	result, err := f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "tmx", Content: tmx})
	require.NoError(t, err)
	require.Equal(t, 2, result.Created)
	require.Equal(t, 0, result.Updated)
	require.NotEmpty(t, result.ImportAttemptID)

	// The same tuid with corrected source text updates the unit in place.
	updatedTMX := strings.Replace(strings.Replace(tmx, "<seg>Home</seg>", "<seg>Home page</seg>", 1), "Accueil", "Page d'accueil", 1)
	result, err = f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "tmx", Content: updatedTMX})
	require.NoError(t, err)
	require.Equal(t, 0, result.Created)
	require.Equal(t, 2, result.Updated)

	var count int
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM memory_entries WHERE memory_id = $1`, memoryID).Scan(&count))
	require.Equal(t, 2, count)
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM memory_import_attempts WHERE memory_id = $1`, memoryID).Scan(&count))
	require.Equal(t, 2, count)

	file, err := f.store.exportMemoryEntries(ctx, f.actor, memoryID, memoryExportQuery{Format: "tmx"})
	require.NoError(t, err)
	require.Equal(t, "Product-UI.tmx", file.Filename)
	require.Contains(t, string(file.Body), "Page d")
	require.Contains(t, string(file.Body), `tuid="tmx:home.title:fr"`)

	file, err = f.store.exportMemoryEntries(ctx, f.actor, memoryID, memoryExportQuery{Format: "csv", SourceLocale: "en", TargetLocale: "fr"})
	require.NoError(t, err)
	require.Equal(t, "Product-UI-en-fr.csv", file.Filename)
	require.Contains(t, string(file.Body), "en,fr,Start,Commencer,100")

	imported := f.activities(t, "translation_memory_imported")
	require.Len(t, imported, 2)
	require.Equal(t, memoryID, imported[0].TargetID)
	require.Equal(t, float64(2), imported[0].Payload["itemCount"])
	exported := f.activities(t, "translation_memory_exported")
	require.Len(t, exported, 2)
	require.Equal(t, map[string]any{"resourceId": memoryID}, exported[0].Payload)

	f.exec(t, `UPDATE memories SET status = 'archived' WHERE id = $1`, memoryID)
	_, err = f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "tmx", Content: tmx})
	require.ErrorIs(t, err, errMemoryArchived)
}

func TestMemoryInterchangeReviewStatusAndConflictMode(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	memoryID := uuid.NewString()
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES ($1, $2, 'Product UI', 'native', 'active')`,
		memoryID, f.actor.OrganizationID)
	status := func(source string) string {
		t.Helper()
		var value string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT review_status FROM memory_entries WHERE memory_id = $1 AND source_text = $2`, memoryID, source).Scan(&value))
		return value
	}
	csv := "source_locale,target_locale,source_text,target_text\nen,fr,Home,Accueil\n"

	// Unknown files are imported for review, not approved.
	result, err := f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "csv", Content: csv, Options: memoryinterchange.DefaultImportOptions()})
	require.NoError(t, err)
	require.Equal(t, 1, result.Created, "%+v", result)
	require.Equal(t, "pending", status("Home"))

	// Exports default to approved entries only.
	file, err := f.store.exportMemoryEntries(ctx, f.actor, memoryID, memoryExportQuery{Format: "tmx", ReviewStatus: "approved"})
	require.NoError(t, err)
	require.NotContains(t, string(file.Body), "Accueil")
	file, err = f.store.exportMemoryEntries(ctx, f.actor, memoryID, memoryExportQuery{Format: "tmx"})
	require.NoError(t, err)
	require.Contains(t, string(file.Body), `<prop type="x-review-status">pending</prop>`)

	// Add mode keeps the existing entry.
	f.exec(t, `UPDATE memory_entries SET review_status = 'rejected' WHERE memory_id = $1`, memoryID)
	changed := strings.Replace(csv, "Accueil", "Page d'accueil", 1)
	result, err = f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "csv", Content: changed, Options: memoryinterchange.DefaultImportOptions()})
	require.NoError(t, err)
	require.Equal(t, 1, result.Skipped)
	require.Equal(t, "rejected", status("Home"))

	// Overwrite mode replaces the text and resets the rejected status.
	result, err = f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "csv", Content: changed, Options: memoryinterchange.ImportOptions{ReviewStatus: "approved", ConflictMode: "overwrite"}})
	require.NoError(t, err)
	require.Equal(t, 1, result.Updated)
	require.Equal(t, "approved", status("Home"))
	var target string
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT target_text FROM memory_entries WHERE memory_id = $1`, memoryID).Scan(&target))
	require.Equal(t, "Page d'accueil", target)
}

func TestMemoryInterchangeReimportWithContext(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	memoryID := uuid.NewString()
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES ($1, $2, 'Product UI', 'native', 'active')`,
		memoryID, f.actor.OrganizationID)
	// No tuid, so only the source and its x-context identify the unit.
	tmx := `<?xml version="1.0" encoding="UTF-8"?>
<tmx version="1.4"><header srclang="en" datatype="plaintext" segtype="sentence" adminlang="en" creationtool="test" creationtoolversion="1" o-tmf="test"/>
<body>
<tu><prop type="x-context">button</prop><tuv xml:lang="en"><seg>Open</seg></tuv><tuv xml:lang="fr"><seg>Ouvrir</seg></tuv></tu>
<tu><tuv xml:lang="en"><seg>Open</seg></tuv><tuv xml:lang="fr"><seg>Ouvert</seg></tuv></tu>
</body></tmx>`
	options := memoryinterchange.DefaultImportOptions()
	result, err := f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "tmx", Content: tmx, Options: options})
	require.NoError(t, err)
	require.Equal(t, 2, result.Created, "%+v", result)

	// Re-importing the same file in add mode skips both units instead of failing on the
	// unique (memory, locales, source, context_key) index.
	result, err = f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "tmx", Content: tmx, Options: options})
	require.NoError(t, err)
	require.Equal(t, 0, result.Created, "%+v", result)
	require.Equal(t, 2, result.Skipped, "%+v", result)

	// Overwrite mode updates the unit with the same context only.
	changed := strings.Replace(tmx, "Ouvrir", "Ouvrir le fichier", 1)
	result, err = f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "tmx", Content: changed, Options: memoryinterchange.ImportOptions{ReviewStatus: "approved", ConflictMode: "overwrite"}})
	require.NoError(t, err)
	require.Equal(t, 2, result.Updated, "%+v", result)
	var count int
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM memory_entries WHERE memory_id = $1`, memoryID).Scan(&count))
	require.Equal(t, 2, count)
	var target string
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT target_text FROM memory_entries WHERE memory_id = $1 AND context_key <> ''`, memoryID).Scan(&target))
	require.Equal(t, "Ouvrir le fichier", target)
}
