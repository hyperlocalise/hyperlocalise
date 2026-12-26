package main

import (
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestNotificationEmailTextProblem(t *testing.T) {
	// The web app's test reads the same cases.
	raw, err := os.ReadFile("testdata/notification-email-texts.json")
	require.NoError(t, err)
	var cases []struct {
		Type    string
		Text    string
		Problem *string
	}
	require.NoError(t, json.Unmarshal(raw, &cases))
	require.NotEmpty(t, cases)
	for _, tc := range cases {
		want := ""
		if tc.Problem != nil {
			want = *tc.Problem
		}
		require.Equal(t, want, notificationEmailTextProblem(tc.Type, tc.Text, notificationEmailMessageMaxLength), tc.Text)
	}
	require.Empty(t, notificationEmailTextProblem("comment", strings.Repeat("🦄", 200), 200))
	require.Equal(t, "too_long", notificationEmailTextProblem("comment", strings.Repeat("a", 201), 200))
	require.Equal(t, "invalid_text", notificationEmailTextProblem("comment", "a\x00b", 200))
}

func TestSettingsNotificationEmails(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	api, activity := newSettingsTestAPI(scope, "localization_manager")
	path := scope.OrgPath("/notification-emails")
	save := func(email string, body map[string]any) (int, map[string]any) {
		rec := settingsRequest(api, scope, http.MethodPut, path+"/"+email, body)
		return rec.Code, settingsBody(t, rec)
	}

	code, body := save("job_assigned/all", map[string]any{
		"subject": " New work:\n {{title}} ", "message": "\nHi {{recipient}},\r\n\r\nread the brief first.\n", "expectedRevision": 0,
	})
	require.Equal(t, http.StatusOK, code, body)
	saved := body["notificationEmail"].(map[string]any)
	require.Equal(t, "New work: {{title}}", saved["subject"])
	require.Equal(t, "Hi {{recipient}},\n\nread the brief first.", saved["message"])
	require.Equal(t, float64(1), saved["revision"])
	events := activity.recorded()
	require.Len(t, events, 1)
	require.Equal(t, "notification_email_updated", events[0].EventType)
	require.Equal(t, map[string]any{"locale": "all", "custom": true}, events[0].Payload)

	// Somebody who still sees the email as it was does not replace it.
	code, body = save("job_assigned/all", map[string]any{"subject": "Mine", "message": "", "expectedRevision": 0})
	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "notification_email_changed", body["error"])

	// Another language is an email of its own.
	code, body = save("job_assigned/fr-FR", map[string]any{"subject": "Nouvelle tâche", "message": "", "expectedRevision": 0})
	require.Equal(t, http.StatusOK, code, body)

	// Taken back, its revision still grows: an older copy can't return.
	code, body = save("job_assigned/all", map[string]any{"subject": "", "message": "", "expectedRevision": 1})
	require.Equal(t, http.StatusOK, code, body)
	code, _ = save("job_assigned/all", map[string]any{"subject": "Old", "message": "", "expectedRevision": 1})
	require.Equal(t, http.StatusConflict, code)

	rec := settingsRequest(api, scope, http.MethodGet, path, nil)
	require.Equal(t, http.StatusOK, rec.Code)
	emails := settingsBody(t, rec)["notificationEmails"].([]any)
	require.Len(t, emails, 2)
	require.Equal(t, float64(2), emails[0].(map[string]any)["revision"])

	for name, refused := range map[string]struct {
		email   string
		body    map[string]any
		code    int
		problem string
	}{
		"link":             {"comment/all", map[string]any{"subject": "", "message": "See www.example.org", "expectedRevision": 0}, 400, "web_address"},
		"unknown variable": {"comment/all", map[string]any{"subject": "{{due}}", "message": "", "expectedRevision": 0}, 400, "unknown_variable"},
		"no revision":      {"comment/all", map[string]any{"subject": "a", "message": ""}, 400, ""},
		"admin warning":    {"ai_credit_low/all", map[string]any{"subject": "a", "message": "", "expectedRevision": 0}, 404, ""},
		"unknown language": {"comment/xx", map[string]any{"subject": "a", "message": "", "expectedRevision": 0}, 404, ""},
	} {
		code, body := save(refused.email, refused.body)
		require.Equal(t, refused.code, code, name)
		if refused.problem != "" {
			require.Equal(t, refused.problem, body["details"].(map[string]any)["problem"], name)
		}
	}
}

func TestSettingsNotificationEmailsAreForManagers(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "translator"})
	api, _ := newSettingsTestAPI(scope, "translator")
	path := scope.OrgPath("/notification-emails")
	require.Equal(t, http.StatusForbidden, settingsRequest(api, scope, http.MethodGet, path, nil).Code)
	require.Equal(t, http.StatusForbidden, settingsRequest(api, scope, http.MethodPut, path+"/comment/all",
		map[string]any{"subject": "a", "message": "", "expectedRevision": 0}).Code)
}
