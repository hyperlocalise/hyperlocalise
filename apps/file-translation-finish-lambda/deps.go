package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/reportcapture"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/storedfile"
	"github.com/jackc/pgx/v5/pgxpool"
)

// resultStore saves a job's finished strings into the project, its memory and Reports.
type resultStore interface {
	PersistProject(ctx context.Context, in projecttm.PersistInput) (projecttm.PersistResult, error)
	PersistMemory(ctx context.Context, in projecttm.MemoryPersistInput) (int, error)
	CaptureCompletions(ctx context.Context, in reportcapture.FileCompletionsInput) error
}

type postgresResults struct {
	pool *pgxpool.Pool
}

func (r *postgresResults) PersistProject(ctx context.Context, in projecttm.PersistInput) (projecttm.PersistResult, error) {
	return projecttm.PersistProjectTranslations(ctx, r.pool, in)
}

func (r *postgresResults) PersistMemory(ctx context.Context, in projecttm.MemoryPersistInput) (int, error) {
	return projecttm.PersistMemoryEntries(ctx, r.pool, in)
}

func (r *postgresResults) CaptureCompletions(ctx context.Context, in reportcapture.FileCompletionsInput) error {
	_, err := reportcapture.CaptureFileCompletions(ctx, r.pool, in)
	return err
}

// sourceFile is the job's source file and its bytes.
type sourceFile struct {
	Filename    string
	ContentType string
	SHA256      string
	Content     []byte
}

var (
	// errSourceNotFound means the job's source file row is gone.
	errSourceNotFound = errors.New("source file not found")
	// errSourceUnavailable means the row is there but its bytes are not.
	errSourceUnavailable = errors.New("source file unavailable")
)

// fileStore reads the job's source file and stores its outputs.
type fileStore interface {
	LoadSource(ctx context.Context, organizationID, storedFileID string) (sourceFile, error)
	// SourceHash is the job's source file's SHA-256, without reading its bytes.
	SourceHash(ctx context.Context, organizationID, storedFileID string) (string, error)
	// StoreOutput stores a locale's output and returns its stored file ID. The ID comes from the
	// job, run and locale, so storing it again returns the first file.
	StoreOutput(ctx context.Context, input storedfile.JobOutputInput) (string, error)
}

// maxSourceBytes bounds the source file read into memory: the project upload limit with room.
const maxSourceBytes = 64 << 20

type storedFiles struct {
	service *storedfile.Service
}

func (f *storedFiles) LoadSource(ctx context.Context, organizationID, storedFileID string) (sourceFile, error) {
	record, err := f.service.Load(ctx, organizationID, storedFileID)
	if errors.Is(err, storedfile.ErrNotFound) {
		return sourceFile{}, errSourceNotFound
	}
	if err != nil {
		return sourceFile{}, fmt.Errorf("load source file: %w", err)
	}
	content, err := f.service.ReadAll(ctx, record, maxSourceBytes)
	if errors.Is(err, objectstore.ErrNotFound) {
		return sourceFile{}, errSourceUnavailable
	}
	if err != nil {
		return sourceFile{}, fmt.Errorf("read source file: %w", err)
	}
	return sourceFile{Filename: record.Filename, ContentType: record.ContentType, SHA256: record.SHA256, Content: content}, nil
}

func (f *storedFiles) SourceHash(ctx context.Context, organizationID, storedFileID string) (string, error) {
	record, err := f.service.Load(ctx, organizationID, storedFileID)
	if err != nil {
		return "", fmt.Errorf("load source file: %w", err)
	}
	return record.SHA256, nil
}

func (f *storedFiles) StoreOutput(ctx context.Context, input storedfile.JobOutputInput) (string, error) {
	record, err := f.service.CreateJobOutput(ctx, input)
	if err != nil {
		return "", fmt.Errorf("store output file: %w", err)
	}
	return record.ID, nil
}

// jobStore moves the job to its outcome.
type jobStore interface {
	IsCancelled(ctx context.Context, jobID string) (bool, error)
	StillOwns(ctx context.Context, jobID, runID string) (bool, error)
	Complete(ctx context.Context, input joblifecycle.CompleteInput) error
	Fail(ctx context.Context, input joblifecycle.FailInput) error
	RecordEvents(ctx context.Context, input joblifecycle.RecordEventsInput) error
}

// lifecycleJobs is the jobStore of joblifecycle.
type lifecycleJobs struct {
	*joblifecycle.Store
}

func (j lifecycleJobs) IsCancelled(ctx context.Context, jobID string) (bool, error) {
	return joblifecycle.IsCancelled(ctx, j.Pool, jobID)
}

func (j lifecycleJobs) StillOwns(ctx context.Context, jobID, runID string) (bool, error) {
	return joblifecycle.StillOwns(ctx, j.Pool, jobID, runID)
}

func (j lifecycleJobs) Fail(ctx context.Context, input joblifecycle.FailInput) error {
	_, err := j.Store.Fail(ctx, input)
	return err
}
