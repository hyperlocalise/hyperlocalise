package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/languagelog"
	"github.com/hyperlocalise/hyperlocalise/internal/syncwake"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type syncWakeRecorder chan []string

func (r syncWakeRecorder) Publish(_ context.Context, channel string, messages ...string) error {
	if channel == syncwake.Channel {
		r <- messages
	}
	return nil
}

func TestSyncWakeKeepsTheRouteForOuterMiddleware(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /projects/{projectId}", func(_ http.ResponseWriter, r *http.Request) {
		syncwake.NoteTagged(r.Context())
	})
	published := make(syncWakeRecorder, 1)
	req := httptest.NewRequest(http.MethodPost, "/projects/p1", nil)
	syncWakeMiddleware(published, mux).ServeHTTP(httptest.NewRecorder(), req)

	require.Equal(t, "POST /projects/{projectId}", req.Pattern)
	require.Equal(t, "p1", req.PathValue("projectId"))
	require.Equal(t, []string{"p1"}, <-published)
}

func TestSyncWakeIsSilentWithoutChanges(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /projects/{projectId}", func(http.ResponseWriter, *http.Request) {})
	published := make(syncWakeRecorder, 1)
	req := httptest.NewRequest(http.MethodGet, "/projects/p1", nil)
	syncWakeMiddleware(published, mux).ServeHTTP(httptest.NewRecorder(), req)
	require.True(t, backgroundWork.Wait(t.Context()))
	require.Empty(t, published)
}

// wokenSubscription follows filter on a Harmonia node whose polls are an hour apart, so that only
// a wake-up can deliver a change in time.
func wokenSubscription(t *testing.T, scope *testenv.Scope, filter harmoniafeed.Filter) *harmoniafeed.Subscription {
	t.Helper()
	testenv.HoldSyncCursors(t)
	var cursor string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select pg_current_snapshot()::text`).Scan(&cursor))
	feed := harmoniafeed.New(harmoniafeed.Config{Pool: scope.Pool, Valkey: scope.Valkey, PollInterval: time.Hour})
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		_ = feed.Run(ctx)
	}()
	t.Cleanup(func() {
		cancel()
		<-done
	})
	filter.OrganizationID = scope.OrganizationID
	sub, err := feed.Subscribe(t.Context(), filter, cursor)
	require.NoError(t, err)
	select {
	case <-sub.C():
	case <-time.After(5 * time.Second):
		t.Fatal("did not join the feed")
	}
	require.Eventually(t, func() bool {
		client := scope.Valkey.Inner()
		counts, err := client.Do(t.Context(), client.B().PubsubNumsub().Channel(syncwake.Channel).Build()).ToArray()
		if err != nil || len(counts) != 2 {
			return false
		}
		listeners, err := counts[1].AsInt64()
		return err == nil && listeners > 0
	}, 5*time.Second, 10*time.Millisecond)
	return sub
}

func requireWoken(t *testing.T, sub *harmoniafeed.Subscription, kind harmoniafeed.EntityKind) {
	t.Helper()
	deadline := time.After(3 * time.Second)
	for {
		select {
		case batch, ok := <-sub.C():
			require.True(t, ok, "subscription ended: %v", sub.Err())
			for _, change := range batch.Changes {
				if change.Kind == kind {
					return
				}
			}
		case <-deadline:
			t.Fatalf("no %s change arrived without a poll", kind)
		}
	}
}

func syncWakeRequest(t *testing.T, scope *testenv.Scope, mux *http.ServeMux, path, body string, status int) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "session"})
	rec := httptest.NewRecorder()
	syncWakeMiddleware(scope.Valkey, mux).ServeHTTP(rec, req)
	require.Equal(t, status, rec.Code, rec.Body.String())
}

func TestLockingAStringWakesOpenEditors(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
	sub := wokenSubscription(t, scope, harmoniafeed.Filter{ProjectID: scope.ProjectID})
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})

	syncWakeRequest(t, scope, mux, editorCatPathFor(scope, "/files/detail/cat/strings/locked"),
		`{"sourcePath":"a.json","targetLocale":"fr","externalStringIds":["`+keyID+`"],"isLocked":true}`, http.StatusOK)

	requireWoken(t, sub, harmoniafeed.KindSegmentLock)
}

func TestAddingAGlossaryTermWakesItsFollowers(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Shop", "en-US")
	sub := wokenSubscription(t, scope, harmoniafeed.Filter{Topics: []string{languagelog.GlossaryTopic(glossaryID)}})
	mux := http.NewServeMux()
	api.register(mux, stubSessionVerifier{claims: AuthClaims{UserID: scope.WorkOSUserID}})

	syncWakeRequest(t, scope, mux, scope.OrgPath("/glossaries/"+glossaryID+"/concepts"), `{"primaryTerm":"cart"}`, http.StatusCreated)

	requireWoken(t, sub, harmoniafeed.KindGlossaryConcept)
}
