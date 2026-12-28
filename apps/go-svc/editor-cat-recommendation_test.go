package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func requireCatRecommendationCharged(t *testing.T, meter *stubIrisMeter, organizationID, projectID, userID string) {
	t.Helper()
	require.Len(t, meter.tokenTracks, 1)
	track := meter.tokenTracks[0]
	require.Equal(t, organizationID, track.CustomerID)
	require.Equal(t, autumn.AITokens, track.FeatureID)
	require.Equal(t, defaultIrisTranslateModel, track.ModelID)
	require.Equal(t, 10, track.InputTokens)
	require.Equal(t, 5, track.OutputTokens)
	require.Equal(t, "content_editor_ai_suggestion", track.Properties["feature"])
	require.Equal(t, userID, track.Properties["user_id"])
	require.Equal(t, projectID, track.Properties["project_id"])
}

func editorCatRecommendationRequestBody() string {
	return `{"sourcePath":"locales/en.json","targetLocale":"fr-FR","sourceLocale":"en-US","key":"hello","sourceText":"Hello"}`
}

func TestEditorCatRecommendation(t *testing.T) {
	t.Run("recommends with preloaded concordance", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		text := &stubIrisText{reply: `{"suggestion":"Bonjour","reasoning":"Courte salutation."}`}
		meter := &stubIrisMeter{features: true, tokens: true}
		api.ai = &irisGenerationAPI{text: text, meter: meter, pool: api.Pool}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"),
			`{"sourcePath":"locales/en.json","targetLocale":"fr-FR","sourceLocale":"en-US","key":"hello","sourceText":"Hello","glossaryTerms":[{"sourceTerm":"Hello","targetTerm":"Bonjour","targetLocale":"fr-FR"}],"translationMemoryMatches":[]}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Recommendation struct {
				AISuggestion string `json:"aiSuggestion"`
				AIReasoning  string `json:"aiReasoning"`
			} `json:"recommendation"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Equal(t, "Bonjour", body.Recommendation.AISuggestion)
		require.Equal(t, "Courte salutation.", body.Recommendation.AIReasoning)
		require.True(t, text.request.JSON)
		require.Contains(t, text.request.System, "CAT tool")
		require.Contains(t, text.request.System, "Hello => Bonjour (fr-FR)")
		require.Contains(t, text.request.User, "String key: hello")
		requireCatRecommendationCharged(t, meter, scope.OrganizationID, scope.ProjectID, scope.UserID)

		var source, operationKey, actor string
		var quantity int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            select source, operation_key, actor_user_id::text, quantity
              from usage_events
             where organization_id = $1 and source = 'content_editor_ai_suggestion'
             order by created_at desc
             limit 1`, scope.OrganizationID).Scan(&source, &operationKey, &actor, &quantity))
		require.Equal(t, "content_editor_ai_suggestion", source)
		require.Contains(t, operationKey, "editor-cat-recommendation:")
		require.Equal(t, scope.UserID, actor)
		require.Equal(t, 15, quantity)
	})

	t.Run("assembles concordance when none is preloaded", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		text := &stubIrisText{reply: `{"suggestion":"Bonjour","reasoning":"ok"}`}
		meter := &stubIrisMeter{features: true, tokens: true}
		api.ai = &irisGenerationAPI{text: text, meter: meter}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"), editorCatRecommendationRequestBody())
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.NotContains(t, text.request.System, "Glossary terms:")
		requireCatRecommendationCharged(t, meter, scope.OrganizationID, scope.ProjectID, scope.UserID)
	})

	t.Run("rejects an invalid payload", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		meter := &stubIrisMeter{features: true, tokens: true}
		api.ai = &irisGenerationAPI{text: &stubIrisText{}, meter: meter}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"),
			`{"sourcePath":"locales/en.json","targetLocale":"fr-FR","sourceLocale":"en-US","key":"hello","sourceText":""}`)
		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.Contains(t, rec.Body.String(), "invalid_project_payload")
		require.Empty(t, meter.tokenTracks)

		rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"),
			`{"sourcePath":"locales/en.json","targetLocale":"fr-FR","sourceLocale":"en-US","key":"hello","sourceText":"Hello","maxLength":0}`)
		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.Contains(t, rec.Body.String(), "invalid_project_payload")
		require.Empty(t, meter.tokenTracks)
	})

	t.Run("forbids roles that cannot edit", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "member")
		api.ai = &irisGenerationAPI{text: &stubIrisText{}, meter: &stubIrisMeter{features: true, tokens: true}}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"), editorCatRecommendationRequestBody())
		require.Equal(t, http.StatusForbidden, rec.Code)
	})

	t.Run("requires AI features and credit", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		api.ai = &irisGenerationAPI{text: &stubIrisText{}, meter: &stubIrisMeter{features: false, tokens: true}}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"), editorCatRecommendationRequestBody())
		require.Equal(t, http.StatusForbidden, rec.Code)
		require.Contains(t, rec.Body.String(), "ai_features_required")

		api.ai = &irisGenerationAPI{text: &stubIrisText{}, meter: &stubIrisMeter{features: true, tokens: false}}
		rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"), editorCatRecommendationRequestBody())
		require.Equal(t, http.StatusPaymentRequired, rec.Code)
		require.Contains(t, rec.Body.String(), "ai_credit_exhausted")
	})

	t.Run("fails closed when the model is not configured", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		api.ai = &irisGenerationAPI{text: nil, meter: &stubIrisMeter{features: true, tokens: true}}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"), editorCatRecommendationRequestBody())
		require.Equal(t, http.StatusServiceUnavailable, rec.Code)
		require.Contains(t, rec.Body.String(), "provider_unavailable")
	})

	t.Run("accepts aiSuggestion field names and fills missing reasoning", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		text := &stubIrisText{reply: `{"aiSuggestion":"ここで回答を選択","aiReasoning":""}`}
		meter := &stubIrisMeter{features: true, tokens: true}
		api.ai = &irisGenerationAPI{text: text, meter: meter, pool: api.Pool}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"), editorCatRecommendationRequestBody())
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Recommendation struct {
				AISuggestion string `json:"aiSuggestion"`
				AIReasoning  string `json:"aiReasoning"`
			} `json:"recommendation"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Equal(t, "ここで回答を選択", body.Recommendation.AISuggestion)
		require.NotEmpty(t, body.Recommendation.AIReasoning)
	})

	t.Run("maps model failures to ai_recommendation_failed", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		meter := &stubIrisMeter{features: true, tokens: true}
		api.ai = &irisGenerationAPI{text: &stubIrisText{reply: "not json"}, meter: meter}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"), editorCatRecommendationRequestBody())
		require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "ai_recommendation_failed")
		require.Empty(t, meter.tokenTracks)

		api.ai = &irisGenerationAPI{text: &stubIrisText{reply: `{"suggestion":"  ","reasoning":"ok"}`}, meter: meter}
		rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"), editorCatRecommendationRequestBody())
		require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "ai_recommendation_failed")
		require.Empty(t, meter.tokenTracks)
	})

	t.Run("enforces maxLength like the web route", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		meter := &stubIrisMeter{features: true, tokens: true}
		api.ai = &irisGenerationAPI{text: &stubIrisText{reply: `{"suggestion":"Bonjour le monde","reasoning":"ok"}`}, meter: meter}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"),
			`{"sourcePath":"locales/en.json","targetLocale":"fr-FR","sourceLocale":"en-US","key":"hello","sourceText":"Hello","maxLength":5}`)
		require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "ai_recommendation_failed")
		require.Empty(t, meter.tokenTracks)
	})
}

func TestRecommendTranslationZero(t *testing.T) {
	native := editorCatProject{ID: "p", Source: "native"}
	translator := editorCatActor{OrganizationID: "org", Role: "translator"}

	t.Run("provider projects stay on Hono", func(t *testing.T) {
		api := &editorCatAPI{}
		_, _, err := api.recommendTranslation(catReq(http.MethodPost, "/", editorCatRecommendationRequestBody()), translator, editorCatProject{ID: "p", Source: "crowdin"})
		require.EqualError(t, err, "provider_cat_deferred")
	})

	t.Run("forbids readers without edit rights", func(t *testing.T) {
		api := &editorCatAPI{}
		_, _, err := api.recommendTranslation(catReq(http.MethodPost, "/", editorCatRecommendationRequestBody()), editorCatActor{OrganizationID: "org", Role: "member"}, native)
		require.EqualError(t, err, "forbidden")
	})

	t.Run("rejects bad payloads before touching AI", func(t *testing.T) {
		api := &editorCatAPI{}
		_, _, err := api.recommendTranslation(catReq(http.MethodPost, "/", `{"sourcePath":"a.json"}`), translator, native)
		require.EqualError(t, err, "invalid_project_payload")

		_, _, err = api.recommendTranslation(catReq(http.MethodPost, "/", `{"sourcePath":"a.json","targetLocale":"fr-FR","sourceLocale":"en-US","key":"hello","sourceText":"Hello","maxLength":-1}`), translator, native)
		require.EqualError(t, err, "invalid_project_payload")
	})

	t.Run("grounds the prompt in project concordance", func(t *testing.T) {
		api := &editorCatAPI{Pool: &scriptPool{steps: []dbStep{
			{op: opQueryRow, scan: []any{""}},    // AI is on for the project.
			{op: opQueryRow, scan: []any{false}}, // The workspace isn't on a machine translation engine.
			{op: opQueryRow, scan: []any{"Checkout", "Selling shoes"}},
			// id, source term, target term, forbidden, case sensitive, word forms, priority, definition, three notes, the picture, then the
			// glossary with its icon, the concept, the target term's id and whether the person may edit it: the
			// term must be in the source text.
			{op: opQuery, table: [][]any{{"t1", "Hello", "Commander", false, false, true, 0, "", "", "", "", "", "g1", "Product terms", nil, "c1", "t2", false}}},
			// The project's memories with their match penalties, draft penalties and lowest suggested
			// scores, then the words to search for: their string, the word, and the share of entries with it,
			// with how many entries the memories have and whether that is known.
			{op: opQueryRow, scan: []any{[]string{"m1"}, []int32{0}, []int32{0}, []int32{50}}},
			{op: opQueryRow, scan: []any{[]int{1}, []string{"hello"}, []float64{0}, float64(1), true}},
			// id, memory, source, target, context key, memory name, needs review: the score is computed
			// from the sources.
			{op: opQuery, table: [][]any{{"e1", "m1", "Hello", "Bonjour", "", "Product", false}}},
		}}}
		text := &stubIrisText{reply: `{"suggestion":"Commander","reasoning":"Terme du glossaire."}`}
		meter := &stubIrisMeter{features: true, tokens: true}
		api.ai = &irisGenerationAPI{text: text, meter: meter}
		body, status, err := api.recommendTranslation(catReq(http.MethodPost, "/", editorCatRecommendationRequestBody()), translator, native)
		require.NoError(t, err)
		require.Equal(t, 200, status)
		got := body.(map[string]any)["recommendation"].(editorCatRecommendationResult)
		require.Equal(t, "Commander", got.AISuggestion)
		require.Contains(t, text.request.System, "Project name:\nCheckout")
		require.Contains(t, text.request.System, "Project translation context:\nSelling shoes")
		require.Contains(t, text.request.System, "Hello => Commander (fr-FR)")
		require.Contains(t, text.request.System, "Approved translation: Bonjour")
		requireCatRecommendationCharged(t, meter, "org", "p", "")
	})

	t.Run("prefers preloaded concordance over the database", func(t *testing.T) {
		// Only the project row is scripted: any concordance query fails the test.
		api := &editorCatAPI{Pool: &scriptPool{steps: []dbStep{
			{op: opQueryRow, scan: []any{""}},    // AI is on for the project.
			{op: opQueryRow, scan: []any{false}}, // The workspace isn't on a machine translation engine.
			{op: opQueryRow, scan: []any{"Checkout", ""}},
		}}}
		text := &stubIrisText{reply: `{"suggestion":"Commander","reasoning":"ok"}`}
		api.ai = &irisGenerationAPI{text: text}
		req := catReq(http.MethodPost, "/", `{"sourcePath":"a.json","targetLocale":"fr-FR","sourceLocale":"en-US","key":"hello","sourceText":"Hello","glossaryTerms":[{"sourceTerm":"Hello","targetTerm":"Bonjour","targetLocale":"fr-FR"}],"translationMemoryMatches":[]}`)
		body, status, err := api.recommendTranslation(req, translator, native)
		require.NoError(t, err)
		require.Equal(t, 200, status)
		got := body.(map[string]any)["recommendation"].(editorCatRecommendationResult)
		require.Equal(t, "Commander", got.AISuggestion)
		require.Contains(t, text.request.System, "Hello => Bonjour (fr-FR)")
	})
}

func TestEditorCatRecommendationFromMachineTranslation(t *testing.T) {
	// The web app's answer, and what it was asked.
	type webApp struct {
		status int
		answer string
		calls  []map[string]any
	}
	const laraThink = `{"source":"managed","provider":"lara","id":"lara-think-low"}`
	recommend := func(t *testing.T, role, engine string, web *webApp) *httptest.ResponseRecorder {
		t.Helper()
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			assert.Equal(t, projectWorkflowPath, r.URL.Path)
			var call map[string]any
			assert.NoError(t, json.NewDecoder(r.Body).Decode(&call))
			web.calls = append(web.calls, call)
			w.WriteHeader(web.status)
			_, _ = w.Write([]byte(web.answer))
		}))
		t.Cleanup(server.Close)
		t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
		t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie")

		api, scope := editorCatTestAPI(t, role)
		_, err := scope.Pool.Exec(t.Context(), `insert into organization_model_preferences (organization_id, preferences)
            values ($1, jsonb_build_object('translation', $2::text::jsonb))`, scope.OrganizationID, engine)
		require.NoError(t, err)
		// Its own model must stay unused, so nothing is charged here either.
		text := &stubIrisText{reply: `{"suggestion":"LLM","reasoning":"LLM"}`}
		meter := &stubIrisMeter{features: true, tokens: true}
		api.ai = &irisGenerationAPI{text: text, meter: meter, pool: api.Pool}
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/recommendation"),
			`{"sourcePath":"locales/en.json","targetLocale":"fr-FR","sourceLocale":"en-US","key":"hello","sourceText":"Hello","maxLength":20}`)
		require.Empty(t, text.request.User)
		require.Empty(t, meter.tokenTracks)
		for _, call := range web.calls {
			require.Equal(t, "editor_suggestion", call["action"])
			require.Equal(t, map[string]any{
				"organizationId": scope.OrganizationID, "userId": scope.UserID, "projectId": scope.ProjectID,
				"sourcePath": "locales/en.json", "targetLocale": "fr-FR", "sourceLocale": "en-US", "displayLocale": "en",
				"key": "hello", "sourceText": "Hello", "maxLength": float64(20), "context": nil, "agentContext": nil,
			}, call["payload"])
		}
		return rec
	}

	t.Run("returns the web app's suggestion with an empty reason", func(t *testing.T) {
		web := &webApp{status: 200, answer: `{"result":{"aiSuggestion":"Bonjour"}}`}
		rec := recommend(t, "translator", laraThink, web)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"recommendation":{"aiSuggestion":"Bonjour","aiReasoning":""}}`, rec.Body.String())
		require.Len(t, web.calls, 1)
	})

	for _, engine := range []string{
		`{"source":"byok","provider":"deepl","id":"deepl"}`,
		`{"source":"byok","provider":"google_translate","id":"google-translate"}`,
	} {
		t.Run("asks the web app for "+engine, func(t *testing.T) {
			web := &webApp{status: 200, answer: `{"result":{"aiSuggestion":"Bonjour"}}`}
			require.Equal(t, http.StatusOK, recommend(t, "translator", engine, web).Code)
			require.Len(t, web.calls, 1)
		})
	}

	const luna = `{"source":"managed","provider":"openai","id":"gpt-6-luna"}`
	for name, tc := range map[string]struct {
		saved string
		asked bool
	}{
		"the language's own model":      {"fr-FR", true},
		"its base language's own model": {"FR", true},
		"another region's own model":    {"fr-CA", false},
		"another language's own model":  {"f", false},
	} {
		t.Run("needs the web app for "+name, func(t *testing.T) {
			api, scope := editorCatTestAPI(t, "translator")
			_, err := scope.Pool.Exec(t.Context(), `insert into organization_model_preferences (organization_id, preferences)
            values ($1, jsonb_build_object('translation', $2::text::jsonb, 'translationByLocale', jsonb_build_object($3::text, $2::text::jsonb)))`,
				scope.OrganizationID, luna, tc.saved)
			require.NoError(t, err)
			onWebApp, err := api.needsWebAppModel(t.Context(), scope.OrganizationID, "fr-FR")
			require.NoError(t, err)
			require.Equal(t, tc.asked, onWebApp)
		})
	}

	t.Run("does not ask for someone who cannot edit", func(t *testing.T) {
		web := &webApp{status: 200, answer: `{"result":{"aiSuggestion":"Bonjour"}}`}
		require.Equal(t, http.StatusForbidden, recommend(t, "member", laraThink, web).Code)
		require.Empty(t, web.calls)
	})

	for name, tc := range map[string]struct {
		web    webApp
		status int
		body   string
	}{
		"passes on why Lara gave none": {
			webApp{status: 400, answer: `{"error":"ai_recommendation_failed","message":"Lara is too busy to answer."}`},
			400, `{"error":"ai_recommendation_failed","message":"Lara is too busy to answer."}`,
		},
		"passes on used-up credit": {
			webApp{status: 402, answer: `{"error":"ai_credit_exhausted","message":"No credit."}`},
			402, `{"error":"ai_credit_exhausted","message":"No credit."}`,
		},
		"hides other web app failures": {
			webApp{status: 400, answer: `{"error":"unknown_project_action","message":"Unknown project action"}`},
			503, `{"error":"ai_recommendation_failed","message":"Couldn't get a suggestion. Try again in a few minutes."}`,
		},
	} {
		t.Run(name, func(t *testing.T) {
			rec := recommend(t, "translator", laraThink, &tc.web)
			require.Equal(t, tc.status, rec.Code)
			require.JSONEq(t, tc.body, rec.Body.String())
		})
	}
}

func TestEditorCatLongRouteExtendsWriteDeadline(t *testing.T) {
	for timeout, extended := range map[time.Duration]bool{editorCatRequestTimeout: false, editorCatRecommendationTimeout: true} {
		w := &writeDeadlineRecorder{ResponseWriter: httptest.NewRecorder()}
		api := &editorCatAPI{Pool: &scriptPool{}}
		api.handleWithLimits(editorCatBodyLimit, timeout, api.recommendTranslation, editorScopeClosed).
			ServeHTTP(w, catReq(http.MethodPost, "/", editorCatRecommendationRequestBody()))
		require.Equal(t, extended, !w.deadline.IsZero())
		if extended {
			require.Greater(t, time.Until(w.deadline), timeout)
		}
	}
}
