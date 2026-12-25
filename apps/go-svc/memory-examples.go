package main

import (
	"context"
	"net/http"
	"os"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
)

const (
	memoryExamplesBodyLimit = 8 << 20
	maxMemoryExampleTexts   = 200
	memoryExamplesTimeout   = 30 * time.Second
)

// registerInternalMemoryExamples lets the web server's file jobs, which translate in a sandbox,
// find the similar translations that the file pipeline finds itself.
func (api *editorCatAPI) registerInternalMemoryExamples(mux *http.ServeMux) {
	mux.HandleFunc("POST /internal/memory/examples", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, memoryExamplesBodyLimit)
		examples, err := api.memoryExamples(r)
		if err != nil {
			writeEditorCatError(w, r, "memory_examples", err)
			return
		}
		writeKnowledgeMemoryJSON(w, http.StatusOK, map[string]any{"examples": examples})
	})
}

// memoryExamples answers with one list per text, in the order of the request.
func (api *editorCatAPI) memoryExamples(r *http.Request) ([][]promptctx.TranslationExample, error) {
	var body struct {
		OrganizationID string   `json:"organizationId"`
		ProjectID      string   `json:"projectId"`
		SourceLocale   string   `json:"sourceLocale"`
		TargetLocale   string   `json:"targetLocale"`
		Texts          []string `json:"texts"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, err
	}
	if !isUUID36(body.OrganizationID) || body.ProjectID == "" || body.SourceLocale == "" || body.TargetLocale == "" ||
		len(body.Texts) > maxMemoryExampleTexts {
		return nil, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if api.Pool == nil {
		return nil, editorCatFailure(503, "editor_unavailable", "Editor service unavailable")
	}
	ctx, cancel := context.WithTimeout(r.Context(), memoryExamplesTimeout)
	defer cancel()
	var owned bool
	if err := api.Pool.QueryRow(ctx, `select exists (select 1 from projects where id = $1 and organization_id = $2::uuid)`,
		body.ProjectID, body.OrganizationID).Scan(&owned); err != nil {
		return nil, err
	}
	if !owned {
		return nil, editorCatFailure(404, "project_not_found", "Project not found")
	}
	examples, err := projecttm.SimilarTranslations(ctx, api.Pool, projecttm.ExampleSearch{
		ProjectID: body.ProjectID, SourceLocale: body.SourceLocale, TargetLocale: body.TargetLocale,
		Texts: body.Texts, Limit: projecttm.JobExamples,
	})
	if err != nil {
		return nil, err
	}
	for i := range examples {
		if examples[i] == nil {
			examples[i] = []promptctx.TranslationExample{}
		}
	}
	return examples, nil
}
