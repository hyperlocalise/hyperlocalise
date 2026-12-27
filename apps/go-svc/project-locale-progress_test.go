package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func mustProjectTranslation(
	t *testing.T,
	api *projectAPI,
	orgID, projectID, keyID, locale, text, status string,
	updatedAt time.Time,
) {
	t.Helper()
	_, err := api.pool.Exec(t.Context(), `
        insert into project_translations (
            organization_id, project_id, translation_key_id, target_locale, text, status, updated_at
        ) values ($1, $2, $3, $4, $5, $6, $7)`,
		orgID, projectID, keyID, locale, text, status, updatedAt)
	require.NoError(t, err)
}

func TestLocaleProgressHandler(t *testing.T) {
	t.Run("computes per-locale word and phrase progress", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales='["fr-FR","de-DE"]'::jsonb where id=$1`, scope.ProjectID)
		require.NoError(t, err)

		key1 := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "cta.buy", "Buy now")
		key2 := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "cta.cancel", "Cancel")

		now := time.Now().UTC().Truncate(time.Millisecond)
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, key1, "fr-FR", "Acheter maintenant", "approved", now)
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, key2, "fr-FR", "Annuler", "needs_review", now.Add(-time.Hour))

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/locale-progress"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

		require.JSONEq(t, `{
			"locales": [
				{
					"locale": "fr-FR",
					"translationProgress": 100,
					"approvalProgress": 66.67,
					"words": {"total": 3, "translated": 3, "approved": 2},
					"phrases": {"total": 2, "translated": 2, "approved": 1},
					"lastActivityAt": "`+now.Format("2006-01-02T15:04:05.000Z")+`"
				},
				{
					"locale": "de-DE",
					"translationProgress": 0,
					"approvalProgress": 0,
					"words": {"total": 3, "translated": 0, "approved": 0},
					"phrases": {"total": 2, "translated": 0, "approved": 0},
					"lastActivityAt": null
				}
			]
		}`, rec.Body.String())
	})

	t.Run("counts plural forms ingest added only for locales that use them", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales='["pl-PL","de-DE"]'::jsonb where id=$1`, scope.ProjectID)
		require.NoError(t, err)

		mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "files.one", "One file")
		mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "files.other", "Many files")
		few := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "files.few", "Many files")
		_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set type='plural', plural_category='few', plural_target_only=true where id=$1`, few)
		require.NoError(t, err)
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, few, "pl-PL", "Pliki", "approved", time.Now())
		// A stray German translation of a form German never selects does not count.
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, few, "de-DE", "Dateien", "approved", time.Now())

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/locale-progress"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Locales []struct {
				Locale  string `json:"locale"`
				Phrases struct {
					Total    int `json:"total"`
					Approved int `json:"approved"`
				} `json:"phrases"`
			} `json:"locales"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Locales, 2)
		require.Equal(t, "pl-PL", body.Locales[0].Locale)
		require.Equal(t, 3, body.Locales[0].Phrases.Total)
		require.Equal(t, 1, body.Locales[0].Phrases.Approved)
		require.Equal(t, "de-DE", body.Locales[1].Locale)
		require.Equal(t, 2, body.Locales[1].Phrases.Total)
		require.Equal(t, 0, body.Locales[1].Phrases.Approved)
	})

	t.Run("ignores hidden keys and their translations", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales='["fr-FR"]'::jsonb where id=$1`, scope.ProjectID)
		require.NoError(t, err)

		visible := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "cta.buy", "Buy now")
		hidden := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "cta.hidden", "Secret")
		_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, hidden)
		require.NoError(t, err)
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, visible, "fr-FR", "Acheter maintenant", "approved", time.Now())
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, hidden, "fr-FR", "Secret", "approved", time.Now())

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/locale-progress"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

		var body struct {
			Locales []struct {
				Locale string `json:"locale"`
				Words  struct {
					Total int `json:"total"`
				} `json:"words"`
			} `json:"locales"`
		}
		require.NoError(t, unmarshalBody(rec.Body.Bytes(), &body))
		require.Len(t, body.Locales, 1)
		require.Equal(t, 2, body.Locales[0].Words.Total)
	})

	t.Run("leaves translations of hidden keys out of locale totals and activity", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales='["fr-FR"]'::jsonb where id=$1`, scope.ProjectID)
		require.NoError(t, err)

		visible := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "cta.buy", "Buy now")
		hidden := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "cta.hidden", "Secret words here")
		_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, hidden)
		require.NoError(t, err)
		now := time.Now().UTC().Truncate(time.Millisecond)
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, visible, "fr-FR", "Acheter maintenant", "draft", now.Add(-time.Hour))
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, hidden, "fr-FR", "Secret", "approved", now)
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, hidden, "de-DE", "Geheim", "approved", now)

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/locale-progress"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{
			"locales": [
				{
					"locale": "fr-FR",
					"translationProgress": 100,
					"approvalProgress": 0,
					"words": {"total": 2, "translated": 2, "approved": 0},
					"phrases": {"total": 1, "translated": 1, "approved": 0},
					"lastActivityAt": "`+now.Add(-time.Hour).Format("2006-01-02T15:04:05.000Z")+`"
				}
			]
		}`, rec.Body.String())
	})

	t.Run("counts whitespace-only text as untranslated", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales='["fr-FR","de-DE","ja-JP"]'::jsonb where id=$1`, scope.ProjectID)
		require.NoError(t, err)
		key := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "cta.buy", "Buy now")
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, key, "fr-FR", " \t\n", "draft", time.Now())
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, key, "de-DE", " 　 ", "draft", time.Now())
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, key, "ja-JP", "　今すぐ購入　", "draft", time.Now())

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/locale-progress"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

		var body struct {
			Locales []struct {
				Locale  string `json:"locale"`
				Phrases struct {
					Translated int `json:"translated"`
				} `json:"phrases"`
			} `json:"locales"`
		}
		require.NoError(t, unmarshalBody(rec.Body.Bytes(), &body))
		require.Len(t, body.Locales, 3)
		require.Equal(t, 0, body.Locales[0].Phrases.Translated)
		require.Equal(t, 0, body.Locales[1].Phrases.Translated)
		require.Equal(t, 1, body.Locales[2].Phrases.Translated)
	})

	t.Run("lists only configured target locales, leaving removed ones out", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales='["fr-FR","pt-BR"]'::jsonb where id=$1`, scope.ProjectID)
		require.NoError(t, err)
		key := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "cta.buy", "Buy now")
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, key, "it-IT", "Compra ora", "approved", time.Now())
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, key, "pt-PT", "Comprar agora", "approved", time.Now())

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/locale-progress"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

		var body struct {
			Locales []struct {
				Locale              string  `json:"locale"`
				TranslationProgress float64 `json:"translationProgress"`
			} `json:"locales"`
		}
		require.NoError(t, unmarshalBody(rec.Body.Bytes(), &body))
		require.Len(t, body.Locales, 2)
		require.Equal(t, "fr-FR", body.Locales[0].Locale)
		require.Equal(t, "pt-BR", body.Locales[1].Locale)
		// pt-PT's translations never stand in for pt-BR.
		require.Zero(t, body.Locales[1].TranslationProgress)
	})

	t.Run("counts only the default branch unless a branch is requested", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales='["fr-FR"]'::jsonb where id=$1`, scope.ProjectID)
		require.NoError(t, err)

		mainFile := mustEditorCatSourceFile(t, scope, "home.json")
		mainBuy := mustEditorCatKey(t, scope, mainFile, "cta.buy", "Buy now")
		mustEditorCatKey(t, scope, mainFile, "cta.cancel", "Cancel")
		mustEditorCatTranslation(t, scope, mainBuy, "fr-FR", "Acheter maintenant", "approved")

		// A branch clones the keys and translations; it then translates the rest.
		branchFile := mustEditorCatSourceFileOnBranch(t, scope, "home.json", "feature")
		branchBuy := mustEditorCatBranchKey(t, scope, branchFile, "feature", "cta.buy", "Buy now")
		branchCancel := mustEditorCatBranchKey(t, scope, branchFile, "feature", "cta.cancel", "Cancel")
		mustEditorCatTranslation(t, scope, branchBuy, "fr-FR", "Acheter maintenant", "approved")
		mustEditorCatTranslation(t, scope, branchCancel, "fr-FR", "Annuler", "approved")

		type progressBody struct {
			Locales []struct {
				Phrases localeProgressCounts `json:"phrases"`
			} `json:"locales"`
		}
		read := func(path string) progressBody {
			rec := projectRequest(api, scope, scope.OrgPath(path))
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body progressBody
			require.NoError(t, unmarshalBody(rec.Body.Bytes(), &body))
			require.Len(t, body.Locales, 1)
			return body
		}

		mainProgress := read("/projects/" + scope.ProjectID + "/locale-progress")
		require.Equal(t, localeProgressCounts{Total: 2, Translated: 1, Approved: 1}, mainProgress.Locales[0].Phrases)

		branchProgress := read("/projects/" + scope.ProjectID + "/locale-progress?branch=feature")
		require.Equal(t, localeProgressCounts{Total: 2, Translated: 2, Approved: 2}, branchProgress.Locales[0].Phrases)

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/locale-progress?branch="))
		require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	})

	t.Run("does not count rejected translations as translated", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales='["fr-FR"]'::jsonb where id=$1`, scope.ProjectID)
		require.NoError(t, err)
		buy := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "cta.buy", "Buy")
		cancel := mustProjectTranslationKey(t, api, scope.OrganizationID, scope.ProjectID, "cta.cancel", "Cancel")
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, buy, "fr-FR", "Acheter", "approved", time.Now())
		mustProjectTranslation(t, api, scope.OrganizationID, scope.ProjectID, cancel, "fr-FR", "Annuler", "rejected", time.Now())

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/locale-progress"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Locales []struct {
				TranslationProgress float64              `json:"translationProgress"`
				Phrases             localeProgressCounts `json:"phrases"`
			} `json:"locales"`
		}
		require.NoError(t, unmarshalBody(rec.Body.Bytes(), &body))
		require.Len(t, body.Locales, 1)
		require.Equal(t, localeProgressCounts{Total: 2, Translated: 1, Approved: 1}, body.Locales[0].Phrases)
		require.InDelta(t, 50, body.Locales[0].TranslationProgress, 0)
	})

	t.Run("returns an empty list for a project with no target locales or translations", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/locale-progress"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"locales":[]}`, rec.Body.String())
	})

	t.Run("returns not found for an inaccessible team-scoped project", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		otherTeam := scope.MustTeam(t, "other-team", "Other team", "")
		_, err := scope.Pool.Exec(t.Context(), `update projects set team_id=$1 where id=$2`, otherTeam, scope.ProjectID)
		require.NoError(t, err)

		api.membership = scope.Membership("member")
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/locale-progress"))
		require.Equal(t, http.StatusNotFound, rec.Code)
		require.Contains(t, rec.Body.String(), `"project_not_found"`)
	})

	t.Run("routes external project ids to the live TMS", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		rec := projectRequest(api, scope, scope.OrgPath("/projects/ext:crowdin:1/locale-progress"))
		require.Equal(t, http.StatusServiceUnavailable, rec.Code)
		require.Contains(t, rec.Body.String(), `"tms_unavailable"`)
	})

	t.Run("never surfaces a materialized provider project by its plain id", func(t *testing.T) {
		api, scope := projectTestAPI(t)
		providerProjectID := scope.ProjectID + "_provider"
		_, err := scope.Pool.Exec(t.Context(), `
            insert into projects (id, organization_id, created_by_user_id, name, identifier, source, external_provider_kind, external_project_id)
            select $1, organization_id, created_by_user_id, 'Provider project', 'PROVLOC', 'external_tms', 'crowdin', '123'
            from projects where id=$2`,
			providerProjectID, scope.ProjectID)
		require.NoError(t, err)

		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+providerProjectID+"/locale-progress"))
		require.Equal(t, http.StatusNotFound, rec.Code)
		require.Contains(t, rec.Body.String(), `"project_not_found"`)
	})
}

func TestCountNativeSourceWordsCJKApproximation(t *testing.T) {
	require.Equal(t, 4, countNativeSourceWords("你好世界"))
}

func TestProgressPercent(t *testing.T) {
	for _, tc := range []struct {
		name             string
		completed, total int
		want             float64
	}{
		{name: "zero total", completed: 5, total: 0, want: 0},
		{name: "negative total", completed: 5, total: -1, want: 0},
		{name: "empty progress", completed: 0, total: 10, want: 0},
		{name: "half", completed: 1, total: 2, want: 50},
		{name: "one third keeps two decimals", completed: 1, total: 3, want: 33.33},
		{name: "two thirds keeps two decimals", completed: 2, total: 3, want: 66.67},
		{name: "99.5 percent is not 100", completed: 199, total: 200, want: 99.5},
		{name: "almost complete stays below 100", completed: 99999, total: 100000, want: 99.99},
		{name: "barely started stays above 0", completed: 1, total: 100000, want: 0.01},
		{name: "complete", completed: 10, total: 10, want: 100},
		{name: "over complete clamps", completed: 15, total: 10, want: 100},
		{name: "negative completed clamps", completed: -3, total: 10, want: 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.InDelta(t, tc.want, progressPercent(tc.completed, tc.total), 1e-9)
		})
	}
}

func TestBuildLocaleProgressRowUsesWordTotals(t *testing.T) {
	at := time.Date(2026, 9, 28, 12, 0, 0, 0, time.UTC)
	row := buildLocaleProgressRow("fr-FR", &localeProgressStats{
		translatedWords:   1,
		approvedWords:     2,
		translatedPhrases: 3,
		approvedPhrases:   4,
		lastActivityAt:    &at,
	}, 3, 10)

	require.Equal(t, "fr-FR", row.Locale)
	require.Equal(t, localeProgressCounts{Total: 3, Translated: 1, Approved: 2}, row.Words)
	require.Equal(t, localeProgressCounts{Total: 10, Translated: 3, Approved: 4}, row.Phrases)
	require.InDelta(t, 33.33, row.TranslationProgress, 1e-9)
	require.InDelta(t, 66.67, row.ApprovalProgress, 1e-9)
	require.NotNil(t, row.LastActivityAt)
	require.Equal(t, "2026-09-28T12:00:00.000Z", *row.LastActivityAt)

	empty := buildLocaleProgressRow("de-DE", nil, 0, 0)
	require.Zero(t, empty.TranslationProgress)
	require.Zero(t, empty.ApprovalProgress)
	require.Nil(t, empty.LastActivityAt)
}

func TestWordWeightedProgress(t *testing.T) {
	for _, tc := range []struct {
		name                  string
		words, phrases        localeProgressCounts
		translation, approval float64
	}{
		{
			name:        "a string without words keeps complete words below 100",
			words:       localeProgressCounts{Total: 10, Translated: 10, Approved: 10},
			phrases:     localeProgressCounts{Total: 4, Translated: 4, Approved: 3},
			translation: 100,
			approval:    99.99,
		},
		{
			name:        "strings are the basis when nothing has words",
			phrases:     localeProgressCounts{Total: 4, Translated: 3, Approved: 1},
			translation: 75,
			approval:    25,
		},
		{
			name:        "complete",
			words:       localeProgressCounts{Total: 10, Translated: 10, Approved: 10},
			phrases:     localeProgressCounts{Total: 4, Translated: 4, Approved: 4},
			translation: 100,
			approval:    100,
		},
		{name: "empty"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			translation, approval := wordWeightedProgress(tc.words, tc.phrases)
			require.InDelta(t, tc.translation, translation, 1e-9)
			require.InDelta(t, tc.approval, approval, 1e-9)
		})
	}
}

func unmarshalBody(body []byte, target any) error {
	return json.Unmarshal(body, target)
}

// Storing the word counts of a large project takes many seconds, so the first progress request
// answers from the counts it made and stores them afterwards.
func TestProgressDoesNotWaitForWordCountsToBeStored(t *testing.T) {
	const count = nativeWordCountFillBatchSize + 1
	api, scope := projectTestAPI(t)
	_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales='["fr-FR","pl-PL"]'::jsonb where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
        select $1, $2, $3, 'k' || i, 'Two {name} words', '' from generate_series(1, $4::int) i`,
		scope.OrganizationID, scope.ProjectID, fileID, count)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text, plural_category, plural_target_only)
        values ($1, $2, $3, 'files.few', 'Three more words', '', 'few', true)`,
		scope.OrganizationID, scope.ProjectID, fileID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
        select organization_id, project_id, id, 'fr-FR', 'Deux mots', 'approved'
        from project_translation_keys where project_id = $1 and key in ('k1', 'k2')`, scope.ProjectID)
	require.NoError(t, err)

	// Someone is editing one of the strings: a request that stored its counts first would wait.
	edit, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = edit.Rollback(t.Context()) }()
	_, err = edit.Exec(t.Context(), `update project_translation_keys set source_text = 'Now there are five words' where project_id = $1 and key = 'k1'`, scope.ProjectID)
	require.NoError(t, err)

	type progressBody struct {
		Locales []localeProgressRow `json:"locales"`
		Files   []fileProgressRow   `json:"files"`
	}
	read := func(path string) progressBody {
		t.Helper()
		answered := make(chan *httptest.ResponseRecorder, 1)
		go func() { answered <- projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+path)) }()
		select {
		case rec := <-answered:
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var body progressBody
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
			return body
		case <-time.After(10 * time.Second):
			t.Fatal("progress waits for word counts to be stored")
			return progressBody{}
		}
	}

	for range 2 {
		locales := read("/locale-progress").Locales
		require.Len(t, locales, 2)
		require.Equal(t, localeProgressCounts{Total: 2 * count, Translated: 4, Approved: 4}, locales[0].Words)
		require.Equal(t, localeProgressCounts{Total: 2*count + 3}, locales[1].Words, "Polish also has the form only it uses")
		files := read("/file-progress?locale=fr-FR").Files
		require.Len(t, files, 1)
		require.Equal(t, progressPercent(4, 2*count), files[0].ApprovalProgress)
	}

	require.NoError(t, edit.Commit(t.Context()))
	require.Eventually(t, func() bool { return !api.savingProgress.Load() }, 30*time.Second, 20*time.Millisecond)
	var stored int
	var edited *int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        select count(source_word_count), max(source_word_count) filter (where key = 'k1')
        from project_translation_keys where project_id = $1`, scope.ProjectID).Scan(&stored, &edited))
	require.Equal(t, count, stored, "every string but the edited one")
	require.Nil(t, edited, "a count of the old text is not stored for the new text")
	require.Equal(t, 2*count+3, read("/locale-progress").Locales[0].Words.Total)
}

// An import holds the rows of its strings until it ends. The file list must not wait for it, even
// in a small project, whose counts are stored before the answer.
func TestProgressDoesNotWaitForAnImport(t *testing.T) {
	api, scope := projectTestAPI(t)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
        select $1, $2, $3, 'k' || i, 'Two words', '' from generate_series(1, 3) i`,
		scope.OrganizationID, scope.ProjectID, fileID)
	require.NoError(t, err)
	held, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = held.Rollback(t.Context()) }()
	_, err = held.Exec(t.Context(), `select 1 from project_translation_keys where project_id = $1 and key = 'k1' for no key update`, scope.ProjectID)
	require.NoError(t, err)

	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	unsaved, err := api.fillNativeSourceWordCounts(ctx, scope.OrganizationID, scope.ProjectID, progressScope{all: true})
	require.NoError(t, err)
	require.Len(t, unsaved, 1, "the held string's count is returned, not stored")
	require.Equal(t, 2, unsaved[0].words)

	require.NoError(t, held.Commit(t.Context()))
	unsaved, err = api.fillNativeSourceWordCounts(ctx, scope.OrganizationID, scope.ProjectID, progressScope{all: true})
	require.NoError(t, err)
	require.Empty(t, unsaved)
}
