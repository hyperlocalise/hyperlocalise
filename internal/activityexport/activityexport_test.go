package activityexport

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"io"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

type noQueue struct{}

func (noQueue) Publish(context.Context, string, string) error { return nil }

var year = Range{
	From: time.Date(2026, 1, 1, 0, 0, 0, 0, time.FixedZone("", 7*3600)),
	To:   time.Date(2027, 1, 1, 0, 0, 0, 0, time.FixedZone("", 7*3600)),
}

func seedEvent(t *testing.T, scope *testenv.Scope, at time.Time, actorKind, event, targetKind, targetID, payload string) {
	t.Helper()
	var user *string
	if actorKind == "user" {
		user = &scope.UserID
	}
	_, err := scope.Pool.Exec(t.Context(), `
		insert into organization_activity_events (organization_id, actor_kind, actor_user_id, event_type, target_kind, target_id, payload, created_at)
		values ($1, $2, $3, $4, $5, $6, $7, $8)`, scope.OrganizationID, actorKind, user, event, targetKind, targetID, payload, at)
	require.NoError(t, err)
}

func readCSV(t *testing.T, file io.Reader) [][]string {
	t.Helper()
	rows, err := csv.NewReader(file).ReadAll()
	require.NoError(t, err)
	return rows
}

func TestWriteNamesPeopleAndThings(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	other := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	_, err := scope.Pool.Exec(t.Context(), `update users set first_name = 'Ada', last_name = 'Lovelace' where id = $1`, scope.UserID)
	require.NoError(t, err)
	glossaryID := scope.MustGlossary(t, "", "=Terms", "")

	seedEvent(t, scope, year.From, "user", "project_created", "project", scope.ProjectID, `{}`)
	seedEvent(t, scope, year.From.Add(time.Hour), "system", "glossary_created", "glossary", glossaryID, `{}`)
	seedEvent(t, scope, year.From.Add(2*time.Hour), "agent", "file_uploaded", "file", "gone", `{"fileName":"home.json"}`)
	seedEvent(t, scope, year.From.Add(3*time.Hour), "user", "member_left", "membership", "gone", `{"memberUserId":"`+scope.UserID+`"}`)
	seedEvent(t, scope, year.From.Add(4*time.Hour), "user", "member_left", "membership", "gone", `{"memberUserId":"broken"}`)
	seedEvent(t, scope, year.From.Add(-time.Second), "user", "before_the_range", "project", scope.ProjectID, `{}`)
	seedEvent(t, scope, year.To, "user", "after_the_range", "project", scope.ProjectID, `{}`)
	seedEvent(t, other, year.From, "user", "another_workspace", "project", other.ProjectID, `{}`)

	var file bytes.Buffer
	count, err := Write(t.Context(), scope.Pool, scope.OrganizationID, year, &file)
	require.NoError(t, err)
	require.Equal(t, 5, count)
	rows := readCSV(t, &file)
	require.Equal(t, header, rows[0])
	require.Len(t, rows, 6)
	require.Equal(t, []string{"user", "Ada Lovelace"}, rows[1][1:3])
	require.Empty(t, rows[1][10])
	require.Equal(t, "Ada Lovelace", rows[2][10], "a member who left is named from the event")
	require.Equal(t, []string{"agent", "Agent", ""}, rows[3][1:4])
	require.Equal(t, "home.json", rows[3][10])
	require.Equal(t, []string{"system", "System", "", "", "", "", "glossary_created", "glossary", glossaryID, "'=Terms", "{}"}, rows[4][1:])
	require.Equal(t, "2025-12-31T17:00:00.000Z", rows[5][0])
	require.NotEmpty(t, rows[5][3])
	require.NotEmpty(t, rows[5][10])
}

func TestExportOfAYear(t *testing.T) {
	testenv.Require(t)
	ctx := t.Context()
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	// A year that is over, so that it doesn't hold the export itself.
	past := Range{From: year.From.AddDate(-1, 0, 0), To: year.From}
	for month := range 12 {
		seedEvent(t, scope, past.From.AddDate(0, month, 0), "user", "project_created", "project", scope.ProjectID, `{}`)
	}
	store := memory.New()
	objects, err := objectstore.NewRegistry("files", map[string]objectstore.Store{"files": store})
	require.NoError(t, err)
	connect := func(ctx context.Context) (*pgxpool.Pool, error) {
		return pgxpool.NewWithConfig(ctx, scope.Pool.Config())
	}
	worker := &operations.Worker{Pool: scope.Pool, Handlers: map[string]operations.Handler{Type: Handler(scope.Pool, connect, objects)}}
	request := Request{OrganizationID: scope.OrganizationID, UserID: scope.UserID, Range: past}

	started, err := Start(ctx, scope.Pool, noQueue{}, request)
	require.NoError(t, err)
	_, err = Start(ctx, scope.Pool, noQueue{}, request)
	require.ErrorIs(t, err, ErrRunning)
	var recorded int
	require.NoError(t, scope.Pool.QueryRow(ctx, `select count(*) from organization_activity_events
		where organization_id = $1 and event_type = $2 and payload->>'exportId' = $3`, scope.OrganizationID, exportedType, started.ID).Scan(&recorded))
	require.Equal(t, 1, recorded)

	outcome, err := worker.Work(ctx, started.ID)
	require.NoError(t, err)
	require.Equal(t, operations.StatusSucceeded, outcome.Status, "%v", outcome.Err)
	exports, err := List(ctx, scope.Pool, scope.OrganizationID)
	require.NoError(t, err)
	require.Len(t, exports, 1)
	require.Equal(t, 12, exports[0].File.Rows)
	require.Equal(t, "activity-log-2025-01-01-to-2025-12-31.csv", exports[0].File.Filename)
	file, info, err := store.Get(ctx, exports[0].File.Key)
	require.NoError(t, err)
	require.Len(t, readCSV(t, file), 13)
	require.NoError(t, file.Close())
	require.Equal(t, exports[0].File.Bytes, info.Size)

	other := testenv.Seed(t, testenv.Options{Role: "admin"})
	_, err = Get(ctx, scope.Pool, other.OrganizationID, started.ID)
	require.ErrorIs(t, err, operations.ErrNotFound)

	_, err = RemoveExpired(ctx, scope.Pool, objects)
	require.NoError(t, err)
	_, err = store.Stat(ctx, exports[0].File.Key)
	require.NoError(t, err, "the file stays for a week")
	_, err = scope.Pool.Exec(ctx, `update operations set completed_at = now() - interval '8 days' where id = $1`, started.ID)
	require.NoError(t, err)
	removed, err := RemoveExpired(ctx, scope.Pool, objects)
	require.NoError(t, err)
	require.Equal(t, 1, removed)
	_, err = store.Stat(ctx, exports[0].File.Key)
	require.ErrorIs(t, err, objectstore.ErrNotFound)
	_, err = Get(ctx, scope.Pool, scope.OrganizationID, started.ID)
	require.ErrorIs(t, err, operations.ErrNotFound)
	removed, err = RemoveExpired(ctx, scope.Pool, objects)
	require.NoError(t, err)
	require.Zero(t, removed)

	_, err = Start(ctx, scope.Pool, noQueue{}, request)
	require.NoError(t, err, "another can start once the first has ended")
}

// unsaved stores the file, and then the database can't save that the export is done.
type unsaved struct {
	objectstore.Store
	then func()
}

func (s unsaved) Put(ctx context.Context, input objectstore.PutInput) (objectstore.Info, error) {
	info, err := s.Store.Put(ctx, input)
	s.then()
	return info, err
}

func TestTheFileOfAFailedExportIsDeleted(t *testing.T) {
	testenv.Require(t)
	ctx := t.Context()
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	started, err := Start(ctx, scope.Pool, noQueue{}, Request{OrganizationID: scope.OrganizationID, UserID: scope.UserID, Range: year})
	require.NoError(t, err)
	exec := func(sql string) {
		t.Helper()
		_, err := scope.Pool.Exec(ctx, sql, started.ID)
		require.NoError(t, err)
	}
	store := memory.New()
	objects, err := objectstore.NewRegistry("files", map[string]objectstore.Store{"files": unsaved{Store: store, then: func() {
		exec(`update operations set status = 'failed', completed_at = now(), error_code = 'internal_error' where id = $1`)
	}}})
	require.NoError(t, err)
	connect := func(ctx context.Context) (*pgxpool.Pool, error) {
		return pgxpool.NewWithConfig(ctx, scope.Pool.Config())
	}
	worker := &operations.Worker{Pool: scope.Pool, Handlers: map[string]operations.Handler{Type: Handler(scope.Pool, connect, objects)}}
	outcome, err := worker.Work(ctx, started.ID)
	require.NoError(t, err)
	require.Equal(t, operations.StatusFailed, outcome.Status)

	export, err := Get(ctx, scope.Pool, scope.OrganizationID, started.ID)
	require.NoError(t, err)
	require.Nil(t, export.File, "a failed export has nothing to download")
	key := keyPrefix + scope.OrganizationID + "/" + started.ID + "/" + year.filename()
	_, err = store.Stat(ctx, key)
	require.NoError(t, err)

	exec(`update operations set completed_at = now() - interval '8 days' where id = $1`)
	removed, err := RemoveExpired(ctx, scope.Pool, objects)
	require.NoError(t, err)
	require.Equal(t, 1, removed)
	_, err = store.Stat(ctx, key)
	require.ErrorIs(t, err, objectstore.ErrNotFound)
}

// An event through an API key can also have the key's owner. The file then names both.
func TestWriteNamesTheAPIKey(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	keyID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
		insert into organization_api_keys (id, organization_id, name, key_hash, key_prefix)
		values ($1, $2, 'GitHub Actions', $3, 'hl_abc')`, keyID, scope.OrganizationID, keyID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
		insert into organization_activity_events (organization_id, actor_kind, actor_user_id, actor_credential_id, event_type, target_kind, target_id, payload, created_at)
		values ($1, 'api_key', $2, $3, 'project_deleted', 'project', 'gone', '{}', $4)`, scope.OrganizationID, scope.UserID, keyID, year.From)
	require.NoError(t, err)

	var file bytes.Buffer
	_, err = Write(t.Context(), scope.Pool, scope.OrganizationID, year, &file)
	require.NoError(t, err)
	row := readCSV(t, &file)[1]
	require.Equal(t, "api_key", row[1])
	require.NotEmpty(t, row[3])
	require.Equal(t, []string{keyID, "GitHub Actions", "hl_abc", "project_deleted"}, row[4:8])
}

func TestAFileThatIsTooBigIsRefused(t *testing.T) {
	_, err := (&limitedWriter{to: io.Discard, left: 3}).Write([]byte("four"))
	var failure *operations.Failure
	require.True(t, errors.As(err, &failure))
	require.Equal(t, "activity_log_export_too_large", failure.Code)
}
