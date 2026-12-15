package main

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/stretchr/testify/require"
)

type fakeJobStore struct {
	jobErr        error
	jobs          []job
	jobTotal      int
	jobFilters    jobFilters
	jobID         string
	jobPatch      jobPatch
	latestProject string
	latestPath    string
	analysisUnit  string
}

func (s *fakeJobStore) latestJob(_ context.Context, _ principal, projectID, sourcePath string) (job, error) {
	s.latestProject, s.latestPath = projectID, sourcePath
	return job{ID: "job_latest", Kind: "translation", Status: "succeeded"}, s.jobErr
}

func (s *fakeJobStore) jobAnalysis(_ context.Context, _ principal, jobID, unit string) (jobAnalysis, error) {
	s.jobID, s.analysisUnit = jobID, unit
	return jobAnalysis{JobID: jobID, Unit: unit, Bands: []string{}, Steps: []jobAnalysisStep{}, Locales: []jobAnalysisLocale{}}, s.jobErr
}

func (s *fakeJobStore) listJobs(_ context.Context, _ principal, filters jobFilters) ([]job, int, error) {
	s.jobFilters = filters
	return s.jobs, s.jobTotal, s.jobErr
}

func (s *fakeJobStore) getJob(_ context.Context, _ principal, jobID string) (job, error) {
	s.jobID = jobID
	return job{ID: jobID, Kind: "translation", Status: "queued"}, s.jobErr
}

func (s *fakeJobStore) updateJob(_ context.Context, _ principal, jobID string, patch jobPatch) (job, error) {
	s.jobID, s.jobPatch = jobID, patch
	return job{ID: jobID, Title: patch.Title}, s.jobErr
}

var (
	jobReadScopes  = authz.EffectivePermissions([]string{"jobs:read"}, "member")
	jobWriteScopes = authz.EffectivePermissions([]string{"jobs:read", "jobs:write"}, "developer")
)

func TestJobRoutes(t *testing.T) {
	t.Run("list parses filters", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.jobs = []job{{ID: "job_1", Kind: "translation", Status: "succeeded"}}
		store.jobTotal = 1
		w := sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodGet, "/v1/jobs?projectId=project-1&status=succeeded&kind=translation&limit=5", "")
		require.Equal(t, http.StatusOK, w.Code)
		require.Equal(t, jobFilters{ProjectID: "project-1", Status: "succeeded", Kind: "translation", Limit: 5}, store.jobFilters)
		require.Contains(t, w.Body.String(), `"jobs":[{"id":"job_1"`)
		require.Contains(t, w.Body.String(), `"pagination":{"offset":0,"limit":5,"total":1}`)
	})

	t.Run("list rejects invalid filters", func(t *testing.T) {
		for _, target := range []string{"/v1/jobs?status=done", "/v1/jobs?kind=other", "/v1/jobs?limit=0"} {
			w := sendResource(t, resourcePrincipal(jobReadScopes...), &fakeResourceStore{}, http.MethodGet, target, "")
			require.Equal(t, http.StatusBadRequest, w.Code, target)
		}
	})

	t.Run("requires jobs:read", func(t *testing.T) {
		w := sendResource(t, resourcePrincipal(readScopes...), &fakeResourceStore{}, http.MethodGet, "/v1/jobs", "")
		require.Equal(t, http.StatusForbidden, w.Code)
	})

	t.Run("get one job", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodGet, "/v1/jobs/job_1", "")
		require.Equal(t, http.StatusOK, w.Code)
		require.Equal(t, "job_1", store.jobID)

		store.jobErr = errJobNotFound
		w = sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodGet, "/v1/jobs/job_2", "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), "job_not_found")
	})

	t.Run("patch updates fields", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPatch, "/v1/jobs/job_1",
			`{"title":" Launch ","description":null,"dueAt":"2026-12-01T09:00:00Z","ownerEmail":"pm@example.com"}`)
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "Launch", *store.jobPatch.Title)
		require.True(t, store.jobPatch.Description.Set)
		require.Nil(t, store.jobPatch.Description.Value)
		require.Equal(t, time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC), store.jobPatch.DueAt.Value.UTC())
		require.Equal(t, "pm@example.com", *store.jobPatch.OwnerEmail.Value)

		w = sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPatch, "/v1/jobs/job_1", `{"dueAt":null,"ownerEmail":null}`)
		require.Equal(t, http.StatusOK, w.Code)
		require.True(t, store.jobPatch.DueAt.Set)
		require.Nil(t, store.jobPatch.DueAt.Value)
		require.True(t, store.jobPatch.OwnerEmail.Set)
		require.Nil(t, store.jobPatch.OwnerEmail.Value)
	})

	t.Run("patch rejects invalid bodies", func(t *testing.T) {
		for _, body := range []string{`{}`, `{"title":""}`, `{"dueAt":"tomorrow"}`, `{"ownerEmail":"nope"}`, `{"status":"done"}`} {
			w := sendResource(t, resourcePrincipal(jobWriteScopes...), &fakeResourceStore{}, http.MethodPatch, "/v1/jobs/job_1", body)
			require.Equal(t, http.StatusBadRequest, w.Code, body)
		}
	})

	t.Run("patch requires jobs:write and maps errors", func(t *testing.T) {
		w := sendResource(t, resourcePrincipal(jobReadScopes...), &fakeResourceStore{}, http.MethodPatch, "/v1/jobs/job_1", `{"title":"x"}`)
		require.Equal(t, http.StatusForbidden, w.Code)

		for err, code := range map[error]string{
			errJobNotUpdatable:        "provider_job_not_updatable",
			errJobOwnerNotFound:       "owner_not_found",
			errJobOwnerUnassigable:    "assignee_not_assignable",
			errJobProjectRequired:     "project_required",
			errJobManagementForbidden: "job_management_forbidden",
		} {
			store := &fakeResourceStore{}
			store.jobErr = err
			w := sendResource(t, resourcePrincipal(jobWriteScopes...), store, http.MethodPatch, "/v1/jobs/job_1", `{"title":"x"}`)
			require.Contains(t, w.Body.String(), code)
		}
	})
}

func TestJobReadRoutes(t *testing.T) {
	t.Run("status returns the short form", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodGet, "/v1/jobs/job_1/status", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "job_1", store.jobID)
		require.JSONEq(t, `{"job":{"id":"job_1","projectId":null,"kind":"translation","type":null,"status":"queued",
			"createdAt":"0001-01-01T00:00:00.000Z","updatedAt":"0001-01-01T00:00:00.000Z","completedAt":null,"lastError":null}}`,
			w.Body.String())

		store.jobErr = errJobNotFound
		w = sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodGet, "/v1/jobs/job_2/status", "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), "job_not_found")
	})

	t.Run("latest reads one project and a normalized path", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodGet,
			`/v1/jobs/latest?projectId=+proj_1+&sourcePath=.%2F.%2Flocales%5C%5Cen.json`, "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "proj_1", store.latestProject)
		require.Equal(t, "locales/en.json", store.latestPath)
		require.Contains(t, w.Body.String(), `"job":{"id":"job_latest"`)
	})

	t.Run("latest rejects a missing or repeated parameter", func(t *testing.T) {
		for _, target := range []string{
			"/v1/jobs/latest?projectId=p",
			"/v1/jobs/latest?sourcePath=a.json",
			"/v1/jobs/latest?projectId=p&projectId=q&sourcePath=a.json",
			"/v1/jobs/latest?projectId=+&sourcePath=a.json",
		} {
			w := sendResource(t, resourcePrincipal(jobReadScopes...), &fakeResourceStore{}, http.MethodGet, target, "")
			require.Equal(t, http.StatusBadRequest, w.Code, target)
			require.Contains(t, w.Body.String(), "invalid_job_payload")
		}
	})

	t.Run("latest names a project it cannot find", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.jobErr = errProjectNotFound
		w := sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodGet, "/v1/jobs/latest?projectId=p&sourcePath=a.json", "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), "project_not_found")
	})

	t.Run("analysis defaults to words and checks the unit", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodGet, "/v1/jobs/job_1/analysis", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "words", store.analysisUnit)
		require.Contains(t, w.Body.String(), `"analysis":{"jobId":"job_1","unit":"words"`)

		w = sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodGet, "/v1/jobs/job_1/analysis?unit=strings", "")
		require.Equal(t, http.StatusOK, w.Code)
		require.Equal(t, "strings", store.analysisUnit)

		for _, target := range []string{"/v1/jobs/job_1/analysis?unit=pages", "/v1/jobs/job_1/analysis?unit=words&unit=strings"} {
			w = sendResource(t, resourcePrincipal(jobReadScopes...), store, http.MethodGet, target, "")
			require.Equal(t, http.StatusBadRequest, w.Code, target)
			require.Contains(t, w.Body.String(), "invalid_analysis_query")
		}
	})

	t.Run("reads require jobs:read", func(t *testing.T) {
		for _, target := range []string{"/v1/jobs/job_1/status", "/v1/jobs/job_1/analysis", "/v1/jobs/latest?projectId=p&sourcePath=a.json"} {
			w := sendResource(t, resourcePrincipal(readScopes...), &fakeResourceStore{}, http.MethodGet, target, "")
			require.Equal(t, http.StatusForbidden, w.Code, target)
		}
	})
}

func TestJobOutputFiles(t *testing.T) {
	file, result := "file", "file_result"
	files := jobOutputFiles(&file, &result, []byte(`{"outputFiles":[{"fileId":"f1","locale":"fr","filename":"fr.json"}]}`))
	require.Equal(t, &[]jobOutputFile{{FileID: "f1", Locale: "fr", Filename: "fr.json"}}, files)
	require.Nil(t, jobOutputFiles(&file, &result, []byte(`{"outputFiles":[{"fileId":"f1","locale":""}]}`)))
	str := "string"
	require.Nil(t, jobOutputFiles(&str, &result, []byte(`{"outputFiles":[]}`)))
}
