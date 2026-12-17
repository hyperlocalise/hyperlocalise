package storedfile

import (
	"bytes"
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	// RoleOutput is the stored_files role of a file a job wrote.
	RoleOutput = "output"
	// SourceKindJobOutput is the stored_files source_kind of a file a job wrote.
	SourceKindJobOutput = "job_output"
	// uniqueViolation is Postgres' unique_violation error code.
	uniqueViolation = "23505"
)

// jobOutputNamespace makes job output IDs from what they are the output of.
var jobOutputNamespace = uuid.MustParse("5c7a1f8e-3c2b-4d6a-9f0e-6b1d2a4c8e10")

// JobOutputInput is a file a translation job wrote for one locale.
type JobOutputInput struct {
	OrganizationID string
	ProjectID      string
	JobID          string
	// RunID is the workflow run that wrote it. With JobID and Locale it names the file, so a retry
	// of the same run finds the file it already wrote instead of writing another.
	RunID       string
	Locale      string
	Filename    string
	ContentType string
	Content     []byte
	// LocationID is where the file is written. Empty means the registry's default.
	LocationID string
}

// JobOutputID is the stored file ID of a job run's output for a locale. The same inputs always
// give the same ID.
func JobOutputID(jobID, runID, locale string) string {
	return "file_" + uuid.NewSHA1(jobOutputNamespace, []byte(jobID+"\x00"+runID+"\x00"+locale)).String()
}

// CreateJobOutput stores a job's output file as the web app's storeOutputFileStep does: role
// output, source kind job_output, no creator, empty metadata. Its ID comes from the job, run and
// locale, so a retried write returns the file the first attempt stored.
func (s *Service) CreateJobOutput(ctx context.Context, input JobOutputInput) (Record, error) {
	if strings.TrimSpace(input.JobID) == "" || strings.TrimSpace(input.RunID) == "" || strings.TrimSpace(input.Locale) == "" {
		return Record{}, ErrInvalidInput
	}
	id := JobOutputID(input.JobID, input.RunID, input.Locale)
	existing, err := s.Load(ctx, input.OrganizationID, id)
	if err == nil {
		return existing, nil
	}
	if !errors.Is(err, ErrNotFound) {
		return Record{}, err
	}
	projectID := input.ProjectID
	jobID := input.JobID
	record, err := s.Create(ctx, CreateInput{
		ID:             id,
		OrganizationID: input.OrganizationID,
		ProjectID:      &projectID,
		SourceJobID:    &jobID,
		Role:           RoleOutput,
		SourceKind:     SourceKindJobOutput,
		Filename:       input.Filename,
		ContentType:    input.ContentType,
		Body:           bytes.NewReader(input.Content),
		Size:           int64(len(input.Content)),
		Metadata:       map[string]any{},
		LocationID:     input.LocationID,
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == uniqueViolation {
		// A concurrent attempt stored it first; Create removed this attempt's object.
		return s.Load(ctx, input.OrganizationID, id)
	}
	return record, err
}
