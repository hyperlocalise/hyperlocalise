package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
	"github.com/jackc/pgx/v5"
)

// The project QA the web app's QA page shows: the check policy, scans (translation_qa_runs) and
// the findings they left (translation_qa_findings). Scans run in the web app; this API reads them.

var errQARunNotFound = fmt.Errorf("%w: QA run", errResourceNotFound)

// qaProjectWideRunSQL matches go-svc's: a scan of the whole project, not one scoped to a job or
// file.
const qaProjectWideRunSQL = "NOT (r.summary ? 'scope')"

type projectQASettings struct {
	// Cadence is off or daily: how often the web app scans the project on its own.
	Cadence string `json:"cadence"`
	// CheckPolicy is the project's per-check settings (enabled, severity, dismissible, locale
	// overrides), or null when the project uses the defaults.
	CheckPolicy json.RawMessage `json:"checkPolicy"`
	LastScanAt  *time.Time      `json:"lastScanAt"`
}

type qaRun struct {
	ID      string `json:"id"`
	Trigger string `json:"trigger"`
	Source  string `json:"source"`
	Status  string `json:"status"`
	// Scoped is a scan of part of the project (a job or a file) rather than all of it.
	Scoped       bool       `json:"scoped"`
	SegmentCount int        `json:"segmentCount"`
	FindingCount int        `json:"findingCount"`
	ErrorCount   int        `json:"errorCount"`
	WarningCount int        `json:"warningCount"`
	ErrorCode    *string    `json:"errorCode"`
	ErrorMessage *string    `json:"errorMessage"`
	StartedAt    *time.Time `json:"startedAt"`
	CompletedAt  *time.Time `json:"completedAt"`
	CreatedAt    time.Time  `json:"createdAt"`
}

type qaFinding struct {
	ID         string  `json:"id"`
	RunID      string  `json:"runId"`
	StringID   *string `json:"stringId"`
	Key        string  `json:"key"`
	SourcePath *string `json:"sourcePath"`
	Locale     string  `json:"locale"`
	CheckType  string  `json:"checkType"`
	Severity   string  `json:"severity"`
	Category   string  `json:"category"`
	// Status is open, ignored or resolved. Only open findings are live issues.
	Status        string   `json:"status"`
	Message       string   `json:"message"`
	RelatedTokens []string `json:"relatedTokens"`
	SourceText    string   `json:"sourceText"`
	TargetText    string   `json:"targetText"`
	// Outdated is a finding whose string or translation has changed since the scan, so it waits
	// for the next scan; the QA completion gate skips it too.
	Outdated  bool      `json:"outdated"`
	CreatedAt time.Time `json:"createdAt"`
}

type qaFindingFilters struct {
	// RunID is the scan to read; empty is the latest successful scan of the whole project.
	RunID     string
	Status    string
	Severity  string
	Locale    string
	CheckType string
	// IncludeOutdated keeps findings whose text changed since the scan.
	IncludeOutdated bool
	Limit           int
	Offset          int
}

func (s *postgresStore) getProjectQASettings(ctx context.Context, actor principal, projectID string) (projectQASettings, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return projectQASettings{}, err
	}
	var settings projectQASettings
	var policy []byte
	if err := s.pool.QueryRow(ctx, `SELECT qa_scan_cadence, qa_check_policy, qa_scan_last_run_at
		FROM projects WHERE organization_id = $1 AND id = $2`, actor.OrganizationID, scope.ID).
		Scan(&settings.Cadence, &policy, &settings.LastScanAt); err != nil {
		return projectQASettings{}, fmt.Errorf("load qa settings: %w", err)
	}
	normalized, err := qapolicy.NormalizeCheckPolicyJSON(policy)
	if err != nil {
		// The web app reads a policy it cannot validate as its defaults; so does this.
		normalized = nil
	}
	settings.CheckPolicy = normalized
	if settings.CheckPolicy == nil {
		settings.CheckPolicy = json.RawMessage("null")
	}
	return settings, nil
}

const qaRunColumns = `r.id::text, r.trigger, r.source, r.status, (r.summary ? 'scope'), r.segment_count, r.finding_count,
	r.error_count, r.warning_count, r.error_code, r.error_message, r.started_at, r.completed_at, r.created_at`

func scanQARun(row rowScanner) (qaRun, error) {
	var item qaRun
	err := row.Scan(&item.ID, &item.Trigger, &item.Source, &item.Status, &item.Scoped, &item.SegmentCount,
		&item.FindingCount, &item.ErrorCount, &item.WarningCount, &item.ErrorCode, &item.ErrorMessage,
		&item.StartedAt, &item.CompletedAt, &item.CreatedAt)
	return item, err
}

func (s *postgresStore) listQARuns(ctx context.Context, actor principal, projectID string, limit, offset int) ([]qaRun, int, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM translation_qa_runs r
		WHERE r.organization_id = $1 AND r.project_id = $2`, actor.OrganizationID, scope.ID).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count qa runs: %w", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT `+qaRunColumns+` FROM translation_qa_runs r
		WHERE r.organization_id = $1 AND r.project_id = $2
		ORDER BY r.created_at DESC, r.id DESC LIMIT $3 OFFSET $4`, actor.OrganizationID, scope.ID, limit, offset)
	if err != nil {
		return nil, 0, fmt.Errorf("list qa runs: %w", err)
	}
	items, err := collectRows(rows, scanQARun)
	return items, total, err
}

func (s *postgresStore) getQARun(ctx context.Context, actor principal, projectID, runID string) (qaRun, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return qaRun{}, err
	}
	if _, err := uuid.Parse(runID); err != nil {
		return qaRun{}, errQARunNotFound
	}
	item, err := scanQARun(s.pool.QueryRow(ctx, `SELECT `+qaRunColumns+` FROM translation_qa_runs r
		WHERE r.organization_id = $1 AND r.project_id = $2 AND r.id = $3`, actor.OrganizationID, scope.ID, runID))
	if errors.Is(err, pgx.ErrNoRows) {
		return qaRun{}, errQARunNotFound
	}
	return item, err
}

// listQAFindings reads one scan's findings: the given run, or the latest successful scan of the
// whole project, the one the Content Editor's QA filter reads. runID is "" when the project has
// no such scan yet.
func (s *postgresStore) listQAFindings(ctx context.Context, actor principal, projectID string, filters qaFindingFilters) ([]qaFinding, int, string, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, projectID)
	if err != nil {
		return nil, 0, "", err
	}
	runID := filters.RunID
	if runID != "" {
		if _, err := uuid.Parse(runID); err != nil {
			return nil, 0, "", errQARunNotFound
		}
		var exists bool
		if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM translation_qa_runs
			WHERE organization_id = $1 AND project_id = $2 AND id = $3)`, actor.OrganizationID, scope.ID, runID).Scan(&exists); err != nil {
			return nil, 0, "", fmt.Errorf("find qa run: %w", err)
		}
		if !exists {
			return nil, 0, "", errQARunNotFound
		}
	} else {
		err := s.pool.QueryRow(ctx, `SELECT r.id::text FROM translation_qa_runs r
			WHERE r.organization_id = $1 AND r.project_id = $2 AND r.status = 'succeeded' AND `+qaProjectWideRunSQL+`
			ORDER BY r.completed_at DESC NULLS LAST, r.created_at DESC LIMIT 1`, actor.OrganizationID, scope.ID).Scan(&runID)
		if errors.Is(err, pgx.ErrNoRows) {
			return []qaFinding{}, 0, "", nil
		}
		if err != nil {
			return nil, 0, "", fmt.Errorf("find latest qa run: %w", err)
		}
	}
	// A finding is outdated once its string's source or its translation no longer reads as the
	// scan saw it, or the string or translation is gone. The scan saw an untranslated string as ''.
	const outdatedSQL = `NOT COALESCE(k.source_text = f.source_text AND COALESCE(t.text, '') = f.target_text, false)`
	where := newSQLFilter("f.organization_id = $1 AND f.project_id = $2 AND f.run_id = $3", actor.OrganizationID, scope.ID, runID)
	if filters.Status != "all" {
		where.add("f.status = ?", filters.Status)
	}
	if filters.Severity != "" {
		where.add("f.severity = ?", filters.Severity)
	}
	if filters.Locale != "" {
		where.add("f.target_locale = ?", filters.Locale)
	}
	if locales, limited := scope.limitedReadLocales(); limited {
		// The owning team works in some languages only: the texts of the others are not theirs to read.
		where.add("f.target_locale = ANY(?::text[])", locales)
	}
	if filters.CheckType != "" {
		where.add("f.check_type = ?", filters.CheckType)
	}
	if !filters.IncludeOutdated {
		where.conditions = append(where.conditions, "NOT ("+outdatedSQL+")")
	}
	const from = `FROM translation_qa_findings f
		LEFT JOIN project_translation_keys k ON k.id = f.translation_key_id
		LEFT JOIN project_translations t ON t.translation_key_id = f.translation_key_id AND t.target_locale = f.target_locale`
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) `+from+` WHERE `+where.sql(), where.args...).Scan(&total); err != nil {
		return nil, 0, "", fmt.Errorf("count qa findings: %w", err)
	}
	pageSQL := where.page(filters.Limit, filters.Offset)
	rows, err := s.pool.Query(ctx, `SELECT f.id::text, f.run_id::text, f.translation_key_id::text, f.key, f.source_path,
			f.target_locale, f.check_type, f.severity, f.category, f.status, f.message, f.related_tokens,
			f.source_text, f.target_text, `+outdatedSQL+`, f.created_at
		`+from+` WHERE `+where.sql()+`
		ORDER BY f.key, f.target_locale, f.check_type, f.id`+pageSQL, where.args...)
	if err != nil {
		return nil, 0, "", fmt.Errorf("list qa findings: %w", err)
	}
	items, err := collectRows(rows, func(row rowScanner) (qaFinding, error) {
		var item qaFinding
		var tokens []byte
		if err := row.Scan(&item.ID, &item.RunID, &item.StringID, &item.Key, &item.SourcePath, &item.Locale,
			&item.CheckType, &item.Severity, &item.Category, &item.Status, &item.Message, &tokens,
			&item.SourceText, &item.TargetText, &item.Outdated, &item.CreatedAt); err != nil {
			return qaFinding{}, err
		}
		if json.Unmarshal(tokens, &item.RelatedTokens) != nil || item.RelatedTokens == nil {
			item.RelatedTokens = []string{}
		}
		return item, nil
	})
	return items, total, runID, err
}
