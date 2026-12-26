package main

import (
	"bufio"
	"bytes"
	"context"
	"fmt"
	"io"
	"os"

	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5/pgxpool"
)

// exportedFile is a finished export, ready to store.
type exportedFile struct {
	body                   io.Reader
	size                   int64
	contentType, extension string
	entries                int
	// remove deletes what the export left on disk.
	remove func()
}

// writeExport writes the entries the filter selects. CSV and TMX go to a temporary file one entry at
// a time: a memory with millions of entries does not fit in the worker's memory. An XLIFF or XLSX
// file is built in memory.
func writeExport(ctx context.Context, pool *pgxpool.Pool, memoryID, format string, filter memoryinterchange.ExportFilter, metadata *memoryinterchange.ExportMetadata) (exportedFile, error) {
	if memoryinterchange.StreamsExport(format) {
		return writeExportToDisk(ctx, pool, memoryID, format, filter, metadata)
	}
	entries := []memoryinterchange.Candidate{}
	if err := eachExportedEntry(ctx, pool, memoryID, filter, func(entry memoryinterchange.Candidate) error {
		entries = append(entries, entry)
		return nil
	}); err != nil {
		return exportedFile{}, err
	}
	file, err := memoryinterchange.SerializeExport(format, entries, metadata)
	return exportedFile{
		body: bytes.NewReader(file.Body), size: int64(len(file.Body)), contentType: file.ContentType, extension: file.Extension,
		entries: len(entries), remove: func() {},
	}, err
}

func writeExportToDisk(ctx context.Context, pool *pgxpool.Pool, memoryID, format string, filter memoryinterchange.ExportFilter, metadata *memoryinterchange.ExportMetadata) (_ exportedFile, err error) {
	sourceLocale := ""
	if format == memoryinterchange.FormatTMX {
		if sourceLocale, err = exportSourceLocale(ctx, pool, memoryID, filter); err != nil {
			return exportedFile{}, err
		}
	}
	file, err := os.CreateTemp("", "memory-export-*."+format)
	if err != nil {
		return exportedFile{}, fmt.Errorf("create export file: %w", err)
	}
	remove := func() {
		_ = file.Close()
		_ = os.Remove(file.Name())
	}
	defer func() {
		if err != nil {
			remove()
		}
	}()
	buffered := bufio.NewWriterSize(file, 1<<20)
	writer, err := memoryinterchange.NewExportWriter(buffered, format, metadata, sourceLocale)
	if err != nil {
		return exportedFile{}, err
	}
	entries := 0
	if err := eachExportedEntry(ctx, pool, memoryID, filter, func(entry memoryinterchange.Candidate) error {
		entries++
		return writer.Write(entry)
	}); err != nil {
		return exportedFile{}, err
	}
	if err := writer.Close(); err != nil {
		return exportedFile{}, fmt.Errorf("write export file: %w", err)
	}
	if err := buffered.Flush(); err != nil {
		return exportedFile{}, fmt.Errorf("write export file: %w", err)
	}
	size, err := file.Seek(0, io.SeekCurrent)
	if err != nil {
		return exportedFile{}, fmt.Errorf("measure export file: %w", err)
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return exportedFile{}, fmt.Errorf("rewind export file: %w", err)
	}
	return exportedFile{body: file, size: size, contentType: writer.ContentType, extension: writer.Extension, entries: entries, remove: remove}, nil
}

func eachExportedEntry(ctx context.Context, pool *pgxpool.Pool, memoryID string, filter memoryinterchange.ExportFilter, each func(memoryinterchange.Candidate) error) error {
	query, args := memoryinterchange.ExportQuery(memoryID, filter)
	rows, err := pool.Query(ctx, query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		entry, err := memoryinterchange.ScanExportRow(rows)
		if err != nil {
			return err
		}
		if err := each(entry); err != nil {
			return err
		}
	}
	return rows.Err()
}

// exportSourceLocale is the source locale the exported entries share, which the start of a TMX file
// names: empty without entries, or TMX_ALL_SOURCE_LANGUAGES when they differ.
func exportSourceLocale(ctx context.Context, pool *pgxpool.Pool, memoryID string, filter memoryinterchange.ExportFilter) (string, error) {
	query, args := memoryinterchange.ExportSourceLocalesQuery(memoryID, filter)
	var first, last string
	if err := pool.QueryRow(ctx, query, args...).Scan(&first, &last); err != nil {
		return "", err
	}
	if first != last {
		return editor_export.TMX_ALL_SOURCE_LANGUAGES, nil
	}
	return first, nil
}
