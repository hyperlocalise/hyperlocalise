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
