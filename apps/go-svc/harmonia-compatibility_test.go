package main

import (
	"bytes"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia/recordings"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

// recordedClient is a client whose queue the service promises to replay.
type recordedClient struct {
	hello *pb.Hello
	edits []*pb.Mutation
}

// protocol-1.binpb is one push with the whole queue. The clients recorded since then sent their
// edits one at a time, among their other frames.
func recordedClients(t *testing.T, replace map[string]string) map[string]recordedClient {
	t.Helper()
	withIDs := func(data []byte) []byte {
		for recorded, id := range replace {
			data = bytes.ReplaceAll(data, []byte(recorded), []byte(id))
		}
		return data
	}
	first, err := os.ReadFile("testdata/harmonia-queues/protocol-1.binpb")
	require.NoError(t, err)
	request := &pb.PushRequest{}
	require.NoError(t, harmonia.Unmarshal(harmonia.FormatBinary, withIDs(first), request))
	clients := map[string]recordedClient{
		"protocol-1": {hello: request.GetHello(), edits: request.GetPush().GetMutations()},
	}
	recorded, err := recordings.All()
	require.NoError(t, err)
	for _, recording := range recorded {
		for i, frame := range recording.Frames {
			recording.Frames[i] = withIDs(frame)
		}
		messages, err := recording.Messages()
		require.NoError(t, err)
		client := recordedClient{hello: messages[0].GetHello()}
		for _, message := range messages {
			client.edits = append(client.edits, message.GetPush().GetMutations()...)
		}
		clients[recording.Name] = client
	}
	return clients
}

// The service still lets in every client whose queue it promises to replay, and knows every field
// of its edits.
func TestHarmoniaAcceptsRecordedClients(t *testing.T) {
	for name, client := range recordedClients(t, nil) {
		t.Run(name, func(t *testing.T) {
			require.Nil(t, harmonia.CurrentVersionPolicy().CheckHello(client.hello))
			require.NotEmpty(t, client.edits)
			for _, mutation := range client.edits {
				require.NotNil(t, mutation.GetIntent(), "mutation %d", mutation.GetCounter())
				require.Empty(t, recordings.UnknownFields(mutation), "mutation %d", mutation.GetCounter())
			}
		})
	}
}

// A queue recorded by an old build is applied in full, and only once.
func TestHarmoniaReplaysRecordedQueues(t *testing.T) {
	for name := range recordedClients(t, nil) {
		t.Run(name, func(t *testing.T) {
			f := newTaskFixture(t, "admin")
			queryID := uuid.NewString()
			client := recordedClients(t, map[string]string{
				recordings.KeyID: f.keyID, recordings.CommentID: uuid.NewString(), recordings.ReplyID: uuid.NewString(),
				recordings.QueryID: queryID, recordings.QueryReplyID: uuid.NewString(),
			})[name]
			created := f.pushQueries(t, "admin", createQuery(f.scope.ProjectID, queryID, 1, "fr"))
			require.NotNil(t, created.GetResults()[0].GetApplied(), created.String())

			push := func() *pb.PushResult {
				m := harmoniaservice.Mutator{Pool: f.scope.Pool, Membership: f.scope.Membership("admin"), QueriesAllowed: queriesInPlan}
				result, err := m.Push(t.Context(), f.identity(), client.hello.GetClient(), &pb.Push{Mutations: client.edits})
				require.NoError(t, err)
				return result
			}
			first := push()
			require.Len(t, first.GetResults(), len(client.edits))
			for _, result := range first.GetResults() {
				require.NotNil(t, result.GetApplied(), result.String())
			}
			require.True(t, proto.Equal(first, push()))

			var sentComments, sentReplies int
			for _, mutation := range client.edits {
				if mutation.GetAddComment() != nil {
					sentComments++
				}
				if mutation.GetAddQueryReply() != nil {
					sentReplies++
				}
			}
			var text, status string
			var comments, resolved int
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
                select t.text, t.status::text,
                    (select count(*) from project_translation_comments c where c.translation_key_id = $1),
                    (select count(*) from project_translation_comments c where c.translation_key_id = $1 and c.resolved_at is not null)
                from project_translations t where t.translation_key_id = $1 and t.target_locale = 'fr'`,
				f.keyID).Scan(&text, &status, &comments, &resolved))
			require.Equal(t, []any{"Salut", "needs_review", sentComments}, []any{text, status, comments})
			require.Positive(t, resolved)

			if sentReplies == 0 {
				return
			}
			changes, err := harmoniaservice.QueryStore{Pool: f.scope.Pool}.Changes(t.Context(), f.queriesScope(),
				[]harmoniafeed.Change{{Kind: harmoniafeed.KindQuery, EntityID: queryID}})
			require.NoError(t, err)
			query := changes[0].GetUpsert().GetQuery()
			require.Equal(t, []string{"Which greeting?", "resolved", "", `"P1"`},
				[]string{query.GetTitle(), query.GetStatus(), query.GetTargetLocale(), query.GetValues()["priority"]})
			var replies int
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
				`select count(*) from issue_sheet_comments where issue_id = $1`, queryID).Scan(&replies))
			require.Equal(t, sentReplies, replies)
		})
	}
}
