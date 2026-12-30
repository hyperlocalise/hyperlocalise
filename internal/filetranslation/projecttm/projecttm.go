// Package projecttm reuses a project's translation memory and saved translations before a file
// translation job translates, and saves the job's results into the project and its memory after.
//
// It is a port of the web app's file job code: the prepare side of
// src/workflows/steps/file-translation-pipeline.ts (preparePipelineLocaleStep),
// src/lib/translation/file-locale-memory.ts and file-memory.ts (memory reuse),
// and src/lib/projects/translations/plan-file-pretranslation.ts; and the persist side, persistFileJobTranslations and
// persistFileTranslationMemoryEntries. Keep the two in step.
//
// Unlike the web app, a job here does not load the strings that are already translated: it finds the
// untranslated ones and works on those alone (LoadUntranslated).
//
// Only key-value formats are handled: the HTML copy-source prefills the web app also plans are
// not. Nothing here logs customer text, keys or names.
package projecttm

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// DB reads and writes through a pool, connection or transaction.
type DB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// TxDB is a DB that can open a transaction: a pool, or a transaction, where Begin makes a
// savepoint.
type TxDB interface {
	DB
	Begin(ctx context.Context) (pgx.Tx, error)
}

// WriteBatchSize is how many strings one write takes, as the web app's
// PROJECT_TRANSLATION_WRITE_BATCH_SIZE and FILE_TRANSLATION_MEMORY_WRITE_BATCH_SIZE.
const WriteBatchSize = 500

// The origin of a string's starting text, as file_translation_segments.origin stores it. Jobs no
// longer write OriginProject: a string the project has translated gets no segment.
const (
	OriginMemory  = "memory"
	OriginProject = "project"
	OriginModel   = "model"
	OriginSource  = "source"
)

// SourceEntry is one string of the file: its key and source text.
type SourceEntry struct {
	Key        string
	SourceText string
}

func chunk[T any](items []T, size int) [][]T {
	size = max(size, 1)
	out := make([][]T, 0, (len(items)+size-1)/size)
	for start := 0; start < len(items); start += size {
		out = append(out, items[start:min(start+size, len(items))])
	}
	return out
}

func stringSet(values []string) map[string]struct{} {
	set := make(map[string]struct{}, len(values))
	for _, value := range values {
		set[value] = struct{}{}
	}
	return set
}
