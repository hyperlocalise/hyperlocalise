package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// memoryLibraryFixture is a workspace with two native memories, one of them with a draft, and two
// memories of a TMS. The native ones share the project Website.
type memoryLibraryFixture struct {
	api     *memoryAPI
	scope   *testenv.Scope
	website string
}

func newMemoryLibraryFixture(t *testing.T, role string) memoryLibraryFixture {
	t.Helper()
	api, scope := memoryTestAPI(t, role)
	website := scope.MustProject(t, uniqueProjectID("website"), "Product website")
	help := scope.MustProject(t, uniqueProjectID("help"), "Help center")
	product := scope.MustMemory(t, "", "Product UI")
	support := scope.MustMemory(t, "", "Support")
	mustAttachMemory(t, scope, website, product)
	mustAttachMemory(t, scope, website, support)
	mustAttachMemory(t, scope, help, support)
	mustMemoryEntry(t, scope, product, "en-US", "fr-FR", "Save", "Enregistrer")
	mustMemoryEntry(t, scope, product, "en-US", "de-DE", "Save", "Speichern")
	draft := mustMemoryEntry(t, scope, support, "en-US", "de-DE", "Close", "Zu")
	_, err := scope.Pool.Exec(t.Context(), `update memory_entries set review_status='pending' where id=$1`, draft)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into memories (organization_id, name, source, external_provider_kind, external_project_id, external_memory_id, locale_coverage, segment_count, sync_state, last_sync_error_at)
        values ($1, 'Marketing', 'external_tms', 'crowdin', '77', '1', '["en-US","fr-CA"]', 500, 'synced', null),
               ($1, 'Mobile', 'external_tms', 'crowdin', '77', '2', '["en-US","es-ES"]', null, 'error', now())`, scope.OrganizationID)
	require.NoError(t, err)
	return memoryLibraryFixture{api: api, scope: scope, website: website}
}

func (f memoryLibraryFixture) get(t *testing.T, suffix string, target any) int {
	t.Helper()
	rec := memoryRequest(f.api, f.scope, http.MethodGet, f.scope.OrgPath("/translation-memories")+suffix, "")
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), target), rec.Body.String())
	return rec.Code
}

func TestMemoryLibraryFilters(t *testing.T) {
	f := newMemoryLibraryFixture(t, "admin")
	for name, test := range map[string]struct {
		query url.Values
		want  []string
		// native and external count the matches before the source filter.
		native, external int
	}{
		"everything":             {url.Values{}, []string{"Product UI", "Support", "Marketing", "Mobile"}, 2, 2},
		"one source":             {url.Values{"source": {"external_tms"}}, []string{"Marketing", "Mobile"}, 2, 2},
		"a language":             {url.Values{"searchIn": {"all"}, "search": {"fr-FR"}}, []string{"Product UI"}, 1, 0},
		"part of a language":     {url.Values{"searchIn": {"all"}, "search": {"FR"}}, []string{"Product UI", "Marketing"}, 1, 1},
		"the name of a language": {url.Values{"searchIn": {"all"}, "search": {"German"}, "searchLocale": {"de-DE", "de-AT"}}, []string{"Product UI", "Support"}, 2, 0},
		"a project":              {url.Values{"searchIn": {"all"}, "search": {"help cent"}}, []string{"Support"}, 1, 0},
		"a name and a language":  {url.Values{"searchIn": {"all"}, "search": {"support de-DE"}}, []string{"Support"}, 1, 0},
		"wildcards":              {url.Values{"searchIn": {"all"}, "search": {"%"}}, nil, 0, 0},
		"the name only":          {url.Values{"search": {"fr-FR"}}, nil, 0, 0},
		"synced":                 {url.Values{"syncState": {"synced"}}, []string{"Marketing"}, 0, 1},
		"a TMS":                  {url.Values{"provider": {"crowdin"}}, []string{"Marketing", "Mobile"}, 0, 2},
		"another TMS":            {url.Values{"provider": {"phrase"}}, nil, 0, 0},
		"sync error":             {url.Values{"syncState": {"error"}}, []string{"Mobile"}, 0, 1},
		"can edit":               {url.Values{"access": {"edit"}}, []string{"Product UI", "Support"}, 2, 0},
		"view only":              {url.Values{"access": {"view"}}, []string{"Marketing", "Mobile"}, 0, 2},
		"drafts":                 {url.Values{"hasDrafts": {"true"}}, []string{"Support"}, 1, 0},
		"used in a project":      {url.Values{"projectId": {f.website}}, []string{"Product UI", "Support"}, 2, 0},
		"all together": {url.Values{
			"projectId": {f.website}, "access": {"edit"}, "hasDrafts": {"true"}, "source": {"native"},
			"searchIn": {"all"}, "search": {"de"},
		}, []string{"Support"}, 1, 0},
	} {
		t.Run(name, func(t *testing.T) {
			var body struct {
				Memories []struct {
					Name string `json:"name"`
				} `json:"memories"`
				Total        int                `json:"total"`
				SourceTotals memorySourceCounts `json:"sourceTotals"`
			}
			require.Equal(t, 200, f.get(t, "?"+test.query.Encode(), &body))
			var names []string
			for _, memory := range body.Memories {
				names = append(names, memory.Name)
			}
			require.ElementsMatch(t, test.want, names)
			require.Equal(t, len(test.want), body.Total)
			require.Equal(t, memorySourceCounts{Native: test.native, ExternalTMS: test.external}, body.SourceTotals)
		})
	}
	for _, query := range []string{"syncState=later", "access=own", "hasDrafts=maybe", "searchIn=entries"} {
		var body struct {
			Error string `json:"error"`
		}
		require.Equal(t, 400, f.get(t, "?"+query, &body), query)
		require.Equal(t, "invalid_query", body.Error)
	}
}

func TestMemoryLibraryTotals(t *testing.T) {
	f := newMemoryLibraryFixture(t, "admin")
	var body struct {
		Totals memoryLibraryTotals `json:"totals"`
	}
	require.Equal(t, 200, f.get(t, "/totals", &body))
	// Website counts once for its two memories, and so does the TMS project of the other two.
	require.Equal(t, memoryLibraryTotals{
		Memories: memorySourceCounts{Native: 2, ExternalTMS: 2}, Units: 503, UncountedMemories: 1, Projects: 3,
	}, body.Totals)

	// Once a project of the workspace is linked to the TMS project, both are one project.
	_, err := f.scope.Pool.Exec(t.Context(), `update projects set external_provider_kind='crowdin', external_project_id='77' where id=$1`, f.website)
	require.NoError(t, err)
	require.Equal(t, 200, f.get(t, "/totals", &body))
	require.Equal(t, 2, body.Totals.Projects)

	for query, want := range map[string]int{
		"projectId=" + f.website:                         2,
		"projectId=" + f.website + "&linkedProject=true": 4,
		"searchIn=all&search=website":                    4,
	} {
		var list struct {
			Total int `json:"total"`
		}
		require.Equal(t, 200, f.get(t, "?"+query, &list))
		require.Equal(t, want, list.Total, query)
	}

	require.Equal(t, 200, f.get(t, "/totals?source=native", &body))
	require.Equal(t, memoryLibraryTotals{
		Memories: memorySourceCounts{Native: 2}, Units: 3, Projects: 2,
	}, body.Totals)
	var refused map[string]any
	require.Equal(t, 400, f.get(t, "/totals?source=later", &refused))
}

func TestMemoryLibraryForAMember(t *testing.T) {
	f := newMemoryLibraryFixture(t, "member")
	team := f.scope.MustTeam(t, "web", "Web", "member")
	closed := f.scope.MustTeam(t, "closed", "Closed", "")
	_, err := f.scope.Pool.Exec(t.Context(), `
        update projects set team_id=case when id=$1 then $2::uuid else $3::uuid end where organization_id=$4`, f.website, team, closed, f.scope.OrganizationID)
	require.NoError(t, err)
	// The team reads the website in French only.
	_, err = f.scope.Pool.Exec(t.Context(), `update projects set owning_team_locales='{fr-FR}' where id=$1`, f.website)
	require.NoError(t, err)

	var totals struct {
		Totals memoryLibraryTotals `json:"totals"`
	}
	require.Equal(t, 200, f.get(t, "/totals", &totals))
	require.Equal(t, 501, totals.Totals.Units, "one French entry and what the TMS reports")
	require.Equal(t, 2, totals.Totals.Projects, "the website and the TMS project, not the closed one")

	count := func(query string) int {
		var body struct {
			Total int `json:"total"`
		}
		require.Equal(t, 200, f.get(t, "?"+query, &body))
		return body.Total
	}
	require.Zero(t, count("access=edit"))
	require.Equal(t, 4, count("access=view"))
	require.Zero(t, count("hasDrafts=true"), "the draft is in German")
	require.Zero(t, count("searchIn=all&search=de-DE"))
	require.Zero(t, count("searchIn=all&search=help"), "the project is closed to them")
	require.Equal(t, 1, count("searchIn=all&search=fr-FR"))
}

// Search and totals read each language pair of a memory once, so pairs that share a source or a
// target language must all be found, and their entries counted.
func TestMemoryLibraryReadsEveryLanguagePair(t *testing.T) {
	api, scope := memoryTestAPI(t, "member")
	open := scope.MustMemory(t, "", "Open")
	limited := scope.MustMemory(t, "", "Limited")
	empty := scope.MustMemory(t, "", "Empty")
	project := scope.MustProject(t, uniqueProjectID("limited"), "Limited project")
	mustAttachMemory(t, scope, project, limited)
	mustAttachMemory(t, scope, project, empty)
	team := scope.MustTeam(t, "web", "Web", "member")
	_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$2, owning_team_locales='{fr-FR,ja-JP}' where id=$1`, project, team)
	require.NoError(t, err)
	for _, memory := range []string{open, limited} {
		for _, pair := range [][2]string{{"de-DE", "fr-FR"}, {"en-US", "de-DE"}, {"en-US", "fr-FR"}, {"en-US", "vi-VN"}, {"pt-BR", "ja-JP"}} {
			mustMemoryEntry(t, scope, memory, pair[0], pair[1], "Save", "1")
			mustMemoryEntry(t, scope, memory, pair[0], pair[1], "Close", "2")
		}
	}
	f := memoryLibraryFixture{api: api, scope: scope}

	var totals struct {
		Totals memoryLibraryTotals `json:"totals"`
	}
	require.Equal(t, 200, f.get(t, "/totals", &totals))
	require.Equal(t, memoryLibraryTotals{
		Memories: memorySourceCounts{Native: 3}, Units: 10 + 6, Projects: 1,
	}, totals.Totals)

	for search, want := range map[string]int{
		"fr-FR": 2, "ja-JP": 2, "pt-BR": 2, "de-DE": 2, "en-US": 2,
		"vi-VN": 1, "es-ES": 0,
	} {
		var list struct {
			Total int `json:"total"`
		}
		require.Equal(t, 200, f.get(t, "?searchIn=all&search="+search, &list))
		require.Equal(t, want, list.Total, search)
	}
}

// Without statistics, as right after an import, PostgreSQL takes a memory for a small one. It must
// still step through the index, not read and sort every entry for each language pair.
func TestMemoryLibraryStepsThroughLanguagePairs(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memory := scope.MustMemory(t, "", "")
	var plan []string
	require.NoError(t, readMemoryLibrary(t.Context(), api.pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(t.Context(), `explain select exists(`+memoryLocalePairsSQL("m")+` select 1 from locale_pair) from memories m where m.id=$1`, memory)
		if err != nil {
			return err
		}
		plan, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return err
	}))
	text := strings.Join(plan, "\n")
	require.Equal(t, 2, strings.Count(text, "using memory_entries_memory_locale_source_context_key"), text)
	require.NotContains(t, text, "Sort", text)
}
