package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func overviewTestAPI(t *testing.T, role string, automationsEnabled bool) (*overviewAPI, *testenv.Scope) {
	t.Helper()
	t.Setenv("LOCAL_AUTUMN_FEATURES_ENABLED", "false")
	scope := testenv.Seed(t, testenv.Options{Role: role, WithProject: true})
	return &overviewAPI{
		pool:       scope.Pool,
		membership: scope.Membership(role),
		autumn:     stubAutumnChecker{allowed: automationsEnabled},
	}, scope
}

func overviewRequest(api *overviewAPI, scope *testenv.Scope, path string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

// overviewTranslationMetrics returns the translations per day that the dashboard shows.
func overviewTranslationMetrics(t *testing.T, api *overviewAPI, scope *testenv.Scope) overviewMetricSeries {
	t.Helper()
	rec := overviewRequest(api, scope, scope.OrgPath("/overview/metrics"))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Metrics struct {
			Translations overviewMetricSeries `json:"translations"`
		} `json:"metrics"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.Metrics.Translations
}

func TestOverviewRoutes(t *testing.T) {
	t.Run("returns metrics for jobs translations and issues", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		_, err := scope.Pool.Exec(t.Context(), `
            insert into jobs (id, organization_id, project_id, kind, status, input_payload, created_at, updated_at)
            values ($1, $2, $3, 'translation', 'queued', '{"sourceText":"Hello"}'::jsonb, now(), now())`,
			"job_"+scope.ProjectID+"_metrics", scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)
		mustOrgIssueFull(t, scope, scope.ProjectID, 1, "Missing CTA", "open", "general_question", nil)

		rec := overviewRequest(api, scope, scope.OrgPath("/overview/metrics"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Metrics struct {
				Jobs struct {
					Count  int   `json:"count"`
					Series []int `json:"series"`
				} `json:"jobs"`
				Issues struct {
					Open int `json:"open"`
					P1   int `json:"p1"`
				} `json:"issues"`
				Automations *struct {
					Total  int `json:"total"`
					Paused int `json:"paused"`
				} `json:"automations"`
			} `json:"metrics"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Metrics.Jobs.Series, overviewLookbackDays)
		require.GreaterOrEqual(t, body.Metrics.Jobs.Count, 1)
		require.Equal(t, 1, body.Metrics.Issues.Open)
		require.Nil(t, body.Metrics.Automations)
	})

	t.Run("adds up translations per day across the projects a member can open", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "member", false)
		projects := &projectAPI{pool: scope.Pool}
		first := scope.ProjectID
		second := scope.MustProject(t, "second_"+uuid.NewString(), "Second")
		hidden := scope.MustProject(t, "hidden_"+uuid.NewString(), "Hidden")
		_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id = any($1::text[])`,
			[]string{first, second}, scope.MustTeam(t, "mine", "Mine", "member"))
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`,
			hidden, scope.MustTeam(t, "other", "Other", ""))
		require.NoError(t, err)

		// The handler shares this clock, so the days match even if the test runs across midnight.
		now := time.Now().UTC()
		api.now = func() time.Time { return now }
		twoDaysAgo := now.Add(-48 * time.Hour)
		add := func(projectID, locale string, updatedAt time.Time) {
			key := mustProjectTranslationKey(t, projects, scope.OrganizationID, projectID, uuid.NewString(), "Hello")
			mustProjectTranslation(t, projects, scope.OrganizationID, projectID, key, locale, "Bonjour", "draft", updatedAt)
		}
		add(first, "fr-FR", now)
		add(first, "de-DE", twoDaysAgo)
		add(second, "fr-FR", twoDaysAgo)
		add(second, "de-DE", now.Add(-30*24*time.Hour))
		add(hidden, "fr-FR", now)

		require.Equal(t, overviewMetricSeries{Count: 3, Series: []int{0, 0, 0, 0, 2, 0, 1}}, overviewTranslationMetrics(t, api, scope))
	})

	t.Run("counts an admin's translations in every team by UTC day, and no other workspace's", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		other := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		projects := &projectAPI{pool: scope.Pool}
		withoutTeam := scope.ProjectID
		inTeam := scope.MustProject(t, "team_"+uuid.NewString(), "Team")
		_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$2 where id=$1`,
			inTeam, scope.MustTeam(t, "other", "Other", ""))
		require.NoError(t, err)

		now := time.Date(2026, 6, 15, 12, 0, 0, 0, time.UTC)
		api.now = func() time.Time { return now }
		midnight := time.Date(2026, 6, 15, 0, 0, 0, 0, time.UTC)
		add := func(workspace *testenv.Scope, projectID string, updatedAt time.Time) {
			key := mustProjectTranslationKey(t, projects, workspace.OrganizationID, projectID, uuid.NewString(), "Hello")
			mustProjectTranslation(t, projects, workspace.OrganizationID, projectID, key, "fr-FR", "Bonjour", "draft", updatedAt)
		}
		add(scope, withoutTeam, midnight)
		add(scope, inTeam, midnight.Add(-time.Second))
		add(scope, inTeam, midnight.AddDate(0, 0, -6))
		// Seven days ago is inside the lookback but before the first day of the chart.
		add(scope, inTeam, midnight.AddDate(0, 0, -6).Add(-time.Second))
		add(other, other.ProjectID, midnight)

		require.Equal(t, overviewMetricSeries{Count: 3, Series: []int{1, 0, 0, 0, 0, 1, 1}}, overviewTranslationMetrics(t, api, scope))
	})

	t.Run("shows a week of zeros without translations", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		require.Equal(t, overviewMetricSeries{Series: make([]int, overviewLookbackDays)}, overviewTranslationMetrics(t, api, scope))
	})

	t.Run("returns ranked job activity", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		_, err := scope.Pool.Exec(t.Context(), `
            insert into jobs (id, organization_id, project_id, kind, status, input_payload, created_at, updated_at)
            values ($1, $2, $3, 'translation', 'failed', '{"sourceText":"Broken"}'::jsonb, now(), now())`,
			"job_"+scope.ProjectID+"_failed", scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)

		rec := overviewRequest(api, scope, scope.OrgPath("/overview/activity"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Activity []overviewActivityItem `json:"activity"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.NotEmpty(t, body.Activity)
		require.Equal(t, "job", body.Activity[0].Kind)
		require.True(t, body.Activity[0].Attention)
	})

	t.Run("resolves stored file display names in activity titles", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		fileID := "file_" + uuid.NewString()
		_, err := scope.Pool.Exec(t.Context(), `
            insert into stored_files (
                id, organization_id, project_id, role, source_kind,
                storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
            ) values ($1, $2, $3, 'source', 'chat_upload', 'test', $1, $1, 'brief.docx', 'application/octet-stream', 12, 'deadbeef')`,
			fileID, scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)
		jobID := "job_" + scope.ProjectID + "_file"
		_, err = scope.Pool.Exec(t.Context(), `
            insert into jobs (id, organization_id, project_id, kind, status, input_payload, created_at, updated_at)
            values ($1, $2, $3, 'translation', 'succeeded', $4::jsonb, now(), now())`,
			jobID, scope.OrganizationID, scope.ProjectID,
			`{"sourceFileId":"`+fileID+`"}`)
		require.NoError(t, err)

		rec := overviewRequest(api, scope, scope.OrgPath("/overview/activity"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Activity []overviewActivityItem `json:"activity"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.NotEmpty(t, body.Activity)
		require.Equal(t, jobID, body.Activity[0].ID)
		require.Equal(t, overviewResolvedTitle{Kind: "text", Text: "brief.docx"}, body.Activity[0].Title)
	})

	t.Run("returns native projects with extras", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		const icon = `{"type":"icon","name":"globe","color":"mint"}`
		const description = "Website translations"
		_, err := scope.Pool.Exec(t.Context(), "update projects set icon = $1::jsonb, description = $2 where id = $3", icon, description, scope.ProjectID)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `
            insert into jobs (id, organization_id, project_id, kind, status, input_payload, created_at, updated_at)
            values ($1, $2, $3, 'translation', 'queued', '{"sourceText":"Hello"}'::jsonb, now(), now())`,
			"job_"+scope.ProjectID+"_open", scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)

		_, err = scope.Pool.Exec(t.Context(), `
            update projects set source_locale = 'en-US', target_locales = '["fr-FR","de-DE","ja-JP"]'::jsonb
            where id = $1`, scope.ProjectID)
		require.NoError(t, err)

		rec := overviewRequest(api, scope, scope.OrgPath("/overview/projects"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Projects []overviewProjectItem `json:"projects"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Projects, 1)
		require.Equal(t, scope.ProjectID, body.Projects[0].ID)
		require.Equal(t, "native", body.Projects[0].Source)
		require.NotNil(t, body.Projects[0].Description)
		require.Equal(t, description, *body.Projects[0].Description)
		require.JSONEq(t, icon, string(body.Projects[0].Icon))
		require.GreaterOrEqual(t, body.Projects[0].OpenCount, 1)
		require.Equal(t, "en-US", *body.Projects[0].SourceLocale)
		require.Equal(t, []string{"fr-FR", "de-DE", "ja-JP"}, body.Projects[0].TargetLocales)
	})

	t.Run("loads extras for materialized projects beyond the preview limit", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		credentialID := mustProviderCredential(t, scope, "crowdin")
		older := "ext:crowdin:older"
		middle := "ext:crowdin:middle"
		newer := "ext:crowdin:newer"
		newest := "ext:crowdin:newest"
		for _, project := range []struct {
			id, name, identifier string
			updatedAt            string
		}{
			{older, "Older Crowdin", "OLDCRWD", "2026-01-01T00:00:00Z"},
			{middle, "Middle Crowdin", "MIDCRWD", "2026-02-01T00:00:00Z"},
			{newer, "Newer Crowdin", "NEWCRWD", "2026-03-01T00:00:00Z"},
			{newest, "Newest Crowdin", "NWSTCRWD", "2026-04-01T00:00:00Z"},
		} {
			_, err := scope.Pool.Exec(t.Context(), `
                insert into projects (
                    id, organization_id, created_by_user_id, name, identifier, source,
                    external_provider_kind, external_project_id, external_provider_credential_id,
                    created_at, updated_at
                ) values ($1, $2, $3, $4, $5, 'external_tms', 'crowdin', $6, $7, $8, $8)`,
				project.id, scope.OrganizationID, scope.UserID, project.name, project.identifier,
				strings.TrimPrefix(project.id, "ext:crowdin:"), credentialID, project.updatedAt)
			require.NoError(t, err)
		}
		_, err := scope.Pool.Exec(t.Context(), `
            insert into jobs (id, organization_id, project_id, kind, status, input_payload, created_at, updated_at)
            values ($1, $2, $3, 'translation', 'failed', '{"sourceText":"Broken"}'::jsonb, $4, $4)`,
			"job_older_failed", scope.OrganizationID, older, "2026-01-02T00:00:00Z")
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `
            insert into linked_domains (
                id, organization_id, created_by_user_id, domain_key, domain_slug, source_url,
                status, verification_token, project_id
            ) values ($1, $2, $3, $4, $5, $6, 'verified', 'token', $7)`,
			uuid.NewString(), scope.OrganizationID, scope.UserID,
			scope.Slug+".docs.example", scope.Slug+"-docs-example",
			"https://docs.example/", older)
		require.NoError(t, err)

		rec := overviewRequest(api, scope, scope.OrgPath("/overview/projects"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var preview struct {
			Projects []overviewProjectItem `json:"projects"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &preview))
		previewIDs := make([]string, 0, len(preview.Projects))
		for _, project := range preview.Projects {
			if project.Source == "external_tms" {
				previewIDs = append(previewIDs, project.ID)
			}
		}
		require.Equal(t, []string{newest, newer, middle}, previewIDs)

		rec = overviewRequest(api, scope, scope.OrgPath("/overview/projects")+"?id="+older)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Projects []overviewProjectItem `json:"projects"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))

		// The page reads the length of this list, so it is never null.
		require.NotContains(t, rec.Body.String(), `"targetLocales":null`)
		byID := make(map[string]overviewProjectItem, len(body.Projects))
		for _, project := range body.Projects {
			byID[project.ID] = project
		}
		require.Contains(t, byID, older)
		require.NotContains(t, byID, middle)
		require.NotContains(t, byID, newer)
		require.NotContains(t, byID, newest)
		require.Equal(t, 1, byID[older].FailedCount)
		require.NotNil(t, byID[older].Domain)
		require.Equal(t, scope.Slug+".docs.example", *byID[older].Domain)
		require.NotNil(t, byID[older].LatestJobTitle)
		require.Equal(t, "text", byID[older].LatestJobTitle.Kind)
		require.Equal(t, "Broken", byID[older].LatestJobTitle.Text)
	})

	t.Run("skips synced projects whose connection was removed", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		credentialID := mustProviderCredential(t, scope, "crowdin")
		connected := "ext:crowdin:connected"
		orphaned := "ext:crowdin:orphaned"
		for _, project := range []struct {
			id, identifier string
			credentialID   *string
			updatedAt      string
		}{
			{connected, "CONCRWD", &credentialID, "2026-01-01T00:00:00Z"},
			{orphaned, "ORPCRWD", nil, "2026-02-01T00:00:00Z"},
		} {
			_, err := scope.Pool.Exec(t.Context(), `
                insert into projects (
                    id, organization_id, created_by_user_id, name, identifier, source,
                    external_provider_kind, external_project_id, external_provider_credential_id,
                    created_at, updated_at
                ) values ($1, $2, $3, $1, $4, 'external_tms', 'crowdin', $1, $5, $6, $6)`,
				project.id, scope.OrganizationID, scope.UserID, project.identifier, project.credentialID, project.updatedAt)
			require.NoError(t, err)
		}

		for _, path := range []string{
			scope.OrgPath("/overview/projects"),
			scope.OrgPath("/overview/projects") + "?id=" + orphaned + "&id=" + connected,
		} {
			rec := overviewRequest(api, scope, path)
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body struct {
				Projects []overviewProjectItem `json:"projects"`
			}
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			ids := make([]string, 0, len(body.Projects))
			for _, project := range body.Projects {
				ids = append(ids, project.ID)
			}
			require.Contains(t, ids, connected, path)
			require.NotContains(t, ids, orphaned, path)
		}
	})

	t.Run("returns open board issues", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		_, identifier := mustOrgIssueFull(t, scope, scope.ProjectID, 8, "Missing CTA", "open", "general_question", nil)

		rec := overviewRequest(api, scope, scope.OrgPath("/overview/board"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Board []overviewBoardItem `json:"board"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Board, 1)
		require.Equal(t, identifier, body.Board[0].Identifier)
		require.Equal(t, "Missing CTA", body.Board[0].Title)
	})

	t.Run("hides automations without the Autumn plan feature", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		rec := overviewRequest(api, scope, scope.OrgPath("/overview/automations"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"automations":[]}`, rec.Body.String())
	})

	t.Run("returns recent automation runs when enabled", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", true)
		automationID := uuid.NewString()
		runID := uuid.NewString()
		_, err := scope.Pool.Exec(t.Context(), `
            insert into workspace_automations (id, organization_id, name, instructions, status)
            values ($1, $2, 'Nightly sync', 'sync', 'active')`,
			automationID, scope.OrganizationID)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `
            insert into workspace_automation_runs (id, automation_id, organization_id, trigger_source, status)
            values ($1, $2, $3, 'scheduled', 'succeeded')`,
			runID, automationID, scope.OrganizationID)
		require.NoError(t, err)

		rec := overviewRequest(api, scope, scope.OrgPath("/overview/automations"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Automations []overviewAutomationItem `json:"automations"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Automations, 1)
		require.Equal(t, "Nightly sync", body.Automations[0].Name)
		require.Equal(t, "scheduled", body.Automations[0].TriggerSource)
	})

	t.Run("requires a session", func(t *testing.T) {
		api, scope := overviewTestAPI(t, "admin", false)
		mux := http.NewServeMux()
		api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})
		req := httptest.NewRequest(http.MethodGet, scope.OrgPath("/overview/metrics"), nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		require.Equal(t, http.StatusUnauthorized, rec.Code)
	})
}
