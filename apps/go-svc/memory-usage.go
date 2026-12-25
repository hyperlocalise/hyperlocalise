package main

import (
	"net/http"
	"os"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/memoryusage"
)

const (
	memorySuggestionsBodyLimit = 1 << 20
	// maxMemorySuggestionEntries is far above the matches the editor lists for one string.
	maxMemorySuggestionEntries = 200
)

// memorySuggestions counts the matches the content editor shows.
var memorySuggestions = memoryusage.NewCounter(backgroundWork, memoryusage.FlushInterval)

// memorySuggestionViewer is one person at one string, who counts once however often they look.
type memorySuggestionViewer struct {
	UserID       string `json:"userId"`
	ProjectID    string `json:"projectId"`
	TargetLocale string `json:"targetLocale"`
	Key          string `json:"key"`
	Context      string `json:"context"`
	SourceText   string `json:"sourceText"`
}

func (v memorySuggestionViewer) id() string {
	return strings.Join([]string{
		v.UserID, v.ProjectID, v.TargetLocale, memoryinterchange.ContextKey(v.Key, v.Context), normalizeMemorySourceText(v.SourceText),
	}, "\x00")
}

// registerInternalMemoryUsage lets the web server count the matches it looked up for the web
// editor itself. It checked the person's access before it calls this.
func (api *editorCatAPI) registerInternalMemoryUsage(mux *http.ServeMux) {
	mux.HandleFunc("POST /internal/memory/suggestions", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, memorySuggestionsBodyLimit)
		if err := api.countMemorySuggestions(r); err != nil {
			writeEditorCatError(w, r, "memory_suggestions", err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

func (api *editorCatAPI) countMemorySuggestions(r *http.Request) error {
	var body struct {
		memorySuggestionViewer
		EntryIDs []string `json:"entryIds"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return err
	}
	if body.UserID == "" || body.ProjectID == "" || body.TargetLocale == "" || len(body.EntryIDs) > maxMemorySuggestionEntries {
		return editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	for _, id := range body.EntryIDs {
		// One bad ID would fail the write that all waiting counts share.
		if !isUUID36(id) {
			return editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
		}
	}
	if api.Pool == nil {
		return editorCatFailure(503, "editor_unavailable", "Editor service unavailable")
	}
	memorySuggestions.Add(r.Context(), api.Pool, body.id(), body.EntryIDs)
	return nil
}
