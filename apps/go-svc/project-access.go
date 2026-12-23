package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
)

// Project access grants share a project with a person, or with a team they are in, beyond the
// team that owns it, with a role and the languages it covers. A grant only narrows: what someone
// may do through it is what their workspace role allows and what the grant role allows, in the
// grant's languages only. A vendor never reaches a project through a grant.
//
// Keep in step with apps/hyperlocalise-web/src/lib/projects/access/project-grant-policy.ts and
// project-grant-scope.ts.

// editorRequestLocales lists the languages an editor request names: targetLocale in the query,
// and targetLocale or targetLocales in a JSON body.
func editorRequestLocales(r *http.Request, rawBody []byte) []string {
	var locales []string
	if locale := trimEditorCat(r.URL.Query().Get("targetLocale")); locale != "" {
		locales = append(locales, locale)
	}
	if len(rawBody) == 0 {
		return locales
	}
	var body struct {
		TargetLocale  *string  `json:"targetLocale"`
		TargetLocales []string `json:"targetLocales"`
	}
	if json.Unmarshal(rawBody, &body) != nil {
		return locales
	}
	if body.TargetLocale != nil {
		if locale := trimEditorCat(*body.TargetLocale); locale != "" {
			locales = append(locales, locale)
		}
	}
	for _, locale := range body.TargetLocales {
		if locale = trimEditorCat(locale); locale != "" {
			locales = append(locales, locale)
		}
	}
	return locales
}

// grantCoversEditorRequest reports whether grants alone allow an editor request: reading its
// languages for a GET, and editing and approving them for a change. A change that names no
// language needs those actions on every language, as canEdit and canReviewApprove do.
func grantCoversEditorRequest(r *http.Request, rawBody []byte, scope *projectGrantScope) bool {
	locales := editorRequestLocales(r, rawBody)
	actions := []projectGrantAction{projectGrantRead}
	if r.Method != http.MethodGet {
		actions = []projectGrantAction{projectGrantEdit, projectGrantApprove}
	}
	for _, action := range actions {
		if len(locales) == 0 {
			if r.Method != http.MethodGet && !scope.AllowsAllLocales(action) {
				return false
			}
			continue
		}
		for _, locale := range locales {
			if !scope.AllowsLocale(action, locale) {
				return false
			}
		}
	}
	return true
}

// grantReadsLocale reports whether the actor may read a language of the project: always, unless
// they reach the project only through grants on other languages.
func grantReadsLocale(actor editorCatActor, locale string) bool {
	return actor.GrantScope == nil || actor.GrantScope.AllowsLocale(projectGrantRead, locale)
}

// grantReadsSource is grantReadsLocale for the source language a request names, which can also be
// the project's own.
func grantReadsSource(actor editorCatActor, project editorCatProject, locale string) bool {
	return locale == project.SourceLocale || grantReadsLocale(actor, locale)
}

// holdEditorRequestToGrantLocales refuses an editor request for a language outside the grants
// of a person who may read only some languages: targetLocale in the query, and targetLocale or
// targetLocales in a JSON body. The body is put back for the handler.
func holdEditorRequestToGrantLocales(r *http.Request, scope *projectGrantScope) error {
	denied := editorCatFailure(403, "forbidden", "This language is not shared with you on this project")
	if locale := trimEditorCat(r.URL.Query().Get("targetLocale")); locale != "" && !scope.AllowsLocale(projectGrantRead, locale) {
		return denied
	}
	if r.Method == http.MethodGet || r.Body == nil {
		return nil
	}
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		return editorCatFailure(413, "payload_too_large", "request body exceeds maximum allowed size")
	}
	r.Body = io.NopCloser(bytes.NewReader(raw))
	var body struct {
		TargetLocale  *string  `json:"targetLocale"`
		TargetLocales []string `json:"targetLocales"`
	}
	// A body that is not a JSON object is left to the handler to refuse.
	if json.Unmarshal(raw, &body) != nil {
		return nil
	}
	if body.TargetLocale != nil && !scope.AllowsLocale(projectGrantRead, trimEditorCat(*body.TargetLocale)) {
		return denied
	}
	for _, locale := range body.TargetLocales {
		if !scope.AllowsLocale(projectGrantRead, trimEditorCat(locale)) {
			return denied
		}
	}
	return nil
}
