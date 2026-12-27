package main

import (
	"os"
	"strconv"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// TestBillingEndToEnd follows Iris usage from the charge to the ledger. The worker that sends it is
// the one in go-svc, so this is also where delivery failures are tested.
func TestBillingEndToEnd(t *testing.T) {
	testenv.RequireBilling(t)
	client, err := autumn.NewClient(autumn.Config{SecretKey: os.Getenv("AUTUMN_API_KEY"), BaseURL: os.Getenv("AUTUMN_API_URL")})
	require.NoError(t, err)
	usage := irisTokenUsage{Model: irisChatGatewayID, InputTokens: 100, OutputTokens: 20}

	type workspace struct {
		*testenv.BillingWorkspace
		charge irisCharge
		// attempt charges the same work each time, as a retry does.
		attempt func(flagOn bool)
	}
	open := func(t *testing.T, setup testenv.BillingSetup) workspace {
		t.Helper()
		t.Parallel()
		scope := testenv.Seed(t, testenv.Options{Role: "member"})
		charge := meterTestCharge(usage)
		return workspace{
			BillingWorkspace: testenv.NewBillingWorkspace(t, scope.Pool, scope.OrganizationID, setup),
			charge:           charge,
			attempt: func(flagOn bool) {
				api := &irisGenerationAPI{pool: scope.Pool, meter: client, usageBilling: fixedUsageBilling(flagOn)}
				api.charge(t.Context(), irisOrgScope{OrganizationID: scope.OrganizationID, UserID: scope.UserID}, charge)
			},
		}
	}
	growth := testenv.BillingSetup{Plan: "growth", BalanceUSD: 10}
	withFault := func(fault string) testenv.BillingSetup {
		return testenv.BillingSetup{Plan: "growth", BalanceUSD: 10, Faults: map[string]int{fault: 1}}
	}

	t.Run("flag", func(t *testing.T) {
		for name, test := range map[string]struct {
			attempts []bool
			metered  bool
		}{
			"off":                             {attempts: []bool{false, false}},
			"on":                              {attempts: []bool{true, true}, metered: true},
			"turned on between two attempts":  {attempts: []bool{false, true}},
			"turned off between two attempts": {attempts: []bool{true, false}, metered: true},
		} {
			t.Run(name, func(t *testing.T) {
				w := open(t, growth)
				for _, flagOn := range test.attempts {
					w.attempt(flagOn)
				}
				if test.metered {
					w.RequireCharged(w.Deliver(1, "sent"))
				} else {
					require.Empty(t, w.Rows(t.Context()))
				}
				require.Equal(t, 1, w.Taken().Requests)
			})
		}
	})

	t.Run("delivery is repeated until the usage is charged", func(t *testing.T) {
		for name, test := range map[string]struct {
			fault    string
			requests int
		}{
			"Autumn refuses":                       {testenv.AutumnRefuses, 2},
			"the billing service is down":          {testenv.BillingDown, 1},
			"the billing service's answer is lost": {testenv.BillingLosesAnswer, 1},
		} {
			t.Run(name, func(t *testing.T) {
				w := open(t, withFault(test.fault))
				w.attempt(true)
				w.RequireCharged(w.Deliver(1, "sent"))
				w.StayQuiet()
				require.Equal(t, test.requests, w.Taken().Requests)
			})
		}
	})

	// Sending these again could charge twice. They wait for reconciliation, which needs them to be
	// unknown.
	t.Run("an unconfirmed charge is never repeated", func(t *testing.T) {
		for name, test := range map[string]struct {
			fault   string
			charges int
		}{
			"Autumn charged":       {testenv.AutumnLosesAnswer, 1},
			"Autumn didn't charge": {testenv.AutumnDown, 0},
		} {
			t.Run(name, func(t *testing.T) {
				w := open(t, withFault(test.fault))
				w.attempt(true)
				rows := w.Deliver(1, "unknown")
				w.attempt(true)
				w.StayQuiet()
				require.Zero(t, rows[0].LedgerLines)
				taken := w.Taken()
				require.Equal(t, test.charges, taken.Charges)
				require.Equal(t, 1, taken.Requests)
			})
		}
	})

	t.Run("credit runs out", func(t *testing.T) {
		const balance = 0.000001
		for plan, pastBalance := range map[string]bool{"growth": false, "enterprise": true} {
			t.Run(plan, func(t *testing.T) {
				w := open(t, testenv.BillingSetup{Plan: plan, BalanceUSD: balance})
				w.attempt(true)
				w.RequireCharged(w.Deliver(1, "sent"))
				charged, err := strconv.ParseFloat(w.Taken().ChargedUSD, 64)
				require.NoError(t, err)
				if pastBalance {
					require.Greater(t, charged, balance)
				} else {
					require.InDelta(t, balance, charged, 1e-9)
				}
			})
		}
	})
}
