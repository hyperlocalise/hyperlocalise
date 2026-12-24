package lokalise

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestDownloadTranslationFilesExportsLargeProjectsInTheBackground(t *testing.T) {
	interval := lokaliseQueuedProcessPollInterval
	lokaliseQueuedProcessPollInterval = time.Millisecond
	t.Cleanup(func() { lokaliseQueuedProcessPollInterval = interval })

	for _, test := range []struct {
		name, status, wantErr string
	}{
		{name: "finished", status: "finished"},
		{name: "failed", status: "failed", wantErr: `status "failed": disk full`},
	} {
		t.Run(test.name, func(t *testing.T) {
			client, mux, baseURL, teardown := newLokaliseTranslationDownloadClientForTest(t)
			defer teardown()

			mux.HandleFunc("/api2/projects/project-1/files/download", func(w http.ResponseWriter, _ *http.Request) {
				http.Error(w, `{"error":{"message":"Project too big for sync export. Please use our async export endpoint instead.","code":413}}`, http.StatusRequestEntityTooLarge)
			})
			mux.HandleFunc("/api2/projects/project-1/files/async-download", func(w http.ResponseWriter, r *http.Request) {
				assertLokaliseDownloadRequest(t, r)
				writeLokaliseJSON(t, w, map[string]any{"process_id": "p-1"})
			})
			checks := 0
			mux.HandleFunc("/api2/projects/project-1/processes/p-1", func(w http.ResponseWriter, _ *http.Request) {
				checks++
				process := map[string]any{"process_id": "p-1", "status": "running"}
				if checks > 1 {
					process["status"] = test.status
					process["message"] = "disk full"
					process["details"] = map[string]any{"download_url": baseURL + "/bundle.zip"}
				}
				writeLokaliseJSON(t, w, map[string]any{"process": process})
			})
			mux.HandleFunc("/bundle.zip", func(w http.ResponseWriter, _ *http.Request) {
				_, _ = w.Write(lokaliseZipFixture(t, map[string]string{"fr.json": `{"hello":"Bonjour"}`}))
			})

			result, err := client.DownloadTranslationFiles(context.Background(), TranslationFileDownloadRequest{
				ProjectID: "project-1", TargetLanguages: []string{"fr"}, Format: "json",
			})
			if test.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), test.wantErr) {
					t.Fatalf("error = %v, want %q", err, test.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("download translations: %v", err)
			}
			if len(result.Files) != 1 || string(result.Files[0].Content) != `{"hello":"Bonjour"}` {
				t.Fatalf("files = %+v", result.Files)
			}
		})
	}
}
