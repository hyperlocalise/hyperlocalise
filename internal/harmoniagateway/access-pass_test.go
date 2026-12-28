package harmoniagateway

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

type personKey struct{ organizationID string }

func TestSharedInPass(t *testing.T) {
	finds := 0
	find := func() (string, error) {
		finds++
		return "ada", nil
	}
	ask := func(ctx context.Context, organization string) {
		found, err := SharedInPass(ctx, personKey{organization}, find)
		require.NoError(t, err)
		require.Equal(t, "ada", found)
	}
	ask(t.Context(), "org-1")
	ask(t.Context(), "org-1")
	require.Equal(t, 2, finds, "nothing is shared outside a pass")

	pass := WithAccessPass(t.Context())
	down := errors.New("down")
	_, err := SharedInPass(pass, personKey{"org-1"}, func() (string, error) { return "", down })
	require.ErrorIs(t, err, down)
	finds = 0
	ask(pass, "org-1")
	require.Equal(t, 1, finds, "an error is not kept")
	ask(pass, "org-1")
	require.Equal(t, 1, finds)
	ask(pass, "org-2")
	require.Equal(t, 2, finds, "another key")
	ask(WithAccessPass(t.Context()), "org-1")
	require.Equal(t, 3, finds, "another pass")
}

// passAuthorizer looks the person up for every check, and counts by pass; nil is a new subscription.
type passAuthorizer struct {
	mu          sync.Mutex
	asks, finds map[*accessPass]int
}

func (a *passAuthorizer) Authorize(ctx context.Context, _ Identity, scope *harmoniav1.Scope) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	pass, _ := ctx.Value(accessPassKey{}).(*accessPass)
	a.asks[pass]++
	_, err := SharedInPass(ctx, personKey{scope.GetOrganizationId()}, func() (string, error) {
		a.finds[pass]++
		return "ada", nil
	})
	return err
}

func TestRecheckLooksUpThePersonOnce(t *testing.T) {
	authorizer := &passAuthorizer{asks: map[*accessPass]int{}, finds: map[*accessPass]int{}}
	h := newHarness(t, func(cfg *Config) {
		cfg.Authorizer, cfg.RecheckInterval = authorizer, 20*time.Millisecond
	})
	c := h.connect(t, testToken)
	c.write(subscribe(2, "s1", cursor(t, testCursorA)))
	require.NotNil(t, c.next().GetDelta())
	another := subscribe(3, "s2", cursor(t, testCursorA))
	another.GetSubscribe().Scope = &harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-1", Branch: "main", FileId: "file-2", Locale: "fr"}
	c.write(another)
	require.NotNil(t, c.next().GetDelta())

	require.Eventually(t, func() bool {
		authorizer.mu.Lock()
		defer authorizer.mu.Unlock()
		shared := 0
		for pass, asks := range authorizer.asks {
			if pass != nil && asks == 2 {
				shared++
			}
		}
		return shared >= 2
	}, 2*time.Second, 10*time.Millisecond, "every pass checks both subscriptions")
	authorizer.mu.Lock()
	defer authorizer.mu.Unlock()
	for pass, finds := range authorizer.finds {
		if pass == nil {
			require.Equal(t, 2, finds, "a new subscription does not use what another found")
		} else {
			require.Equal(t, 1, finds, "one lookup in each pass")
		}
	}
}
