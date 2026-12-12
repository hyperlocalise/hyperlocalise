package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qaenforce"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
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
		if input.maxLength != nil && *input.maxLength > 0 {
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
