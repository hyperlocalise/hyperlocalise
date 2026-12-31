package qapolicy

import (
	"encoding/json"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/stretchr/testify/require"
)

func TestNormalizeCheckPolicyJSON(t *testing.T) {
	none, err := NormalizeCheckPolicyJSON(json.RawMessage(`null`))
	require.NoError(t, err)
	require.Nil(t, none)

	checks := map[string]CheckSetting{}
	for checkType := range CheckTypes {
		checks[checkType] = CheckSetting{Enabled: true, Severity: "warning"}
	}
	checks["length"] = CheckSetting{Enabled: true, Severity: "error", Locales: map[string]CheckLocaleSetting{"FR_fr": {Enabled: false, Severity: "warning"}}}
	raw, err := json.Marshal(checks)
	require.NoError(t, err)
	normalized, err := NormalizeCheckPolicyJSON(raw)
	require.NoError(t, err)
	var decoded map[string]CheckSetting
	require.NoError(t, json.Unmarshal(normalized, &decoded))
	require.Contains(t, decoded["length"].Locales, "fr-fr")

	checks["length"] = CheckSetting{Enabled: true, Severity: "fatal"}
	raw, err = json.Marshal(checks)
	require.NoError(t, err)
	_, err = NormalizeCheckPolicyJSON(raw)
	require.ErrorIs(t, err, ErrInvalidCheckPolicy)

	_, err = NormalizeCheckPolicyJSON(json.RawMessage(`[]`))
	require.ErrorIs(t, err, ErrInvalidCheckPolicy)
}

func TestNormalizeScoringPolicyJSON(t *testing.T) {
	normalized, err := NormalizeScoringPolicyJSON(json.RawMessage(`{"enabled":true,"penalties":{"length":"minor"}}`))
	require.NoError(t, err)
	var decoded ScoringSetting
	require.NoError(t, json.Unmarshal(normalized, &decoded))
	require.Equal(t, float64(DefaultScoreThreshold), decoded.PassThreshold)
	require.Equal(t, "general", decoded.Domain)

	for name, raw := range map[string]string{
		"threshold":  `{"passThreshold":101}`,
		"domain":     `{"domain":"space"}`,
		"penalty":    `{"penalties":{"length":"huge"}}`,
		"check type": `{"penalties":{"nope":"minor"}}`,
		"dimension":  `{"dimensionWeights":{"nope":1}}`,
		"points":     `{"severityPoints":{"major":1000}}`,
	} {
		_, err := NormalizeScoringPolicyJSON(json.RawMessage(raw))
		require.ErrorIs(t, err, ErrInvalidScoringPolicy, name)
	}
}

func TestMustFix(t *testing.T) {
	no, yes := false, true
	off := map[string]CheckLocaleSetting{"fr-fr": {Enabled: false, Severity: "error"}}
	on := map[string]CheckLocaleSetting{"fr-fr": {Enabled: true, Severity: "error"}}
	for _, tc := range []struct {
		name    string
		setting CheckSetting
		want    bool
	}{
		{"blocking and not dismissible", CheckSetting{Enabled: true, Severity: "error", Dismissible: &no}, true},
		{"dismissible", CheckSetting{Enabled: true, Severity: "error", Dismissible: &yes}, false},
		{"dismissible not set", CheckSetting{Enabled: true, Severity: "error"}, false},
		{"a warning", CheckSetting{Enabled: true, Severity: "warning", Dismissible: &no}, false},
		{"off", CheckSetting{Severity: "error", Dismissible: &no}, false},
		{"off for the language", CheckSetting{Enabled: true, Severity: "error", Dismissible: &no, Locales: off}, false},
		{"on only for the language", CheckSetting{Severity: "warning", Dismissible: &no, Locales: on}, true},
	} {
		require.Equal(t, tc.want, tc.setting.MustFix("fr_FR"), tc.name)
	}
}

func TestDefaultCheckPolicyCoversEveryCheck(t *testing.T) {
	policy := DefaultCheckPolicy()
	require.Len(t, policy, len(CheckTypes))
	for check, setting := range policy {
		require.Contains(t, CheckTypes, check)
		// Only the character limit is must fix by default.
		require.Equal(t, check == "length", setting.MustFix("fr"), check)
	}
}

func TestWithDefaultDismissible(t *testing.T) {
	no, yes := false, true
	blocking := CheckSetting{Enabled: true, Severity: "error"}

	// A stored length rule with no dismissible, as every policy saved before it was must fix by
	// default, refuses a translation over its limit.
	require.True(t, WithDefaultDismissible("length", blocking).MustFix("fr"))
	// An admin's explicit choice stays.
	allowed := blocking
	allowed.Dismissible = &yes
	require.False(t, WithDefaultDismissible("length", allowed).MustFix("fr"))
	// A warning or an off check is not must fix, whatever dismissible reads as.
	require.False(t, WithDefaultDismissible("length", CheckSetting{Enabled: true, Severity: "warning"}).MustFix("fr"))
	require.False(t, WithDefaultDismissible("length", CheckSetting{Severity: "error"}).MustFix("fr"))
	// Other checks keep a missing dismissible as dismissible.
	require.False(t, WithDefaultDismissible("placeholder_mismatch", blocking).MustFix("fr"))
	strict := blocking
	strict.Dismissible = &no
	require.True(t, WithDefaultDismissible("placeholder_mismatch", strict).MustFix("fr"))
}

func TestDefaultCheckPolicyWarnsOnWhitespaceAndPunctuation(t *testing.T) {
	policy := DefaultCheckPolicy()
	require.Equal(t, CheckSetting{Enabled: true, Severity: "warning"}, policy["whitespace_mismatch"])
	require.Equal(t, CheckSetting{Enabled: true, Severity: "warning"}, policy["punctuation_mismatch"])
	require.Equal(t, CheckSetting{Enabled: true, Severity: "error"}, policy["format"])
}

func TestValidCheckPolicyFillsWhitespaceFromFormat(t *testing.T) {
	saved := func(format CheckSetting) map[string]CheckSetting {
		checks := DefaultCheckPolicy()
		delete(checks, "whitespace_mismatch")
		checks["format"] = format
		return checks
	}

	// Format blocking and must fix: whitespace is on, as a warning, and not must fix.
	dismissible := false
	checks := saved(CheckSetting{Enabled: true, Severity: "error", Dismissible: &dismissible})
	require.True(t, ValidCheckPolicy(checks))
	require.Equal(t, CheckSetting{Enabled: true, Severity: "warning"}, checks["whitespace_mismatch"])
	require.False(t, checks["whitespace_mismatch"].MustFix("fr"))

	// Format off: whitespace is off too.
	checks = saved(CheckSetting{Enabled: false, Severity: "warning"})
	require.True(t, ValidCheckPolicy(checks))
	require.Equal(t, CheckSetting{Enabled: false, Severity: "warning"}, checks["whitespace_mismatch"])

	// Locale overrides carry over as warnings, normalized.
	checks = saved(CheckSetting{Enabled: true, Severity: "error", Locales: map[string]CheckLocaleSetting{
		"JA_jp": {Enabled: false, Severity: "error"},
		"de":    {Enabled: true, Severity: "error"},
	}})
	require.True(t, ValidCheckPolicy(checks))
	require.Equal(t, map[string]CheckLocaleSetting{
		"ja-jp": {Enabled: false, Severity: "warning"},
		"de":    {Enabled: true, Severity: "warning"},
	}, checks["whitespace_mismatch"].Locales)

	// A saved whitespace setting is kept.
	checks = DefaultCheckPolicy()
	checks["whitespace_mismatch"] = CheckSetting{Enabled: true, Severity: "error"}
	require.True(t, ValidCheckPolicy(checks))
	require.Equal(t, "error", checks["whitespace_mismatch"].Severity)
}

func TestValidCheckPolicyChecksCustomRules(t *testing.T) {
	rule := segmentvalidate.CustomCheck{ID: "a", Name: " No cheap ", Kind: "forbidden", Pattern: "cheap", Locales: []string{"pt_BR"}}
	withRules := func(check string, rules ...segmentvalidate.CustomCheck) map[string]CheckSetting {
		policy := DefaultCheckPolicy()
		setting := policy[check]
		setting.Rules = rules
		policy[check] = setting
		return policy
	}

	policy := withRules(CustomCheckType, rule)
	require.True(t, ValidCheckPolicy(policy))
	require.Equal(t, "No cheap", policy[CustomCheckType].Rules[0].Name)
	require.Equal(t, []string{"pt-br"}, policy[CustomCheckType].Rules[0].Locales)

	require.False(t, ValidCheckPolicy(withRules("spelling", rule)), "only custom_check has rules")
	require.False(t, ValidCheckPolicy(withRules(CustomCheckType, rule, rule)), "IDs must differ")
	require.False(t, ValidCheckPolicy(withRules(CustomCheckType, segmentvalidate.CustomCheck{ID: "a", Name: "Broken", Kind: "forbidden", Pattern: "(", Regex: true})))

	old := DefaultCheckPolicy()
	delete(old, CustomCheckType)
	require.True(t, ValidCheckPolicy(old), "an app from before custom checks does not send them")
	require.Contains(t, old, CustomCheckType)
}

func TestCustomChecksFollowTheLocaleLevel(t *testing.T) {
	policy := []byte(`{"custom_check":{"enabled":true,"severity":"warning","locales":{"de-de":{"enabled":false,"severity":"warning"}},"rules":[{"id":"a","name":"A","kind":"forbidden","pattern":"x"}]}}`)
	require.Len(t, CustomChecks(policy, "fr"), 1)
	require.Empty(t, CustomChecks(policy, "de_DE"))
	require.Empty(t, CustomChecks([]byte(`{"custom_check":{"enabled":false,"severity":"warning","rules":[{"id":"a","name":"A","kind":"forbidden","pattern":"x"}]}}`), "fr"))
	require.Empty(t, CustomChecks(nil, "fr"))
	require.Empty(t, CustomChecks([]byte(`not json`), "fr"))
}

func TestValidCheckPolicyLeavesNewerChecksOffWhenTheyAreMissing(t *testing.T) {
	policy := DefaultCheckPolicy()
	delete(policy, GrammarCheckType)
	delete(policy, UneditedMatchCheckType)
	require.True(t, ValidCheckPolicy(policy))
	require.Equal(t, CheckSetting{Enabled: false, Severity: "warning"}, policy[GrammarCheckType])
	require.Equal(t, CheckSetting{Enabled: false, Severity: "warning"}, policy[UneditedMatchCheckType])
}
