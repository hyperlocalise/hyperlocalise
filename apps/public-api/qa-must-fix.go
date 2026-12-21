package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qaenforce"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
	"github.com/jackc/pgx/v5"
)

var (
	errQAMustFixFailed   = errors.New("translation fails a must-fix QA check")
	errApprovalForbidden = errors.New("changing an approved translation needs translations:approve")
)

// mustFixRow is one translation text to check against the project's must-fix QA checks.
type mustFixRow struct {
	keyID  string
	locale string
	text   string
	// ignoreMaxLength checks the row without the string's character limit, for an import that
	// was asked to accept text over the limit.
	ignoreMaxLength bool
}

type mustFixKeyInput struct {
	sourceText          string
	sourcePath          string
	maxLength           *int
	messageFormat       string
	placeholderPatterns []string
}

// mustFixFailures runs the checks the project's QA policy makes must fix on each row, as the
// editor's save gate does. It returns the indexes of the rows that fail, with their first failure.
func mustFixFailures(ctx context.Context, tx pgx.Tx, organizationID, projectID string, rows []mustFixRow) (map[int]qaenforce.Violation, error) {
	if len(rows) == 0 {
		return nil, nil
	}
	var policy []byte
	if err := tx.QueryRow(ctx, `SELECT qa_check_policy FROM projects WHERE organization_id = $1 AND id = $2`,
		organizationID, projectID).Scan(&policy); err != nil {
		return nil, fmt.Errorf("load qa policy: %w", err)
	}
	if len(policy) == 0 {
		return nil, nil
	}
	keyIDs := make([]string, 0, len(rows))
	seen := map[string]bool{}
	for _, row := range rows {
		if !seen[row.keyID] {
			seen[row.keyID] = true
			keyIDs = append(keyIDs, row.keyID)
		}
	}
	queried, err := tx.Query(ctx, `SELECT k.id, k.source_text, COALESCE(f.source_path, ''), k.max_length,
			COALESCE(f.message_format, 'auto'), `+segmentvalidate.EffectivePlaceholderPatternsSQL("f.placeholder_patterns", "k.project_id")+`
		FROM project_translation_keys k
		LEFT JOIN repository_source_files f ON f.id = k.repository_source_file_id
			AND f.organization_id = k.organization_id AND f.project_id = k.project_id
		WHERE k.organization_id = $1 AND k.project_id = $2 AND k.id = ANY($3::uuid[])`,
		organizationID, projectID, keyIDs)
	if err != nil {
		return nil, fmt.Errorf("load qa inputs: %w", err)
	}
	inputs := map[string]mustFixKeyInput{}
	for queried.Next() {
		var id string
		var input mustFixKeyInput
		if err := queried.Scan(&id, &input.sourceText, &input.sourcePath, &input.maxLength,
			&input.messageFormat, &input.placeholderPatterns); err != nil {
			queried.Close()
			return nil, fmt.Errorf("scan qa inputs: %w", err)
		}
		inputs[id] = input
	}
	if err := queried.Err(); err != nil {
		return nil, fmt.Errorf("read qa inputs: %w", err)
	}
	failures := map[int]qaenforce.Violation{}
	for i, row := range rows {
		input, ok := inputs[row.keyID]
		if !ok {
			continue
		}
		limit := 0
		if input.maxLength != nil && *input.maxLength > 0 && !row.ignoreMaxLength {
			limit = *input.maxLength
		}
		violations := qaenforce.Check(policy, segmentvalidate.Request{
			SourceText:          input.sourceText,
			TargetText:          row.text,
			SourcePath:          input.sourcePath,
			MaxLength:           limit,
			TargetLocale:        row.locale,
			MessageFormat:       segmentvalidate.ParseMessageFormat(input.messageFormat),
			PlaceholderPatterns: input.placeholderPatterns,
		})
		if len(violations) > 0 {
			failures[i] = violations[0]
		}
	}
	return failures, nil
}

// mustFixFindingsError refuses to complete a task while must-fix QA findings are open on it.
type mustFixFindingsError struct {
	Count int
}

func (e mustFixFindingsError) Error() string {
	return fmt.Sprintf("%d open must-fix QA findings", e.Count)
}

// taskFileJoinSQL joins a job (aliased j) to the file it was made for, as sf: the version saved on
// the job, or else the newest version of its stored source file on its branch. It is go-svc's
// taskFileJoinSQL (vendor-access.go); keep them in step.
const taskFileJoinSQL = `JOIN translation_job_details tjd ON tjd.job_id = j.id
	JOIN repository_source_file_versions tv ON tv.id = COALESCE(tjd.source_file_version_id, (
			SELECT fv.id
			FROM repository_source_file_versions fv
			JOIN repository_source_files ff ON ff.id = fv.repository_source_file_id
			WHERE fv.organization_id = j.organization_id AND fv.project_id = j.project_id
				AND fv.stored_file_id = j.input_payload->>'sourceFileId'
				AND ff.branch_name = COALESCE(NULLIF(j.input_payload->>'branch', ''), 'main')
			ORDER BY fv.created_at DESC, fv.id DESC
			LIMIT 1))
		AND tv.organization_id = j.organization_id AND tv.project_id = j.project_id
	JOIN repository_source_files sf ON sf.id = tv.repository_source_file_id`

// countOpenMustFixFindings counts the open findings from must-fix QA checks on a task's file and
// languages, as go-svc's countOpenMustFixFindings and the web app's qa-completion-gate.ts do. A
// finding counts only while its source and translation still read as the scan saw them, and each
// string, language and check counts once. A task with no file has none.
func countOpenMustFixFindings(ctx context.Context, tx pgx.Tx, organizationID, jobID, projectID string, targetLocales []string) (int, error) {
	var raw []byte
	if err := tx.QueryRow(ctx, `SELECT qa_check_policy FROM projects WHERE id = $1 AND organization_id = $2`,
		projectID, organizationID).Scan(&raw); err != nil {
		return 0, fmt.Errorf("read QA check policy: %w", err)
	}
	policy := map[string]qapolicy.CheckSetting{}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &policy); err != nil {
			return 0, fmt.Errorf("decode QA check policy: %w", err)
		}
	}
	var checks, locales []string
	for check, setting := range policy {
		for _, locale := range targetLocales {
			if setting.MustFix(locale) {
				checks = append(checks, check)
				locales = append(locales, locale)
			}
		}
	}
	if len(checks) == 0 {
		return 0, nil
	}
	var count int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM (
			SELECT DISTINCT f.translation_key_id, f.target_locale, f.check_type
			FROM jobs j
			`+taskFileJoinSQL+`
			JOIN project_translation_keys k ON k.repository_source_file_id = sf.id
			JOIN translation_qa_findings f ON f.translation_key_id = k.id
				AND f.organization_id = j.organization_id AND f.project_id = j.project_id AND f.status = 'open'
			JOIN unnest($3::text[], $4::text[]) AS blocking(check_type, locale)
				ON blocking.check_type = f.check_type AND blocking.locale = f.target_locale
			JOIN project_translations t ON t.translation_key_id = f.translation_key_id
				AND t.target_locale = f.target_locale
			WHERE j.id = $1 AND j.organization_id = $2
				AND k.source_text = f.source_text AND t.text = f.target_text
		) findings`, jobID, organizationID, checks, locales).Scan(&count); err != nil {
		return 0, fmt.Errorf("count must-fix findings: %w", err)
	}
	return count, nil
}
