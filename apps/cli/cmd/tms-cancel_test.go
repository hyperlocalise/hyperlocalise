package cmd

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Ctrl+C cancels the root command's context, so each TMS command must pass it to its requests.
func TestTMSCommandsStopWhenInterrupted(t *testing.T) {
	t.Setenv("PHRASE_API_TOKEN", "secret")
	t.Setenv("LOKALISE_API_TOKEN", "secret")
	t.Setenv("CROWDIN_PERSONAL_TOKEN", "secret")
	t.Setenv("SMARTLING_USER_IDENTIFIER", "u")
	t.Setenv("SMARTLING_USER_SECRET", "secret")
	t.Chdir(t.TempDir())
	crowdin := writeTMSFile(t, "crowdin.yml", "project_id: 7\nfiles:\n  - source: /en.json\n    translation: /%locale%.json\n")
	tmx := writeTMSFile(t, "m.tmx", "<tmx/>")
	phraseSync, _ := writeSyncProject(t, "phrase", `{"projectID":"p"}`, "")

	for _, args := range []string{
		"phrase projects list",
		"phrase status --project-id p",
		"phrase jobs list --project-id p",
		"phrase pre-translate --project-id p --id l --wait",
		"phrase locales list --project-id p",
		"phrase download translations --project-id p --target-locale fr --format json",
		"phrase tm upload --tm-id m --wait --input " + tmx,
		"lokalise projects list",
		"lokalise tasks list --project-id p",
		"lokalise locales list --project-id p",
		"smartling status --project-id p",
		"smartling jobs list --project-id p",
		"smartling files list --project-id p",
		"smartling glossary list --account-uid a",
		"smartling tm list --account-uid a",
		"smartling mt translate --account-uid a --source-locale en --target-locale fr --text hi",
		"crowdin project list --config " + crowdin,
		"crowdin task list --config " + crowdin,
		"crowdin status --config " + crowdin,
		"sync pull --config " + phraseSync,
		"sync push --config " + phraseSync,
	} {
		t.Run(args, func(t *testing.T) {
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			requests := 0
			server := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
				requests++
				_, _ = io.Copy(io.Discard, r.Body)
				cancel()
				select {
				case <-r.Context().Done():
				case <-time.After(5 * time.Second):
				}
			}))
			defer server.Close()
			redirectDefaultTransport(t, server)

			cmd := newRootCmd("")
			cmd.SetOut(io.Discard)
			cmd.SetErr(io.Discard)
			cmd.SetArgs(strings.Fields(args))
			err := cmd.ExecuteContext(ctx)
			server.Close()
			if !errors.Is(err, context.Canceled) && (err == nil || !strings.Contains(err.Error(), "context canceled")) {
				t.Fatalf("err = %v, want a cancellation", err)
			}
			if requests != 1 {
				t.Fatalf("requests = %d, want 1", requests)
			}
		})
	}
}
