package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// Integrations send many requests at once. Requests that wait for each other's database
// connection hang here, as they would on a task with its 4 connections.
func TestRequestsAtOnceFinishWithTheProductionPool(t *testing.T) {
	const requests = 4 * int(publicAPIMaxDBConns)
	f := newDBFixture(t)
	f.actor.Permissions = append(f.actor.Permissions, "strings:read", "strings:write", "translations:approve")
	f.store.pool, _ = testenv.PoolWithConnections(t, publicAPIMaxDBConns)
	f.store.objects = sourceFileObjects(t, &memorySourceBlobs{Store: memory.New()})
	handler := newHandlerWithOutbound(authFunc(func(context.Context, string) (principal, error) { return f.actor, nil }), f.store, nil)
	atOnce := func(status, count int, send func(i int) *http.Request) []*httptest.ResponseRecorder {
		t.Helper()
		answers := make([]*httptest.ResponseRecorder, count)
		testenv.AtOnce(count, func(i int) {
			r := send(i)
			r.Header.Set("X-Api-Key", "hl_test")
			answers[i] = serve(handler, r)
		})
		for i, answer := range answers {
			require.Equal(t, status, answer.Code, "request %d: %s", i, answer.Body.String())
		}
		return answers
	}
	jsonRequest := func(method, path, body string) *http.Request {
		var reader io.Reader
		if body != "" {
			reader = strings.NewReader(body)
		}
		r := httptest.NewRequest(method, path, reader)
		r.Header.Set("Content-Type", "application/json")
		return r
	}
	project := "/v1/projects/" + f.project

	// The upload route admits two uploads per workspace, so this calls what it runs for each one.
	uploads := make([]error, requests)
	testenv.AtOnce(requests, func(i int) {
		_, uploads[i] = f.store.uploadSourceFile(t.Context(), f.actor, sourceUpload{
			ProjectID: f.project, SourcePath: fmt.Sprintf("locales/%d.json", i), Filename: "en.json",
			ContentType: "application/json", Content: []byte(`{"hi":"Hi"}`),
		})
	})
	for i, err := range uploads {
		require.NoError(t, err, "upload %d", i)
	}

	created := atOnce(http.StatusCreated, requests, func(i int) *http.Request {
		return jsonRequest(http.MethodPost, project+"/strings", fmt.Sprintf(`{"key":"title.%d","sourceText":"Title %d"}`, i, i))
	})
	ids := make([]string, requests)
	for i, answer := range created {
		var body struct {
			String translationString `json:"string"`
		}
		require.NoError(t, json.Unmarshal(answer.Body.Bytes(), &body))
		ids[i] = body.String.ID
	}

	atOnce(http.StatusOK, requests, func(i int) *http.Request {
		return jsonRequest(http.MethodPut, project+"/strings/"+ids[i]+"/translations/fr", `{"text":"Titre","status":"approved"}`)
	})
	atOnce(http.StatusOK, requests, func(i int) *http.Request {
		return jsonRequest(http.MethodGet, []string{project + "/strings", project + "/translations?locale=fr", project + "/locales", project + "/strings/" + ids[i]}[i%4], "")
	})

	var approved int
	require.NoError(t, f.pool.QueryRow(t.Context(), `SELECT count(*) FROM project_translations
		WHERE project_id = $1 AND target_locale = 'fr' AND text = 'Titre' AND status = 'approved'`, f.project).Scan(&approved))
	require.Equal(t, requests, approved)
}
