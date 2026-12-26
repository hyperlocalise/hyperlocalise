package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf16"

	"github.com/hyperlocalise/hyperlocalise/internal/reporting"
	"github.com/jackc/pgx/v5"
)

// Job reads the documentation promises on this host: a job's status, the latest finished
// translation of a file, and a task's match-band analysis. go-svc serves the same reads on
// api.hyperlocalise.com (public-jobs.go and public-job-analysis.go there); keep the contracts in
// step.

const (
	latestJobProjectIDMax  = 128
	latestJobSourcePathMax = 2048
	// jobReadTimeLayout is go-svc's publicJobTimeLayout: UTC with milliseconds.
	jobReadTimeLayout = "2006-01-02T15:04:05.000Z"
)

var errLatestJobInvalidQuery = errors.New("invalid latest job query")

// jobStatus is the short form of a job, as go-svc's publicJobStatusEnvelope.
type jobStatus struct {
	ID          string  `json:"id"`
	ProjectID   *string `json:"projectId"`
	Kind        string  `json:"kind"`
	Type        *string `json:"type"`
	Status      string  `json:"status"`
	CreatedAt   string  `json:"createdAt"`
	UpdatedAt   string  `json:"updatedAt"`
	CompletedAt *string `json:"completedAt"`
	LastError   *string `json:"lastError"`
}

type jobAnalysisStep struct {
	Step   string `json:"step"`
	Status string `json:"status"`
	// Some strings have no match band (the memory could not be read), so counts are not exact.
	Incomplete bool   `json:"incomplete"`
	UpdatedAt  string `json:"updatedAt"`
}

type jobAnalysisLocale struct {
	TargetLocale string             `json:"targetLocale"`
	Step         string             `json:"step"`
	Bands        map[string]float64 `json:"bands"`
	Total        float64            `json:"total"`
}

// jobAnalysis is a task's match-band analysis, as go-svc's publicJobAnalysisEnvelope.
type jobAnalysis struct {
	JobID   string              `json:"jobId"`
	Unit    string              `json:"unit"`
	Bands   []string            `json:"bands"`
	Steps   []jobAnalysisStep   `json:"steps"`
	Locales []jobAnalysisLocale `json:"locales"`
}

func formatJobReadTime(t time.Time) string {
	return t.UTC().Format(jobReadTimeLayout)
}

// jobStatusRead answers GET /v1/jobs/{jobId}/status.
func (s apiServer) jobStatusRead(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	jobID, ok := pathID(w, r, "jobId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "jobs:read")
	if !ok {
		return
	}
	item, err := s.store.getJob(r.Context(), p, jobID)
	if err != nil {
		writeJobStoreError(w, err, "get job status")
		return
	}
	var completedAt *string
	if item.CompletedAt != nil {
		formatted := formatJobReadTime(*item.CompletedAt)
		completedAt = &formatted
	}
	writeJSON(w, http.StatusOK, struct {
		Job jobStatus `json:"job"`
	}{jobStatus{
		ID: item.ID, ProjectID: item.ProjectID, Kind: item.Kind, Type: item.Type, Status: item.Status,
		CreatedAt: formatJobReadTime(item.CreatedAt), UpdatedAt: formatJobReadTime(item.UpdatedAt),
		CompletedAt: completedAt, LastError: item.LastError,
	}})
}

// jobLatest answers GET /v1/jobs/latest?projectId=...&sourcePath=...: the newest finished file
// translation of the newest version of a source file.
func (s apiServer) jobLatest(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "jobs:read")
	if !ok {
		return
	}
	projectID, sourcePath, err := parseLatestJobQuery(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_job_payload", "Invalid job payload")
		return
	}
	item, err := s.store.latestJob(r.Context(), p, projectID, sourcePath)
	if errors.Is(err, errProjectNotFound) {
		writeError(w, http.StatusNotFound, "project_not_found", "Project not found")
		return
	}
	if err != nil {
		writeJobStoreError(w, err, "get latest job")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Job job `json:"job"`
	}{item})
}

// jobAnalysisRead answers GET /v1/jobs/{jobId}/analysis?unit=words.
func (s apiServer) jobAnalysisRead(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	jobID, ok := pathID(w, r, "jobId")
	if !ok {
		return
	}
	p, ok := s.authenticateWithStore(w, r, "jobs:read")
	if !ok {
		return
	}
	unit, ok := parseJobAnalysisUnit(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_analysis_query", "Analysis query is invalid")
		return
	}
	analysis, err := s.store.jobAnalysis(r.Context(), p, jobID, unit)
	if err != nil {
		writeJobStoreError(w, err, "get job analysis")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Analysis jobAnalysis `json:"analysis"`
	}{analysis})
}

// parseLatestJobQuery reads exactly one projectId and one sourcePath, as go-svc's
// parseLatestPublicJobQuery, and normalizes the path the way the CLI writes it.
func parseLatestJobQuery(r *http.Request) (string, string, error) {
	values := r.URL.Query()
	if len(values["projectId"]) != 1 || len(values["sourcePath"]) != 1 {
		return "", "", errLatestJobInvalidQuery
	}
	projectID := strings.TrimSpace(values["projectId"][0])
	sourcePath := strings.TrimSpace(values["sourcePath"][0])
	projectLength := len(utf16.Encode([]rune(projectID)))
	pathLength := len(utf16.Encode([]rune(sourcePath)))
	if projectLength < 1 || projectLength > latestJobProjectIDMax || pathLength < 1 || pathLength > latestJobSourcePathMax {
		return "", "", errLatestJobInvalidQuery
	}
	return projectID, normalizeLatestJobSourcePath(sourcePath), nil
}

// normalizeLatestJobSourcePath is go-svc's normalizePublicJobSourcePath.
func normalizeLatestJobSourcePath(sourcePath string) string {
	sourcePath = strings.ReplaceAll(sourcePath, `\`, "/")
	for strings.HasPrefix(sourcePath, "./") {
		sourcePath = sourcePath[2:]
	}
	for strings.Contains(sourcePath, "//") {
		sourcePath = strings.ReplaceAll(sourcePath, "//", "/")
	}
	return sourcePath
}

// parseJobAnalysisUnit reads an optional single unit, words by default.
func parseJobAnalysisUnit(r *http.Request) (string, bool) {
	values, given := r.URL.Query()["unit"]
	if !given {
		return "words", true
	}
	if len(values) != 1 || !slices.Contains(reporting.UnitOptions, values[0]) {
		return "", false
	}
	return values[0], true
}

// latestJob finds the newest succeeded file translation of the newest version at sourcePath, in a
// project the actor can open.
func (s *postgresStore) latestJob(ctx context.Context, actor principal, projectID, sourcePath string) (job, error) {
	if _, err := loadProjectScope(ctx, s.pool, actor, projectID); err != nil {
		return job{}, err
	}
	item, err := scanJob(s.pool.QueryRow(ctx, `SELECT `+jobColumns+jobFrom+`
		WHERE `+jobAccessPredicate(actor)+` AND j.project_id = $3 AND v.source_path = $4
			AND j.kind = 'translation' AND j.status = 'succeeded'
			AND d.type = 'file' AND d.outcome_kind = 'file_result'
		ORDER BY v.created_at DESC, j.created_at DESC
		LIMIT 1`, actor.OrganizationID, actor.UserID, projectID, sourcePath))
	if errors.Is(err, pgx.ErrNoRows) {
		return job{}, errJobNotFound
	}
	if err != nil {
		return job{}, fmt.Errorf("find latest job: %w", err)
	}
	return item, nil
}

// jobAnalysis reads a job's analysis from the same Reports rows as the task's Report tab.
func (s *postgresStore) jobAnalysis(ctx context.Context, actor principal, jobID, unit string) (jobAnalysis, error) {
	if _, err := loadJob(ctx, s.pool, actor, jobID); err != nil {
		return jobAnalysis{}, err
	}
	analysis := jobAnalysis{
		JobID:   jobID,
		Unit:    unit,
		Bands:   slices.Clone(reporting.MatchBucket),
		Steps:   []jobAnalysisStep{},
		Locales: []jobAnalysisLocale{},
	}
	rows, err := s.pool.Query(ctx, `SELECT step, status, incomplete, updated_at
		FROM reporting_task_analyses WHERE organization_id = $1 AND job_id = $2`, actor.OrganizationID, jobID)
	if err != nil {
		return analysis, fmt.Errorf("read job analysis: %w", err)
	}
	now := time.Now()
	for rows.Next() {
		var step jobAnalysisStep
		var updatedAt time.Time
		if err := rows.Scan(&step.Step, &step.Status, &step.Incomplete, &updatedAt); err != nil {
			rows.Close()
			return analysis, fmt.Errorf("scan job analysis: %w", err)
		}
		// Same rule as the Report tab: a pending analysis that has gone quiet has stopped.
		if step.Status == "pending" && now.Sub(updatedAt) > reporting.TaskAnalysisStale {
			step.Status = "failed"
		}
		step.UpdatedAt = formatJobReadTime(updatedAt)
		analysis.Steps = append(analysis.Steps, step)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return analysis, fmt.Errorf("read job analysis: %w", err)
	}
	slices.SortFunc(analysis.Steps, func(a, b jobAnalysisStep) int {
		return slices.Index(reporting.StepOptions, a.Step) - slices.Index(reporting.StepOptions, b.Step)
	})

	words, err := reporting.QueryTaskWords(ctx, s.pool, actor.OrganizationID, jobID, unit)
	if err != nil {
		return analysis, err
	}
	for _, row := range words.Rows {
		// Every band is present, so clients can read a band without checking for it.
		bands := make(map[string]float64, len(reporting.MatchBucket))
		for _, band := range reporting.MatchBucket {
			bands[band] = row.Bands[band]
		}
		analysis.Locales = append(analysis.Locales, jobAnalysisLocale{
			TargetLocale: row.TargetLocale,
			Step:         row.Step,
			Bands:        bands,
			Total:        row.Total,
		})
	}
	return analysis, nil
}
