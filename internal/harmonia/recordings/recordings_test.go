package recordings

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/harmonia"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
)

// notSent are the edits and kinds of scope that no released client sends. Once one does, record that
// client and take the name off this list.
var notSent = []string{
	"create_query",     // over REST
	"set_query_status", // the apps send update_query
	"lock_segment",     // over REST
	"unlock_segment",   // over REST
	"SCOPE_KIND_FILE_STRINGS",
	"SCOPE_KIND_FILE_ACTIVITY",
}

func TestRecordedClientsAreStillUnderstood(t *testing.T) {
	recordings, err := All()
	require.NoError(t, err)
	require.NotEmpty(t, recordings)
	for _, recording := range recordings {
		t.Run(recording.Name, func(t *testing.T) {
			messages, err := recording.Messages()
			require.NoError(t, err)
			require.NotNil(t, messages[0].GetHello())
			require.Nil(t, harmonia.CurrentVersionPolicy().CheckHello(messages[0].GetHello()))
			for i, message := range messages {
				require.NotNil(t, message.GetBody(), "frame %d", i)
				require.Empty(t, UnknownFields(message), "frame %d", i)
			}
		})
	}
}

// Something new in the protocol needs a recording once a released client uses it.
func TestRecordingsCoverTheProtocol(t *testing.T) {
	recordings, err := All()
	require.NoError(t, err)
	seen := map[string]bool{}
	for _, recording := range recordings {
		messages, err := recording.Messages()
		require.NoError(t, err)
		for _, message := range messages {
			seen[chosen(message, "body")] = true
			if scope := message.GetSubscribe().GetScope(); scope != nil {
				seen[scope.GetKind().String()] = true
			}
			for _, mutation := range message.GetPush().GetMutations() {
				seen[chosen(mutation, "intent")] = true
			}
		}
	}

	names := append(options(&harmoniav1.ClientMessage{}, "body"), options(&harmoniav1.Mutation{}, "intent")...)
	for _, kind := range harmoniav1.ScopeKind_name {
		names = append(names, kind)
	}
	var missing []string
	for _, name := range names {
		if !seen[name] {
			missing = append(missing, name)
		}
	}
	require.ElementsMatch(t, notSent, missing)
}

func TestUnknownFieldsLooksInside(t *testing.T) {
	save := &harmoniav1.SaveTranslation{Qa: &harmoniav1.SaveQaReport{Failed: []*harmoniav1.SaveQaFailure{{Id: "length"}}}}
	message := &harmoniav1.Push{Mutations: []*harmoniav1.Mutation{{Intent: &harmoniav1.Mutation_SaveTranslation{SaveTranslation: save}}}}
	require.Empty(t, UnknownFields(message))

	retired := protowire.AppendVarint(protowire.AppendTag(nil, 1000, protowire.VarintType), 1)
	save.GetQa().GetFailed()[0].ProtoReflect().SetUnknown(retired)
	require.Equal(t, []string{"harmonia.v1.SaveQaFailure"}, UnknownFields(message))
}

func oneof(message proto.Message, name protoreflect.Name) protoreflect.OneofDescriptor {
	return message.ProtoReflect().Descriptor().Oneofs().ByName(name)
}

func chosen(message proto.Message, name protoreflect.Name) string {
	field := message.ProtoReflect().WhichOneof(oneof(message, name))
	if field == nil {
		return ""
	}
	return string(field.Name())
}

func options(message proto.Message, name protoreflect.Name) []string {
	fields := oneof(message, name).Fields()
	names := make([]string, 0, fields.Len())
	for i := range fields.Len() {
		names = append(names, string(fields.Get(i).Name()))
	}
	return names
}
