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

// A TMX unit's x-context is part of the entry's context_key, so the same source in two contexts
// imports as two entries, and re-importing either one finds it instead of hitting the unique index.
func TestMemoryInterchangeKeysUnitsByContext(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	memoryID := uuid.NewString()
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES ($1, $2, 'Product UI', 'native', 'active')`,
		memoryID, f.actor.OrganizationID)
	tmx := func(bankTarget string) string {
		return `<?xml version="1.0" encoding="UTF-8"?><tmx version="1.4"><header srclang="en" datatype="plaintext" segtype="sentence" adminlang="en" creationtool="test" creationtoolversion="1" o-tmf="test"/><body>` +
			`<tu><prop type="x-context">finance</prop><tuv xml:lang="en"><seg>bank</seg></tuv><tuv xml:lang="fr"><seg>` + bankTarget + `</seg></tuv></tu>` +
			`<tu><prop type="x-context">river</prop><tuv xml:lang="en"><seg>bank</seg></tuv><tuv xml:lang="fr"><seg>rive</seg></tuv></tu>` +
			`</body></tmx>`
	}
	target := func(context string) string {
		t.Helper()
		var value string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT target_text FROM memory_entries WHERE memory_id = $1 AND metadata->>'context' = $2`, memoryID, context).Scan(&value))
		return value
	}

	result, err := f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "tmx", Content: tmx("banque")})
	require.NoError(t, err)
	require.Equal(t, 2, result.Created, "%+v", result)
	require.Equal(t, 0, result.Updated)
	require.Equal(t, "banque", target("finance"))
	require.Equal(t, "rive", target("river"))
	var count int
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM memory_entries WHERE memory_id = $1`, memoryID).Scan(&count))
	require.Equal(t, 2, count)

	result, err = f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "tmx", Content: tmx("établissement bancaire")})
	require.NoError(t, err)
	require.Equal(t, 0, result.Created, "%+v", result)
	require.Equal(t, 0, result.Updated)
	require.Equal(t, 2, result.Skipped)
	require.Equal(t, "banque", target("finance"))

	result, err = f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{
		Format: "tmx", Content: tmx("établissement bancaire"),
		Options: memoryinterchange.ImportOptions{ConflictMode: "overwrite"},
	})
	require.NoError(t, err)
	require.Equal(t, 0, result.Created, "%+v", result)
	require.Equal(t, 2, result.Updated)
	require.Equal(t, "établissement bancaire", target("finance"))
	require.Equal(t, "rive", target("river"))
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM memory_entries WHERE memory_id = $1`, memoryID).Scan(&count))
	require.Equal(t, 2, count)
}

func TestMemoryImportKeepsOtherLanguagesWhenAKeyRepeats(t *testing.T) {
	f := newDBFixture(t)
	memoryID := uuid.NewString()
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES ($1, $2, 'Product UI', 'native', 'active')`,
		memoryID, f.actor.OrganizationID)
	header := "source_locale,target_locale,source_text,target_text,external_key\n"
	for _, row := range []string{"en,fr,Home,Accueil,home\n", "en,de,Home,Startseite,home\n"} {
		_, err := f.store.importMemoryEntries(t.Context(), f.actor, memoryID, memoryImportInput{Format: "csv", Content: header + row, Options: memoryinterchange.DefaultImportOptions()})
		require.NoError(t, err)
	}
	var count int
	require.NoError(t, f.pool.QueryRow(t.Context(), `SELECT count(*) FROM memory_entries WHERE memory_id = $1`, memoryID).Scan(&count))
	require.Equal(t, 2, count)
}

// Exports of entries without a key must not carry one: a numbered tuid would make the entries of
// two exports look like the same unit, so the second import would replace unrelated entries.
func TestMemoryImportsOfTwoExportsDoNotReplaceEachOther(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	memory := func(rows ...string) string {
		t.Helper()
		id := uuid.NewString()
		f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES ($1, $2, 'Product UI', 'native', 'active')`,
			id, f.actor.OrganizationID)
		if len(rows) > 0 {
			csv := "source_locale,target_locale,source_text,target_text\n" + strings.Join(rows, "\n")
			_, err := f.store.importMemoryEntries(ctx, f.actor, id, memoryImportInput{Format: "csv", Content: csv, Options: memoryinterchange.DefaultImportOptions()})
			require.NoError(t, err)
		}
		return id
	}
	merged := memory()
	for _, source := range []string{memory("en,fr,Save,Enregistrer"), memory("en,fr,Cancel,Annuler")} {
		file, err := f.store.exportMemoryEntries(ctx, f.actor, source, memoryExportQuery{Format: "tmx"})
		require.NoError(t, err)
		result, err := f.store.importMemoryEntries(ctx, f.actor, merged, memoryImportInput{Format: "tmx", Content: string(file.Body), Options: memoryinterchange.DefaultImportOptions()})
		require.NoError(t, err)
		require.Equal(t, 1, result.Created, "%+v", result)
	}
	var entries []string
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT array_agg(source_text || ' > ' || target_text ORDER BY source_text) FROM memory_entries WHERE memory_id = $1`, merged).Scan(&entries))
	require.Equal(t, []string{"Cancel > Annuler", "Save > Enregistrer"}, entries)
}

func TestMemoryImportStatusOfUnreadableFiles(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	memoryID := uuid.NewString()
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES ($1, $2, 'Product UI', 'native', 'active')`,
		memoryID, f.actor.OrganizationID)
	unit := `<tu><tuv xml:lang="en"><seg>Home</seg></tuv><tuv xml:lang="fr"><seg>Accueil</seg></tuv></tu>`
	for name, tc := range map[string]struct {
		content string
		status  string
	}{
		"damaged file":           {`<tmx version="1.4"><header srclang="en"/><body><tu>`, "failed"},
		"one bad unit of two":    {`<tmx version="1.4"><header srclang="en"/><body><tu></tu>` + unit + `</body></tmx>`, "partially_successful"},
		"a file without entries": {`<tmx version="1.4"><header srclang="en"/><body></body></tmx>`, "completed"},
	} {
		t.Run(name, func(t *testing.T) {
			result, err := f.store.importMemoryEntries(ctx, f.actor, memoryID, memoryImportInput{Format: "tmx", Content: tc.content, Options: memoryinterchange.DefaultImportOptions()})
			require.NoError(t, err)
			var status string
			var failureCode *string
			require.NoError(t, f.pool.QueryRow(ctx, `SELECT status, failure_code FROM memory_import_attempts WHERE id = $1`, result.ImportAttemptID).Scan(&status, &failureCode))
			require.Equal(t, tc.status, status, "%+v", result)
			require.Equal(t, tc.status == "failed", failureCode != nil)
		})
	}
}

// A CSV export keeps each entry's status and context, so importing it as approved neither approves
// drafts nor drops an entry that differs only by context.
func TestMemoryCSVRoundTripKeepsStatusAndContext(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	source, target := uuid.NewString(), uuid.NewString()
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES
		($1, $3, 'Source', 'native', 'active'), ($2, $3, 'Copy', 'native', 'active')`, source, target, f.actor.OrganizationID)
	f.exec(t, `INSERT INTO memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, review_status, metadata) VALUES
		($1, 'en', 'fr', 'Open', 'Open', 'Ouvrir', 'approved', '{"context":"=Verb"}'),
		($1, 'en', 'fr', 'Open', 'Open', 'Ouvert', 'approved', '{"context":"Adjective"}'),
		($1, 'en', 'fr', 'Leave', 'Leave', 'Quitter', 'pending', '{}'),
		($1, 'en', 'fr', 'Invite', 'Invite', 'Inviter', 'rejected', '{}')`, source)
	entries := func(memoryID string) []string {
		t.Helper()
		var rows []string
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT array_agg(concat_ws('|', source_text, target_text, review_status, metadata->>'context') ORDER BY target_text) FROM memory_entries WHERE memory_id = $1`, memoryID).Scan(&rows))
		return rows
	}
	file, err := f.store.exportMemoryEntries(ctx, f.actor, source, memoryExportQuery{Format: "csv"})
	require.NoError(t, err)
	result, err := f.store.importMemoryEntries(ctx, f.actor, target, memoryImportInput{
		Format: "csv", Content: string(file.Body),
		Options: memoryinterchange.ImportOptions{ReviewStatus: "approved", ConflictMode: "add"},
	})
	require.NoError(t, err)
	require.Equal(t, 4, result.Created, "%+v", result)
	require.Equal(t, entries(source), entries(target))
}

// An export in parts is the same file as one read at once.
func TestMemoryExportInPages(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	memoryID := uuid.NewString()
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES ($1, $2, 'Product UI', 'native', 'active')`,
		memoryID, f.actor.OrganizationID)
	// Entries share their text, as in two contexts, so that pages end between equal ones.
	f.exec(t, `INSERT INTO memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, metadata, target_text, external_key, review_status)
		SELECT $1, 'en', CASE WHEN n % 2 = 0 THEN 'de' ELSE 'fr' END, 'Save', 'save', jsonb_build_object('context', 'Page ' || n), 'Text ' || n, CASE WHEN n % 3 = 0 THEN 'key.' || n END, 'approved'
		FROM generate_series(1, 7) n`, memoryID)
	for _, format := range []string{"tmx", "csv"} {
		for _, targetLocale := range []string{"", "fr", "it"} {
			query := memoryExportQuery{Format: format, TargetLocale: targetLocale}
			whole, err := f.store.exportMemoryEntries(ctx, f.actor, memoryID, query)
			require.NoError(t, err)
			require.Nil(t, whole.more)
			for _, pageEntries := range []int{1, 3, 7} {
				file, err := f.store.exportMemoryEntriesInPages(ctx, f.actor, memoryID, query, pageEntries)
				require.NoError(t, err)
				body := file.Body
				for file.more != nil {
					part, err := file.more(ctx)
					require.NoError(t, err)
					if len(part) == 0 {
						break
					}
					body = append(body, part...)
				}
				require.Equal(t, string(whole.Body), string(body), "%s %q in pages of %d", format, targetLocale, pageEntries)
			}
		}
	}
}
