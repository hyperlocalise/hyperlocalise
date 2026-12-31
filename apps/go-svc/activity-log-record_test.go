package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

func countActivityEvents(t *testing.T, scope *testenv.Scope) int {
	t.Helper()
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select count(*) from organization_activity_events where organization_id=$1`, scope.OrganizationID).Scan(&count))
	return count
}

func teamCreatedEvent(scope *testenv.Scope) activityLogEventInput {
	return activityLogEventInput{
		ActorUserID:    scope.UserID,
		EventType:      "team_created",
		OrganizationID: scope.OrganizationID,
		Payload:        map[string]any{"name": "Docs"},
		TargetID:       "team-1",
		TargetKind:     "team",
	}
}

// insertThenFail saves the event and then reports an error, like a connection lost before the reply.
type insertThenFail struct{ activitylog.Executor }

func (e insertThenFail) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	if _, err := e.Executor.Exec(ctx, sql, args...); err != nil {
		return pgconn.CommandTag{}, err
	}
	return pgconn.CommandTag{}, errors.New("connection lost")
}

// stuckExecutor waits for its deadline, like a database that does not answer.
type stuckExecutor struct{}

func (stuckExecutor) Exec(ctx context.Context, _ string, _ ...any) (pgconn.CommandTag, error) {
	<-ctx.Done()
	return pgconn.CommandTag{}, ctx.Err()
}

func TestPublishActivitySavesAfterClientDisconnects(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	ctx, cancel := context.WithCancel(t.Context())
	cancel()

	publishActivityEvent(ctx, &databaseActivityLog{db: scope.Pool}, "team", teamCreatedEvent(scope))

	require.Equal(t, 1, countActivityEvents(t, scope))
}

func TestPublishActivityDoesNotNeedTheQueue(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	client := &fakeActivityLogSQSClient{sendErr: errors.New("queue is down")}
	log := &databaseActivityLog{db: scope.Pool, queue: newSQSActivityLogPublisher(client, "queue")}

	require.NoError(t, log.Publish(t.Context(), teamCreatedEvent(scope)))
	require.Equal(t, 1, countActivityEvents(t, scope))
	require.Nil(t, client.sendInput)
}

func TestPublishActivityFallsBackToTheQueue(t *testing.T) {
	t.Run("the database does not answer", func(t *testing.T) {
		client := &fakeActivityLogSQSClient{}
		log := &databaseActivityLog{db: stuckExecutor{}, queue: newSQSActivityLogPublisher(client, "queue")}
		scope := &testenv.Scope{OrganizationID: "22222222-2222-4222-8222-222222222222", UserID: "33333333-3333-4333-8333-333333333333"}

		ctx, cancel := context.WithTimeout(t.Context(), activityLogPublishTimeout)
		defer cancel()
		require.NoError(t, log.Publish(ctx, teamCreatedEvent(scope)))
		require.NotNil(t, client.sendInput)
	})

	t.Run("an insert that did go through is saved once", func(t *testing.T) {
		testenv.Require(t)
		scope := testenv.Seed(t, testenv.Options{Role: "admin"})
		client := &fakeActivityLogSQSClient{}
		log := &databaseActivityLog{db: insertThenFail{scope.Pool}, queue: newSQSActivityLogPublisher(client, "queue")}

		require.NoError(t, log.Publish(t.Context(), teamCreatedEvent(scope)))
		message, err := activitylog.DecodeMessage([]byte(aws.ToString(client.sendInput.MessageBody)))
		require.NoError(t, err)
		require.NoError(t, activitylog.NewStore(scope.Pool).Insert(t.Context(), message.Event), "as the activity log worker does")
		require.Equal(t, 1, countActivityEvents(t, scope))
	})
}

type refusingActivityLog struct{ failingActivityLogPublisher }

func (refusingActivityLog) Record(context.Context, activitylog.Executor, activityLogEventInput) error {
	return errors.New("event not saved")
}

func TestChangeIsRolledBackWithoutItsActivityEvent(t *testing.T) {
	t.Run("token create and revoke", func(t *testing.T) {
		env := newAPIKeyTestEnv(t, "admin")
		key := env.mustCreate(t, env.owner, `{"name":"kept"}`).APIKey
		env.api.activityLog = refusingActivityLog{}

		require.Equal(t, http.StatusInternalServerError, env.request(env.owner, http.MethodPost, "", `{"name":"refused"}`).Code)
		require.Len(t, env.list(t, env.owner).APIKeys, 1)
		require.Equal(t, http.StatusInternalServerError, env.request(env.owner, http.MethodDelete, "/"+key.ID, "").Code)
		require.Nil(t, env.revokedAt(t, key.ID))
	})

	t.Run("workspace update and archive", func(t *testing.T) {
		f := newWorkspaceSettingsFixture(t, "admin")
		f.api.activityLog = refusingActivityLog{}
		before := f.stored(t)

		require.Equal(t, http.StatusInternalServerError, f.patch(`{"name":"Refused Co"}`).Code)
		require.Empty(t, f.workos.recorded(), "WorkOS keeps the old name too")
		require.Equal(t, http.StatusInternalServerError, f.do(workspaceSettingsRequest{method: http.MethodDelete}).Code)
		require.Equal(t, before, f.stored(t))
	})

	t.Run("team member removal and team delete", func(t *testing.T) {
		testenv.Require(t)
		scope := testenv.Seed(t, testenv.Options{Role: "admin"})
		actor := teamActor{userID: scope.UserID, organizationID: scope.OrganizationID, role: "admin"}
		var teamID string
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`insert into teams (organization_id, name, slug) values ($1,'Kept','kept') returning id`, scope.OrganizationID).Scan(&teamID))
		_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1,$2,'manager')`, teamID, scope.UserID)
		require.NoError(t, err)
		api := &teamAPI{pool: scope.Pool, activityLog: refusingActivityLog{}}

		_, err = api.removeTeamMember(t.Context(), actor, teamID, scope.WorkOSUserID)
		require.ErrorContains(t, err, "event not saved")
		_, err = api.deleteTeam(t.Context(), actor, teamID)
		require.ErrorContains(t, err, "event not saved")
		var members int
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select count(*) from team_memberships where team_id=$1`, teamID).Scan(&members))
		require.Equal(t, 1, members)
	})
}

func TestHealthWithoutActivityLogQueue(t *testing.T) {
	rec := httptest.NewRecorder()
	newHandler().health(rec, httptest.NewRequest(http.MethodGet, "/health", nil))
	require.Equal(t, "disabled", dependencyStatus(t, rec.Body.Bytes(), "activity_log")["status"])
}
