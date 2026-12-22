package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

// fixedUsageBilling is a workspace whose flag never changes.
type fixedUsageBilling bool

func (f fixedUsageBilling) Enabled(context.Context, string) bool { return bool(f) }

func TestWorkosUsageBillingFlagReadsTheWorkspaceFlag(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "member"})
	var workosOrganizationID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select workos_organization_id from organizations where id = $1`, scope.OrganizationID).Scan(&workosOrganizationID))
	for name, test := range map[string]struct {
		flags string
		want  bool
	}{
		"on":           {flags: `{"slug":"workspace-domains","enabled":false},{"slug":"workspace-usage-billing","enabled":true}`, want: true},
		"off":          {flags: `{"slug":"workspace-usage-billing","enabled":false}`},
		"another flag": {flags: `{"slug":"workspace-domains","enabled":true}`},
	} {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				require.Equal(t, "/organizations/"+workosOrganizationID+"/feature-flags", r.URL.Path)
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"object":"list","data":[` + test.flags + `],"list_metadata":{}}`))
			}))
			t.Cleanup(server.Close)
			flag := newWorkosUsageBillingFlag(scope.Pool, workos.NewClient("sk_test", workos.WithBaseURL(server.URL)))
			require.Equal(t, test.want, flag.Enabled(t.Context(), scope.OrganizationID))
		})
	}
}

func TestWorkosUsageBillingFlagKeepsAnAnswerAndNotAFailure(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "member"})
	now := time.Now()
	reads := 0
	enabled, failure := true, errors.New("workos is down")
	flag := &workosUsageBillingFlag{pool: scope.Pool, now: func() time.Time { return now }, read: func(context.Context, string) (bool, error) {
		reads++
		return enabled, failure
	}}
	require.False(t, flag.Enabled(t.Context(), scope.OrganizationID), "an unreadable flag is off")

	failure = nil
	require.True(t, flag.Enabled(t.Context(), scope.OrganizationID))
	enabled = false
	require.True(t, flag.Enabled(t.Context(), scope.OrganizationID))
	require.Equal(t, 2, reads)

	now = now.Add(usageBillingFlagTTL)
	require.False(t, flag.Enabled(t.Context(), scope.OrganizationID))
	require.False(t, flag.Enabled(t.Context(), "11111111-1111-4111-8111-111111111111"), "an unknown workspace is off")
	require.Equal(t, 3, reads)
}
