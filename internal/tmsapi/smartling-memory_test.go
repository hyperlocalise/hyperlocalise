package tmsapi

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// memoryServer answers each GraphQL operation with its next answer, and repeats
// the last one.
func memoryServer(t *testing.T, answers map[string][]string) *Smartling {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/tm-tmx-api/v2/accounts/acc/tmx/file/key" {
			_, _ = io.WriteString(w, "<tmx/>")
			return
		}
		var body struct{ Query string }
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Errorf("decode body: %v", err)
		}
		operation, _, _ := strings.Cut(strings.Fields(body.Query)[1], "(")
		left := answers[operation]
		if len(left) == 0 {
			t.Errorf("unexpected operation %s", operation)
			return
		}
		if len(left) > 1 {
			answers[operation] = left[1:]
		}
		_, _ = fmt.Fprintf(w, `{"data":{%q:%s}}`, operation, left[0])
	}))
	t.Cleanup(server.Close)
	return NewSmartling(Config{BaseURL: server.URL, HTTP: server.Client()})
}

var memoryStrings = SmartlingMemoryStrings{MemoryUID: "tm", SourceLocale: "en"}

// A search can answer before it is indexed, with no strings yet. That is not an
// empty memory.
func TestSmartlingExportMemoryWaitsForTheSearch(t *testing.T) {
	t.Parallel()
	api := memoryServer(t, map[string][]string{
		"createStringSearch": {`{"searchUid":"s","stringCount":null,"actionUid":"index"}`},
		"browseStringSearch": {
			`{"tmStrings":[],"stringCount":0,"asyncActionResult":{"executionComplete":false}}`,
			`{"tmStrings":[],"stringCount":2,"asyncActionResult":null}`,
		},
		"bulkExportTmStrings":       {`{"actionUid":"a"}`},
		"bulkExportTmStringsStatus": {`{"executionComplete":false}`, `{"executionComplete":true,"tmxDownloadKey":"key"}`},
	})
	res, err := api.ExportMemory(t.Context(), "acc", memoryStrings, SmartlingMemoryExport{PollInterval: time.Millisecond})
	if err != nil || res == nil {
		t.Fatalf("ExportMemory = %v, %v", res, err)
	}
	defer func() { _ = res.Body.Close() }()
	if body, err := io.ReadAll(res.Body); err != nil || string(body) != "<tmx/>" {
		t.Fatalf("file = %q, %v", body, err)
	}
}

func TestSmartlingMemoryStringsReadsEveryPage(t *testing.T) {
	t.Parallel()
	page := func(uid string) string {
		return `{"tmStrings":[{"tmStringUid":"` + uid + `","sourceText":"Hi","translationText":"Salut","translationLocaleId":"fr"}]}`
	}
	answers := func() map[string][]string {
		return map[string][]string{
			"createStringSearch": {`{"searchUid":"s","stringCount":3}`},
			"browseStringSearch": {page("1"), page("2"), page("3")},
		}
	}
	for limit, want := range map[int]int{10: 3, 2: 2} {
		found, err := memoryServer(t, answers()).MemoryStrings(t.Context(), "acc", memoryStrings, limit)
		if err != nil || len(found) != want || found[1].UID != "2" {
			t.Errorf("MemoryStrings up to %d = %+v, %v", limit, found, err)
		}
	}
}

func TestSmartlingMemoryQueryRefusal(t *testing.T) {
	t.Parallel()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, `{"data":null,"errors":[{"message":"No access"},{"message":"to this account"}]}`)
	}))
	defer server.Close()
	_, err := NewSmartling(Config{BaseURL: server.URL, HTTP: server.Client()}).Memories(t.Context(), "acc")
	if err == nil || err.Error() != "No access; to this account" {
		t.Fatalf("err = %v", err)
	}
}
