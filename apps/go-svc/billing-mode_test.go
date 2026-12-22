package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/meter"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

// fixedBillingMode is a workspace whose flags never change.
type fixedBillingMode meter.Mode

func (m fixedBillingMode) Mode(context.Context, string) meter.Mode { return meter.Mode(m) }

func TestFlagBillingModesReadsTheWorkspaceFlags(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "member"})
	var workosOrganizationID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select workos_organization_id from organizations where id = $1`, scope.OrganizationID).Scan(&workosOrganizationID))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/organizations/"+workosOrganizationID+"/feature-flags", r.URL.Path)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"object":"list","data":[{"slug":"workspace-usage-billing","enabled":false},{"slug":"workspace-usage-billing-shadow","enabled":true}],"list_metadata":{}}`))
	}))
	t.Cleanup(server.Close)
	modes := newFlagBillingModes(scope.Pool, workos.NewClient("sk_test", workos.WithBaseURL(server.URL)))
	require.Equal(t, meter.ModeShadow, modes.Mode(t.Context(), scope.OrganizationID))
}

func TestFlagBillingModesKeepsAnAnswerAndNotAFailure(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "member"})
	now := time.Now()
	reads := 0
	flags, failure := map[string]bool{}, errors.New("workos is down")
	modes := &flagBillingModes{pool: scope.Pool, now: func() time.Time { return now }, enabledFlags: func(context.Context, string) (map[string]bool, error) {
		reads++
		return flags, failure
	}}
	flags[meter.FlagLive] = true
	require.Equal(t, meter.ModeOff, modes.Mode(t.Context(), scope.OrganizationID), "unreadable flags are off")

	failure = nil
	require.Equal(t, meter.ModeLive, modes.Mode(t.Context(), scope.OrganizationID))
	flags = map[string]bool{}
	require.Equal(t, meter.ModeLive, modes.Mode(t.Context(), scope.OrganizationID))
	require.Equal(t, 2, reads)

	now = now.Add(billingModeTTL)
	require.Equal(t, meter.ModeOff, modes.Mode(t.Context(), scope.OrganizationID))
	require.Equal(t, meter.ModeOff, modes.Mode(t.Context(), "11111111-1111-4111-8111-111111111111"), "an unknown workspace is off")
	require.Equal(t, 3, reads)
}
