package cmd

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func runDryRunCmd(t *testing.T, args ...string) (string, error) {
	t.Helper()
	cmd := newRootCmd("")
	var out bytes.Buffer
	cmd.SetOut(&out)
	cmd.SetErr(&out)
	cmd.SetArgs(args)
	err := cmd.Execute()
	return out.String(), err
}

// A native sync dry run plans from i18n.yml and local files: no API key, no API call.
func TestSyncDryRunIsOffline(t *testing.T) {
	t.Setenv("HYPERLOCALISE_API_KEY", "")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Errorf("dry run called the API: %s %s", r.Method, r.URL.Path)
		w.WriteHeader(http.StatusUnauthorized)
	}))
	t.Cleanup(server.Close)

	dir := t.TempDir()
	t.Chdir(dir)
	writeTestFile(t, filepath.Join("lang", "en.json"), `{"hello":"Hello"}`)
	writeTestFile(t, filepath.Join("lang", "fr.json"), `{"hello":"Bonjour"}`)
	configPath := writeSyncTestConfig(t, dir,
		`"hyperlocalise": {"project_id": "proj", "api_base_url": "`+server.URL+`", "public_api_base_url": "`+server.URL+`"}`)

	for _, args := range [][]string{
		{"sync", "pull"},
		{"sync", "push"},
		{"sync", "push", "--translations"},
	} {
		t.Run(strings.Join(args, " "), func(t *testing.T) {
			out, err := runDryRunCmd(t, append(args, "--dry-run", "--config", configPath)...)
			require.NoError(t, err, out)
			require.Contains(t, out, "planned_files=1")
			require.Contains(t, out, "dry_run=true")
		})
	}
	for _, args := range [][]string{{"sync", "pull"}, {"sync", "push"}} {
		_, err := runDryRunCmd(t, append(args, "--config", configPath)...)
		require.ErrorContains(t, err, "hyperlocalise api key is required")
	}
}

func TestCrowdinFilesDryRunNeedsNoToken(t *testing.T) {
	for _, name := range []string{"CROWDIN_PERSONAL_TOKEN", "CROWDIN_API_TOKEN"} {
		t.Setenv(name, "")
	}
	dir := t.TempDir()
	t.Chdir(dir)
	t.Setenv("HOME", dir)
	require.NoError(t, os.WriteFile("crowdin.yml", []byte(`project_id: 123
files:
  - source: /locales/en.json
    translation: /locales/%two_letters_code%.json
`), 0o600))

	for _, args := range [][]string{
		{"crowdin", "upload", "sources"},
		{"crowdin", "upload", "translations"},
		{"crowdin", "download", "sources"},
		{"crowdin", "download", "translations"},
	} {
		t.Run(strings.Join(args, " "), func(t *testing.T) {
			out, err := runDryRunCmd(t, append(args, "--dry-run")...)
			require.NoError(t, err, out)
			require.Contains(t, out, "files=1")

			_, err = runDryRunCmd(t, args...)
			require.ErrorContains(t, err, "api_token is required")
		})
	}
}

func TestScreenshotsDeleteDryRunByIDNeedsNoAPIKey(t *testing.T) {
	t.Setenv("HYPERLOCALISE_API_KEY", "")
	t.Chdir(t.TempDir())
	const id = "00000000-0000-4000-8000-000000000001"

	out, err := runDryRunCmd(t, "screenshots", "delete", id, "--dry-run")
	require.NoError(t, err, out)
	require.Contains(t, out, "id="+id)
	require.Contains(t, out, "dry_run=true")

	// A name has to be looked up, and a real delete always calls the API.
	_, err = runDryRunCmd(t, "screenshots", "delete", id, "home", "--dry-run", "--project", "proj")
	require.ErrorContains(t, err, "api key is required")
	_, err = runDryRunCmd(t, "screenshots", "delete", id, "--project", "proj")
	require.ErrorContains(t, err, "api key is required")
}
