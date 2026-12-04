package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

func TestProjectGrantScopeLimitsToLanguages(t *testing.T) {
	scope := buildProjectGrantScope("translator", []projectGrantEntry{{role: "translator", locales: []string{"fr-FR"}}})
	if !scope.allowsLocale(projectGrantEdit, "fr-FR") {
		t.Fatal("expected edit on fr-FR")
	}
	if scope.allowsLocale(projectGrantEdit, "de-DE") {
		t.Fatal("expected no edit on de-DE")
	}
	if scope.allowsAny(projectGrantApprove) || scope.allowsAny(projectGrantManage) {
		t.Fatal("translator grant must not approve or manage")
	}
}

func TestProjectGrantScopeWorkspaceRoleIsCeiling(t *testing.T) {
	scope := buildProjectGrantScope("translator", []projectGrantEntry{{role: "manager"}})
	if !scope.allowsAllLocales(projectGrantEdit) {
		t.Fatal("expected edit everywhere")
	}
	if scope.allowsAny(projectGrantApprove) || scope.allowsAny(projectGrantManage) {
		t.Fatal("a manager grant must not lift a translator above their role")
	}
	member := buildProjectGrantScope("member", []projectGrantEntry{{role: "reviewer"}})
	if !member.allowsAny(projectGrantRead) || member.allowsAny(projectGrantEdit) {
		t.Fatal("member reads only")
	}
}

func TestProjectGrantScopeAddsUpGrants(t *testing.T) {
	scope := buildProjectGrantScope("reviewer", []projectGrantEntry{
		{role: "translator", locales: []string{"fr-FR"}},
		{role: "reviewer", locales: []string{"de-DE"}},
	})
	if !scope.allowsLocale(projectGrantEdit, "fr-FR") || !scope.allowsLocale(projectGrantEdit, "de-DE") {
		t.Fatal("expected edit on both languages")
	}
	if !scope.allowsLocale(projectGrantApprove, "de-DE") || scope.allowsLocale(projectGrantApprove, "fr-FR") {
		t.Fatal("approve only where the reviewer grant applies")
	}
	if scope.allowsAllLocales(projectGrantEdit) {
		t.Fatal("named languages are not every language")
	}
}

func TestNormalizeGrantLocales(t *testing.T) {
	got, err := normalizeGrantLocales([]string{" fr-FR ", "de-DE", "fr-FR", ""}, []string{"de-DE", "fr-FR"})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(got, []string{"de-DE", "fr-FR"}) {
		t.Fatalf("got %v", got)
	}
	if _, err := normalizeGrantLocales([]string{"ja-JP"}, []string{"fr-FR"}); err == nil {
		t.Fatal("expected an error for a language the project does not target")
	}
	empty, err := normalizeGrantLocales(nil, []string{"fr-FR"})
	if err != nil || len(empty) != 0 {
		t.Fatalf("expected empty, got %v %v", empty, err)
	}
}

func TestHoldEditorRequestToGrantLocales(t *testing.T) {
	scope := buildProjectGrantScope("translator", []projectGrantEntry{{role: "viewer", locales: []string{"fr-FR"}}})

	allowed := httptest.NewRequest(http.MethodGet, "/cat/queue?targetLocale=fr-FR", nil)
	if err := holdEditorRequestToGrantLocales(allowed, scope); err != nil {
		t.Fatalf("fr-FR should pass: %v", err)
	}
	other := httptest.NewRequest(http.MethodGet, "/cat/queue?targetLocale=de-DE", nil)
	if err := holdEditorRequestToGrantLocales(other, scope); err == nil {
		t.Fatal("de-DE should be refused")
	}
	targets := httptest.NewRequest(http.MethodPost, "/cat/targets", strings.NewReader(`{"targetLocales":["fr-FR","de-DE"]}`))
	if err := holdEditorRequestToGrantLocales(targets, scope); err == nil {
		t.Fatal("a list with de-DE should be refused")
	}
	body := `{"targetLocale":"fr-FR","text":"Bonjour"}`
	save := httptest.NewRequest(http.MethodPost, "/cat/translations", strings.NewReader(body))
	if err := holdEditorRequestToGrantLocales(save, scope); err != nil {
		t.Fatalf("fr-FR save should pass: %v", err)
	}
	rest, _ := io.ReadAll(save.Body)
	if string(rest) != body {
		t.Fatalf("body not restored: %q", rest)
	}
}

func TestGrantCoversEditorRequest(t *testing.T) {
	frTranslator := buildProjectGrantScope("translator", []projectGrantEntry{{role: "translator", locales: []string{"fr-FR"}}})
	viewer := buildProjectGrantScope("translator", []projectGrantEntry{{role: "viewer"}})
	reviewer := buildProjectGrantScope("reviewer", []projectGrantEntry{{role: "reviewer"}})

	read := func(locale string) *http.Request {
		return httptest.NewRequest(http.MethodGet, "/cat/queue?sourcePath=a.json&targetLocale="+locale, nil)
	}
	saveBody := func(locale string) []byte {
		return []byte(`{"sourcePath":"a.json","targetLocale":"` + locale + `","text":"x"}`)
	}
	save := httptest.NewRequest(http.MethodPost, "/cat/translations", nil)

	cases := []struct {
		name  string
		req   *http.Request
		body  []byte
		scope *projectGrantScope
		want  bool
	}{
		{"read a granted language", read("fr-FR"), nil, frTranslator, true},
		{"read a language outside the grant", read("de-DE"), nil, frTranslator, false},
		{"viewer reads any language", read("de-DE"), nil, viewer, true},
		{"viewer cannot save", save, saveBody("de-DE"), viewer, false},
		{"translator cannot approve, so a change falls short", save, saveBody("fr-FR"), frTranslator, false},
		{"reviewer on every language saves", save, saveBody("de-DE"), reviewer, true},
		{"change with no language needs every language", save, []byte(`{"sourcePath":"a.json"}`), frTranslator, false},
		{"read with no language passes", httptest.NewRequest(http.MethodGet, "/cat/files", nil), nil, frTranslator, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := grantCoversEditorRequest(tc.req, tc.body, tc.scope); got != tc.want {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
		})
	}
}

func TestEditorRequestLocales(t *testing.T) {
	r := httptest.NewRequest(http.MethodPost, "/cat/targets?targetLocale=ja-JP", nil)
	got := editorRequestLocales(r, []byte(`{"targetLocale":" fr-FR ","targetLocales":["de-DE",""]}`))
	if !slices.Equal(got, []string{"ja-JP", "fr-FR", "de-DE"}) {
		t.Fatalf("got %v", got)
	}
	if got := editorRequestLocales(r, []byte(`not json`)); !slices.Equal(got, []string{"ja-JP"}) {
		t.Fatalf("got %v", got)
	}
}
