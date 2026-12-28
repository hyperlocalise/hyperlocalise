package smartling

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

const exportedTMX = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE tmx SYSTEM "tmx14.dtd">
<tmx version="1.4"><header srclang="en-US"></header><body>
<tu tuid="e2"><tuv xml:lang="en-US"><seg>Goodbye</seg></tuv><tuv xml:lang="fr-FR"><seg>Au revoir</seg></tuv></tu>
<tu tuid="e1"><tuv xml:lang="fr-FR"><seg>Bonjour <ph x="1">{name}</ph> !</seg></tuv><tuv xml:lang="en-US"><seg>Hello <ph x="1">{name}</ph>!</seg></tuv></tu>
</body></tmx>
`

// memoryExportServer answers the three GraphQL operations of an export, and the
// file. The first status is the answer until the export is asked about again.
func memoryExportServer(t *testing.T, stringCount int, statuses ...string) (client *HTTPClient, filter *map[string]any) {
	t.Helper()
	interval := memoryExportPollInterval
	memoryExportPollInterval = time.Millisecond
	t.Cleanup(func() { memoryExportPollInterval = interval })

	filter = &map[string]any{}
	client = newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/accounts/acc1/graphql": func(w http.ResponseWriter, r *http.Request) {
			var body struct {
				Query     string         `json:"query"`
				Variables map[string]any `json:"variables"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Errorf("decode body: %v", err)
			}
			switch {
			case strings.HasPrefix(body.Query, "mutation createStringSearch("):
				*filter, _ = body.Variables["createStringSearchFilter"].(map[string]any)
				_, _ = fmt.Fprintf(w, `{"data":{"createStringSearch":{"searchUid":"s1","stringCount":%d}}}`, stringCount)
			case strings.HasPrefix(body.Query, "mutation bulkExportTmStrings("):
				if got := fmt.Sprint(body.Variables); got != "map[bulkExportTmStrings:map[searchUid:s1]]" {
					t.Errorf("export variables = %s", got)
				}
				_, _ = fmt.Fprint(w, `{"data":{"bulkExportTmStrings":{"actionUid":"a1"}}}`)
			case strings.HasPrefix(body.Query, "query bulkExportTmStringsStatus("):
				_, _ = fmt.Fprintf(w, `{"data":{"bulkExportTmStringsStatus":%s}}`, statuses[0])
				if len(statuses) > 1 {
					statuses = statuses[1:]
				}
			default:
				t.Errorf("unexpected operation: %s", body.Query)
			}
		},
		"/accounts/acc1/tmx/file/key1": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = io.WriteString(w, exportedTMX)
		},
	})
	return client, filter
}

var memoryRequest = TranslationMemoryDownloadRequest{
	AccountUID: "acc1", TranslationMemoryUID: "tm1", SourceLanguage: "en-US", TargetLanguages: []string{"fr-FR"},
}

const (
	exportRunning = `{"executionComplete":false}`
	exportDone    = `{"executionComplete":true,"tmxDownloadKey":"key1"}`
)

func TestHTTPClientWriteTranslationMemoryCSV(t *testing.T) {
	client, filter := memoryExportServer(t, 2, exportRunning, exportDone)

	var out bytes.Buffer
	result, err := client.WriteTranslationMemoryCSV(context.Background(), memoryRequest, &out)
	if err != nil {
		t.Fatalf("WriteTranslationMemoryCSV: %v", err)
	}
	if result.Rows != 2 || result.Segments != 2 {
		t.Errorf("unexpected result: %+v", result)
	}
	if got, want := fmt.Sprint(*filter), "map[searchOptions:map[highlightMatches:false requestedResultsCount:10000] sourceLocaleIds:[en-US] tmUids:[tm1] translationLocaleIds:[fr-FR]]"; got != want {
		t.Errorf("filter = %s, want %s", got, want)
	}
	want := strings.Join(smartlingTMCSVHeader, ",") + `
tm1,e1,en-US,fr-FR,Hello {name}!,Bonjour {name} !
tm1,e2,en-US,fr-FR,Goodbye,Au revoir
`
	if out.String() != want {
		t.Errorf("csv = %s, want %s", out.String(), want)
	}
}

func TestHTTPClientWriteTranslationMemoryTMX(t *testing.T) {
	client, _ := memoryExportServer(t, 2, exportDone)

	var out bytes.Buffer
	result, err := client.WriteTranslationMemoryTMX(context.Background(), memoryRequest, &out)
	if err != nil {
		t.Fatalf("WriteTranslationMemoryTMX: %v", err)
	}
	if result.Rows != 4 || result.Segments != 2 {
		t.Errorf("unexpected result: %+v", result)
	}
	if out.String() != exportedTMX {
		t.Errorf("tmx = %s, want Smartling's own file", out.String())
	}
}

func TestHTTPClientWriteTranslationMemoryWithoutStrings(t *testing.T) {
	client, _ := memoryExportServer(t, 0)

	var out bytes.Buffer
	result, err := client.WriteTranslationMemoryTMX(context.Background(), memoryRequest, &out)
	if err != nil || result.Segments != 0 {
		t.Fatalf("result = %+v, %v", result, err)
	}
	if err := readTMX(&out, func(unit tmxUnit) { t.Errorf("unexpected unit %+v", unit) }); err != nil {
		t.Errorf("the empty file can't be read: %v", err)
	}
}

func TestHTTPClientWriteTranslationMemoryReportsFailedExports(t *testing.T) {
	for status, want := range map[string]string{
		`{"executionComplete":true,"actionStatus":"FAILED"}`: `without a file (status "FAILED")`,
		`{"executionComplete":true,"expired":true}`:          "expired",
	} {
		client, _ := memoryExportServer(t, 2, status)
		if _, err := client.WriteTranslationMemoryCSV(context.Background(), memoryRequest, io.Discard); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("error = %v, want %q", err, want)
		}
	}
}
