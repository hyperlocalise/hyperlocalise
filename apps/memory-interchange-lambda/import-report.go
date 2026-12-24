package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5"
)

// skipReasonChangedMeanwhile: someone edited, added or deleted the entry while the import ran.
const skipReasonChangedMeanwhile = "changed_meanwhile"

// storeImportReport writes the list of every change next to the uploaded file and tells whether it
// worked. The import does not depend on it: without the list, the page offers no download.
func storeImportReport(
	ctx context.Context,
	store objectstore.Store,
	memoryID, attemptID string,
	changes []memoryinterchange.PlannedImport,
	parserIssues []memoryinterchange.Issue,
	options memoryinterchange.ImportOptions,
) bool {
	if err := putImportReport(ctx, store, memoryID, attemptID, changes, parserIssues, options); err != nil {
		slog.WarnContext(ctx, "memory_import_report_not_stored", servicelog.ErrorAttrs(err)...)
		return false
	}
	return true
}

func putImportReport(
	ctx context.Context,
	store objectstore.Store,
	memoryID, attemptID string,
	changes []memoryinterchange.PlannedImport,
	parserIssues []memoryinterchange.Issue,
	options memoryinterchange.ImportOptions,
) (err error) {
	// The list can be larger than the upload, so it goes through a file and not through memory.
	file, err := os.CreateTemp("", "memory-import-report-*.csv")
	if err != nil {
		return fmt.Errorf("create report file: %w", err)
	}
	defer func() {
		_ = file.Close()
		_ = os.Remove(file.Name())
	}()
	if err := memoryinterchange.WriteImportReport(file, changes, parserIssues, options); err != nil {
		return fmt.Errorf("write report: %w", err)
	}
	size, err := file.Seek(0, 1)
	if err != nil {
		return fmt.Errorf("measure report: %w", err)
	}
	if _, err := file.Seek(0, 0); err != nil {
		return fmt.Errorf("rewind report: %w", err)
	}
	if _, err := store.Put(ctx, objectstore.PutInput{
		Key: memoryinterchange.ImportReportKey(memoryID, attemptID), Body: file, Size: size, ContentType: "text/csv; charset=utf-8",
	}); err != nil {
		return fmt.Errorf("store report: %w", err)
	}
	return nil
}

// savedByReviewStatus counts the entries the import wrote, by the review status they have now.
func savedByReviewStatus(ctx context.Context, tx pgx.Tx, memoryID, attemptID string) (map[string]int, error) {
	rows, err := tx.Query(ctx, `select review_status::text, count(*)::int from memory_entries where memory_id=$1 and import_batch_id=$2 group by review_status`, memoryID, attemptID)
	if err != nil {
		return nil, err
	}
	saved := map[string]int{}
	var status string
	var count int
	_, err = pgx.ForEachRow(rows, []any{&status, &count}, func() error {
		saved[status] = count
		return nil
	})
	return saved, err
}
