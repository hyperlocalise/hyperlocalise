// Package reportcapture records a file translation job's work in Reports: the analysis of its
// strings against translation memory (match bands, word and character counts) and the strings it
// finished. It ports the parts of the web app's src/lib/reporting/capture.ts that the file
// translation workflow uses, with the same rows and rules, so the Go Lambdas and the web app can
// record the same job.
//
// Every write to reporting_analyses or reporting_activity marks its strings in
// reporting_summary_strings in the same transaction (docs/adr/2026-10-23-reports-rework-design.md).
package reportcapture

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"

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

// SummaryMark is a string of a project whose summary counts must be worked out again.
// An empty ProjectID (a deleted project) is skipped.
type SummaryMark struct {
	ProjectID string
	SegmentID string
}

// MarkSummaryStrings ports markSummaryStrings: it queues each distinct string for its summary
// counts to be worked out again. Call it inside the transaction of the write it follows, so the
// mark commits with the write. Only the strings written need a mark: the refresh reads every
// analysis of a marked string in the project, in any task and language.
func MarkSummaryStrings(ctx context.Context, db Executor, organizationID string, marks []SummaryMark) error {
	projectIDs := make([]string, 0, len(marks))
	segmentIDs := make([]string, 0, len(marks))
	seen := make(map[SummaryMark]bool, len(marks))
	for _, m := range marks {
		if m.ProjectID == "" || seen[m] {
			continue
		}
		seen[m] = true
		projectIDs, segmentIDs = append(projectIDs, m.ProjectID), append(segmentIDs, m.SegmentID)
	}
	if len(projectIDs) == 0 {
		return nil
	}
	if _, err := db.Exec(ctx, `INSERT INTO reporting_summary_strings (organization_id, project_id, segment_id)
		SELECT $1::uuid, m.project_id, m.segment_id
		FROM unnest($2::text[], $3::text[]) AS m(project_id, segment_id)`,
		organizationID, projectIDs, segmentIDs); err != nil {
		return fmt.Errorf("mark summary strings: %w", err)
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
