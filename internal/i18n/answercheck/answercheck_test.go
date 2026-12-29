package answercheck

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// The web app's src/lib/translation/answer-check.test.ts runs the same cases.
func TestCheck(t *testing.T) {
	data, err := os.ReadFile("testdata/cases.json")
	require.NoError(t, err)
	var cases []struct {
		Name, Locale, Source, Text string
		Terms                      []string
		Reason                     Reason
	}
	require.NoError(t, json.Unmarshal(data, &cases))
	require.NotEmpty(t, cases)
	for _, tc := range cases {
		t.Run(tc.Name, func(t *testing.T) {
			problem := Check(Input{Locale: tc.Locale, Source: tc.Source, Text: tc.Text, AllowedTerms: tc.Terms})
			if tc.Reason == "" {
				require.Nil(t, problem)
				return
			}
			require.NotNil(t, problem)
			require.Equal(t, tc.Reason, problem.Reason)
		})
	}
}

func TestCorrectionNamesTheScriptsAndNotTheText(t *testing.T) {
	problem := Check(Input{Locale: "de-DE", Source: "Loading", Text: "Wird geladen 加载 загрузка"})
	require.Contains(t, problem.Error(), "Cyrillic and Han characters")
	require.NotContains(t, problem.Error(), "加载")
}

func TestLogSaysWhichModelAnsweredAndNeverTheKey(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	Rejected{
		Flow: FlowFileJob, Reason: ReasonEmptyAnswer, Locale: "de-DE", Key: "Hello there", Model: "openai/m",
		ResponseModel: "openai/m-2026", StopReason: "stop", Attempt: 3, Final: true,
	}.Log(t.Context(), logger, "project_id", "p1")
	var line map[string]any
	require.NoError(t, json.Unmarshal(logs.Bytes(), &line))
	delete(line, "time")
	require.Equal(t, map[string]any{
		"level": "WARN", "msg": "translation.answer_rejected", "flow": "file_job", "reason": "empty_answer",
		"answer_source": "model", "locale": "de-DE", "model": "openai/m", "response_model": "openai/m-2026",
		"stop_reason": "stop", "attempt": float64(3), "final": true, "project_id": "p1",
		// The web app hashes keys the same way.
		"string_key_hash": KeyHash("Hello there"),
	}, line)
	require.Equal(t, "4e47826698bb4630", KeyHash("Hello there"))

	logs.Reset()
	Rejected{Flow: FlowFileJob, Reason: ReasonWrongScript, Locale: "de-DE", Key: "k"}.Log(t.Context(), logger)
	require.NoError(t, json.Unmarshal(logs.Bytes(), &line))
	require.Contains(t, logs.String(), `"answer_source":"saved"`)
	require.NotContains(t, logs.String(), `"model"`)
}

// Machine translation gets source texts of many kilobytes, and the check runs on every one.
func BenchmarkCheckLongAnswer(b *testing.B) {
	in := Input{
		Locale: "de-DE", Source: strings.Repeat("ю", 10_000), Text: strings.Repeat("ю", 10_000),
		Instructions: strings.Repeat("Use a friendly tone. ", 500),
	}
	for b.Loop() {
		if problem := Check(in); problem != nil {
			b.Fatal(problem)
		}
	}
}
