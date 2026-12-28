package harmoniagateway

import (
	"context"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/hyperlocalise/hyperlocalise/internal/harmonia/recordings"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

// recordedAuthenticator accepts the token in the recordings, for the person who recorded them.
type recordedAuthenticator struct{}

func (recordedAuthenticator) Authenticate(ctx context.Context, token string) (Identity, error) {
	if token != recordings.Token {
		return Identity{}, ErrUnauthenticated
	}
	return fakeAuthenticator{}.Authenticate(ctx, testToken)
}

// applyingMutator says that every edit was saved.
type applyingMutator struct{}

func (applyingMutator) Push(_ context.Context, _ Identity, _ *harmoniav1.ClientInfo, push *harmoniav1.Push) (*harmoniav1.PushResult, error) {
	result := &harmoniav1.PushResult{}
	for _, mutation := range push.GetMutations() {
		result.Results = append(result.Results, &harmoniav1.MutationResult{
			MutationId: mutation.GetMutationId(),
			Counter:    mutation.GetCounter(),
			Outcome:    &harmoniav1.MutationResult_Applied{Applied: &harmoniav1.Applied{Version: 1}},
		})
	}
	return result, nil
}

// answers says whether a frame is the last one of the answer to a client's message.
func answers(asked *harmoniav1.ClientMessage, frame *harmoniav1.ServerMessage) bool {
	if frame.GetRequestId() != asked.GetRequestId() {
		return false
	}
	switch asked.GetBody().(type) {
	case *harmoniav1.ClientMessage_Hello:
		return frame.GetWelcome() != nil
	case *harmoniav1.ClientMessage_Authenticate:
		return frame.GetAuthenticated() != nil
	case *harmoniav1.ClientMessage_Subscribe:
		return frame.GetSnapshot().GetComplete()
	case *harmoniav1.ClientMessage_Push:
		return len(frame.GetPushResult().GetResults()) == len(asked.GetPush().GetMutations())
	case *harmoniav1.ClientMessage_Ping:
		return frame.GetPong().GetNonce() == asked.GetPing().GetNonce()
	default:
		return false
	}
}

// A released client can still connect, follow what it follows, send its edits and leave.
func TestRecordedClientsConnect(t *testing.T) {
	recorded, err := recordings.All()
	require.NoError(t, err)
	for _, recording := range recorded {
		t.Run(recording.Name, func(t *testing.T) {
			messages, err := recording.Messages()
			require.NoError(t, err)
			presence := newFakePresence()
			h := newHarness(t, func(cfg *Config) {
				cfg.Authenticator, cfg.Mutator = recordedAuthenticator{}, applyingMutator{}
				cfg.Presence, cfg.People = presence, fakePeople{}
				cfg.Scopes = map[harmoniav1.ScopeKind]ScopeSource{}
				for kind := range scopeFields {
					if kind == kindFile {
						continue
					}
					cfg.Scopes[kind] = ScopeSource{
						Authorizer: cfg.Authorizer, Store: fakeStore{},
						Kinds: []harmoniafeed.EntityKind{testEntity}, Family: testFamily,
					}
				}
			})
			c := h.dial(t)
			scopes := map[string]*harmoniav1.Scope{}
			for i, frame := range recording.Frames {
				require.NoError(t, c.ws.Write(t.Context(), websocket.MessageBinary, frame))
				asked := messages[i]
				if focus := asked.GetPresenceUpdate(); focus != nil {
					scope := presenceScopeKey(scopes[focus.GetSubscriptionId()])
					require.Eventually(t, func() bool { return presence.only(scope).KeyID == focus.GetKeyId() }, 2*time.Second, 5*time.Millisecond)
					continue
				}
				if asked.GetUnsubscribe() != nil {
					continue
				}
				if subscribed := asked.GetSubscribe(); subscribed != nil {
					scopes[subscribed.GetSubscriptionId()] = subscribed.GetScope()
				}
				for done := false; !done; {
					reply := c.next()
					require.Nil(t, reply.GetError(), "frame %d: %s", i, asked)
					done = answers(asked, reply)
				}
			}
			require.Eventually(t, func() bool { return h.gateway.Stats().Subscriptions == 0 }, 2*time.Second, 5*time.Millisecond)
		})
	}
}
