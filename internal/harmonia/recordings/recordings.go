// Package recordings holds what released Harmonia clients send, for the tests that keep the service
// working for installed copies. apps/hyperlocalise-web/scripts/record-harmonia-client.ts makes the
// files by running a released client.
//
// Never edit, replace or delete a file: its bytes stand for builds that people still run.
package recordings

import (
	"embed"
	"fmt"
	"strings"

	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
)

//go:embed *.binpb
var files embed.FS

// Token is the session token in every recording.
const Token = "recorded"

// Ids in the recordings. A test that needs real rows replaces them with ids of the same length, so
// that the bytes around them stay as they were recorded.
const (
	KeyID        = "00000000-0000-4000-8000-000000000001"
	CommentID    = "00000000-0000-4000-8000-000000000002"
	ReplyID      = "00000000-0000-4000-8000-000000000003"
	QueryID      = "00000000-0000-4000-8000-000000000004"
	QueryReplyID = "00000000-0000-4000-8000-000000000005"
)

// Recording is one connection of a released client.
type Recording struct {
	// Name is the app and its version, or the day it was live.
	Name string
	// Frames are the client's messages, as it sent them.
	Frames [][]byte
}

// All returns every recording.
func All() ([]Recording, error) {
	entries, err := files.ReadDir(".")
	if err != nil {
		return nil, err
	}
	recordings := make([]Recording, 0, len(entries))
	for _, entry := range entries {
		data, err := files.ReadFile(entry.Name())
		if err != nil {
			return nil, err
		}
		recording := Recording{Name: strings.TrimSuffix(entry.Name(), ".binpb")}
		for len(data) > 0 {
			frame, size := protowire.ConsumeBytes(data)
			if size < 0 {
				return nil, fmt.Errorf("%s: frame %d: %w", entry.Name(), len(recording.Frames), protowire.ParseError(size))
			}
			recording.Frames = append(recording.Frames, frame)
			data = data[size:]
		}
		recordings = append(recordings, recording)
	}
	return recordings, nil
}

// Messages decodes the frames.
func (r Recording) Messages() ([]*harmoniav1.ClientMessage, error) {
	messages := make([]*harmoniav1.ClientMessage, 0, len(r.Frames))
	for i, frame := range r.Frames {
		message := &harmoniav1.ClientMessage{}
		if err := proto.Unmarshal(frame, message); err != nil {
			return nil, fmt.Errorf("%s: frame %d: %w", r.Name, i, err)
		}
		messages = append(messages, message)
	}
	return messages, nil
}

// UnknownFields names the messages, at any depth, that hold a field the schema no longer has. An old
// client still sends such a field, and the server would ignore what it says.
func UnknownFields(message proto.Message) []string {
	return unknownFields(message.ProtoReflect())
}

func unknownFields(message protoreflect.Message) []string {
	var found []string
	if len(message.GetUnknown()) > 0 {
		found = append(found, string(message.Descriptor().FullName()))
	}
	message.Range(func(field protoreflect.FieldDescriptor, value protoreflect.Value) bool {
		switch {
		case field.IsMap():
			if field.MapValue().Message() != nil {
				value.Map().Range(func(_ protoreflect.MapKey, item protoreflect.Value) bool {
					found = append(found, unknownFields(item.Message())...)
					return true
				})
			}
		case field.Message() == nil:
		case field.IsList():
			for i := range value.List().Len() {
				found = append(found, unknownFields(value.List().Get(i).Message())...)
			}
		default:
			found = append(found, unknownFields(value.Message())...)
		}
		return true
	})
	return found
}
