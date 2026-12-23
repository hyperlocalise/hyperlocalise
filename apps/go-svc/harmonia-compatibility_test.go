package main

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

// Ids in a recorded queue. They are as long as the ids that replace them, so that the bytes around
// them stay as they were recorded.
const (
	recordedKeyID     = "00000000-0000-4000-8000-000000000001"
	recordedCommentID = "00000000-0000-4000-8000-000000000002"
	recordedReplyID   = "00000000-0000-4000-8000-000000000003"
)

func recordedQueues(t *testing.T) map[string][]byte {
	t.Helper()
	paths, err := filepath.Glob("testdata/harmonia-queues/*.binpb")
	require.NoError(t, err)
	require.NotEmpty(t, paths)
	queues := map[string][]byte{}
	for _, path := range paths {
		if queues[filepath.Base(path)], err = os.ReadFile(path); err != nil {
			t.Fatal(err)
		}
	}
	return queues
}

// The service still lets in every client whose queue it promises to replay.
func TestHarmoniaAcceptsRecordedClients(t *testing.T) {
	for name, data := range recordedQueues(t) {
		t.Run(name, func(t *testing.T) {
			request := &pb.PushRequest{}
			require.NoError(t, harmonia.Unmarshal(harmonia.FormatBinary, data, request))
			require.Nil(t, harmonia.VersionPolicy{}.CheckHello(request.GetHello()))
			require.NotEmpty(t, request.GetPush().GetMutations())
			for _, mutation := range request.GetPush().GetMutations() {
				require.NotNil(t, mutation.GetIntent(), "mutation %d", mutation.GetCounter())
				require.Empty(t, mutation.ProtoReflect().GetUnknown(), "mutation %d", mutation.GetCounter())
			}
		})
	}
}

// A queue recorded by an old build is applied in full, and only once.
func TestHarmoniaReplaysRecordedQueues(t *testing.T) {
	for name, data := range recordedQueues(t) {
		t.Run(name, func(t *testing.T) {
			f := newTaskFixture(t, "admin")
			for recorded, id := range map[string]string{
				recordedKeyID: f.keyID, recordedCommentID: uuid.NewString(), recordedReplyID: uuid.NewString(),
			} {
				data = bytes.ReplaceAll(data, []byte(recorded), []byte(id))
			}
			request := &pb.PushRequest{}
			require.NoError(t, harmonia.Unmarshal(harmonia.FormatBinary, data, request))
			mutations := request.GetPush().GetMutations()
			first := f.pushMutations(t, "admin", mutations...)
			require.Len(t, first.GetResults(), len(mutations))
			for _, result := range first.GetResults() {
				require.NotNil(t, result.GetApplied(), result.String())
			}
			require.True(t, proto.Equal(first, f.pushMutations(t, "admin", mutations...)))

			var text, status string
			var comments, resolved int
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
                select t.text, t.status::text,
                    (select count(*) from project_translation_comments c where c.translation_key_id = $1),
                    (select count(*) from project_translation_comments c where c.translation_key_id = $1 and c.resolved_at is not null)
                from project_translations t where t.translation_key_id = $1 and t.target_locale = 'fr'`,
				f.keyID).Scan(&text, &status, &comments, &resolved))
			require.Equal(t, []any{"Salut", "needs_review", 2}, []any{text, status, comments})
			require.Positive(t, resolved)
		})
	}
}
