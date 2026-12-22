package main

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/stretchr/testify/require"
)

type fakeTMSItemStore struct {
	itemErr          error
	itemCalls        []string
	termCreate       glossaryTermCreate
	entryCreate      memoryEntryCreate
	entryCreated     bool
	deletedSourceIDs []string
}

func (s *fakeTMSItemStore) deleteTranslation(_ context.Context, _ principal, projectID, stringID, locale string) error {
	s.itemCalls = append(s.itemCalls, "deleteTranslation:"+projectID+":"+stringID+":"+locale)
	return s.itemErr
}

func (s *fakeTMSItemStore) createGlossaryTerm(_ context.Context, _ principal, glossaryID string, input glossaryTermCreate) (glossaryTerm, error) {
	s.itemCalls = append(s.itemCalls, "createGlossaryTerm:"+glossaryID)
	s.termCreate = input
	return glossaryTerm{ID: "term-1", ConceptID: "concept-1", Locale: input.Locale, Term: input.Term, Status: input.Status}, s.itemErr
}

func (s *fakeTMSItemStore) deleteGlossaryTerm(_ context.Context, _ principal, glossaryID, termID string) error {
	s.itemCalls = append(s.itemCalls, "deleteGlossaryTerm:"+glossaryID+":"+termID)
	return s.itemErr
}

func (s *fakeTMSItemStore) createMemoryEntry(_ context.Context, _ principal, memoryID string, input memoryEntryCreate) (memoryEntry, bool, error) {
	s.itemCalls = append(s.itemCalls, "createMemoryEntry:"+memoryID)
	s.entryCreate = input
	return memoryEntry{ID: "entry-1", SourceText: input.SourceText, TargetText: input.TargetText, ReviewStatus: input.ReviewStatus}, s.entryCreated, s.itemErr
}

func (s *fakeTMSItemStore) deleteMemoryEntry(_ context.Context, _ principal, memoryID, entryID string) error {
	s.itemCalls = append(s.itemCalls, "deleteMemoryEntry:"+memoryID+":"+entryID)
	return s.itemErr
}

func (s *fakeTMSItemStore) deleteSourceFile(_ context.Context, _ principal, projectID, fileID string) error {
	s.deletedSourceIDs = append(s.deletedSourceIDs, projectID+":"+fileID)
	return s.itemErr
}

type fakeQAStore struct {
	qaErr      error
	qaFilters  qaFindingFilters
	qaFindings []qaFinding
	qaRunID    string
	qaRuns     []qaRun
	qaLimit    int
	qaOffset   int
}

func (s *fakeQAStore) getProjectQASettings(context.Context, principal, string) (projectQASettings, error) {
	return projectQASettings{Cadence: "daily", CheckPolicy: json.RawMessage("null")}, s.qaErr
}

func (s *fakeQAStore) listQARuns(_ context.Context, _ principal, _ string, limit, offset int) ([]qaRun, int, error) {
	s.qaLimit, s.qaOffset = limit, offset
	return s.qaRuns, len(s.qaRuns), s.qaErr
}

func (s *fakeQAStore) getQARun(_ context.Context, _ principal, _, runID string) (qaRun, error) {
	return qaRun{ID: runID, Status: "succeeded"}, s.qaErr
}

func (s *fakeQAStore) listQAFindings(_ context.Context, _ principal, _ string, filters qaFindingFilters) ([]qaFinding, int, string, error) {
	s.qaFilters = filters
	if s.qaFindings == nil {
		s.qaFindings = []qaFinding{}
	}
	return s.qaFindings, len(s.qaFindings), s.qaRunID, s.qaErr
}

func TestTMSItemRoutes(t *testing.T) {
	managerScopes := authz.EffectivePermissions([]string{"files:read", "files:write", "memories:read", "memories:write"}, "admin")
	memberReadScopes := authz.EffectivePermissions([]string{"files:read"}, "member")

	t.Run("deletes a translation", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodDelete, "/v1/projects/project-1/strings/string-1/translations/fr", "")
		require.Equal(t, http.StatusNoContent, w.Code, w.Body.String())
		require.Equal(t, []string{"deleteTranslation:project-1:string-1:fr"}, store.itemCalls)
	})

	t.Run("refuses deleting an approved translation without approval rights", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.itemErr = errApprovalForbidden
		w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodDelete, "/v1/projects/project-1/strings/string-1/translations/fr", "")
		require.Equal(t, http.StatusForbidden, w.Code)
		require.Contains(t, w.Body.String(), "translations:approve")
	})

	t.Run("needs strings:write to delete a translation", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(memberReadScopes...), store, http.MethodDelete, "/v1/projects/project-1/strings/string-1/translations/fr", "")
		require.Equal(t, http.StatusForbidden, w.Code)
		require.Empty(t, store.itemCalls)
	})

	t.Run("deletes a source file", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodDelete, "/v1/projects/project-1/source-files/file-1", "")
		require.Equal(t, http.StatusNoContent, w.Code, w.Body.String())
		require.Equal(t, []string{"project-1:file-1"}, store.deletedSourceIDs)

		store.itemErr = errProjectSourceFileNotFound
		w = sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodDelete, "/v1/projects/project-1/source-files/file-2", "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), "source_file_not_found")
	})

	t.Run("deleting a source file needs a role that may change projects", func(t *testing.T) {
		for _, role := range []string{"translator", "reviewer"} {
			store := &fakeResourceStore{}
			scopes := authz.EffectivePermissions([]string{"files:read", "files:write"}, role)
			w := sendResource(t, resourcePrincipal(scopes...), store, http.MethodDelete, "/v1/projects/project-1/source-files/file-1", "")
			require.Equal(t, http.StatusForbidden, w.Code, role)
			require.Contains(t, w.Body.String(), "projects:write", role)
			require.Empty(t, store.deletedSourceIDs, role)
		}
	})

	t.Run("creates a glossary term with defaults", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodPost, "/v1/glossaries/glossary-1/terms",
			`{"locale":" en ","term":" Checkout ","conceptId":" concept-1 "}`)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, "en", store.termCreate.Locale)
		require.Equal(t, "Checkout", store.termCreate.Term)
		require.Equal(t, "preferred", store.termCreate.Status)
		require.NotNil(t, store.termCreate.ConceptID)
		require.Equal(t, "concept-1", *store.termCreate.ConceptID)
		require.Contains(t, w.Body.String(), `"term":{"id":"term-1"`)
	})

	t.Run("validates a glossary term", func(t *testing.T) {
		store := &fakeResourceStore{}
		for _, body := range []string{`{"locale":"en"}`, `{"term":"x"}`, `{"locale":"en","term":"x","status":"forbidden"}`} {
			w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodPost, "/v1/glossaries/glossary-1/terms", body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
		}
		require.Empty(t, store.itemCalls)
	})

	t.Run("maps glossary term errors", func(t *testing.T) {
		cases := map[error]int{
			errGlossaryTermExists:        http.StatusConflict,
			errGlossaryConceptNeedsTerm:  http.StatusBadRequest,
			errGlossaryConceptNotFound:   http.StatusNotFound,
			errGlossaryWriteForbidden:    http.StatusForbidden,
			errGlossaryProposalsDisabled: http.StatusForbidden,
			errGlossaryNotNative:         http.StatusConflict,
			errGlossaryNotFound:          http.StatusNotFound,
		}
		for storeErr, status := range cases {
			store := &fakeResourceStore{}
			store.itemErr = storeErr
			w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodPost, "/v1/glossaries/glossary-1/terms", `{"locale":"en","term":"x"}`)
			require.Equal(t, status, w.Code, storeErr.Error())
		}
	})

	t.Run("deletes a glossary term", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodDelete, "/v1/glossaries/glossary-1/terms/term-1", "")
		require.Equal(t, http.StatusNoContent, w.Code, w.Body.String())
		require.Equal(t, []string{"deleteGlossaryTerm:glossary-1:term-1"}, store.itemCalls)

		w = sendResource(t, resourcePrincipal(memberReadScopes...), store, http.MethodDelete, "/v1/glossaries/glossary-1/terms/term-1", "")
		require.Equal(t, http.StatusForbidden, w.Code)
	})

	t.Run("creates and replaces memory entries", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.entryCreated = true
		body := `{"sourceLocale":"en","targetLocale":"fr","sourceText":"Save","targetText":"Enregistrer"}`
		w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodPost, "/v1/translation-memories/memory-1/entries", body)
		require.Equal(t, http.StatusCreated, w.Code, w.Body.String())
		require.Equal(t, "approved", store.entryCreate.ReviewStatus)
		require.Contains(t, w.Body.String(), `"entry":{"id":"entry-1"`)

		store.entryCreated = false
		w = sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodPost, "/v1/translation-memories/memory-1/entries", body)
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	})

	t.Run("validates memory entries", func(t *testing.T) {
		store := &fakeResourceStore{}
		for _, body := range []string{
			`{"sourceLocale":"en","targetLocale":"en","sourceText":"a","targetText":"b"}`,
			`{"sourceLocale":"en","targetLocale":"fr","sourceText":" ","targetText":"b"}`,
			`{"sourceLocale":"en","targetLocale":"fr","sourceText":"a","targetText":"b","reviewStatus":"done"}`,
		} {
			w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodPost, "/v1/translation-memories/memory-1/entries", body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
		}
		require.Empty(t, store.itemCalls)
	})

	t.Run("deletes a memory entry and maps missing ones", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodDelete, "/v1/translation-memories/memory-1/entries/entry-1", "")
		require.Equal(t, http.StatusNoContent, w.Code, w.Body.String())

		store.itemErr = errMemoryEntryNotFound
		w = sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodDelete, "/v1/translation-memories/memory-1/entries/entry-2", "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), "translation_memory_entry_not_found")

		store.itemErr = errMemoryArchived
		w = sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodDelete, "/v1/translation-memories/memory-1/entries/entry-2", "")
		require.Equal(t, http.StatusConflict, w.Code)
	})
}

func TestQARoutes(t *testing.T) {
	scopes := authz.EffectivePermissions([]string{"files:read"}, "member")

	t.Run("reads settings", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(scopes...), store, http.MethodGet, "/v1/projects/project-1/qa/settings", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.JSONEq(t, `{"settings":{"cadence":"daily","checkPolicy":null,"lastScanAt":null}}`, w.Body.String())
	})

	t.Run("lists runs with pagination", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.qaRuns = []qaRun{{ID: "run-1", Status: "succeeded", CreatedAt: time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)}}
		w := sendResource(t, resourcePrincipal(scopes...), store, http.MethodGet, "/v1/projects/project-1/qa/runs?limit=5&offset=5", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, 5, store.qaLimit)
		require.Equal(t, 5, store.qaOffset)
		require.Contains(t, w.Body.String(), `"runs":[{"id":"run-1"`)
	})

	t.Run("maps a missing run", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.qaErr = errQARunNotFound
		w := sendResource(t, resourcePrincipal(scopes...), store, http.MethodGet, "/v1/projects/project-1/qa/runs/run-9", "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), "qa_run_not_found")
	})

	t.Run("lists open current findings by default", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.qaRunID = "run-1"
		w := sendResource(t, resourcePrincipal(scopes...), store, http.MethodGet, "/v1/projects/project-1/qa/findings?severity=error&locale=fr", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, qaFindingFilters{Status: "open", Severity: "error", Locale: "fr", Limit: 50}, store.qaFilters)
		require.JSONEq(t, `{"runId":"run-1","findings":[],"pagination":{"offset":0,"limit":50,"total":0}}`, w.Body.String())
	})

	t.Run("reports no scan yet", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(scopes...), store, http.MethodGet, "/v1/projects/project-1/qa/findings?status=all&includeOutdated=true", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.True(t, store.qaFilters.IncludeOutdated)
		require.Equal(t, "all", store.qaFilters.Status)
		require.Contains(t, w.Body.String(), `"runId":null`)
	})

	t.Run("validates finding filters", func(t *testing.T) {
		store := &fakeResourceStore{}
		for _, query := range []string{"status=closed", "severity=info", "includeOutdated=yes"} {
			w := sendResource(t, resourcePrincipal(scopes...), store, http.MethodGet, "/v1/projects/project-1/qa/findings?"+query, "")
			require.Equal(t, http.StatusBadRequest, w.Code, query)
		}
	})
}
