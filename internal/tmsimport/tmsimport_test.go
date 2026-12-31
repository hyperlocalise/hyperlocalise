package tmsimport

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/interchangeruns"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsauth"
	"github.com/hyperlocalise/hyperlocalise/internal/tmscatalog"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsconnect"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

type stubProvider struct {
	tmscatalog.Provider
	content string
	err     error
}

func (s stubProvider) ExportGlossary(context.Context, string, int64) (tmscatalog.Export, error) {
	return tmscatalog.Export{Content: []byte(s.content)}, s.err
}

func (s stubProvider) ExportMemory(context.Context, string, int64) (tmscatalog.Export, error) {
	return tmscatalog.Export{Content: []byte(s.content)}, s.err
}

type stubMinter struct {
	token *tmsauth.AccessToken
	err   error
}

func (s stubMinter) Mint(context.Context, tmsauth.MintRequest) (*tmsauth.AccessToken, error) {
	return s.token, s.err
}

type recordingQueue struct{ bodies []string }

func (q *recordingQueue) Send(_ context.Context, _ string, bodies []string) error {
	q.bodies = append(q.bodies, bodies...)
	return nil
}

func newObjects(t *testing.T) *objectstore.Registry {
	t.Helper()
	objects, err := objectstore.NewRegistry("files", map[string]objectstore.Store{"files": memory.New()})
	require.NoError(t, err)
	return objects
}

var crowdin = tmsconnect.Connection{ProviderKind: "crowdin", DisplayName: "Crowdin"}

func TestStore(t *testing.T) {
	t.Parallel()
	for _, kind := range []interchangeruns.Kind{interchangeruns.Glossary, interchangeruns.Memory} {
		objects := newObjects(t)
		request := Request{Kind: kind, Connection: crowdin, ObjectKey: "file"}
		for _, content := range []string{"<first/>", "<second try/>"} {
			size, err := Store(t.Context(), objects, stubProvider{content: content}, request)
			require.NoError(t, err)
			require.Equal(t, len(content), size)
			store, err := objects.Resolve("files")
			require.NoError(t, err)
			body, _, err := store.Get(t.Context(), "file")
			require.NoError(t, err)
			stored, err := io.ReadAll(body)
			require.NoError(t, err)
			require.Equal(t, content, string(stored))
		}

		for message, provider := range map[string]stubProvider{
			"The Crowdin export was empty": {content: " \n"},
			"Could not reach Crowdin":      {err: errors.New("dial tcp 1.2.3.4")},
			"Crowdin: token expired":       {err: &tmscatalog.ProviderError{Status: http.StatusUnauthorized, Message: "Crowdin: token expired"}},
		} {
			_, err := Store(t.Context(), objects, provider, request)
			failure, ok := errors.AsType[*tmsconnect.Failure](err)
			require.True(t, ok)
			require.Equal(t, "tms_export_failed", failure.Code)
			require.Equal(t, message, failure.Message)
		}
	}
}

type fixture struct {
	*testing.T
	scope    *testenv.Scope
	importer *Importer
	queue    *recordingQueue
	runID    string
}

// newFixture has an import of a Crowdin memory, which answers with status and body.
func newFixture(t *testing.T, handler http.HandlerFunc) fixture {
	testenv.Require(t)
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	f := fixture{T: t, scope: testenv.Seed(t, testenv.Options{Role: "admin"}), queue: &recordingQueue{}}
	f.importer = &Importer{
		Pool: f.scope.Pool, Objects: newObjects(t), Queues: interchangeruns.Queues{interchangeruns.Memory: f.queue},
		TMS: &tmsconnect.Client{
			Tokens: stubMinter{token: &tmsauth.AccessToken{BaseURL: server.URL, HeaderName: "Authorization", HeaderValue: "Bearer x"}},
			HTTP:   server.Client(),
		},
	}
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
		insert into memory_import_attempts (organization_id, memory_id, created_by_user_id, status, format, source_object_location, source_object_key)
		values ($1, $2, $3, 'upload_pending', 'tmx', 'files', 'file') returning id::text`,
		f.scope.OrganizationID, f.scope.MustMemory(t, "", "TM"), f.scope.UserID).Scan(&f.runID))
	return f
}

func (f fixture) start() string {
	f.Helper()
	var operation operations.Operation
	require.NoError(f, pgx.BeginFunc(f.Context(), f.scope.Pool, func(tx pgx.Tx) error {
		var err error
		operation, err = Start(f.Context(), tx, f.scope.OrganizationID, f.scope.UserID, Request{
			Kind: interchangeruns.Memory, RunID: f.runID, Connection: crowdin, ExternalID: "7", ObjectKey: "file",
		})
		return err
	}))
	return operation.ID
}

func (f fixture) work(id string) operations.Outcome {
	f.Helper()
	worker := operations.Worker{Pool: f.scope.Pool, Handlers: f.importer.Handlers()}
	outcome, err := worker.Work(f.Context(), id)
	require.NoError(f, err)
	return outcome
}

func (f fixture) run() (status string, message *string, options map[string]any) {
	f.Helper()
	var raw []byte
	require.NoError(f, f.scope.Pool.QueryRow(f.Context(), `select status, failure_message, options from memory_import_attempts where id=$1`, f.runID).
		Scan(&status, &message, &raw))
	require.NoError(f, json.Unmarshal(raw, &options))
	return status, message, options
}

func crowdinExport(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/tms/7/exports":
		_, _ = w.Write([]byte(`{"data":{"identifier":"e1","status":"finished"}}`))
	case "/tms/7/exports/e1":
		_, _ = w.Write([]byte(`{"data":{"identifier":"e1","status":"finished"}}`))
	case "/tms/7/exports/e1/download":
		_, _ = w.Write([]byte(`{"data":{"url":"http://` + r.Host + `/file"}}`))
	case "/file":
		_, _ = w.Write([]byte(`<tmx/>`))
	default:
		http.NotFound(w, r)
	}
}

func TestImportQueuesTheRun(t *testing.T) {
	f := newFixture(t, crowdinExport)
	outcome := f.work(f.start())
	require.Equal(t, operations.StatusSucceeded, outcome.Status, outcome.Err)
	status, _, options := f.run()
	require.Equal(t, "queued", status)
	require.Equal(t, "approved", options["reviewStatus"])
	require.Equal(t, true, options["regionalLocales"])
	require.Len(t, f.queue.bodies, 1)
	require.JSONEq(t, `{"schemaVersion":1,"attemptId":"`+f.runID+`","operation":"import"}`, f.queue.bodies[0])
}

func TestImportFailsWithTheTMSMessage(t *testing.T) {
	f := newFixture(t, func(w http.ResponseWriter, _ *http.Request) { http.Error(w, "down", http.StatusBadGateway) })
	require.Equal(t, "tms_export_failed", f.work(f.start()).Code)
	status, message, _ := f.run()
	require.Equal(t, "failed", status)
	require.Contains(t, *message, "Bad Gateway")
	require.Empty(t, f.queue.bodies)
}

func TestImportWithoutATMSClient(t *testing.T) {
	f := newFixture(t, crowdinExport)
	f.importer.TMS = nil
	require.Equal(t, "tms_unavailable", f.work(f.start()).Code)
	status, _, _ := f.run()
	require.Equal(t, "failed", status)
}

func TestImportThatWasCancelledIsNotQueued(t *testing.T) {
	f := newFixture(t, crowdinExport)
	id := f.start()
	_, err := f.scope.Pool.Exec(t.Context(), `update memory_import_attempts set status='failed', failure_code='memory_import_cancelled' where id=$1`, f.runID)
	require.NoError(t, err)
	require.Equal(t, "import_ended", f.work(id).Code)
	status, _, _ := f.run()
	require.Equal(t, "failed", status)
	require.Empty(t, f.queue.bodies)
}

func TestSweepRunsEndsRunsWithoutAnOperation(t *testing.T) {
	f := newFixture(t, crowdinExport)
	id := f.start()
	_, err := SweepRuns(t.Context(), f.scope.Pool)
	require.NoError(t, err)
	status, _, _ := f.run()
	require.Equal(t, "upload_pending", status)

	_, err = f.scope.Pool.Exec(t.Context(), `update operations set status='failed', completed_at=now(), error_code='internal_error', error_message='Ours' where id=$1`, id)
	require.NoError(t, err)
	_, err = SweepRuns(t.Context(), f.scope.Pool)
	require.NoError(t, err)
	status, message, _ := f.run()
	require.Equal(t, "failed", status)
	require.Equal(t, "Ours", *message)
}
