// Package harmonia holds the protocol rules of the Harmonia sync engine that sit around the
// generated messages in proto/harmonia/v1: frame encoding, cursors and client version checks.
// The TypeScript client mirrors them in apps/hyperlocalise-web/src/lib/harmonia.
package harmonia

import (
	"fmt"

	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
)

// Format is how frames are encoded on a connection.
type Format int

const (
	// FormatBinary is protobuf wire format, sent as WebSocket binary frames. Production uses it.
	FormatBinary Format = iota
	// FormatJSON is the protobuf JSON mapping, sent as WebSocket text frames. Development only:
	// it is larger and slower, but readable in browser dev tools.
	FormatJSON
)

func (f Format) String() string {
	switch f {
	case FormatBinary:
		return "binary"
	case FormatJSON:
		return "json"
	default:
		return fmt.Sprintf("Format(%d)", int(f))
	}
}

var (
	jsonMarshal = protojson.MarshalOptions{}
	// Unknown fields come from a newer peer; ignoring them is what binary decoding does too.
	jsonUnmarshal = protojson.UnmarshalOptions{DiscardUnknown: true}
)

// Marshal encodes one frame.
func Marshal(format Format, message proto.Message) ([]byte, error) {
	switch format {
	case FormatBinary:
		return proto.Marshal(message)
	case FormatJSON:
		return jsonMarshal.Marshal(message)
	default:
		return nil, fmt.Errorf("harmonia: unknown frame format %s", format)
	}
}

// Unmarshal decodes one frame into message.
func Unmarshal(format Format, data []byte, message proto.Message) error {
	switch format {
	case FormatBinary:
		return proto.Unmarshal(data, message)
	case FormatJSON:
		return jsonUnmarshal.Unmarshal(data, message)
	default:
		return fmt.Errorf("harmonia: unknown frame format %s", format)
	}
}
