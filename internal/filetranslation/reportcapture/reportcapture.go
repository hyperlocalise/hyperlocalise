// Package reportcapture records a file translation job's work in Reports: the analysis of its
// strings against translation memory (match bands, word and character counts) and the strings it
// finished. It ports the parts of the web app's src/lib/reporting/capture.ts that the file
// translation workflow uses, with the same rows and rules, so the Go Lambdas and the web app can
// record the same job.
//
// Every write to reporting_analyses or reporting_activity marks its days in
// reporting_summary_queue in the same transaction (docs/adr/2026-10-23-reports-rework-design.md).
package reportcapture

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	// batchSize is REPORTING_BATCH_SIZE: how many strings one statement reads or writes.
	batchSize = 500
	// stepTranslation is the only step a file translation job records.
	stepTranslation = "translation"
)

// DB runs statements and opens a transaction: *pgxpool.Pool, *pgx.Conn or a pgx.Tx, whose Begin
// opens a savepoint, so a capture given the caller's transaction commits with it.
type DB interface {
	Executor
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Begin(ctx context.Context) (pgx.Tx, error)
}

// Executor runs one statement: a pool or a transaction.
type Executor interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// SummaryMark is a project and UTC day whose daily summary rows must be worked out again.
// An empty ProjectID (a deleted project) is skipped.
type SummaryMark struct {
	ProjectID string
	Day       string
}

// summaryDay is the UTC day a recorded time falls on, as the summary stores it.
func summaryDay(at time.Time) string {
	return at.UTC().Format(time.DateOnly)
}

func mark(projectID *string, at time.Time) SummaryMark {
	if projectID == nil {
		return SummaryMark{Day: summaryDay(at)}
	}
	return SummaryMark{ProjectID: *projectID, Day: summaryDay(at)}
}

// MarkSummaryDays ports markSummaryDays: it queues each distinct project and day for its summary
// rows to be worked out again. Call it last inside the transaction of the write it follows, so the
// mark commits with the write. Rows are written in a stable order, so two writes marking the same
// days lock the queue rows in the same order.
func MarkSummaryDays(ctx context.Context, db Executor, organizationID string, marks []SummaryMark) error {
	unique := make([]SummaryMark, 0, len(marks))
	seen := make(map[SummaryMark]bool, len(marks))
	for _, m := range marks {
		if m.ProjectID == "" || seen[m] {
			continue
		}
		seen[m] = true
		unique = append(unique, m)
	}
	if len(unique) == 0 {
		return nil
	}
	slices.SortFunc(unique, func(a, b SummaryMark) int {
		return cmp.Or(cmp.Compare(a.ProjectID, b.ProjectID), cmp.Compare(a.Day, b.Day))
	})
	projectIDs := make([]string, len(unique))
	days := make([]string, len(unique))
	for i, m := range unique {
		projectIDs[i], days[i] = m.ProjectID, m.Day
	}
	if _, err := db.Exec(ctx, `INSERT INTO reporting_summary_queue (organization_id, project_id, day)
		SELECT $1::uuid, m.project_id, m.day::date
		FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS m(project_id, day, n)
		ORDER BY m.n
		ON CONFLICT (organization_id, project_id, day)
		DO UPDATE SET generation = reporting_summary_queue.generation + 1, marked_at = now()`,
		organizationID, projectIDs, days); err != nil {
		return fmt.Errorf("mark summary days: %w", err)
	}
	return nil
}

// startReporting ports reportingStart: Reports starts for a workspace the first time it records
// anything, at its earliest record when it has some from before.
func startReporting(ctx context.Context, db DB, organizationID string) error {
	var known bool
	if err := db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM reporting_workspaces WHERE organization_id = $1::uuid)`,
		organizationID).Scan(&known); err != nil {
		return fmt.Errorf("read reporting start: %w", err)
	}
	if known {
		return nil
	}
	if _, err := db.Exec(ctx, `INSERT INTO reporting_workspaces (organization_id, started_at)
		SELECT $1::uuid, coalesce(least(
			(SELECT min(created_at) FROM reporting_analyses WHERE organization_id = $1::uuid),
			(SELECT min(created_at) FROM reporting_activity WHERE organization_id = $1::uuid),
			(SELECT min(created_at) FROM reporting_costs WHERE organization_id = $1::uuid)
		), now())
		ON CONFLICT (organization_id) DO NOTHING`, organizationID); err != nil {
		return fmt.Errorf("start reporting: %w", err)
	}
	return nil
}

// sourceRevision is the analysis row's identity for a text: the sha256 of the raw text.
func sourceRevision(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}

// rollback ends a transaction that did not commit; after a commit it does nothing.
func rollback(ctx context.Context, tx pgx.Tx) {
	_ = tx.Rollback(ctx)
}
