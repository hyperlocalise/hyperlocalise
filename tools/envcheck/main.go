// Command envcheck lists env vars read by go-svc, public-api and harmonia that have
// no fallback in code, for the live task-definition check.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"go/token"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// sharedFiles attributes env reads in shared internal files to services.
var sharedFiles = map[string][]string{
	"internal/objectstore/vercelblob/env.go":      {"go-svc", "public-api"},
	"internal/objectstore/vercelblob/registry.go": {"go-svc", "public-api"},
	"internal/objectstore/s3compat/env.go":        {"go-svc", "public-api"},
	"internal/browserorigin/browserorigin.go":     {"go-svc", "harmonia"},
	"internal/postgres/pooler.go":                 {"go-svc", "public-api", "harmonia"},
	"internal/publicauth/agent.go":                {"go-svc"},
	"internal/publicauth/membership.go":           {"go-svc", "public-api", "harmonia"},
	"internal/publicauth/access-token.go":         {"go-svc", "harmonia"},
	"internal/valkey/config.go":                   {"go-svc", "harmonia"},
	"internal/webworkflow/webworkflow.go":         {"go-svc", "harmonia"},
	// public-api and harmonia read the same DD_* names, but only label their log lines with them.
	"internal/servicelog/handler.go": {"go-svc"},
}

// dynamicShared are env names built dynamically (location prefix + suffix)
// that never appear as literals. The s3-files location is what the prod
// task definitions inject.
var dynamicShared = map[string][]string{
	"internal/objectstore/s3compat/env.go": {
		"OBJECT_STORAGE_S3_FILES_PROVIDER",
		"OBJECT_STORAGE_S3_FILES_BUCKET",
		"OBJECT_STORAGE_S3_FILES_REGION",
	},
}

type serviceResult struct {
	Required []string        `json:"required"`
	Fallback []fallbackEntry `json:"fallback"`
	Warnings []string        `json:"warnings,omitempty"`
}

type fallbackEntry struct {
	Env    string `json:"env"`
	Kind   string `json:"kind"`
	Detail string `json:"detail"`
	Site   string `json:"site"`
}

func main() {
	root := flag.String("root", ".", "repository root")
	service := flag.String("service", "", "service to check (go-svc, public-api or harmonia); default checks all")
	format := flag.String("format", "names", "output format: names or json")
	ignore := flag.String("ignore", "", "comma-separated envs to exclude (local-only)")
	flag.Parse()

	abs, err := filepath.Abs(*root)
	if err != nil {
		fmt.Fprintln(os.Stderr, "envcheck: "+err.Error())
		os.Exit(1)
	}

	services := []string{"go-svc", "public-api", "harmonia"}
	if *service != "" {
		services = []string{*service}
	}
	ignored := map[string]bool{}
	for _, e := range strings.FieldsFunc(*ignore, func(r rune) bool { return r == ',' || r == ' ' || r == '\t' || r == '\n' }) {
		ignored[e] = true
	}

	results := map[string]*serviceResult{}
	for _, svc := range services {
		res, err := analyzeService(abs, svc, ignored)
		if err != nil {
			fmt.Fprintln(os.Stderr, "envcheck: "+err.Error())
			os.Exit(1)
		}
		results[svc] = res
	}

	if *format == "json" {
		out, _ := json.MarshalIndent(results, "", "  ")
		fmt.Println(string(out))
		return
	}
	if *service == "" {
		fmt.Fprintln(os.Stderr, "envcheck: --service is required for names output")
		os.Exit(1)
	}
	for _, e := range results[*service].Required {
		fmt.Println(e)
	}
}

func analyzeService(root, service string, ignored map[string]bool) (*serviceResult, error) {
	a := &analyzer{fset: token.NewFileSet(), root: root, warned: map[string]bool{}}

	// Every package dir under the service contributes its reads.
	seenDir := map[string]bool{}
	err := filepath.WalkDir(filepath.Join(root, "apps", service), func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() {
			return nil
		}
		// Test-helper packages are never prod code.
		if d.Name() == "testenv" {
			return filepath.SkipDir
		}
		seenDir[p] = true
		return nil
	})
	if err != nil {
		return nil, err
	}
	for dir := range seenDir {
		if err := a.analyzeDirFiles(dir, nil); err != nil {
			return nil, err
		}
	}

	// Attributed shared files; other internal reads are warned, not checked.
	for file, svcs := range sharedFiles {
		hit := false
		for _, s := range svcs {
			if s == service {
				hit = true
			}
		}
		if !hit {
			continue
		}
		dir := filepath.Join(root, filepath.Dir(file))
		keep := map[string]bool{filepath.Base(file): true}
		if err := a.analyzeDirFiles(dir, keep); err != nil {
			return nil, err
		}
	}

	res := &serviceResult{}
	byEnv := map[string]*Finding{}
	order := []string{}
	for i := range a.findings {
		f := &a.findings[i]
		if _, ok := byEnv[f.Env]; !ok {
			byEnv[f.Env] = f
			order = append(order, f.Env)
		} else if f.Fallback != nil && byEnv[f.Env].Fallback == nil {
			byEnv[f.Env].Fallback = f.Fallback
		}
	}
	for _, env := range dynamicSharedEnvs(service) {
		if _, ok := byEnv[env]; !ok {
			byEnv[env] = &Finding{Env: env, Site: Site{File: "infra:OBJECT_STORAGE_S3_FILES_*", Line: 0}}
			order = append(order, env)
		}
	}
	found := map[string]bool{}
	for _, env := range order {
		found[env] = true
		if ignored[env] {
			continue
		}
		fb := byEnv[env].Fallback
		if fb != nil {
			res.Fallback = append(res.Fallback, fallbackEntry{
				Env: env, Kind: fb.Kind, Detail: fb.Detail,
				Site: fmt.Sprintf("%s:%d", byEnv[env].Site.File, byEnv[env].Site.Line),
			})
			continue
		}
		res.Required = append(res.Required, env)
	}
	for env := range ignored {
		if !found[env] {
			a.warn("ignored but not read: " + env)
		}
	}
	sort.Strings(res.Required)
	sort.Slice(res.Fallback, func(i, j int) bool { return res.Fallback[i].Env < res.Fallback[j].Env })
	res.Warnings = append(res.Warnings, a.warnings...)
	sort.Strings(res.Warnings)
	return res, nil
}

func dynamicSharedEnvs(service string) []string {
	var out []string
	for file, svcs := range sharedFiles {
		hit := false
		for _, s := range svcs {
			if s == service {
				hit = true
			}
		}
		if !hit {
			continue
		}
		out = append(out, dynamicShared[file]...)
	}
	return out
}
