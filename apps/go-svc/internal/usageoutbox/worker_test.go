package usageoutbox

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/meter"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/hyperlocalise/hyperlocalise/proto/billing/v1/billingv1connect"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const testSecret = "test-secret-0123456789abcdef0123456789"

type sendFunc func(context.Context, []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error)

func (f sendFunc) Send(ctx context.Context, records []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
	return f(ctx, records)
}

func recorded(record *billingv1.RecordRequest) *billingv1.RecordResult {
	return &billingv1.RecordResult{
		OperationKey: record.GetOperationKey(),
		Outcome:      &billingv1.RecordResult_Status{Status: billingv1.RecordStatus_RECORD_STATUS_RECORDED},
	}
}

func refused(record *billingv1.RecordRequest, message string, retryable bool) *billingv1.RecordResult {
	return &billingv1.RecordResult{
		OperationKey: record.GetOperationKey(),
		Outcome:      &billingv1.RecordResult_Error{Error: &billingv1.RecordError{Message: message, Retryable: retryable}},
	}
}

// outbox is the usage of one test workspace.
type outbox struct {
	t              *testing.T
	pool           *pgxpool.Pool
	organizationID string
}

func newOutbox(t *testing.T) *outbox {
	t.Helper()
	pool, _ := testenv.Open(t)
	o := &outbox{t: t, pool: pool, organizationID: uuid.NewString()}
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM usage_outbox WHERE organization_id = $1", o.organizationID)
		require.NoError(t, err)
	})
	return o
}

func (o *outbox) request() *billingv1.RecordRequest {
	return &billingv1.RecordRequest{
		OperationKey:   "test:" + uuid.NewString(),
		OrganizationId: o.organizationID,
		LineItemId:     "media.image",
		Quantity:       "2",
		Unit:           "image",
		CompletedAt:    timestamppb.Now(),
	}
}

// record saves usage as product code does, and returns its operation key.
func (o *outbox) record() string {
	o.t.Helper()
	request := o.request()
	tx, err := o.pool.Begin(o.t.Context())
	require.NoError(o.t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	require.NoError(o.t, meter.Record(o.t.Context(), tx, meter.ModeLive, request))
	require.NoError(o.t, tx.Commit(o.t.Context()))
	return request.GetOperationKey()
}

type savedRow struct {
	Status    string
	Attempts  int
	LastError string
	AmountUSD string
}

func (o *outbox) row(key string) savedRow {
	o.t.Helper()
	var r savedRow
	require.NoError(o.t, o.pool.QueryRow(o.t.Context(), `
		SELECT status, attempts, coalesce(last_error, ''), coalesce(trim_scale(amount_usd)::text, '')
		FROM usage_outbox WHERE operation_key = $1`, key,
	).Scan(&r.Status, &r.Attempts, &r.LastError, &r.AmountUSD))
	return r
}

// age moves a row's last attempt into the past.
func (o *outbox) age(key string, by time.Duration) {
	o.t.Helper()
	_, err := o.pool.Exec(o.t.Context(),
		"UPDATE usage_outbox SET updated_at = now() - make_interval(secs => $2) WHERE operation_key = $1", key, by.Seconds())
	require.NoError(o.t, err)
}

func (o *outbox) sendBatch(sender Sender) (int, error) {
	return New(o.pool, sender).SendBatch(o.t.Context())
}

// billingService stands in for the private service: it checks the signature, then saves the
// amount and the status in its own transaction before it answers.
type billingService struct {
	billingv1connect.UnimplementedMeterServiceHandler
	pool *pgxpool.Pool
}

func (s *billingService) RecordBatch(ctx context.Context, req *connect.Request[billingv1.RecordBatchRequest]) (*connect.Response[billingv1.RecordBatchResponse], error) {
	response := &billingv1.RecordBatchResponse{}
	for _, record := range req.Msg.GetRecords() {
		// A worker that held the row lock during the call would block this until the timeout.
		if _, err := s.pool.Exec(ctx,
			"UPDATE usage_outbox SET status = 'sent', amount_usd = 0.42, updated_at = now() WHERE operation_key = $1",
			record.GetOperationKey()); err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		response.Results = append(response.Results, recorded(record))
	}
	return connect.NewResponse(response), nil
}

func requireSignature(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		want := meter.Sign(testSecret, r.Header.Get(meter.TimestampHeader), r.Method, r.URL.Path, body)
		if err != nil || r.Header.Get(meter.SignatureHeader) != want {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(body))
		next.ServeHTTP(w, r)
	})
}

func TestRecordedUsageIsDeliveredAndCharged(t *testing.T) {
	o := newOutbox(t)
	_, handler := billingv1connect.NewMeterServiceHandler(&billingService{pool: o.pool})
	server := httptest.NewServer(requireSignature(handler))
	defer server.Close()
	client, err := meter.NewClient(server.URL, testSecret)
	require.NoError(t, err)

	key := o.record()
	ctx, stop := context.WithCancel(t.Context())
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		New(o.pool, client).Run(ctx)
	}()
	require.Eventually(t, func() bool { return o.row(key).Status == "sent" }, 10*time.Second, 20*time.Millisecond)
	stop()
	<-finished
	require.Equal(t, savedRow{Status: "sent", Attempts: 1, AmountUSD: "0.42"}, o.row(key))
}

func TestRecordBelongsToTheCallersTransaction(t *testing.T) {
	o := newOutbox(t)
	request := o.request()
	tx, err := o.pool.Begin(t.Context())
	require.NoError(t, err)
	require.NoError(t, meter.Record(t.Context(), tx, meter.ModeLive, request))
	require.NoError(t, tx.Rollback(t.Context()))

	for range 2 {
		require.NoError(t, meter.Record(t.Context(), o.pool, meter.ModeLive, request), "a repeat must succeed")
	}
	var rows int
	require.NoError(t, o.pool.QueryRow(t.Context(),
		"SELECT count(*) FROM usage_outbox WHERE operation_key = $1", request.GetOperationKey()).Scan(&rows))
	require.Equal(t, 1, rows)
}

func TestEachRecordIsSettledOnItsOwn(t *testing.T) {
	o := newOutbox(t)
	ok, unfinished, retry, refusedKey, silent := o.record(), o.record(), o.record(), o.record(), o.record()
	sent, err := o.sendBatch(sendFunc(func(_ context.Context, records []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
		results := make([]*billingv1.RecordResult, len(records))
		for i, record := range records {
			switch record.GetOperationKey() {
			case unfinished:
				results[i] = recorded(record)
				results[i].Outcome = &billingv1.RecordResult_Status{Status: billingv1.RecordStatus_RECORD_STATUS_PENDING}
			case retry:
				results[i] = refused(record, "try later\x00\xff", true)
			case refusedKey:
				results[i] = refused(record, "unknown line item", false)
			case silent:
				results[i] = &billingv1.RecordResult{OperationKey: record.GetOperationKey()}
			default:
				results[i] = recorded(record)
			}
		}
		return results, nil
	}))
	require.NoError(t, err)
	require.Equal(t, 5, sent)
	require.Equal(t, savedRow{Status: "sent", Attempts: 1}, o.row(ok))
	require.Equal(t, "unknown", o.row(unfinished).Status, "the service settles it, so it must not be sent again")
	require.Equal(t, savedRow{Status: "pending", Attempts: 1, LastError: "try later"}, o.row(retry))
	require.Equal(t, savedRow{Status: "failed", Attempts: 1, LastError: "unknown line item"}, o.row(refusedKey))
	require.Equal(t, "pending", o.row(silent).Status)
}

func TestFailedCallIsRetriedLater(t *testing.T) {
	failures := map[string]sendFunc{
		"unimplemented": func(context.Context, []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
			return nil, connect.NewError(connect.CodeUnimplemented, errors.New("not built yet"))
		},
		"wrong number of results": func(context.Context, []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
			return nil, nil
		},
	}
	for name, failure := range failures {
		t.Run(name, func(t *testing.T) {
			o := newOutbox(t)
			key := o.record()
			_, err := o.sendBatch(failure)
			require.Error(t, err)
			require.Equal(t, "pending", o.row(key).Status)
			require.NotEmpty(t, o.row(key).LastError)

			accept := sendFunc(func(_ context.Context, records []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
				return []*billingv1.RecordResult{recorded(records[0])}, nil
			})
			sent, err := o.sendBatch(accept)
			require.NoError(t, err)
			require.Zero(t, sent, "the retry is not due yet")

			o.age(key, minRetryDelay+time.Second)
			sent, err = o.sendBatch(accept)
			require.NoError(t, err)
			require.Equal(t, 1, sent)
			require.Equal(t, savedRow{Status: "sent", Attempts: 2}, o.row(key))
		})
	}
}

func TestRetryDelayGrowsToALimit(t *testing.T) {
	o := newOutbox(t)
	key := o.record()
	fail := sendFunc(func(context.Context, []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
		return nil, connect.NewError(connect.CodeUnavailable, errors.New("down"))
	})
	for _, step := range []struct {
		attempts int
		delay    time.Duration
	}{{2, 2 * minRetryDelay}, {3, 4 * minRetryDelay}, {1000, maxRetryDelay}} {
		_, err := o.pool.Exec(t.Context(), "UPDATE usage_outbox SET attempts = $2 WHERE operation_key = $1", key, step.attempts)
		require.NoError(t, err)
		o.age(key, step.delay-5*time.Second)
		sent, err := o.sendBatch(fail)
		require.NoError(t, err)
		require.Zero(t, sent, "after %d attempts", step.attempts)
		o.age(key, step.delay+time.Second)
		sent, err = o.sendBatch(fail)
		require.Error(t, err)
		require.Equal(t, 1, sent, "after %d attempts", step.attempts)
	}
}

func TestOneBadRecordDoesNotBlockItsBatch(t *testing.T) {
	o := newOutbox(t)
	good, bad := o.record(), o.record()
	_, err := o.sendBatch(sendFunc(func(_ context.Context, records []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
		for _, record := range records {
			if record.GetOperationKey() == bad {
				return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("bad record"))
			}
		}
		return []*billingv1.RecordResult{recorded(records[0])}, nil
	}))
	require.NoError(t, err, "a refused record is not an outage")
	require.Equal(t, "sent", o.row(good).Status)
	require.Equal(t, "failed", o.row(bad).Status)
	require.Contains(t, o.row(bad).LastError, "bad record")
}

func TestBadPayloadsAreNotSent(t *testing.T) {
	o := newOutbox(t)
	good, unreadable, mismatched := o.record(), o.record(), o.record()
	for key, payload := range map[string]string{unreadable: `{"notAField": 1}`, mismatched: `{"operationKey": "other"}`} {
		_, err := o.pool.Exec(t.Context(), "UPDATE usage_outbox SET payload = $2::jsonb WHERE operation_key = $1", key, payload)
		require.NoError(t, err)
	}
	_, err := o.sendBatch(sendFunc(func(_ context.Context, records []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
		require.Len(t, records, 1)
		return []*billingv1.RecordResult{recorded(records[0])}, nil
	}))
	require.NoError(t, err)
	require.Equal(t, "sent", o.row(good).Status)
	require.Equal(t, "pending", o.row(unreadable).Status, "a newer go-svc may be able to read it")
	require.Contains(t, o.row(unreadable).LastError, "notAField")
	require.Equal(t, "failed", o.row(mismatched).Status)
}

// The service may settle a row, or another worker may take it over, while a call is still open.
func TestLateAnswerDoesNotOverwriteANewerState(t *testing.T) {
	tests := map[string]struct {
		during string
		want   savedRow
	}{
		"settled by the service": {"status = 'unknown', last_error = 'autumn timed out'", savedRow{Status: "unknown", Attempts: 1, LastError: "autumn timed out"}},
		"claimed again":          {"attempts = 2", savedRow{Status: "pending", Attempts: 2}},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			o := newOutbox(t)
			key := o.record()
			_, err := o.sendBatch(sendFunc(func(ctx context.Context, _ []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
				_, err := o.pool.Exec(ctx, "UPDATE usage_outbox SET "+test.during+" WHERE operation_key = $1", key)
				require.NoError(t, err)
				return nil, connect.NewError(connect.CodeDeadlineExceeded, errors.New("too slow"))
			}))
			require.Error(t, err)
			require.Equal(t, test.want, o.row(key))
		})
	}
}

func TestWorkersNeverShareARow(t *testing.T) {
	o := newOutbox(t)
	for range batchSize + 5 {
		o.record()
	}
	seen := map[string]bool{}
	accept := func(records []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
		results := make([]*billingv1.RecordResult, len(records))
		for i, record := range records {
			require.False(t, seen[record.GetOperationKey()], "sent twice")
			seen[record.GetOperationKey()] = true
			results[i] = recorded(record)
		}
		return results, nil
	}
	first, err := o.sendBatch(sendFunc(func(_ context.Context, records []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
		// A second worker runs while the first one is waiting for its answer.
		second, err := o.sendBatch(sendFunc(func(_ context.Context, others []*billingv1.RecordRequest) ([]*billingv1.RecordResult, error) {
			return accept(others)
		}))
		require.NoError(t, err)
		require.Equal(t, 5, second)
		return accept(records)
	}))
	require.NoError(t, err)
	require.Equal(t, batchSize, first)
	require.Len(t, seen, batchSize+5)
}

func TestReadStats(t *testing.T) {
	o := newOutbox(t)
	worker := New(o.pool, nil)
	before, err := worker.ReadStats(t.Context())
	require.NoError(t, err)
	for _, change := range []string{
		"created_at = now() - interval '2 hours'", "last_error = 'down'", "status = 'unknown'", "status = 'failed'", "status = 'sent'",
	} {
		_, err := o.pool.Exec(t.Context(), "UPDATE usage_outbox SET "+change+" WHERE operation_key = $1", o.record())
		require.NoError(t, err)
	}
	after, err := worker.ReadStats(t.Context())
	require.NoError(t, err)
	require.EqualValues(t, 2, after.Pending-before.Pending)
	require.EqualValues(t, 1, after.Retrying-before.Retrying)
	require.EqualValues(t, 1, after.Unknown-before.Unknown)
	require.EqualValues(t, 1, after.Failed-before.Failed)
	require.GreaterOrEqual(t, after.Lag, 2*time.Hour)
}

func TestRetryDelayOutlastsACall(t *testing.T) {
	require.Greater(t, minRetryDelay, sendTimeout+dbTimeout, "another worker could send a row that is still being sent")
}

func TestCleanErrorKeepsWholeCharacters(t *testing.T) {
	message := cleanError(strings.Repeat("a", maxErrorLength-1) + "é")
	require.Equal(t, strings.Repeat("a", maxErrorLength-1), message)
}
