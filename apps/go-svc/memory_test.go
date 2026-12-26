package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

const (
	testMemoryID     = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
	testMemoryOrgID  = "22222222-2222-4222-8222-222222222222"
	testMemoryUserID = "33333333-3333-4333-8333-333333333333"
	testMemoryEntry  = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
	testMemoryBase   = "/v1/orgs/acme/translation-memories"
)

func memoryTestAPI(t *testing.T, role string) (*memoryAPI, *testenv.Scope) {
	t.Helper()
	scope := testenv.Seed(t, testenv.Options{Role: role})
	return &memoryAPI{
		pool:       scope.Pool,
		membership: scope.Membership(role),
		analytics:  &recordingMemberAnalytics{},
	}, scope
}

func memoryTestAnalytics(api *memoryAPI) *recordingMemberAnalytics {
	rec, _ := api.analytics.(*recordingMemberAnalytics)
	return rec
}

func memoryRequest(api *memoryAPI, scope *testenv.Scope, method, path, body string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func memoryRequestForTest(api *memoryAPI, method, path, body string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: "user_live"}})
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func mustMemoryEntry(t *testing.T, scope *testenv.Scope, memoryID, sourceLocale, targetLocale, sourceText, targetText string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into memory_entries (
            id, memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, provenance, created_by_user_id
        ) values ($1, $2, $3, $4, $5, $6, $7, 100, 'manual', $8)`,
		id, memoryID, sourceLocale, targetLocale, sourceText, normalizeMemorySourceText(sourceText), targetText, scope.UserID)
	require.NoError(t, err)
	return id
}

func mustAttachMemory(t testing.TB, scope *testenv.Scope, projectID, memoryID string) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_memories (organization_id, project_id, memory_id, priority)
        values ($1, $2, $3, 0)`,
		scope.OrganizationID, projectID, memoryID)
	require.NoError(t, err)
}

func TestNativeMemoryListEntryDerivedStats(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	emptyID := scope.MustMemory(t, "", "Empty TM")
	withEntriesID := scope.MustMemory(t, "", "Filled TM")
	mustMemoryEntry(t, scope, withEntriesID, "en-US", "fr-FR", "Hello", "Bonjour")
	mustMemoryEntry(t, scope, withEntriesID, "en-US", "de-DE", "World", "Welt")
	// Another entry for a known pair, a language that is both a source and a target, and a blank one.
	mustMemoryEntry(t, scope, withEntriesID, "en-US", "de-DE", "Hello", "Hallo")
	mustMemoryEntry(t, scope, withEntriesID, "fr-FR", "en-US", "Bonjour", "Hello")
	mustMemoryEntry(t, scope, withEntriesID, "en-US", "", "Untargeted", "Untargeted")

	_, err := scope.Pool.Exec(t.Context(), `
		update memories
		set segment_count = 999, locale_coverage = '["ja-JP"]'::jsonb
		where id = $1`, withEntriesID)
	require.NoError(t, err)

	rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories")+"?source=native", "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	var body struct {
		Memories []struct {
			ID             string   `json:"id"`
			SegmentCount   int      `json:"segmentCount"`
			LocaleCoverage []string `json:"localeCoverage"`
			SourceLocales  []string `json:"sourceLocales"`
		} `json:"memories"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))

	byID := map[string]struct {
		SegmentCount   int
		LocaleCoverage []string
		SourceLocales  []string
	}{}
	for _, memory := range body.Memories {
		byID[memory.ID] = struct {
			SegmentCount   int
			LocaleCoverage []string
			SourceLocales  []string
		}{memory.SegmentCount, memory.LocaleCoverage, memory.SourceLocales}
	}

	require.Equal(t, 0, byID[emptyID].SegmentCount)
	require.Empty(t, byID[emptyID].LocaleCoverage)
	require.Equal(t, []string{}, byID[emptyID].SourceLocales)
	require.Equal(t, 5, byID[withEntriesID].SegmentCount)
	require.Equal(t, []string{"de-DE", "en-US", "fr-FR"}, byID[withEntriesID].LocaleCoverage)
	require.Equal(t, []string{"en-US", "fr-FR"}, byID[withEntriesID].SourceLocales)

	get := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+withEntriesID), "")
	require.Equal(t, 200, get.Code, get.Body.String())
	var detail struct {
		Memory struct {
			SegmentCount   int      `json:"segmentCount"`
			LocaleCoverage []string `json:"localeCoverage"`
			ProjectCount   int      `json:"projectCount"`
		} `json:"memory"`
	}
	require.NoError(t, json.Unmarshal(get.Body.Bytes(), &detail))
	require.Equal(t, 5, detail.Memory.SegmentCount)
	require.Equal(t, []string{"de-DE", "en-US", "fr-FR"}, detail.Memory.LocaleCoverage)
}

func TestNativeMemoryEntryStatsKeepMemoriesApart(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	first := scope.MustMemory(t, "", "First TM")
	second := scope.MustMemory(t, "", "Second TM")
	blank := scope.MustMemory(t, "", "Blank TM")
	unlisted := scope.MustMemory(t, "", "Unlisted TM")
	mustMemoryEntry(t, scope, first, "en-US", "fr-FR", "Hello", "Bonjour")
	mustMemoryEntry(t, scope, first, "en-US", "fr-FR", "World", "Monde")
	mustMemoryEntry(t, scope, second, "en-US", "fr-FR", "Hello", "Salut")
	mustMemoryEntry(t, scope, second, "", "ja-JP", "Unsourced", "Unsourced")
	mustMemoryEntry(t, scope, second, "en-US", "en-US", "Same language", "Same language")
	mustMemoryEntry(t, scope, blank, "", "", "No languages", "No languages")
	mustMemoryEntry(t, scope, unlisted, "en-US", "de-DE", "Hello", "Hallo")

	reported := 7
	records := []memoryRecord{
		{ID: second, Source: "native"},
		{ID: uuid.NewString(), Source: "external_tms", SegmentCount: &reported, LocaleCoverage: []string{"es-ES"}},
		{ID: blank, Source: "native"},
		{ID: first, Source: "native"},
	}
	require.NoError(t, api.attachNativeMemoryEntryStats(t.Context(), records))

	for i, want := range []struct {
		count   int
		locales []string
	}{
		0: {3, []string{"en-US", "fr-FR", "ja-JP"}},
		2: {1, []string{}},
		3: {2, []string{"en-US", "fr-FR"}},
	} {
		if records[i].Source != "native" {
			continue
		}
		require.NotNil(t, records[i].SegmentCount)
		require.Equal(t, want.count, *records[i].SegmentCount)
		require.Equal(t, want.locales, records[i].LocaleCoverage)
	}
	require.NotNil(t, records[1].SegmentCount, "a TMS memory keeps the values its provider reported")
	require.Equal(t, 7, *records[1].SegmentCount)
	require.Equal(t, []string{"es-ES"}, records[1].LocaleCoverage)
}

func TestMemoryUnavailableWithoutPool(t *testing.T) {
	rec := memoryRequestForTest(&memoryAPI{}, http.MethodGet, testMemoryBase, "")
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Contains(t, rec.Body.String(), "memory_unavailable")
}

func TestMemoryCreateListEntryConflict(t *testing.T) {
	t.Run("create memory", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories"), `{"name":"Product TM"}`)
		require.Equal(t, 201, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"memory"`)
		require.Contains(t, rec.Body.String(), `"resourceKind":"native"`)
		require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
	})
	t.Run("member cannot create", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "member")
		rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories"), `{"name":"Product TM"}`)
		require.Equal(t, 403, rec.Code)
	})
	t.Run("list memories", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		scope.MustMemory(t, "", "Product TM")
		rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories"), "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"memories"`)
		require.Contains(t, rec.Body.String(), `"total":1`)
	})
	t.Run("entry version conflict", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		id := scope.MustMemory(t, "", "Product TM")
		entryID := mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Hello", "Bonjour")
		rec := memoryRequest(api, scope, "PATCH", scope.OrgPath("/translation-memories/"+id+"/entries/"+entryID), `{"targetText":"Salut","expectedVersion":2}`)
		require.Equal(t, 409, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "stale_memory_entry")
		require.Contains(t, rec.Body.String(), `"memoryEntry"`)
	})
	t.Run("entry patch rejects blank source text", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		id := scope.MustMemory(t, "", "Product TM")
		entryID := mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Hello", "Bonjour")
		rec := memoryRequest(api, scope, "PATCH", scope.OrgPath("/translation-memories/"+id+"/entries/"+entryID), `{"sourceText":"","expectedVersion":1}`)
		require.Equal(t, 400, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "invalid_memory_payload")
	})
	t.Run("detach requires native memory", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		id := scope.MustMemory(t, "", "Product TM")
		_, err := scope.Pool.Exec(t.Context(), `update memories set source='external_tms' where id=$1`, id)
		require.NoError(t, err)
		rec := memoryRequest(api, scope, "DELETE", scope.OrgPath("/translation-memories/"+id+"/projects/"+uuid.NewString()), "")
		require.Equal(t, 403, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "external_tms_memory_immutable")
	})
	t.Run("delete rejects archived memory", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		id := scope.MustMemory(t, "", "Product TM")
		_, err := scope.Pool.Exec(t.Context(), `update memories set status='archived' where id=$1`, id)
		require.NoError(t, err)
		rec := memoryRequest(api, scope, "DELETE", scope.OrgPath("/translation-memories/"+id), "")
		require.Equal(t, 403, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "memory_action_archived")
	})
	t.Run("import rejects dry run", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		id := scope.MustMemory(t, "", "Product TM")
		body := `{"format":"csv","content":"source_locale,target_locale,source_text,target_text\nen-US,fr-FR,Hello,Bonjour","dryRun":true}`
		rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), body)
		require.Equal(t, 400, rec.Code, rec.Body.String())
	})
	t.Run("export tmx content type", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		id := scope.MustMemory(t, "", "Product TM")
		mustMemoryEntry(t, scope, id, "en-US", "fr-FR", "Hello", "Bonjour")
		rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+id+"/entries/export?format=tmx"), "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.Contains(t, rec.Header().Get("Content-Type"), "tmx")
		require.Contains(t, rec.Body.String(), "<tmx")
	})
	t.Run("promote from project", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		id := scope.MustMemory(t, "", "Product TM")
		projectID := scope.MustProject(t, scope.ProjectID, "Project")
		mustAttachMemory(t, scope, projectID, id)
		keyID := uuid.NewString()
		_, err := scope.Pool.Exec(t.Context(), `
            insert into project_translation_keys (
                id, organization_id, project_id, key, source_text, normalized_source_text
            ) values ($1, $2, $3, 'greeting', 'Hello', 'hello')`,
			keyID, scope.OrganizationID, projectID)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `
            insert into project_translations (
                organization_id, project_id, translation_key_id, target_locale, text, status
            ) values ($1, $2, $3, 'fr-FR', 'Bonjour', 'approved')`,
			scope.OrganizationID, projectID, keyID)
		require.NoError(t, err)
		body := `{"projectId":"` + projectID + `","sourceLocale":"en-US"}`
		rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/promote-from-project"), body)
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"promoted":1`)
	})
	t.Run("list import and export attempts", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		id := scope.MustMemory(t, "", "Product TM")
		attemptID := uuid.NewString()
		_, err := scope.Pool.Exec(t.Context(), `
			insert into memory_import_attempts (
				id, organization_id, memory_id, created_by_user_id, operation, status, mode, format,
				result_filename, result_object_key, counts
			) values ($1,$2,$3,$4,'export','completed','export','tmx','product-tm.tmx','exports/product-tm.tmx','{"entries":2}'::jsonb)`,
			attemptID, scope.OrganizationID, id, scope.UserID)
		require.NoError(t, err)
		rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+id+"/import-attempts"), "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), attemptID)
		require.Contains(t, rec.Body.String(), `"operation":"export"`)
		require.Contains(t, rec.Body.String(), `"entries":2`)
	})
	t.Run("list import attempts", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		id := scope.MustMemory(t, "", "Product TM")
		body := `{"format":"csv","content":"source_locale,target_locale,source_text,target_text\nen-US,fr-FR,Hello,Bonjour"}`
		importRec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), body)
		require.Equal(t, 201, importRec.Code, importRec.Body.String())
		rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+id+"/import-attempts"), "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"memoryImportAttempts"`)
	})
	t.Run("create entry", func(t *testing.T) {
		api, scope := memoryTestAPI(t, "admin")
		id := scope.MustMemory(t, "", "Product TM")
		rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries"), `{"sourceLocale":"en-US","targetLocale":"fr-FR","sourceText":"Hello","targetText":"Bonjour"}`)
		require.Equal(t, 201, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"memoryEntry"`)
	})
}

func TestMemoryListCountsAccessibleProjects(t *testing.T) {
	api, scope := memoryTestAPI(t, "member")
	accessibleTeam := scope.MustTeam(t, "accessible", "Accessible", "member")
	restrictedTeam := scope.MustTeam(t, "restricted", "Restricted", "")
	accessibleProject := scope.MustProject(t, uniqueProjectID("paccess"), "Accessible")
	restrictedProject := scope.MustProject(t, uniqueProjectID("prestrict"), "Restricted")
	_, err := scope.Pool.Exec(t.Context(), `
		update projects set team_id = case id when $1 then $2::uuid else $4::uuid end
		where id in ($1, $3)`,
		accessibleProject, accessibleTeam, restrictedProject, restrictedTeam)
	require.NoError(t, err)

	memoryID := scope.MustMemory(t, "", "Shared TM")
	mustAttachMemory(t, scope, accessibleProject, memoryID)
	mustAttachMemory(t, scope, restrictedProject, memoryID)

	list := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories"), "")
	require.Equal(t, 200, list.Code, list.Body.String())
	var body struct {
		Memories []struct {
			ID           string `json:"id"`
			ProjectCount int    `json:"projectCount"`
		} `json:"memories"`
	}
	require.NoError(t, json.Unmarshal(list.Body.Bytes(), &body))
	require.Len(t, body.Memories, 1)
	require.Equal(t, memoryID, body.Memories[0].ID)
	require.Equal(t, 1, body.Memories[0].ProjectCount)

	detail := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+memoryID+"/projects"), "")
	require.Equal(t, 200, detail.Code, detail.Body.String())
	var projects struct {
		Projects []struct {
			ProjectID string `json:"projectId"`
		} `json:"projects"`
	}
	require.NoError(t, json.Unmarshal(detail.Body.Bytes(), &projects))
	require.Len(t, projects.Projects, 1)
	require.Equal(t, accessibleProject, projects.Projects[0].ProjectID)
}

func TestMemoryListCountsUnassignedProjectsViaDefaultTeam(t *testing.T) {
	api, scope := memoryTestAPI(t, "member")
	_ = scope.MustTeam(t, "default", "Default", "member")
	restrictedTeam := scope.MustTeam(t, "restricted", "Restricted", "")
	unassignedProject := scope.MustProject(t, uniqueProjectID("punassign"), "Unassigned")
	restrictedProject := scope.MustProject(t, uniqueProjectID("prestrict2"), "Restricted")
	_, err := scope.Pool.Exec(t.Context(), `
		update projects set team_id = $2
		where id = $1`,
		restrictedProject, restrictedTeam)
	require.NoError(t, err)

	var unassignedTeamID *string
	err = scope.Pool.QueryRow(t.Context(), `select team_id from projects where id=$1`, unassignedProject).Scan(&unassignedTeamID)
	require.NoError(t, err)
	require.Nil(t, unassignedTeamID)

	memoryID := scope.MustMemory(t, "", "Unassigned TM")
	mustAttachMemory(t, scope, unassignedProject, memoryID)
	mustAttachMemory(t, scope, restrictedProject, memoryID)

	list := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories"), "")
	require.Equal(t, 200, list.Code, list.Body.String())
	var body struct {
		Memories []struct {
			ID           string `json:"id"`
			ProjectCount int    `json:"projectCount"`
		} `json:"memories"`
	}
	require.NoError(t, json.Unmarshal(list.Body.Bytes(), &body))
	require.Len(t, body.Memories, 1)
	require.Equal(t, memoryID, body.Memories[0].ID)
	require.Equal(t, 1, body.Memories[0].ProjectCount)

	detail := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+memoryID+"/projects"), "")
	require.Equal(t, 200, detail.Code, detail.Body.String())
	var projects struct {
		Projects []struct {
			ProjectID string `json:"projectId"`
		} `json:"projects"`
	}
	require.NoError(t, json.Unmarshal(detail.Body.Bytes(), &projects))
	require.Len(t, projects.Projects, 1)
	require.Equal(t, unassignedProject, projects.Projects[0].ProjectID)
}

func TestMemoryRequestLogPath(t *testing.T) {
	path := "/v1/orgs/acme/translation-memories/" + testMemoryID + "/entries"
	require.Equal(t, "/v1/orgs/{organizationSlug}/translation-memories/{resource}", requestLogPath(path))
}

func TestMemoryActorPermissions(t *testing.T) {
	require.True(t, memoryActor{role: "admin"}.canWriteMemories())
	require.True(t, memoryActor{role: "localization_manager"}.canWriteMemories())
	require.False(t, memoryActor{role: "reviewer"}.canWriteMemories())
	require.False(t, memoryActor{role: "translator"}.canWriteMemories())
	require.False(t, memoryActor{role: "member"}.canWriteMemories())

	require.True(t, memoryActor{role: "admin"}.canReviewMemories())
	require.True(t, memoryActor{role: "localization_manager"}.canReviewMemories())
	require.True(t, memoryActor{role: "reviewer"}.canReviewMemories())
	require.False(t, memoryActor{role: "translator"}.canReviewMemories())
	require.False(t, memoryActor{role: "member"}.canReviewMemories())

	require.True(t, memoryActor{role: "admin"}.orgWideAccess())
	require.False(t, memoryActor{role: "reviewer"}.orgWideAccess())
}

func TestNormalizeMemorySourceText(t *testing.T) {
	// Guard the Bolt ASCII / streaming rewrite against behavior drift vs the
	// historical NFKC + collapse-whitespace + lowercase contract used for TM lookups.
	cases := []struct {
		name string
		in   string
		want string
	}{
		{name: "empty", in: "", want: ""},
		{name: "whitespace only ascii", in: " \t\n\r\f\v ", want: ""},
		{name: "already normalized ascii", in: "hello world", want: "hello world"},
		{name: "trim and collapse ascii", in: "  Hello   WORLD  ", want: "Hello WORLD"},
		{name: "ascii control whitespace", in: "A\t\nB\r\fC\vD", want: "A B C D"},
		{name: "ascii double space mid", in: "foo  bar", want: "foo bar"},
		{name: "nbsp and unicode space", in: "\u00a0A\t  B\n", want: "A B"},
		{name: "precomposed accent", in: "CAFÉ", want: "CAFÉ"},
		{name: "combining accent", in: "CAFE\u0301", want: "CAFÉ"},
		{name: "fullwidth latin nfkc", in: "Ｈｅｌｌｏ", want: "Hello"},
		{name: "fi ligature nfkc", in: "ﬁle", want: "file"},
		{name: "mixed ascii and accent trim", in: "  Brand\u00a0Name  ", want: "Brand Name"},
		{name: "keeps case apart", in: "US", want: "US"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, normalizeMemorySourceText(tc.in))
		})
	}
}

func TestNormalizeMemorySourceTextNormalizedASCIIZeroAllocs(t *testing.T) {
	in := "hello world"
	allocs := testing.AllocsPerRun(1000, func() {
		got := normalizeMemorySourceText(in)
		if got != in {
			t.Fatalf("unexpected normalize result %q", got)
		}
	})
	require.Zero(t, allocs)
}

func TestMemoryProjectAttachmentWritable(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Shared TM")
	projectID := scope.MustProject(t, scope.ProjectID, "Project")
	path := scope.OrgPath("/translation-memories/" + id + "/projects")
	writable := func() (bool, int) {
		t.Helper()
		var value bool
		var priority int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select writable, priority from project_memories where memory_id=$1 and project_id=$2`, id, projectID).Scan(&value, &priority))
		return value, priority
	}

	// A shared memory attaches read-only unless the caller asks.
	rec := memoryRequest(api, scope, "POST", path, `{"projectId":"`+projectID+`","priority":3}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"writable":false`)
	value, priority := writable()
	require.False(t, value)
	require.Equal(t, 3, priority)

	// Switching to read/write keeps the priority.
	rec = memoryRequest(api, scope, "POST", path, `{"projectId":"`+projectID+`","writable":true}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"writable":true`)
	value, priority = writable()
	require.True(t, value)
	require.Equal(t, 3, priority)

	// Re-attaching without the flag keeps it.
	rec = memoryRequest(api, scope, "POST", path, `{"projectId":"`+projectID+`","priority":1}`)
	require.Equal(t, 200, rec.Code, rec.Body.String())
	value, priority = writable()
	require.True(t, value)
	require.Equal(t, 1, priority)

	rec = memoryRequest(api, scope, "GET", path, "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"writable":true`)
}

func TestMemoryProjectAttachmentMatchPenalty(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Old agency TM")
	projectID := scope.MustProject(t, scope.ProjectID, "Project")
	path := scope.OrgPath("/translation-memories/" + id + "/projects")
	attach := func(fields string) (int, string) {
		t.Helper()
		rec := memoryRequest(api, scope, "POST", path, `{"projectId":"`+projectID+`"`+fields+`}`)
		return rec.Code, rec.Body.String()
	}

	code, body := attach(``)
	require.Equal(t, 200, code, body)
	require.Contains(t, body, `"matchPenalty":0`)
	code, body = attach(`,"matchPenalty":15`)
	require.Equal(t, 200, code, body)
	require.Contains(t, body, `"matchPenalty":15`)
	code, body = attach(`,"role":"working"`)
	require.Equal(t, 200, code, body)
	require.Contains(t, body, `"matchPenalty":15`, "a role change keeps the penalty")

	rec := memoryRequest(api, scope, "GET", scope.OrgPath("/projects/"+projectID+"/translation-memories"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"matchPenalty":15`)

	for _, penalty := range []string{"-1", "51"} {
		code, body = attach(`,"matchPenalty":` + penalty)
		require.Equal(t, 400, code, body)
		require.Contains(t, body, "invalid_match_penalty")
	}
	code, body = attach(`,"matchPenalty":0`)
	require.Equal(t, 200, code, body)
	require.Contains(t, body, `"matchPenalty":0`)
}

func TestDeleteMemoryRemovesItsProjectLinks(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	projectID := scope.MustProject(t, "", "Website")
	deleted := scope.MustMemory(t, "", "Deleted")
	kept := scope.MustMemory(t, "", "Kept")
	mustAttachMemory(t, scope, projectID, deleted)
	mustAttachMemory(t, scope, projectID, kept)

	rec := memoryRequest(api, scope, http.MethodDelete, scope.OrgPath("/translation-memories/"+deleted), "")
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())

	require.Equal(t, []string{kept}, projectLinks(t, scope, "project_memories", "memory_id", projectID))
}

func TestMemoryListSearchesNames(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	marketing := scope.MustMemory(t, "", "Marketing site 2025")
	scope.MustMemory(t, "", "Product TM")

	search := func(query string) (ids []string, total int) {
		rec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories")+query, "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		var body struct {
			Memories []struct {
				ID string `json:"id"`
			} `json:"memories"`
			Total int `json:"total"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		for _, memory := range body.Memories {
			ids = append(ids, memory.ID)
		}
		return ids, body.Total
	}
	ids, total := search("?limit=1&search=2025+marketing")
	require.Equal(t, []string{marketing}, ids)
	require.Equal(t, 1, total)
	ids, total = search("?search=_")
	require.Empty(t, ids)
	require.Zero(t, total)
	_, total = search("?search=")
	require.Equal(t, 2, total)
}

func TestPatchMemoryDetails(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product UI")
	path := scope.OrgPath("/translation-memories/" + memoryID)
	stored := func() (name, description string) {
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select name, description from memories where id=$1`, memoryID).Scan(&name, &description))
		return name, description
	}

	rec := memoryRequest(api, scope, http.MethodPatch, path, `{"name":"  Product UI strings ","description":"Web app"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	name, description := stored()
	require.Equal(t, "Product UI strings", name)
	require.Equal(t, "Web app", description)

	// A field left out keeps its value, and an empty description clears it.
	rec = memoryRequest(api, scope, http.MethodPatch, path, `{"description":""}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	name, description = stored()
	require.Equal(t, "Product UI strings", name)
	require.Empty(t, description)

	rec = memoryRequest(api, scope, http.MethodPatch, path, `{"name":"   "}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())

	_, err := scope.Pool.Exec(t.Context(), `update memories set source='external_tms' where id=$1`, memoryID)
	require.NoError(t, err)
	rec = memoryRequest(api, scope, http.MethodPatch, path, `{"name":"Renamed"}`)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	name, _ = stored()
	require.Equal(t, "Product UI strings", name)
}

func TestPatchMemoryNeedsWriteAccess(t *testing.T) {
	api, scope := memoryTestAPI(t, "translator")
	memoryID := scope.MustMemory(t, "", "Product UI")
	path := scope.OrgPath("/translation-memories/" + memoryID)
	for _, method := range []string{http.MethodPatch, http.MethodDelete} {
		rec := memoryRequest(api, scope, method, path, `{"name":"Renamed"}`)
		require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	}
	var name string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select name from memories where id=$1`, memoryID).Scan(&name))
	require.Equal(t, "Product UI", name)
}

type createdMemory struct {
	ID             string   `json:"id"`
	SourceLocale   *string  `json:"sourceLocale"`
	TargetLocales  []string `json:"targetLocales"`
	LocaleCoverage []string `json:"localeCoverage"`
	ProjectCount   int      `json:"projectCount"`
}

func mustDecodeMemory(t *testing.T, body []byte) createdMemory {
	t.Helper()
	var decoded struct {
		Memory createdMemory `json:"memory"`
	}
	require.NoError(t, json.Unmarshal(body, &decoded))
	return decoded.Memory
}

func TestCreateMemoryWithLocalesAndProjects(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	busy := scope.MustProject(t, "", "Website")
	empty := scope.MustProject(t, "project_"+uuid.NewString(), "Help center")
	first := scope.MustMemory(t, "", "First")
	mustAttachMemory(t, scope, busy, first)
	_, err := scope.Pool.Exec(t.Context(), `update project_memories set priority=7 where project_id=$1`, busy)
	require.NoError(t, err)

	rec := memoryRequest(api, scope, http.MethodPost, scope.OrgPath("/translation-memories"),
		fmt.Sprintf(`{"name":"Onboarding","sourceLocale":"en-us","targetLocales":["fr-fr","de-DE","fr-FR"],"projectIds":[%q,%q,%q]}`, busy, empty, busy))
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	memory := mustDecodeMemory(t, rec.Body.Bytes())
	require.Equal(t, "en-US", *memory.SourceLocale)
	require.Equal(t, []string{"fr-FR", "de-DE"}, memory.TargetLocales)
	require.Equal(t, []string{"de-DE", "en-US", "fr-FR"}, memory.LocaleCoverage)
	require.Equal(t, 2, memory.ProjectCount)

	// The languages show on the memory before it has entries.
	rec = memoryRequest(api, scope, http.MethodGet, scope.OrgPath("/translation-memories/"+memory.ID), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, memory, mustDecodeMemory(t, rec.Body.Bytes()))

	// Each project searches it last, and does not write to it.
	rows, err := scope.Pool.Query(t.Context(), `select project_id, priority, writable, master_promotion from project_memories where memory_id=$1`, memory.ID)
	require.NoError(t, err)
	type link struct {
		Priority        int
		Writable        bool
		MasterPromotion string
	}
	links := map[string]link{}
	var id string
	var stored link
	_, err = pgx.ForEachRow(rows, []any{&id, &stored.Priority, &stored.Writable, &stored.MasterPromotion}, func() error {
		links[id] = stored
		return nil
	})
	require.NoError(t, err)
	require.Equal(t, map[string]link{busy: {8, false, "none"}, empty: {0, false, "none"}}, links)
}

func TestCreateMemoryRefusals(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	project := scope.MustProject(t, "", "Website")
	for name, tc := range map[string]struct {
		fields string
		code   int
		error  string
	}{
		"unknown project":   {fmt.Sprintf(`"projectIds":[%q,"missing"]`, project), 404, "project_not_found"},
		"bad source":        {`"sourceLocale":"not a locale"`, 400, "invalid_source_locale"},
		"bad target":        {`"targetLocales":["fr-FR","?"]`, 400, "invalid_target_locales"},
		"source is target":  {`"sourceLocale":"en-US","targetLocales":["en-us"]`, 400, "source_in_targets"},
		"null source":       {`"sourceLocale":null`, 400, "invalid_memory_payload"},
		"blank project":     {`"projectIds":[" "]`, 404, "project_not_found"},
		"projects not list": {`"projectIds":"x"`, 400, "invalid_memory_payload"},
	} {
		t.Run(name, func(t *testing.T) {
			rec := memoryRequest(api, scope, http.MethodPost, scope.OrgPath("/translation-memories"), `{"name":"Refused",`+tc.fields+`}`)
			require.Equal(t, tc.code, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), tc.error)
		})
	}
	// Nothing is left of a refused memory.
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from memories where organization_id=$1 and name='Refused'`, scope.OrganizationID).Scan(&count))
	require.Zero(t, count)
}

func TestCreateMemoryRefusesProjectOfAnotherWorkspace(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	_, other := memoryTestAPI(t, "admin")
	foreign := other.MustProject(t, "", "Foreign")
	rec := memoryRequest(api, scope, http.MethodPost, scope.OrgPath("/translation-memories"), fmt.Sprintf(`{"name":"Refused","projectIds":[%q]}`, foreign))
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
}

func TestMemorySourceLocaleIsFixedByEntries(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	memoryID := scope.MustMemory(t, "", "Product UI")
	path := scope.OrgPath("/translation-memories/" + memoryID)
	patch := func(body string) *httptest.ResponseRecorder {
		return memoryRequest(api, scope, http.MethodPatch, path, body)
	}

	rec := patch(`{"sourceLocale":"de-DE","targetLocales":["fr-FR"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = patch(`{"sourceLocale":"en-US"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = patch(`{"sourceLocale":"fr-FR"}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "source_in_targets")

	mustMemoryEntry(t, scope, memoryID, "en-US", "fr-FR", "Save", "Enregistrer")
	rec = patch(`{"name":"Renamed","sourceLocale":"de-DE"}`)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "memory_source_locale_fixed")

	// The same source and other targets are still accepted.
	rec = patch(`{"sourceLocale":"en-US","targetLocales":["ja-JP"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	memory := mustDecodeMemory(t, memoryRequest(api, scope, http.MethodGet, path, "").Body.Bytes())
	require.Equal(t, "en-US", *memory.SourceLocale)
	require.Equal(t, []string{"ja-JP"}, memory.TargetLocales)
	require.Contains(t, memory.LocaleCoverage, "ja-JP")
	require.Contains(t, memory.LocaleCoverage, "fr-FR")
	var name string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select name from memories where id=$1`, memoryID).Scan(&name))
	require.Equal(t, "Product UI", name)
}
