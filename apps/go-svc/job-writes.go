package main

import (
	"context"

	"github.com/hyperlocalise/hyperlocalise/internal/jobwrite"
	"github.com/jackc/pgx/v5"
)

// Writes to `jobs` record their changes in job_change_events in the same transaction. The rules
// live in internal/jobwrite, which the Lambdas share; see that package.

// trackedJobRow is a job as a change event sees it.
type trackedJobRow = jobwrite.Row

// updateJobsTracked runs `update jobs j set <set> where <where>` in tx and records each change
// of each row it changed. See jobwrite.UpdateTracked.
func updateJobsTracked(ctx context.Context, tx pgx.Tx, actorUserID, set, where string, args ...any) ([]trackedJobRow, error) {
	return jobwrite.UpdateTracked(ctx, tx, actorUserID, set, where, args...)
}

func sameOptionalString(a, b *string) bool {
	return jobwrite.SameOptionalString(a, b)
}
