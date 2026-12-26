package projecttemplate

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNormalize(t *testing.T) {
	memory := "6f1c1f3e-8a51-4cf0-9d0e-1e2f3a4b5c6d"
	f, err := Normalize(Fields{
		Name:          "  UI strings ",
		SourceLocale:  "zh_cn",
		TargetLocales: []string{"en-us", "EN-US", "es-419", "az"},
		MemoryIDs:     []string{memory, " " + memory},
	})
	require.NoError(t, err)
	require.Equal(t, "UI strings", f.Name)
	require.Equal(t, "zh-CN", f.SourceLocale)
	require.Equal(t, []string{"en-US", "es-419", "az"}, f.TargetLocales)
	require.Equal(t, []string{memory}, f.MemoryIDs)
	require.Equal(t, "needs_review", f.ApprovedTranslationsOnSourceChange)

	for name, fields := range map[string]Fields{
		"empty name":        {SourceLocale: "en", TargetLocales: []string{"fr"}},
		"bad source":        {Name: "x", SourceLocale: "!!", TargetLocales: []string{"fr"}},
		"no targets":        {Name: "x", SourceLocale: "en"},
		"source in targets": {Name: "x", SourceLocale: "en", TargetLocales: []string{"EN"}},
		"bad team":          {Name: "x", SourceLocale: "en", TargetLocales: []string{"fr"}, TeamID: new("team")},
		"bad memory":        {Name: "x", SourceLocale: "en", TargetLocales: []string{"fr"}, MemoryIDs: []string{"tm"}},
		"bad source change": {Name: "x", SourceLocale: "en", TargetLocales: []string{"fr"}, ApprovedTranslationsOnSourceChange: "reset"},
	} {
		_, err := Normalize(fields)
		var validation ValidationError
		require.ErrorAs(t, err, &validation, name)
	}
}

func TestBodyApplyTo(t *testing.T) {
	team := "1d5e8a52-7a0b-4f43-9c1b-7a1d0d4f6b2a"
	base := Fields{Name: "Old", SourceLocale: "en", TargetLocales: []string{"fr"}, TeamID: &team, TranslationContext: "Formal"}

	var clearTeam Body
	require.NoError(t, json.Unmarshal([]byte(`{"targetLocales":["ja"],"teamId":null}`), &clearTeam))
	got := clearTeam.ApplyTo(base)
	require.Equal(t, []string{"ja"}, got.TargetLocales)
	require.Nil(t, got.TeamID)
	require.Equal(t, "Formal", got.TranslationContext)

	var keepTeam Body
	require.NoError(t, json.Unmarshal([]byte(`{"name":"New"}`), &keepTeam))
	require.Equal(t, &team, keepTeam.ApplyTo(base).TeamID)
	require.False(t, keepTeam.Empty())

	var empty Body
	require.NoError(t, json.Unmarshal([]byte(`{}`), &empty))
	require.True(t, empty.Empty())

	jobTemplate := "8b1f0c2e-3d4a-4b5c-9e6f-7a8b9c0d1e2f"
	withJobTemplate := Fields{Name: "Old", DefaultJobTemplateID: &jobTemplate}
	var clearJobTemplate Body
	require.NoError(t, json.Unmarshal([]byte(`{"defaultJobTemplateId":null}`), &clearJobTemplate))
	require.False(t, clearJobTemplate.Empty())
	require.Nil(t, clearJobTemplate.ApplyTo(withJobTemplate).DefaultJobTemplateID)
	require.Equal(t, &jobTemplate, keepTeam.ApplyTo(withJobTemplate).DefaultJobTemplateID)
}

func TestNormalizeDefaultJobTemplate(t *testing.T) {
	raw := " 8B1F0C2E-3D4A-4B5C-9E6F-7A8B9C0D1E2F "
	f, err := Normalize(Fields{Name: "x", SourceLocale: "en", TargetLocales: []string{"fr"}, DefaultJobTemplateID: &raw})
	require.NoError(t, err)
	require.Equal(t, "8b1f0c2e-3d4a-4b5c-9e6f-7a8b9c0d1e2f", *f.DefaultJobTemplateID)

	bad := "tep"
	_, err = Normalize(Fields{Name: "x", SourceLocale: "en", TargetLocales: []string{"fr"}, DefaultJobTemplateID: &bad})
	var validation ValidationError
	require.ErrorAs(t, err, &validation)
	require.Equal(t, "defaultJobTemplateId", validation.Field)
}

func TestProjectInput(t *testing.T) {
	template := &Template{
		SourceLocale:                       "zh-CN",
		TargetLocales:                      []string{"en-US"},
		ProjectDescription:                 "From template",
		SourceTextEditable:                 true,
		SourceReviewRequired:               true,
		ApprovedTranslationsOnSourceChange: "needs_review",
		MemoryIDs:                          []string{"m"},
		GlossaryIDs:                        []string{"g"},
	}
	targets := []string{"vi_vn"}
	in, err := ProjectInput(template, ProjectRequest{Name: " REQ-1 ", TargetLocales: &targets})
	require.NoError(t, err)
	require.Equal(t, "REQ-1", in.Name)
	require.Equal(t, "zh-CN", in.SourceLocale)
	require.Equal(t, []string{"vi-VN"}, in.TargetLocales)
	require.Equal(t, "From template", in.Description)
	require.True(t, in.Settings.SourceTextEditable)
	require.True(t, in.Settings.SourceReviewRequired)
	require.Equal(t, []string{"m"}, in.MemoryIDs)
	require.Nil(t, in.DefaultJobTemplateID)

	jobTemplate := "8b1f0c2e-3d4a-4b5c-9e6f-7a8b9c0d1e2f"
	template.DefaultJobTemplateID = &jobTemplate
	in, err = ProjectInput(template, ProjectRequest{Name: "With steps"})
	require.NoError(t, err)
	require.Equal(t, &jobTemplate, in.DefaultJobTemplateID, "the project copies the default job template")

	_, err = ProjectInput(nil, ProjectRequest{Name: "No template"})
	var validation ValidationError
	require.ErrorAs(t, err, &validation)
	require.Equal(t, "sourceLocale", validation.Field)

	source := "en-US"
	_, err = ProjectInput(template, ProjectRequest{Name: "Clash", SourceLocale: &source})
	require.ErrorAs(t, err, &validation)
	require.Equal(t, "targetLocales", validation.Field)
}

func TestProjectInputTeam(t *testing.T) {
	templateTeam := "1d5e8a52-7a0b-4f43-9c1b-7a1d0d4f6b2a"
	requestTeam := "8b1f0c2e-3d4a-4b5c-9e6f-7a8b9c0d1e2f"
	template := &Template{SourceLocale: "en", TargetLocales: []string{"fr"}, TeamID: &templateTeam}

	in, err := ProjectInput(template, ProjectRequest{Name: "From template"})
	require.NoError(t, err)
	require.Equal(t, &templateTeam, in.TeamID)
	require.True(t, in.TeamFromTemplate)

	in, err = ProjectInput(template, ProjectRequest{Name: "Own team", TeamID: &requestTeam})
	require.NoError(t, err)
	require.Equal(t, &requestTeam, in.TeamID)
	require.False(t, in.TeamFromTemplate, "a team the request names must be one the actor may use")
}

func validCheckPolicyJSON() json.RawMessage {
	return json.RawMessage(`{"not_localized":{"enabled":true,"severity":"error"},"whitespace_only":{"enabled":true,"severity":"warning"},"same_as_source":{"enabled":false,"severity":"warning"},"escaped_char_mismatch":{"enabled":true,"severity":"warning"},"length":{"enabled":true,"severity":"error"},"placeholder_mismatch":{"enabled":true,"severity":"error"},"glossary_violation":{"enabled":true,"severity":"warning"},"format":{"enabled":true,"severity":"error"},"spelling":{"enabled":true,"severity":"warning"},"numbers_mismatch":{"enabled":false,"severity":"warning"},"punctuation_mismatch":{"enabled":false,"severity":"warning"},"character_case_mismatch":{"enabled":false,"severity":"warning"}}`)
}

func TestNormalizeQASettings(t *testing.T) {
	base := Fields{Name: "QA", SourceLocale: "en", TargetLocales: []string{"fr"}}

	defaults, err := Normalize(base)
	require.NoError(t, err)
	require.Nil(t, defaults.QACheckPolicy, "no policy keeps the project default")
	require.Nil(t, defaults.QAScoringPolicy)
	require.Empty(t, defaults.PlaceholderPatterns)

	withQA := base
	withQA.QACheckPolicy = validCheckPolicyJSON()
	withQA.QAScoringPolicy = json.RawMessage(`{"enabled":true,"passThreshold":90}`)
	withQA.PlaceholderPatterns = []string{`%\w+%`, `%\w+%`, " "}
	got, err := Normalize(withQA)
	require.NoError(t, err)
	var checks map[string]map[string]any
	require.NoError(t, json.Unmarshal(got.QACheckPolicy, &checks))
	require.Contains(t, checks, "guideline", "checks added later are filled in")
	var scoring map[string]any
	require.NoError(t, json.Unmarshal(got.QAScoringPolicy, &scoring))
	require.Equal(t, 90.0, scoring["passThreshold"])
	require.Equal(t, "general", scoring["domain"])
	require.Equal(t, []string{`%\w+%`}, got.PlaceholderPatterns)

	for name, fields := range map[string]Fields{
		"partial check policy": {QACheckPolicy: json.RawMessage(`{"length":{"enabled":true,"severity":"error"}}`)},
		"bad scoring":          {QAScoringPolicy: json.RawMessage(`{"passThreshold":150}`)},
		"bad placeholder":      {PlaceholderPatterns: []string{`(`}},
	} {
		fields.Name, fields.SourceLocale, fields.TargetLocales = base.Name, base.SourceLocale, base.TargetLocales
		_, err := Normalize(fields)
		var validation ValidationError
		require.ErrorAs(t, err, &validation, name)
	}
}

func TestBodyApplyToQASettings(t *testing.T) {
	base := Fields{QACheckPolicy: validCheckPolicyJSON(), PlaceholderPatterns: []string{`%\w+%`}}

	var clear Body
	require.NoError(t, json.Unmarshal([]byte(`{"qaCheckPolicy":null,"placeholderPatterns":[]}`), &clear))
	require.False(t, clear.Empty())
	got := clear.ApplyTo(base)
	require.Nil(t, got.QACheckPolicy)
	require.Empty(t, got.PlaceholderPatterns)

	var keep Body
	require.NoError(t, json.Unmarshal([]byte(`{"name":"x"}`), &keep))
	require.JSONEq(t, string(validCheckPolicyJSON()), string(keep.ApplyTo(base).QACheckPolicy))

	var scoring Body
	require.NoError(t, json.Unmarshal([]byte(`{"qaScoringPolicy":{"enabled":true}}`), &scoring))
	require.JSONEq(t, `{"enabled":true}`, string(scoring.ApplyTo(base).QAScoringPolicy))
}

func TestProjectInputCopiesQASettings(t *testing.T) {
	template := &Template{
		SourceLocale:        "en",
		TargetLocales:       []string{"fr"},
		QACheckPolicy:       validCheckPolicyJSON(),
		QAScoringPolicy:     json.RawMessage(`{"enabled":true}`),
		PlaceholderPatterns: []string{`%\w+%`},
	}
	in, err := ProjectInput(template, ProjectRequest{Name: "From template"})
	require.NoError(t, err)
	require.JSONEq(t, string(validCheckPolicyJSON()), string(in.Settings.QACheckPolicy))
	require.JSONEq(t, `{"enabled":true}`, string(in.Settings.QAScoringPolicy))
	require.Equal(t, []string{`%\w+%`}, in.Settings.PlaceholderPatterns)
}

func TestNormalizeMemoryRoles(t *testing.T) {
	working := "6f1c1f3e-8a51-4cf0-9d0e-1e2f3a4b5c6d"
	master := "7a2d2e4f-9b62-4d01-8e1f-2f3a4b5c6d7e"
	removed := "8b3e3f50-ac73-4e12-9f20-3a4b5c6d7e8f"
	f, err := Normalize(Fields{
		Name: "Roles", SourceLocale: "en", TargetLocales: []string{"fr"},
		MemoryIDs: []string{working, master},
		MemoryRoles: map[string]MemoryRole{
			working: {Role: "working", AutoPromote: false},
			master:  {Role: "master", AutoPromote: false},
			removed: {Role: "master", AutoPromote: true},
		},
	})
	require.NoError(t, err)
	require.Equal(t, map[string]MemoryRole{
		working: {Role: "working", AutoPromote: true},
		master:  {Role: "master", AutoPromote: false},
	}, f.MemoryRoles, "a memory no longer attached loses its role, and only a master turns auto-promote off")

	_, err = Normalize(Fields{
		Name: "Roles", SourceLocale: "en", TargetLocales: []string{"fr"},
		MemoryIDs: []string{working}, MemoryRoles: map[string]MemoryRole{working: {Role: "owner"}},
	})
	var validation ValidationError
	require.ErrorAs(t, err, &validation)
	require.Equal(t, "memoryRoles", validation.Field)
}

func TestBodyApplyToMemoryRoles(t *testing.T) {
	memory := "6f1c1f3e-8a51-4cf0-9d0e-1e2f3a4b5c6d"
	base := Fields{Name: "Old", MemoryIDs: []string{memory}, MemoryRoles: map[string]MemoryRole{memory: {Role: "master", AutoPromote: true}}}

	var keep Body
	require.NoError(t, json.Unmarshal([]byte(`{"name":"New"}`), &keep))
	require.Equal(t, base.MemoryRoles, keep.ApplyTo(base).MemoryRoles, "absent roles keep their value")

	var change Body
	require.NoError(t, json.Unmarshal([]byte(`{"memoryRoles":{"`+memory+`":{"role":"working"}}}`), &change))
	require.False(t, change.Empty())
	require.Equal(t, "working", change.ApplyTo(base).MemoryRoles[memory].Role)
}

func TestProjectInputCopiesMemoryRoles(t *testing.T) {
	roles := map[string]MemoryRole{"m": {Role: "master", AutoPromote: true}}
	in, err := ProjectInput(&Template{SourceLocale: "en", TargetLocales: []string{"fr"}, MemoryIDs: []string{"m"}, MemoryRoles: roles}, ProjectRequest{Name: "Roles"})
	require.NoError(t, err)
	require.Equal(t, roles, in.MemoryRoles)
}
