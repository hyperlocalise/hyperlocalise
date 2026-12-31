package joblifecycle

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// maxIncompletePercent is the most of a locale's strings that may fail for its file to be made
// all the same. Above it the locale has no file.
const maxIncompletePercent = 5

// IncompleteFile is the file of a locale where a few strings failed: those strings hold their
// source text, or are left empty where the format has a place for an untranslated string. The
// locale stays among the job's failed locales, and the file is kept apart from OutputFiles, so
// nothing that delivers a job's files on its own takes it. People download it themselves.
type IncompleteFile struct {
	OutputFile
	FailedCount int `json:"failedCount"`
	TotalCount  int `json:"totalCount"`
}

// AllowsIncompleteFile reports whether few enough of a locale's strings failed to make its file.
func AllowsIncompleteFile(failed, total int) bool {
	return failed > 0 && failed*100 <= total*maxIncompletePercent
}

// earlierIncompleteFiles returns the latest incomplete file any run of the job made for each of
// locales, so a retry that fails or does worse does not take it away. Matches
// loadEarlierIncompleteFiles in earlier-output-files.ts.
func earlierIncompleteFiles(ctx context.Context, db DB, jobID string, locales []string) ([]IncompleteFile, error) {
	if len(locales) == 0 {
		return nil, nil
	}
	rows, err := db.Query(ctx, `
        select distinct on (e.locale) f.id, e.locale, f.filename,
            coalesce((e.payload->>'failedCount')::int, 0), coalesce((e.payload->>'totalCount')::int, 0)
        from job_events e
        join stored_files f on f.id = e.payload->>'fileId' and f.organization_id = e.organization_id
        where e.job_id = $1 and e.type = 'locale_failed' and e.locale = any($2::text[])
        order by e.locale, e.created_at desc, e.id desc`, jobID, locales)
	if err != nil {
		return nil, fmt.Errorf("list incomplete files: %w", err)
	}
	files, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (IncompleteFile, error) {
		var file IncompleteFile
		err := row.Scan(&file.FileID, &file.Locale, &file.Filename, &file.FailedCount, &file.TotalCount)
		return file, err
	})
	if err != nil {
		return nil, fmt.Errorf("read incomplete files: %w", err)
	}
	return files, nil
}
