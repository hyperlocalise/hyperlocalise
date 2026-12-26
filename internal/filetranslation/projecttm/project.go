package projecttm

import (
	"context"
	"errors"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/jackc/pgx/v5"
)

// defaultBranch is the project branch a file job falls back to.
const defaultBranch = "main"

// excludeCalloutFenceKeysSQL leaves out the Markdown callout fence keys the editor hides
// (excludeMarkdownCalloutFenceKeys). k is project_translation_keys.
const excludeCalloutFenceKeysSQL = `(
	(k.key not like 'md.%' and k.key not like 'frontmatter/%')
	or (trim(k.source_text) <> ':::' and trim(k.source_text) not like ':::callout%')
)`

// ResolveJobSourceFileID finds the project file a file job translates: the file of the source
// version bound on the job (the version branch the user translated) when it is in this project,
// otherwise the file at sourcePath on the default branch (resolveFileJobSourceFileId). ok is false
// when there is none.
func ResolveJobSourceFileID(ctx context.Context, db DB, organizationID, projectID, jobID, sourcePath string) (string, bool, error) {
	var fileID string
	err := db.QueryRow(ctx, `
		select v.repository_source_file_id::text
		from translation_job_details d
		join repository_source_file_versions v on v.id = d.source_file_version_id
		where d.job_id = $1 and v.organization_id = $2 and v.project_id = $3
		limit 1`, jobID, organizationID, projectID).Scan(&fileID)
	if err == nil {
		return fileID, true, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", false, err
	}
	return sourceFileByPath(ctx, db, organizationID, projectID, sourcePath, defaultBranch)
}

func sourceFileByPath(ctx context.Context, db DB, organizationID, projectID, sourcePath, branch string) (string, bool, error) {
	var fileID string
	err := db.QueryRow(ctx, `
		select id::text from repository_source_files
		where organization_id = $1 and project_id = $2 and source_path = $3 and branch_name = $4
		limit 1`, organizationID, projectID, sourcePath, branch).Scan(&fileID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return fileID, true, nil
}

// ProjectPrefillInput is one language of a file job filled from the project's saved translations.
type ProjectPrefillInput struct {
	OrganizationID string
	ProjectID      string
	SourcePath     string
	TargetLocale   string
	// JobID picks the file bound on the job (ResolveJobSourceFileID). Empty, the file at
	// SourcePath on the default branch.
	JobID string
}

// ProjectPrefill is what the project's saved translations fill.
type ProjectPrefill struct {
	// Prefilled is the saved translation of each key it fills. A hidden key with no translation
	// keeps its source text, so it is written to the file unchanged.
	Prefilled map[string]string
	// RetryKeys hold a draft that copies a multi-word source; the memory or the model fills them.
	RetryKeys []string
	// ApprovedKeys are filled with an approved translation, which jobs keep as it is.
	ApprovedKeys []string
	// WaitingKeys have no translation and wait for their source text to be approved, so the job
	// leaves them alone (internal/sourcereview).
	WaitingKeys []string
	// LoadedKeyCount is how many of the file's keys were read; TranslatedKeyCount how many of
	// them a translation filled.
	LoadedKeyCount     int
	TranslatedKeyCount int
}

// LoadProjectPrefill reads the project's saved translations of the job's file in one language as
// prefills (loadAsPrefilledEntries for a file job). A translation fills its key unless it is
// empty or rejected; a needs-review draft that copies a multi-word source is left for retry.
func LoadProjectPrefill(ctx context.Context, db DB, in ProjectPrefillInput) (ProjectPrefill, error) {
	prefill := ProjectPrefill{Prefilled: map[string]string{}, RetryKeys: []string{}, ApprovedKeys: []string{}, WaitingKeys: []string{}}
	var (
		fileID string
		found  bool
		err    error
	)
	if strings.TrimSpace(in.JobID) != "" {
		fileID, found, err = ResolveJobSourceFileID(ctx, db, in.OrganizationID, in.ProjectID, strings.TrimSpace(in.JobID), in.SourcePath)
	} else {
		fileID, found, err = sourceFileByPath(ctx, db, in.OrganizationID, in.ProjectID, in.SourcePath, defaultBranch)
	}
	if err != nil || !found {
		return prefill, err
	}
	rows, err := db.Query(ctx, `
		select k.key, k.source_text, k.is_hidden, `+sourcereview.AwaitsSQL("k")+`, t.text, t.status::text
		from project_translation_keys k
		left join project_translations t on t.translation_key_id = k.id
			and t.organization_id = $1 and t.project_id = $2 and t.target_locale = $4
		where k.organization_id = $1 and k.project_id = $2 and k.repository_source_file_id = $3
			and `+excludeCalloutFenceKeysSQL,
		in.OrganizationID, in.ProjectID, fileID, in.TargetLocale)
	if err != nil {
		return prefill, err
	}
	defer rows.Close()
	for rows.Next() {
		var (
			row          projectKeyRow
			text, status *string
		)
		if err := rows.Scan(&row.key, &row.sourceText, &row.hidden, &row.waiting, &text, &status); err != nil {
			return prefill, err
		}
		if text != nil {
			row.text = *text
		}
		if status != nil {
			row.status = *status
		}
		prefill.add(row)
	}
	return prefill, rows.Err()
}

type projectKeyRow struct {
	key        string
	sourceText string
	hidden     bool
	waiting    bool
	// text and status are the translation's; status is empty when there is none.
	text   string
	status string
}

func (p *ProjectPrefill) add(row projectKeyRow) {
	p.LoadedKeyCount++
	canPrefill := shouldPrefill(row.text, row.status)
	if row.hidden {
		if canPrefill {
			p.fill(row)
		} else {
			p.Prefilled[row.key] = row.sourceText
		}
		return
	}
	if row.waiting && !canPrefill {
		p.WaitingKeys = append(p.WaitingKeys, row.key)
		return
	}
	retry := !row.waiting && canPrefill && row.status == "needs_review" && isSameAsSource(row.sourceText, row.text)
	if retry {
		p.RetryKeys = append(p.RetryKeys, row.key)
		return
	}
	if canPrefill {
		p.fill(row)
	}
}

func (p *ProjectPrefill) fill(row projectKeyRow) {
	p.Prefilled[row.key] = row.text
	p.TranslatedKeyCount++
	if row.status == "approved" {
		p.ApprovedKeys = append(p.ApprovedKeys, row.key)
	}
}

// shouldPrefill: a translation fills its key unless it is rejected or blank
// (shouldPrefillTranslation).
func shouldPrefill(text, status string) bool {
	if status == "rejected" {
		return false
	}
	return strings.TrimSpace(text) != ""
}
