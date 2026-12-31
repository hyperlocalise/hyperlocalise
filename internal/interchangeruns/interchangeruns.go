// Package interchangeruns looks after the background imports and exports of glossaries and
// translation memories. Each is a row of glossary_import_runs or memory_import_attempts. A Lambda of
// its own does the work, and people follow it on the run's own routes.
//
// The row is the outbox, as in internal/operations: whoever queues a run also saves when to look at
// it again, and Sweep sends another message when the first one, or the worker, was lost.
package interchangeruns

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"

	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// The variables with the URLs of the queues.
const (
	GlossaryQueueURLEnv = "GLOSSARY_INTERCHANGE_QUEUE_URL"
	MemoryQueueURLEnv   = "MEMORY_INTERCHANGE_QUEUE_URL"
)

// SQL for whoever changes a run's status. Without it, Sweep does not look after the run.
const (
	// SetQueued goes in an update that queues a run.
	SetQueued = `status='queued', queued_at=now(), attempts=0, send_after=now() + interval '10 minutes'`
	// QueuedColumns and QueuedValues go in an insert of a queued run, next to its status.
	QueuedColumns = `queued_at, send_after`
	QueuedValues  = `now(), now() + interval '10 minutes'`
	// SetClaimed goes in the update with which a worker takes a run. No worker lives for 16 minutes.
	SetClaimed = `status='running', processing_started_at=now(), attempts=attempts + 1, send_after=now() + interval '16 minutes'`
	// SetRetry goes in the update of a run that is queued again after a failed try.
	SetRetry = `send_after=now() + interval '10 minutes'`
)

const (
	// maxAttempts is how often a worker starts a run. It equals max_receive_count of the queues.
	maxAttempts = 5
	// queuedTooLong is far longer than a busy queue takes. A run may wait behind many large ones, and
	// its message is still on its way then.
	queuedTooLong = `interval '24 hours'`
	// resendAfter doubles while a run waits, up to an hour. We can't tell a lost message from one that
	// waits in a busy queue, and each message costs an invocation.
	resendAfter = `least(greatest(interval '10 minutes', case when status = 'queued' then now() - queued_at end), interval '1 hour')`
	sweepBatch  = 500

	lostMessage = "Something went wrong on our side. Nothing was changed. Try again."
)

// Kind is what a run imports into or exports from.
type Kind string

// The kinds of runs.
const (
	Glossary Kind = "glossary"
	Memory   Kind = "memory"
)

type table struct{ name, code, message, lostCode string }

var tables = map[Kind]table{
	Glossary: {name: "glossary_import_runs", code: "error_code", message: "error_message", lostCode: "glossary_interchange_failed"},
	Memory:   {name: "memory_import_attempts", code: "failure_code", message: "failure_message", lostCode: memoryinterchange.ImportFailureCode},
}

// DB is a pool or a transaction.
type DB interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// Fail ends a run that is still in one of the statuses.
func Fail(ctx context.Context, db DB, kind Kind, runID, code, message string, statuses ...string) error {
	t, ok := tables[kind]
	if !ok {
		return fmt.Errorf("unknown kind of run %q", kind)
	}
	_, err := db.Exec(ctx, `update `+t.name+` set status='failed', `+t.code+`=$2, `+t.message+`=$3, completed_at=now()
		where id=$1 and status=any($4)`, runID, code, message, statuses)
	if err != nil {
		return fmt.Errorf("fail %s run: %w", kind, err)
	}
	return nil
}

// Run is what a message says about a run.
type Run struct {
	ID             string
	OrganizationID string
	// Operation is import or export.
	Operation string
	// Selection marks the export of chosen memory entries.
	Selection bool
}

func (r Run) message(kind Kind) ([]byte, error) {
	if kind == Glossary {
		return json.Marshal(map[string]any{"schemaVersion": 1, "runId": r.ID, "operation": r.Operation})
	}
	version := 1
	if r.Selection {
		version = memoryinterchange.ExportSelectionSchemaVersion
	}
	return json.Marshal(map[string]any{"schemaVersion": version, "attemptId": r.ID, "operation": r.Operation})
}

// Queues are the queues of the workers.
type Queues map[Kind]pipeline.Queue

// QueuesFromEnv leaves out a queue whose URL is not set.
func QueuesFromEnv(ctx context.Context) (Queues, error) {
	queues := Queues{}
	for kind, name := range map[Kind]string{Glossary: GlossaryQueueURLEnv, Memory: MemoryQueueURLEnv} {
		queueURL := strings.TrimSpace(os.Getenv(name))
		if queueURL == "" {
			continue
		}
		config, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(strings.TrimSpace(os.Getenv("AWS_REGION"))))
		if err != nil {
			return nil, fmt.Errorf("load AWS configuration: %w", err)
		}
		queues[kind] = &pipeline.SQSQueue{Client: sqs.NewFromConfig(config), QueueURL: queueURL}
	}
	return queues, nil
}

// Send asks a worker to do a queued run.
func (q Queues) Send(ctx context.Context, kind Kind, run Run) error {
	queue, ok := q[kind]
	if !ok {
		return fmt.Errorf("no queue for %s runs", kind)
	}
	body, err := run.message(kind)
	if err != nil {
		return err
	}
	return queue.Send(ctx, run.OrganizationID, []string{string(body)})
}

// Swept counts what Sweep did.
type Swept struct{ Resent, Failed int }

// Sweep looks after the runs that no worker is looking after, for the kinds that have a queue. It is
// safe to run at any time and more than once at the same time.
func (q Queues) Sweep(ctx context.Context, db DB) (Swept, error) {
	var swept Swept
	var failures []error
	for _, kind := range []Kind{Glossary, Memory} {
		if _, ok := q[kind]; !ok {
			continue
		}
		if err := q.sweep(ctx, db, kind, &swept); err != nil {
			// The other kind has a table and a queue of its own.
			failures = append(failures, err)
		}
	}
	return swept, errors.Join(failures...)
}

func (q Queues) sweep(ctx context.Context, db DB, kind Kind, swept *Swept) error {
	t := tables[kind]
	// A failed try left a message that says more than ours.
	tag, err := db.Exec(ctx, `
		update `+t.name+` set status='failed', processing_started_at=null, completed_at=now(),
			`+t.code+`=$1, `+t.message+`=coalesce(`+t.message+`, $2)
		where status in ('queued', 'running') and send_after <= now()
			and (attempts >= $3 or (status = 'queued' and queued_at < now() - `+queuedTooLong+`))`,
		t.lostCode, lostMessage, maxAttempts)
	if err != nil {
		return fmt.Errorf("end lost %s runs: %w", kind, err)
	}
	swept.Failed += int(tag.RowsAffected())

	rows, err := db.Query(ctx, `
		update `+t.name+` set send_after = now() + `+resendAfter+`
		where id in (
			select id from `+t.name+` where status in ('queued', 'running') and send_after <= now()
			order by send_after limit $1 for update skip locked
		)
		returning id::text, organization_id::text, operation, options ?| array['`+
		memoryinterchange.ExportOptionEntryIDs+`', '`+memoryinterchange.ExportOptionFilters+`']`, sweepBatch)
	if err != nil {
		return fmt.Errorf("find waiting %s runs: %w", kind, err)
	}
	runs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Run])
	if err != nil {
		return fmt.Errorf("find waiting %s runs: %w", kind, err)
	}
	for _, run := range runs {
		if err := q.Send(ctx, kind, run); err != nil {
			// A later sweep sends it again.
			return fmt.Errorf("send %s run: %w", kind, err)
		}
		swept.Resent++
	}
	return nil
}
