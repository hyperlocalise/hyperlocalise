package joblifecycle

import (
	"os"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// TestBillingEndToEnd follows the AI credit of a translation job from the finish Lambda's code to the
// ledger. The job's plan says who charges it, so a flag that changes during the job changes nothing.
func TestBillingEndToEnd(t *testing.T) {
	testenv.RequireBilling(t)
	client, err := autumn.NewClient(autumn.Config{SecretKey: os.Getenv("AUTUMN_API_KEY"), BaseURL: os.Getenv("AUTUMN_API_URL")})
	require.NoError(t, err)
	short := TokenUsage{InputTokens: 100, OutputTokens: 40, TotalTokens: 140}
	long := TokenUsage{InputTokens: 180_000, OutputTokens: 20, TotalTokens: 180_020}

	for name, test := range map[string]struct {
		// attempts are the finish attempts, and whether each has the billing service charge.
		attempts   []bool
		usage      TokenUsage
		credential string
		faults     map[string]int
		rows       int
		charges    int
	}{
		"old billing":           {attempts: []bool{false, false}, usage: short, credential: CredentialSourceGateway, charges: 1},
		"old, then new billing": {attempts: []bool{false, true}, usage: short, credential: CredentialSourceGateway, charges: 1},
		"new billing":           {attempts: []bool{true, true}, usage: short, credential: CredentialSourceGateway, rows: 1, charges: 1},
		"new, then old billing": {attempts: []bool{true, false}, usage: short, credential: CredentialSourceGateway, rows: 1, charges: 1},
		"the old charge is refused, then new billing": {
			attempts: []bool{false, true}, usage: short, credential: CredentialSourceGateway,
			faults: map[string]int{testenv.AutumnRefuses: 1}, charges: 1,
		},
		"a job of many calls":    {attempts: []bool{true, true}, usage: long, credential: CredentialSourceGateway, rows: 2, charges: 2},
		"the customer's own key": {attempts: []bool{true, true}, usage: short, credential: CredentialSourceBYOK, rows: 1},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			pool := integrationPool(t)
			f := seed(t, pool)
			w := testenv.NewBillingWorkspace(t, pool, f.orgID, testenv.BillingSetup{Plan: "growth", BalanceUSD: 10, Faults: test.faults})
			store := &Store{Pool: pool, Autumn: client}
			jobID := f.seedJob(t, nil)
			for i, metered := range test.attempts {
				_, err := store.TrackAICredit(t.Context(), pool, AICreditInput{
					OrganizationID: f.orgID, ParentOperationKey: "job:" + jobID + ":translation_jobs", Source: translationJobCompleteSource,
					ModelID: sandboxGatewayModelID, CredentialSource: test.credential, TokenUsage: test.usage, JobID: jobID, Metered: metered,
				})
				if i == 0 && test.faults != nil {
					require.ErrorIs(t, err, ErrAutumnTrackingFailed)
				} else {
					require.NoError(t, err)
				}
			}

			rows := w.Deliver(test.rows, "sent")
			require.Equal(t, test.charges, w.Taken().Charges)
			if test.rows > 0 && test.charges > 0 {
				w.RequireCharged(rows)
			}
			for _, row := range rows {
				require.Equal(t, 1, row.LedgerLines)
			}
		})
	}
}
