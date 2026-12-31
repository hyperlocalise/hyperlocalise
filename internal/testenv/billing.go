package testenv

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// EnvBillingE2E is the address of the end-to-end billing setup. The private billing service's
// repository runs it, with the billing service, go-svc and a fake Autumn. See
// docs/contributing/usage-metering.mdx.
const EnvBillingE2E = "BILLING_E2E_URL"

// Faults that a billing workspace can ask for. Each happens the given number of times.
const (
	// AutumnRefuses is an answer that says nothing was charged.
	AutumnRefuses = "autumn_refuses"
	// AutumnDown is a failure that leaves open whether something was charged. Nothing was.
	AutumnDown = "autumn_down"
	// AutumnLosesAnswer charges, and then drops the connection.
	AutumnLosesAnswer = "autumn_loses_answer"
	// BillingDown is a failure of the billing service before it sees the usage.
	BillingDown = "billing_down"
	// BillingLosesAnswer lets the billing service finish, and then drops the connection.
	BillingLosesAnswer = "billing_loses_answer"
)

const (
	billingDeliveryTimeout = 45 * time.Second
	billingPollInterval    = 200 * time.Millisecond
	// billingQuietTime is longer than the outbox worker waits between two polls.
	billingQuietTime = 6 * time.Second
)

// BillingSetup is what a workspace starts with.
type BillingSetup struct {
	// Plan is the plan's ID in Autumn.
	Plan string `json:"plan"`
	// BalanceUSD is added to the workspace's AI credit.
	BalanceUSD float64        `json:"balanceUsd"`
	Faults     map[string]int `json:"faults,omitempty"`
}

// BillingTaken is what Autumn took from a workspace, the old way and through the billing service.
type BillingTaken struct {
	Charges int `json:"charges"`
	// Requests counts the charges that were sent, with those that Autumn refused as repeats.
	Requests   int    `json:"requests"`
	ChargedUSD string `json:"chargedUsd"`
}

// BillingRow is a usage_outbox row, with the ledger lines for its operation.
type BillingRow struct {
	OperationKey string
	Status       string
	AmountUSD    *string
	LedgerLines  int
	LedgerUSD    string
}

// BillingWorkspace follows one workspace's usage to the end.
type BillingWorkspace struct {
	t              *testing.T
	pool           *pgxpool.Pool
	organizationID string
	url            string
}

// RequireBilling skips the test when it does not run in the end-to-end billing setup.
func RequireBilling(t *testing.T) {
	t.Helper()
	if os.Getenv(EnvBillingE2E) == "" {
		t.Skipf("set %s to run the end-to-end billing tests", EnvBillingE2E)
	}
}

// NewBillingWorkspace sets up a workspace in the fake Autumn. Its usage must be committed, because
// go-svc and the billing service read it from the database.
func NewBillingWorkspace(t *testing.T, pool *pgxpool.Pool, organizationID string, setup BillingSetup) *BillingWorkspace {
	t.Helper()
	RequireBilling(t)
	w := &BillingWorkspace{
		t: t, pool: pool, organizationID: organizationID,
		url: os.Getenv(EnvBillingE2E) + "/e2e/workspaces/" + organizationID,
	}
	body, err := json.Marshal(setup)
	require.NoError(t, err)
	w.call(http.MethodPut, body, http.StatusNoContent, nil)
	return w
}

func (w *BillingWorkspace) call(method string, body []byte, status int, out any) {
	w.t.Helper()
	req, err := http.NewRequestWithContext(w.t.Context(), method, w.url, bytes.NewReader(body))
	require.NoError(w.t, err)
	res, err := http.DefaultClient.Do(req)
	require.NoError(w.t, err)
	defer func() { _ = res.Body.Close() }()
	require.Equal(w.t, status, res.StatusCode)
	if out != nil {
		require.NoError(w.t, json.NewDecoder(res.Body).Decode(out))
	}
}

// Taken returns what Autumn took so far.
func (w *BillingWorkspace) Taken() BillingTaken {
	w.t.Helper()
	var taken BillingTaken
	w.call(http.MethodGet, nil, http.StatusOK, &taken)
	return taken
}

// Rows returns the workspace's outbox rows in the order of their operation keys.
func (w *BillingWorkspace) Rows(ctx context.Context) []BillingRow {
	w.t.Helper()
	rows, err := w.pool.Query(ctx, `
		SELECT o.operation_key, o.status, o.amount_usd::text,
		       (SELECT count(*) FROM work_ledger l WHERE l.operation_key = o.operation_key),
		       (SELECT coalesce(sum(l.amount_usd), 0)::numeric(20, 9)::text FROM work_ledger l WHERE l.operation_key = o.operation_key)
		FROM usage_outbox o
		WHERE o.organization_id = $1::uuid
		ORDER BY o.operation_key`, w.organizationID)
	require.NoError(w.t, err)
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[BillingRow])
	require.NoError(w.t, err)
	return found
}

// Deliver waits until every outbox row has the status. The real worker sends them. The wait before
// it tries a row again is skipped.
func (w *BillingWorkspace) Deliver(rows int, status string) []BillingRow {
	w.t.Helper()
	ctx := w.t.Context()
	deadline := time.Now().Add(billingDeliveryTimeout)
	for {
		w.makeDue(ctx)
		found := w.Rows(ctx)
		done := len(found) == rows
		for _, row := range found {
			done = done && row.Status == status
		}
		if done {
			return found
		}
		if time.Now().After(deadline) {
			require.FailNow(w.t, "usage was not delivered", "want %d rows %s, got %+v", rows, status, found)
		}
		time.Sleep(billingPollInterval)
	}
}

// StayQuiet gives the worker time to send something again, and fails if any row changed.
func (w *BillingWorkspace) StayQuiet() {
	w.t.Helper()
	before, taken := w.Rows(w.t.Context()), w.Taken()
	w.makeDue(w.t.Context())
	time.Sleep(billingQuietTime)
	require.Equal(w.t, before, w.Rows(w.t.Context()))
	require.Equal(w.t, taken, w.Taken())
}

func (w *BillingWorkspace) makeDue(ctx context.Context) {
	w.t.Helper()
	_, err := w.pool.Exec(ctx, `
		UPDATE usage_outbox SET updated_at = now() - interval '1 hour'
		WHERE organization_id = $1::uuid AND status = 'pending' AND last_error IS NOT NULL`, w.organizationID)
	require.NoError(w.t, err)
}

// RequireCharged checks that each row was charged once, and that the outbox, the ledger and Autumn
// agree on the amount.
func (w *BillingWorkspace) RequireCharged(rows []BillingRow) {
	w.t.Helper()
	taken := w.Taken()
	require.Equal(w.t, len(rows), taken.Charges)
	var ledgerUSD string
	keys := make([]string, 0, len(rows))
	for _, row := range rows {
		require.Equal(w.t, 1, row.LedgerLines, row.OperationKey)
		require.NotNil(w.t, row.AmountUSD, row.OperationKey)
		require.Equal(w.t, row.LedgerUSD, *row.AmountUSD, row.OperationKey)
		keys = append(keys, row.OperationKey)
	}
	require.NoError(w.t, w.pool.QueryRow(w.t.Context(),
		`SELECT sum(amount_usd)::numeric(20, 9)::text FROM work_ledger WHERE operation_key = ANY($1)`, keys).Scan(&ledgerUSD))
	require.Equal(w.t, taken.ChargedUSD, ledgerUSD)
}
