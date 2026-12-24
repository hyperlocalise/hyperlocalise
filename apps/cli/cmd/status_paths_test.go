package cmd

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

func TestResolveConfigRelativePath(t *testing.T) {
	root := t.TempDir()
	absInside := filepath.Join(root, "src", "en.json")

	tests := []struct {
		name       string
		configRoot string
		path       string
		want       string
		wantErr    string
	}{
		{
			name:       "joins relative path to config root",
			configRoot: root,
			path:       "src/en.json",
			want:       filepath.Join(root, "src", "en.json"),
		},
		{
			name:       "keeps absolute path",
			configRoot: root,
			path:       absInside,
			want:       absInside,
		},
		{
			name:       "returns cleaned relative path without config root",
			configRoot: "",
			path:       "src/en.json",
			want:       "src/en.json",
		},
		{
			name:    "rejects empty path",
			path:    "  ",
			wantErr: "path is empty",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := resolveConfigRelativePath(tt.configRoot, tt.path)
			if tt.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tt.wantErr) {
					t.Fatalf("resolveConfigRelativePath() error = %v, want %q", err, tt.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("resolveConfigRelativePath() error = %v", err)
			}
			if filepath.Clean(got) != filepath.Clean(tt.want) {
				t.Fatalf("resolveConfigRelativePath() = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestRelativizeConfigPath(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	inside := filepath.Join(root, "src", "en.json")
	if err := os.MkdirAll(filepath.Dir(inside), 0o755); err != nil {
		t.Fatalf("mkdir inside: %v", err)
	}

	tests := []struct {
		name       string
		configRoot string
		path       string
		want       string
		wantErr    string
	}{
		{
			name:       "relativizes absolute path under config root",
			configRoot: root,
			path:       inside,
			want:       "src/en.json",
		},
		{
			name:       "relativizes config-relative path",
			configRoot: root,
			path:       "src/en.json",
			want:       "src/en.json",
		},
		{
			name:       "returns cleaned path without config root",
			configRoot: "",
			path:       "src/en.json",
			want:       "src/en.json",
		},
		{
			name:       "rejects path outside config root",
			configRoot: root,
			path:       filepath.Join(outside, "en.json"),
			wantErr:    "escapes config root",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := relativizeConfigPath(tt.configRoot, tt.path)
			if tt.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tt.wantErr) {
					t.Fatalf("relativizeConfigPath() error = %v, want %q", err, tt.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("relativizeConfigPath() error = %v", err)
			}
			if got != tt.want {
				t.Fatalf("relativizeConfigPath() = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestResolveSourcePathsForStatusUsesConfigRoot(t *testing.T) {
	repoRoot := t.TempDir()
	projectDir := filepath.Join(repoRoot, "nested-app")
	sourcePath := filepath.Join(projectDir, "src", "locales", "en", "common.json")
	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("mkdir source: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source: %v", err)
	}

	otherCWD := t.TempDir()
	t.Chdir(otherCWD)

	got, err := resolveSourcePathsForStatus(projectDir, "src/locales/en/common.json")
	if err != nil {
		t.Fatalf("resolveSourcePathsForStatus() error = %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("resolveSourcePathsForStatus() = %v, want one path", got)
	}
	if filepath.Clean(got[0]) != filepath.Clean(sourcePath) {
		t.Fatalf("resolveSourcePathsForStatus() = %q, want %q", got[0], sourcePath)
	}
}

func TestResolveSourcePathsForStatusExpandsDoublestarGlobFromConfigRoot(t *testing.T) {
	repoRoot := t.TempDir()
	projectDir := filepath.Join(repoRoot, "nested-app")
	first := filepath.Join(projectDir, "_posts", "en", "alpha.md")
	second := filepath.Join(projectDir, "_posts", "en", "nested", "beta.md")
	for _, path := range []string{first, second} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("mkdir %q: %v", path, err)
		}
		if err := os.WriteFile(path, []byte("# post"), 0o600); err != nil {
			t.Fatalf("write %q: %v", path, err)
		}
	}

	otherCWD := t.TempDir()
	t.Chdir(otherCWD)

	got, err := resolveSourcePathsForStatus(projectDir, "_posts/en/**/*.md")
	if err != nil {
		t.Fatalf("resolveSourcePathsForStatus() error = %v", err)
	}
	want := []string{first, second}
	if len(got) != len(want) {
		t.Fatalf("resolveSourcePathsForStatus() = %v, want %v", got, want)
	}
	for i, path := range want {
		if filepath.Clean(got[i]) != filepath.Clean(path) {
			t.Fatalf("resolveSourcePathsForStatus()[%d] = %q, want %q", i, got[i], path)
		}
	}
}

func TestResolveTargetPathForStatusMapsGlobFromConfigRoot(t *testing.T) {
	repoRoot := t.TempDir()
	projectDir := filepath.Join(repoRoot, "nested-app")
	sourcePattern := "_posts/en/**/*.md"
	sourcePath := filepath.Join(projectDir, "_posts", "en", "guides", "intro.md")

	got, err := resolveTargetPathForStatus(projectDir, sourcePattern, "_posts/fr/**/*.md", sourcePath)
	if err != nil {
		t.Fatalf("resolveTargetPathForStatus() error = %v", err)
	}
	want := filepath.Join(projectDir, "_posts", "fr", "guides", "intro.md")
	if filepath.Clean(got) != filepath.Clean(want) {
		t.Fatalf("resolveTargetPathForStatus() = %q, want %q", got, want)
	}
}

func setupNestedConfigLocaleProject(t *testing.T) (configPath, sourcePath, targetPath string) {
	t.Helper()

	repoRoot := t.TempDir()
	projectDir := filepath.Join(repoRoot, "nested-app")
	configPath = filepath.Join(projectDir, "i18n.jsonc")
	sourcePath = filepath.Join(projectDir, "src", "locales", "en", "common.json")
	targetPath = filepath.Join(projectDir, "src", "locales", "fr", "common.json")

	if err := os.MkdirAll(filepath.Dir(sourcePath), 0o755); err != nil {
		t.Fatalf("create source dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
		t.Fatalf("create target dir: %v", err)
	}
	if err := os.WriteFile(sourcePath, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write source file: %v", err)
	}
	if err := os.WriteFile(targetPath, []byte(`{"hello":"Bonjour"}`), 0o600); err != nil {
		t.Fatalf("write target file: %v", err)
	}
	writeCheckConfigWithMappings(t, configPath, []checkConfigMapping{
		{source: "src/locales/en/common.json", target: "src/locales/fr/common.json"},
	}, []string{"fr"})

	return configPath, sourcePath, targetPath
}

func TestShouldIgnoreSourcePathForStatusIgnoresLocaleOutsideConfigRoot(t *testing.T) {
	repoRoot := t.TempDir()
	projectDir := filepath.Join(repoRoot, "fr", "nested-app")
	sourcePath := filepath.Join(projectDir, "src", "locales", "en", "common.json")
	if shouldIgnoreSourcePathForStatus(sourcePath, projectDir, []string{"fr"}) {
		t.Fatalf("expected ancestor locale directory outside config-relative path to be ignored for filtering")
	}
}

func TestShouldIgnoreSourcePathForStatusIgnoresPseudoLocaleFolders(t *testing.T) {
	root := t.TempDir()
	for path, want := range map[string]bool{"docs/en-XA/guide.md": true, "docs/en/guide.md": false} {
		if got := shouldIgnoreSourcePathForStatus(filepath.Join(root, path), root, []string{"fr"}); got != want {
			t.Errorf("ignored %s = %t, want %t", path, got, want)
		}
	}
}

func TestLookupCheckSourceDescriptorMatchesConfigRelativeDiffPath(t *testing.T) {
	configPath, sourcePath, _ := setupNestedConfigLocaleProject(t)
	index, err := buildCheckConfigIndex(mustLoadCheckConfig(t, configPath), []string{"ui"}, []string{"fr"}, filepath.Dir(configPath))
	if err != nil {
		t.Fatalf("buildCheckConfigIndex: %v", err)
	}

	if _, ok := lookupCheckSourceDescriptor(index, filepath.Dir(configPath), "src/locales/en/common.json"); !ok {
		t.Fatalf("expected config-relative diff path to match indexed source")
	}
	if _, ok := lookupCheckSourceDescriptor(index, filepath.Dir(configPath), sourcePath); !ok {
		t.Fatalf("expected absolute source path to match indexed source")
	}
}

func mustLoadCheckConfig(t *testing.T, configPath string) *config.I18NConfig {
	t.Helper()
	cfg, err := config.Load(configPath)
	if err != nil {
		t.Fatalf("load config: %v", err)
	}
	return cfg
}

func TestResolveSourcePathsForStatusRejectsGlobSymlinkEscape(t *testing.T) {
	projectDir := t.TempDir()
	outsideDir := t.TempDir()
	outsideFile := filepath.Join(outsideDir, "en-US.json")
	if err := os.WriteFile(outsideFile, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write outside file: %v", err)
	}
	pkgsDir := filepath.Join(projectDir, "pkgs")
	if err := os.MkdirAll(pkgsDir, 0o755); err != nil {
		t.Fatalf("mkdir pkgs: %v", err)
	}
	insideFile := filepath.Join(pkgsDir, "app", "en-US.json")
	if err := os.MkdirAll(filepath.Dir(insideFile), 0o755); err != nil {
		t.Fatalf("mkdir app: %v", err)
	}
	if err := os.WriteFile(insideFile, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
		t.Fatalf("write inside file: %v", err)
	}
	if err := os.Symlink(outsideDir, filepath.Join(pkgsDir, "escape")); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}

	_, err := resolveSourcePathsForStatus(projectDir, "pkgs/*/en-US.json")
	if err == nil {
		t.Fatalf("expected glob symlink escape to be rejected")
	}
	if !strings.Contains(err.Error(), "escapes root") {
		t.Fatalf("error = %v, want root escape rejection", err)
	}
}

func TestResolveSourcePathsForStatusAllowsSafeGlobMatches(t *testing.T) {
	projectDir := t.TempDir()
	first := filepath.Join(projectDir, "pkgs", "app", "en-US.json")
	second := filepath.Join(projectDir, "pkgs", "web", "en-US.json")
	for _, path := range []string{first, second} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("mkdir %q: %v", path, err)
		}
		if err := os.WriteFile(path, []byte(`{"hello":"Hello"}`), 0o600); err != nil {
			t.Fatalf("write %q: %v", path, err)
		}
	}

	got, err := resolveSourcePathsForStatus(projectDir, "pkgs/*/en-US.json")
	if err != nil {
		t.Fatalf("resolveSourcePathsForStatus() error = %v", err)
	}
	want := []string{first, second}
	if len(got) != len(want) {
		t.Fatalf("resolveSourcePathsForStatus() = %v, want %v", got, want)
	}
	for i, path := range want {
		if filepath.Clean(got[i]) != filepath.Clean(path) {
			t.Fatalf("resolveSourcePathsForStatus()[%d] = %q, want %q", i, got[i], path)
		}
	}
}

func TestResolveTargetPathForStatusRejectsSymlinkEscape(t *testing.T) {
	projectDir := t.TempDir()
	outsideDir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(projectDir, "pkgs"), 0o755); err != nil {
		t.Fatalf("mkdir pkgs: %v", err)
	}
	if err := os.Symlink(outsideDir, filepath.Join(projectDir, "pkgs", "escape")); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}
	sourcePath := filepath.Join(projectDir, "pkgs", "escape", "en-US.json")

	_, err := resolveTargetPathForStatus(projectDir, "pkgs/*/en-US.json", "pkgs/*/fr-FR.json", sourcePath)
	if err == nil {
		t.Fatalf("expected target symlink escape to be rejected")
	}
	if !strings.Contains(err.Error(), "escapes root") {
		t.Fatalf("error = %v, want root escape rejection", err)
	}
}
