package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// BenchmarkDatabaseMemoryLibrary times the search for a language no memory has, and the totals, for
// ten memories of 50,000 entries in ten language pairs each. A member who may not read every
// language has more to check than an admin.
func BenchmarkDatabaseMemoryLibrary(b *testing.B) {
	const (
		memories         = 10
		entriesPerMemory = 50_000
	)
	scope := testenv.Seed(b, testenv.Options{Role: "member"})
	project := scope.MustProject(b, uniqueProjectID("library"), "Website")
	team := scope.MustTeam(b, "web", "Web", "member")
	_, err := scope.Pool.Exec(b.Context(), `update projects set team_id=$2, owning_team_locales='{fr-FR}' where id=$1`, project, team)
	require.NoError(b, err)
	for range memories {
		memory := scope.MustMemory(b, "", "")
		mustAttachMemory(b, scope, project, memory)
		_, err := scope.Pool.Exec(b.Context(), `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text)
			select $1, 'en-US', (array['es-ES','fr-FR','it-IT','ja-JP','ko-KR','nl-NL','pl-PL','pt-BR','sv-SE','vi-VN'])[1 + n % 10],
				'Source text ' || md5(n::text), 'Source text ' || md5(n::text), 'Target text ' || md5(n::text)
			from generate_series(1, $2::int) n`, memory, entriesPerMemory)
		require.NoError(b, err)
	}
	// As autovacuum leaves a table that has settled.
	_, err = scope.Pool.Exec(b.Context(), `vacuum (analyze) memory_entries`)
	require.NoError(b, err)

	api := &memoryAPI{pool: scope.Pool}
	for _, role := range []string{"admin", "member"} {
		actor := memoryActor{organizationID: scope.OrganizationID, userID: scope.UserID, role: role}
		b.Run("Search/"+role, func(b *testing.B) {
			r := httptest.NewRequest(http.MethodGet, "/?searchIn=all&search=german&searchLocale=de-DE&searchLocale=de-AT", nil).WithContext(b.Context())
			for b.Loop() {
				body, _, err := api.listMemories(r, actor)
				require.NoError(b, err)
				require.Zero(b, body.(map[string]any)["total"])
			}
		})
		b.Run("Totals/"+role, func(b *testing.B) {
			r := httptest.NewRequest(http.MethodGet, "/totals", nil).WithContext(b.Context())
			want := memories * entriesPerMemory
			if role == "member" {
				want /= 10
			}
			for b.Loop() {
				body, _, err := api.memoryLibraryTotalsHandler(r, actor)
				require.NoError(b, err)
				require.Equal(b, want, body.(map[string]any)["totals"].(memoryLibraryTotals).Units)
			}
		})
	}
}
