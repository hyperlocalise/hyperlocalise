package main

import (
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

const crowdinMemoryTMX = `<tmx version="1.4"><header srclang="en"/><body>
	<tu><tuv xml:lang="en"><seg>Pay now</seg></tuv><tuv xml:lang="fr"><seg>Payer</seg></tuv><tuv xml:lang="es-MX"><seg>Pagar</seg></tuv></tu>
	<tu><tuv xml:lang="en"><seg>Color</seg></tuv><tuv xml:lang="en-US"><seg>Colour</seg></tuv></tu>
</body></tmx>`

func TestTMSImportUsesTheWorkspacesRegionalLocales(t *testing.T) {
	pairs := func(t *testing.T, f memoryFixture) []string {
		t.Helper()
		rows, err := f.pool.Query(t.Context(), `select source_locale || ' ' || target_locale || ' ' || target_text from memory_entries where memory_id=$1 order by 1`, f.memoryID)
		require.NoError(t, err)
		found, err := pgx.CollectRows(rows, pgx.RowTo[string])
		require.NoError(t, err)
		return found
	}
	project := func(t *testing.T, f memoryFixture, target string) string {
		t.Helper()
		id := "project_" + uuid.NewString()
		f.exec(t, `insert into projects (id, organization_id, created_by_user_id, name, source_locale, target_locales) values ($1, $2, $3, $1, 'en-US', jsonb_build_array($4::text))`,
			id, f.organizationID, f.userID, target)
		return id
	}

	t.Run("the default without a project", func(t *testing.T) {
		f := newMemoryFixture(t)
		attempt := f.importFile(t, "apply", "tmx", []byte(crowdinMemoryTMX), `{"regionalLocales":true}`)
		require.NoError(t, f.run(t, attempt, "import"))
		require.Equal(t, []string{"en en-US Colour", "en-US es-MX Pagar", "en-US fr-FR Payer"}, pairs(t, f))

		// Copying it again finds the same entries.
		again := f.importFile(t, "apply", "tmx", []byte(crowdinMemoryTMX), `{"regionalLocales":true}`)
		require.NoError(t, f.run(t, again, "import"))
		require.Len(t, pairs(t, f), 3)
	})

	t.Run("the attached project before the workspace's others", func(t *testing.T) {
		f := newMemoryFixture(t)
		project(t, f, "fr-BE")
		attached := project(t, f, "fr-CA")
		f.exec(t, `insert into project_memories (organization_id, project_id, memory_id) values ($1, $2, $3)`, f.organizationID, attached, f.memoryID)
		attempt := f.importFile(t, "apply", "tmx", []byte(crowdinMemoryTMX), `{"regionalLocales":true}`)
		require.NoError(t, f.run(t, attempt, "import"))
		require.Contains(t, pairs(t, f), "en-US fr-CA Payer")
	})

	t.Run("an uploaded file keeps its own locales", func(t *testing.T) {
		f := newMemoryFixture(t)
		attempt := f.importFile(t, "apply", "tmx", []byte(crowdinMemoryTMX), `{}`)
		require.NoError(t, f.run(t, attempt, "import"))
		require.Contains(t, pairs(t, f), "en fr Payer")
	})
}
