package harmonia

import (
	"fmt"

	"github.com/Masterminds/semver/v3"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
)

// ProtocolVersion is the protocol this server and client build speak.
const ProtocolVersion = harmoniav1.ProtocolVersion_PROTOCOL_VERSION_1

// minimumClientVersions are the oldest versions the service accepts, such as "1.40.0". A kind that
// is not listed has no minimum.
//
// Keep this empty: every released version must be able to connect, and a test fails when a minimum
// refuses a recorded one. It is here only for a build that would corrupt data.
//
// A prerelease counts as older than its release: 1.0.0 refuses 1.0.0-rc.2. The web app always sends
// WEB_CLIENT_VERSION (harmonia-provider.tsx), so change that first: a web minimum above it refuses
// everyone.
var minimumClientVersions = map[harmoniav1.ClientKind]string{}

// CurrentVersionPolicy is the policy the service runs with.
func CurrentVersionPolicy() VersionPolicy {
	return VersionPolicy{
		MinimumProtocol:       harmoniav1.ProtocolVersion_PROTOCOL_VERSION_1,
		MinimumClientVersions: minimumClientVersions,
	}
}

// VersionPolicy is the oldest client the server accepts.
type VersionPolicy struct {
	// MinimumProtocol is the lowest protocol version accepted.
	MinimumProtocol harmoniav1.ProtocolVersion
	// MinimumClientVersions maps a client kind to the lowest semantic version accepted. A kind
	// that is not listed has no minimum.
	MinimumClientVersions map[harmoniav1.ClientKind]string
}

// CheckHello returns the error to send for a Hello the server will not accept, or nil. An
// ERROR_CODE_UPDATE_REQUIRED error tells the client to keep its unsent mutations.
func (p VersionPolicy) CheckHello(hello *harmoniav1.Hello) *harmoniav1.Error {
	client := hello.GetClient()
	if client.GetKind() == harmoniav1.ClientKind_CLIENT_KIND_UNSPECIFIED {
		return invalidHello("client kind is required")
	}
	if hello.GetProtocolVersion() == harmoniav1.ProtocolVersion_PROTOCOL_VERSION_UNSPECIFIED {
		return invalidHello("protocol version is required")
	}
	if hello.GetProtocolVersion() < p.MinimumProtocol {
		return p.updateRequired(client.GetKind(), fmt.Sprintf(
			"protocol %d is below the minimum %d", hello.GetProtocolVersion(), p.MinimumProtocol))
	}

	minimum, ok := p.MinimumClientVersions[client.GetKind()]
	if !ok || minimum == "" {
		return nil
	}
	minimumVersion, err := semver.StrictNewVersion(minimum)
	if err != nil {
		// A bad policy is a server bug; do not lock every client out because of it.
		return nil
	}
	clientVersion, err := semver.NewVersion(client.GetVersion())
	if err != nil {
		return invalidHello(fmt.Sprintf("client version %q is not a semantic version", client.GetVersion()))
	}
	if clientVersion.LessThan(minimumVersion) {
		return p.updateRequired(client.GetKind(), fmt.Sprintf(
			"client %s is below the minimum %s", clientVersion, minimumVersion))
	}
	return nil
}

func (p VersionPolicy) updateRequired(kind harmoniav1.ClientKind, message string) *harmoniav1.Error {
	return &harmoniav1.Error{
		Code:    harmoniav1.ErrorCode_ERROR_CODE_UPDATE_REQUIRED,
		Message: message,
		UpdateRequired: &harmoniav1.UpdateRequired{
			MinimumClientVersion:   p.MinimumClientVersions[kind],
			MinimumProtocolVersion: uint32(p.MinimumProtocol),
		},
	}
}

func invalidHello(message string) *harmoniav1.Error {
	return &harmoniav1.Error{
		Code:    harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT,
		Message: "hello: " + message,
	}
}
