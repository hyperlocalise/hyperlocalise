package main

import (
	"bufio"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func assistantWebApp(t *testing.T, handler http.HandlerFunc) {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	t.Setenv("HYPERLOCALISE_WEB_INTERNAL_URL", server.URL)
	t.Setenv("HYPERLOCALISE_PUBLIC_APP_URL", "")
	t.Setenv("WORKOS_COOKIE_PASSWORD", strings.Repeat("a", 32))
}

func TestAutomationAssistantPassesRequestsOnForThePerson(t *testing.T) {
	testenv.Require(t)
	f := newAutomationFixture(t, "admin")
	sessionID, automationID := uuid.NewString(), uuid.NewString()
	var got []string
	assistantWebApp(t, func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, serverCallToken(), r.Header.Get(serverCallTokenHeader))
		require.Equal(t, f.scope.OrganizationID, r.Header.Get(automationAssistantOrgHeader))
		require.Equal(t, f.scope.UserID, r.Header.Get(automationAssistantUserHeader))
		body, _ := io.ReadAll(r.Body)
		got = append(got, r.Method+" "+strings.TrimPrefix(r.URL.String(), automationAssistantWebPath)+" "+string(body))
		if r.Method == http.MethodDelete {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"error":"session_out_of_date"}`))
	})
	path := f.scope.OrgPath("/automations/assistant/sessions")

	f.request(http.MethodPost, path, `{"automationId":null}`)
	f.request(http.MethodGet, path+"?automationId="+automationID+"&other=1", "")
	f.request(http.MethodGet, path+"/"+sessionID, "")
	f.request(http.MethodPatch, path+"/"+sessionID, `{"automationId":"a"}`)
	require.Equal(t, http.StatusNoContent, f.request(http.MethodDelete, path+"/"+sessionID, "").Code)
	refused := f.request(http.MethodPost, path+"/"+sessionID+"/turns", `{"messages":[]}`)

	require.Equal(t, http.StatusConflict, refused.Code)
	require.JSONEq(t, `{"error":"session_out_of_date"}`, refused.Body.String())
	require.Equal(t, []string{
		`POST  {"automationId":null}`,
		"GET ?automationId=" + automationID + " ",
		"GET /" + sessionID + " ",
		"PATCH /" + sessionID + ` {"automationId":"a"}`,
		"DELETE /" + sessionID + " ",
		"POST /" + sessionID + `/turns {"messages":[]}`,
	}, got)
}

func TestAutomationAssistantSendsAReplyAsItIsWritten(t *testing.T) {
	testenv.Require(t)
	f := newAutomationFixture(t, "admin")
	firstRead := make(chan struct{})
	assistantWebApp(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = w.Write([]byte("data: first\n"))
		_ = http.NewResponseController(w).Flush()
		<-firstRead
		_, _ = w.Write([]byte("data: second\n"))
	})
	mux := http.NewServeMux()
	f.api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: f.scope.WorkOSUserID}})
	server := httptest.NewServer(mux)
	defer server.Close()
	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost,
		server.URL+f.scope.OrgPath("/automations/assistant/sessions/"+uuid.NewString()+"/turns"), strings.NewReader(`{}`))
	require.NoError(t, err)
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	resp, err := http.DefaultClient.Do(req)
	require.NoError(t, err)
	defer func() { _ = resp.Body.Close() }()
	require.Equal(t, "text/event-stream", resp.Header.Get("Content-Type"))

	reader := bufio.NewReader(resp.Body)
	line, err := reader.ReadString('\n')
	require.NoError(t, err)
	require.Equal(t, "data: first\n", line)
	close(firstRead)
	line, err = reader.ReadString('\n')
	require.NoError(t, err)
	require.Equal(t, "data: second\n", line)
}

func TestAutomationAssistantRefusals(t *testing.T) {
	testenv.Require(t)
	reached := false
	assistantWebApp(t, func(w http.ResponseWriter, _ *http.Request) {
		reached = true
		w.WriteHeader(http.StatusUnauthorized)
	})
	member := newAutomationFixture(t, "member")
	sessions := "/automations/assistant/sessions"
	require.Equal(t, http.StatusForbidden, member.request(http.MethodPost, member.scope.OrgPath(sessions), `{}`).Code)

	admin := newAutomationFixture(t, "admin")
	require.Equal(t, http.StatusNotFound, admin.request(http.MethodGet, admin.scope.OrgPath(sessions+"/not-an-id"), "").Code)
	require.False(t, reached)

	// The web app refusing this server must not sign the person out.
	require.Equal(t, http.StatusBadGateway, admin.request(http.MethodPost, admin.scope.OrgPath(sessions), `{}`).Code)
	require.True(t, reached)
}
