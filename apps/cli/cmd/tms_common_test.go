package cmd

import (
	"bytes"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// tmsRoute answers one "METHOD /path" of a mocked TMS API.
type tmsRoute func(w http.ResponseWriter, r *http.Request)

func tmsReply(body string) tmsRoute {
	return func(w http.ResponseWriter, _ *http.Request) { _, _ = fmt.Fprint(w, body) }
}

// newTMSServer returns the URL of a mocked TMS API and the list of write requests it received.
func newTMSServer(t *testing.T, routes map[string]tmsRoute) (string, *[]string) {
	t.Helper()
	writes := &[]string{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := r.Method + " " + r.URL.Path
		if r.Method != http.MethodGet {
			*writes = append(*writes, key)
		}
		w.Header().Set("Content-Type", "application/json")
		route, ok := routes[key]
		if !ok {
			t.Errorf("unexpected request %s", key)
			http.NotFound(w, r)
			return
		}
		route(w, r)
	}))
	t.Cleanup(server.Close)
	return server.URL, writes
}

func runTMSCommand(t *testing.T, args ...string) (string, error) {
	t.Helper()
	cmd := newRootCmd("")
	out := &bytes.Buffer{}
	cmd.SetOut(out)
	cmd.SetErr(&bytes.Buffer{})
	cmd.SetArgs(args)
	err := cmd.Execute()
	return out.String(), err
}

func writeTMSFile(t *testing.T, name, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

type tmsCommandCase struct {
	name    string
	args    []string
	want    string
	wantErr string
}

func runTMSCases(t *testing.T, common []string, tests []tmsCommandCase) {
	t.Helper()
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := runTMSCommand(t, append(append([]string{}, tt.args...), common...)...)
			if tt.wantErr == "" && err != nil {
				t.Fatalf("execute: %v", err)
			}
			if tt.wantErr != "" && (err == nil || !strings.Contains(err.Error(), tt.wantErr)) {
				t.Fatalf("err = %v, want %q", err, tt.wantErr)
			}
			if got != tt.want {
				t.Fatalf("output = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestSelectTMSLocales(t *testing.T) {
	rows := []string{"pt_BR", "fr"}
	id := func(value string) string { return value }
	got, err := selectTMSLocales("x", rows, []string{"PT-br", "pt_BR"}, id)
	if err != nil || len(got) != 1 || got[0] != "pt_BR" {
		t.Fatalf("got %v, %v", got, err)
	}
	if _, err := selectTMSLocales("x", rows, []string{"de"}, id); err == nil {
		t.Fatal("expected an error for a locale with no row")
	}
}

func TestCheckTMSCompleteFailsWithoutRows(t *testing.T) {
	if err := checkTMSComplete("x", nil, func(string) bool { return true }); err == nil {
		t.Fatal("expected an error when there is no progress to check")
	}
}
