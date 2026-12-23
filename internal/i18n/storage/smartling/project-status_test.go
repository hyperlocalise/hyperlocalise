package smartling

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

func newSmartlingTestServer(t *testing.T, routes map[string]http.HandlerFunc) *HTTPClient {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/authenticate" {
			_, _ = fmt.Fprint(w, `{"response":{"code":"SUCCESS"},"data":{"accessToken":"token"}}`)
			return
		}
		handler, ok := routes[r.URL.Path]
		if !ok {
			t.Errorf("unexpected path: %s", r.URL.Path)
			http.NotFound(w, r)
			return
		}
		if got := r.Header.Get("Authorization"); got != "Bearer token" {
			t.Errorf("Authorization = %q", got)
		}
		handler(w, r)
	}))
	t.Cleanup(srv.Close)
	return discoveryTestClient(srv)
}

func smartlingData(w http.ResponseWriter, data string) {
	_, _ = fmt.Fprintf(w, `{"response":{"code":"SUCCESS","data":%s}}`, data)
}

func TestFileStatusLocaleProgress(t *testing.T) {
	tests := []struct {
		name         string
		status       FileStatus
		want         LocaleProgress
		wantComplete bool
	}{
		{
			name:         "finished file has nothing left in authorized",
			status:       FileStatus{Items: []FileStatusLocale{{LocaleID: "fr", CompletedStringCount: 10}}},
			want:         LocaleProgress{LocaleID: "fr", CompletedStrings: 10, TotalStrings: 10, Percent: 100},
			wantComplete: true,
		},
		{
			name:   "file total counts strings that wait for authorization",
			status: FileStatus{TotalStringCount: 10, Items: []FileStatusLocale{{LocaleID: "fr", CompletedStringCount: 5, AuthorizedStringCount: 2, ExcludedStringCount: 1}}},
			want:   LocaleProgress{LocaleID: "fr", CompletedStrings: 5, TotalStrings: 9, Percent: 55},
		},
		{
			name:   "never rounds up to 100",
			status: FileStatus{TotalStringCount: 1000, Items: []FileStatusLocale{{LocaleID: "fr", CompletedStringCount: 999}}},
			want:   LocaleProgress{LocaleID: "fr", CompletedStrings: 999, TotalStrings: 1000, Percent: 99},
		},
		{
			name:   "no known strings is not complete",
			status: FileStatus{Items: []FileStatusLocale{{LocaleID: "fr"}}},
			want:   LocaleProgress{LocaleID: "fr"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := tt.status.LocaleProgress()
			if len(got) != 1 || got[0] != tt.want {
				t.Fatalf("progress = %+v, want %+v", got, tt.want)
			}
			if got[0].Complete() != tt.wantComplete {
				t.Fatalf("complete = %t, want %t", got[0].Complete(), tt.wantComplete)
			}
		})
	}
}

func TestGetProjectStatusAddsUpFiles(t *testing.T) {
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/projects/123/files/list": func(w http.ResponseWriter, r *http.Request) {
			if got := r.URL.Query().Get("uriMask"); got != "locales/" {
				t.Errorf("uriMask = %q", got)
			}
			smartlingData(w, `{"totalCount":2,"items":[{"fileUri":"locales/a.json"},{"fileUri":"locales/b.json"}]}`)
		},
		"/projects/123/file/status": func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Query().Get("fileUri") {
			case "locales/a.json":
				smartlingData(w, `{"items":[{"localeId":"fr-FR","completedStringCount":2,"completedWordCount":4},{"localeId":"de-DE","completedStringCount":2,"completedWordCount":4}]}`)
			case "locales/b.json":
				smartlingData(w, `{"items":[{"localeId":"fr-FR","completedStringCount":1,"authorizedStringCount":1,"completedWordCount":1,"authorizedWordCount":3}]}`)
			default:
				t.Errorf("fileUri = %q", r.URL.Query().Get("fileUri"))
			}
		},
	})

	got, err := client.GetProjectStatus(context.Background(), ProjectStatusInput{ProjectID: "123", URIMask: "locales/"})
	if err != nil {
		t.Fatalf("GetProjectStatus: %v", err)
	}
	want := []LocaleProgress{
		{LocaleID: "fr-FR", CompletedStrings: 3, TotalStrings: 4, CompletedWords: 5, TotalWords: 8, Percent: 75},
		{LocaleID: "de-DE", CompletedStrings: 2, TotalStrings: 2, CompletedWords: 4, TotalWords: 4, Percent: 100},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("status = %+v, want %+v", got, want)
	}
}

func TestGetProjectStatusErrors(t *testing.T) {
	if _, err := newSmartlingTestServer(t, nil).GetProjectStatus(context.Background(), ProjectStatusInput{}); err == nil || !strings.Contains(err.Error(), "project id is required") {
		t.Fatalf("err = %v", err)
	}
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/projects/123/files/list": func(w http.ResponseWriter, _ *http.Request) {
			smartlingData(w, `{"items":[{"fileUri":"a.json"}]}`)
		},
		"/projects/123/file/status": func(w http.ResponseWriter, _ *http.Request) {
			http.Error(w, `{"response":{"code":"VALIDATION_ERROR"}}`, http.StatusNotFound)
		},
	})
	if _, err := client.GetProjectStatus(context.Background(), ProjectStatusInput{ProjectID: "123"}); err == nil || !strings.Contains(err.Error(), `file "a.json"`) {
		t.Fatalf("err = %v, want the failing file", err)
	}
}

func TestListSourceStringsPages(t *testing.T) {
	previous := sourceStringsPageLimit
	sourceStringsPageLimit = 2
	t.Cleanup(func() { sourceStringsPageLimit = previous })

	var offsets []string
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/projects/123/source-strings": func(w http.ResponseWriter, r *http.Request) {
			query := r.URL.Query()
			if query.Get("fileUri") != "en.json" || query.Get("limit") != "2" {
				t.Errorf("query = %s", r.URL.RawQuery)
			}
			offsets = append(offsets, query.Get("offset"))
			if query.Get("offset") == "0" {
				smartlingData(w, `{"items":[{"hashcode":"h1","parsedStringText":"Hello","stringText":"raw","keys":[{"fileUri":"other.json","key":"x"},{"fileUri":"en.json","key":"greeting"}],"stringInstructions":["Be nice"]},{"hashcode":"h2","stringText":"Bye","stringVariant":"footer"}]}`)
				return
			}
			smartlingData(w, `{"items":[{"hashcode":"h3","parsedStringText":"Last"}]}`)
		},
	})
	got, err := client.ListSourceStrings(context.Background(), SourceStringListInput{ProjectID: "123", FileURI: " en.json "})
	if err != nil {
		t.Fatalf("ListSourceStrings: %v", err)
	}
	want := []SourceString{
		{Hashcode: "h1", Key: "greeting", Text: "Hello", Instructions: []string{"Be nice"}},
		{Hashcode: "h2", Variant: "footer", Text: "Bye"},
		{Hashcode: "h3", Text: "Last"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("strings = %+v, want %+v", got, want)
	}
	if !reflect.DeepEqual(offsets, []string{"0", "2"}) {
		t.Fatalf("offsets = %v", offsets)
	}
}

func TestListSourceStringsErrors(t *testing.T) {
	client := newSmartlingTestServer(t, map[string]http.HandlerFunc{
		"/projects/123/source-strings": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = fmt.Fprint(w, `{"response":{"code":"VALIDATION_ERROR"}}`)
		},
	})
	for name, in := range map[string]SourceStringListInput{
		"project id is required": {FileURI: "en.json"},
		"file uri is required":   {ProjectID: "123"},
		"VALIDATION_ERROR":       {ProjectID: "123", FileURI: "en.json"},
	} {
		if _, err := client.ListSourceStrings(context.Background(), in); err == nil || !strings.Contains(err.Error(), name) {
			t.Errorf("err = %v, want %q", err, name)
		}
	}
}

func TestFileTypeForExtension(t *testing.T) {
	for ext, want := range map[string]string{
		".json": "json", ".YML": "yaml", ".yaml": "yaml", ".xml": "xml", ".htm": "html", ".csv": "csv",
		".strings": "ios", ".stringsdict": "ios_stringsdict", ".properties": "javaProperties",
		".xlf": "xliff", ".xliff": "xliff", ".md": "markdown", ".adoc": "asciidoc", ".txt": "", "": "",
	} {
		if got := FileTypeForExtension(ext); got != want {
			t.Errorf("FileTypeForExtension(%q) = %q, want %q", ext, got, want)
		}
	}
}
