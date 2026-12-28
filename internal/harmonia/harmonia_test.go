package harmonia

import (
	"errors"
	"testing"

	"github.com/Masterminds/semver/v3"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"google.golang.org/protobuf/proto"
)

func TestMarshalRoundTrip(t *testing.T) {
	message := &harmoniav1.ServerMessage{
		RequestId: 7,
		Body: &harmoniav1.ServerMessage_Delta{Delta: &harmoniav1.Delta{
			SubscriptionId: "sub-1",
			Cursor:         "c1.prod-1.10:12:11",
			Changes: []*harmoniav1.Change{{
				MutationId: "mutation-1",
				Change: &harmoniav1.Change_Upsert{Upsert: &harmoniav1.Record{
					Entity: &harmoniav1.Record_Translation{Translation: &harmoniav1.Translation{
						Id:      "translation-1",
						KeyId:   "key-1",
						Locale:  "fr-FR",
						Text:    "Bonjour",
						Status:  harmoniav1.TranslationStatus_TRANSLATION_STATUS_APPROVED,
						Version: 3,
					}},
				}},
			}},
		}},
	}

	for _, format := range []Format{FormatBinary, FormatJSON} {
		t.Run(format.String(), func(t *testing.T) {
			data, err := Marshal(format, message)
			if err != nil {
				t.Fatalf("Marshal: %v", err)
			}
			var decoded harmoniav1.ServerMessage
			if err := Unmarshal(format, data, &decoded); err != nil {
				t.Fatalf("Unmarshal: %v", err)
			}
			if !proto.Equal(message, &decoded) {
				t.Fatalf("round trip changed the message:\n got %v\nwant %v", &decoded, message)
			}
		})
	}
}

func TestUnmarshalJSONIgnoresUnknownFields(t *testing.T) {
	var decoded harmoniav1.ClientMessage
	data := []byte(`{"requestId":"1","ping":{"nonce":"2"},"addedInAFutureVersion":true}`)
	if err := Unmarshal(FormatJSON, data, &decoded); err != nil {
		t.Fatalf("Unmarshal: %v", err)
	}
	if decoded.GetPing().GetNonce() != 2 {
		t.Fatalf("nonce = %d, want 2", decoded.GetPing().GetNonce())
	}
}

func TestUnknownFormat(t *testing.T) {
	if _, err := Marshal(Format(9), &harmoniav1.Ping{}); err == nil {
		t.Fatal("Marshal accepted an unknown format")
	}
	if err := Unmarshal(Format(9), nil, &harmoniav1.Ping{}); err == nil {
		t.Fatal("Unmarshal accepted an unknown format")
	}
}

func TestCursorRoundTrip(t *testing.T) {
	for _, snapshot := range []string{"10:12:", "10:12:10,11", "4294967296:4294967300:4294967297"} {
		cursor := Cursor{Epoch: "prod-2026_12", Snapshot: snapshot}
		encoded, err := cursor.Encode()
		if err != nil {
			t.Fatalf("Encode(%q): %v", snapshot, err)
		}
		decoded, err := DecodeCursor(encoded)
		if err != nil {
			t.Fatalf("DecodeCursor(%q): %v", encoded, err)
		}
		if decoded != cursor {
			t.Fatalf("DecodeCursor(%q) = %+v, want %+v", encoded, decoded, cursor)
		}
	}
}

func TestCursorRejectsBadInput(t *testing.T) {
	for _, cursor := range []Cursor{
		{Epoch: "", Snapshot: "10:12:"},
		{Epoch: "a.b", Snapshot: "10:12:"},
		{Epoch: "prod", Snapshot: "10:12"},
		{Epoch: "prod", Snapshot: "10:x:"},
		{Epoch: "prod", Snapshot: "10:12:11,"},
	} {
		if _, err := cursor.Encode(); err == nil {
			t.Errorf("Encode(%+v) succeeded", cursor)
		}
	}
	for _, value := range []string{"", "42", "c1.prod", "c2.prod.10:12:", "c1.prod.10:12:.x", "c1..10:12:"} {
		if _, err := DecodeCursor(value); !errors.Is(err, ErrInvalidCursor) {
			t.Errorf("DecodeCursor(%q) error = %v, want ErrInvalidCursor", value, err)
		}
	}
}

func TestCheckHello(t *testing.T) {
	policy := VersionPolicy{
		MinimumProtocol: harmoniav1.ProtocolVersion_PROTOCOL_VERSION_1,
		MinimumClientVersions: map[harmoniav1.ClientKind]string{
			harmoniav1.ClientKind_CLIENT_KIND_IRIS: "1.40.0",
		},
	}
	hello := func(kind harmoniav1.ClientKind, version string, protocol harmoniav1.ProtocolVersion) *harmoniav1.Hello {
		return &harmoniav1.Hello{
			ProtocolVersion: protocol,
			Client:          &harmoniav1.ClientInfo{Kind: kind, Version: version, ClientId: "install-1"},
		}
	}
	iris := harmoniav1.ClientKind_CLIENT_KIND_IRIS
	web := harmoniav1.ClientKind_CLIENT_KIND_WEB

	tests := []struct {
		name  string
		hello *harmoniav1.Hello
		want  harmoniav1.ErrorCode
	}{
		{"current iris", hello(iris, "1.40.0", ProtocolVersion), harmoniav1.ErrorCode_ERROR_CODE_UNSPECIFIED},
		{"newer iris", hello(iris, "2.0.0-beta.1", ProtocolVersion), harmoniav1.ErrorCode_ERROR_CODE_UNSPECIFIED},
		{"old iris", hello(iris, "1.39.9", ProtocolVersion), harmoniav1.ErrorCode_ERROR_CODE_UPDATE_REQUIRED},
		{"web has no minimum", hello(web, "0.0.1", ProtocolVersion), harmoniav1.ErrorCode_ERROR_CODE_UNSPECIFIED},
		{"no protocol", hello(web, "1.0.0", harmoniav1.ProtocolVersion_PROTOCOL_VERSION_UNSPECIFIED), harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT},
		{"no kind", hello(harmoniav1.ClientKind_CLIENT_KIND_UNSPECIFIED, "1.0.0", ProtocolVersion), harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT},
		{"bad version", hello(iris, "latest", ProtocolVersion), harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := policy.CheckHello(test.hello).GetCode(); got != test.want {
				t.Fatalf("CheckHello code = %s, want %s", got, test.want)
			}
		})
	}

	rejected := policy.CheckHello(hello(iris, "1.0.0", ProtocolVersion))
	if got := rejected.GetUpdateRequired().GetMinimumClientVersion(); got != "1.40.0" {
		t.Fatalf("minimum client version = %q, want 1.40.0", got)
	}
}

// CheckHello skips a minimum it cannot read, which would let every client in.
func TestMinimumClientVersionsAreVersions(t *testing.T) {
	for kind, minimum := range CurrentVersionPolicy().MinimumClientVersions {
		if _, err := semver.StrictNewVersion(minimum); err != nil {
			t.Errorf("minimum for %s is %q: %v", kind, minimum, err)
		}
	}
}

func TestCheckHelloProtocolBelowMinimum(t *testing.T) {
	policy := VersionPolicy{MinimumProtocol: harmoniav1.ProtocolVersion(2)}
	hello := &harmoniav1.Hello{
		ProtocolVersion: harmoniav1.ProtocolVersion_PROTOCOL_VERSION_1,
		Client:          &harmoniav1.ClientInfo{Kind: harmoniav1.ClientKind_CLIENT_KIND_WEB, Version: "1.0.0"},
	}
	rejected := policy.CheckHello(hello)
	if rejected.GetCode() != harmoniav1.ErrorCode_ERROR_CODE_UPDATE_REQUIRED {
		t.Fatalf("code = %s, want UPDATE_REQUIRED", rejected.GetCode())
	}
	if rejected.GetUpdateRequired().GetMinimumProtocolVersion() != 2 {
		t.Fatalf("minimum protocol = %d, want 2", rejected.GetUpdateRequired().GetMinimumProtocolVersion())
	}
}
