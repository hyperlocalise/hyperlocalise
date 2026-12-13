package qapolicy

import (
	"encoding/json"
	"testing"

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
