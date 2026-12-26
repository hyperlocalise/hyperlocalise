package main

import (
	"testing"

	"github.com/google/uuid"
	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
	"github.com/stretchr/testify/require"
)

// attachTestMemory attaches a new native memory to the fixture's project.
func (f dbFixture) attachTestMemory(t *testing.T, name string, priority int, writable bool) string {
	t.Helper()
	memoryID := uuid.NewString()
	f.exec(t, `INSERT INTO memories (id, organization_id, name, source, status) VALUES ($1, $2, $3, 'native', 'active')`,
		memoryID, f.actor.OrganizationID, name)
	f.exec(t, `INSERT INTO project_memories (organization_id, project_id, memory_id, priority, writable) VALUES ($1, $2, $3, $4, $5)`,
		f.actor.OrganizationID, f.project, memoryID, priority, writable)
	return memoryID
}

func (f dbFixture) approvedMemoryTargets(t *testing.T, memoryID string) map[string]string {
	t.Helper()
	rows, err := f.pool.Query(t.Context(), `SELECT source_text, target_text FROM memory_entries
		WHERE memory_id = $1 AND review_status = 'approved' AND provenance = 'approved_job'`, memoryID)
	require.NoError(t, err)
	defer rows.Close()
	targets := map[string]string{}
	for rows.Next() {
		var source, target string
		require.NoError(t, rows.Scan(&source, &target))
		targets[source] = target
	}
	require.NoError(t, rows.Err())
	return targets
}

func TestApprovalsWriteProjectMemoryDB(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	own := f.attachTestMemory(t, "Project TM", 0, true)
	shared := f.attachTestMemory(t, "Shared TM", 1, false)
	f.sourceFile(t, "en.json")
	title := f.createString(t, "en.json", "home.title", "Home", nil)
	f.createString(t, "en.json", "home.cta", "Start", nil)
	tagged := f.createString(t, "en.json", "home.tagline", "Welcome", nil)

	// A draft writes nothing; an approved write goes into the writable memory only.
	_, err := f.store.putTranslation(ctx, f.actor, f.project, title.ID, "fr", translationWrite{Text: "Maison", Status: "draft"})
	require.NoError(t, err)
	require.Empty(t, f.approvedMemoryTargets(t, own))
	_, err = f.store.putTranslation(ctx, f.actor, f.project, title.ID, "fr", translationWrite{Text: "Accueil", Status: "approved"})
	require.NoError(t, err)
	require.Equal(t, map[string]string{"Home": "Accueil"}, f.approvedMemoryTargets(t, own))
	require.Empty(t, f.approvedMemoryTargets(t, shared))

	// A batch review approval writes the approved texts.
	_, err = f.store.putTranslation(ctx, f.actor, f.project, tagged.ID, "fr", translationWrite{Text: "Bienvenue", Status: "needs_review"})
	require.NoError(t, err)
	approved, err := f.store.reviewTranslations(ctx, f.actor, f.project, stringSelector{Keys: []string{"home.tagline"}}, nil, reviewApprove)
	require.NoError(t, err)
	require.Equal(t, 1, approved)
	require.Equal(t, "Bienvenue", f.approvedMemoryTargets(t, own)["Welcome"])

	// A bilingual import approves and writes its rows.
	_, err = f.store.importBilingualRows(ctx, f.actor, f.project, bilingualImportInput{
		Locale:   "fr",
		FilePath: ptr("en.json"),
		Rows:     []editor_export.Row{{Key: "home.cta", TargetText: "Commencer"}},
	})
	require.NoError(t, err)
	require.Equal(t, map[string]string{"Home": "Accueil", "Welcome": "Bienvenue", "Start": "Commencer"}, f.approvedMemoryTargets(t, own))
	require.Empty(t, f.approvedMemoryTargets(t, shared))
}

func TestApprovalWithoutWritableMemoryWritesNothingDB(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	shared := f.attachTestMemory(t, "Shared TM", 0, false)
	title := f.createString(t, "", "home.title", "Home", nil)
	_, err := f.store.putTranslation(ctx, f.actor, f.project, title.ID, "fr", translationWrite{Text: "Accueil", Status: "approved"})
	require.NoError(t, err)
	require.Empty(t, f.approvedMemoryTargets(t, shared))
}
