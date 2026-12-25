package main

import (
	"context"
	"fmt"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/jackc/pgx/v5"
)

// sourceReviewHandler says how many strings of a branch wait for their source text to be approved
// (internal/sourcereview), for the project overview.
func (api *projectAPI) sourceReviewHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	branch, err := parseProgressBranch(r)
	if err != nil {
		return nil, 0, err
	}
	behavior, err := loadContentEditorBehavior(r.Context(), api.pool, projectID, actor)
	if isNoRows(err) {
		return nil, 0, projectNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("get project source review: %w", err)
	}
	waiting, blocks := 0, false
	if behavior.sourceReviewRequired {
		if err := api.pool.QueryRow(r.Context(), `
			select count(*)::int
			from project_translation_keys k
			join repository_source_files f on f.id = k.repository_source_file_id and not f.is_hidden
			where k.organization_id = $1 and k.project_id = $2 and k.branch_name = $3
				and `+sourcereview.UnapprovedSQL("k"),
			actor.organizationID, projectID, branch).Scan(&waiting); err != nil {
			return nil, 0, fmt.Errorf("count strings waiting for source review: %w", err)
		}
	}
	if waiting > 0 {
		if err := api.pool.QueryRow(r.Context(), `
			select not exists (
				select 1
				from project_translation_keys k
				join projects p on p.id = k.project_id
				join repository_source_files f on f.id = k.repository_source_file_id and not f.is_hidden
				cross join lateral jsonb_array_elements_text(p.target_locales) as target(locale)
				where k.organization_id = $1 and k.project_id = $2 and k.branch_name = $3
					and k.source_approved_at is not null and not k.is_hidden and not k.plural_target_only
					and btrim(k.source_text) <> ''
					and not exists (
						select 1 from project_translations t
						where t.translation_key_id = k.id and t.target_locale = target.locale and btrim(t.text) <> ''
					)
			)`,
			actor.organizationID, projectID, branch).Scan(&blocks); err != nil {
			return nil, 0, fmt.Errorf("find approved strings left to translate: %w", err)
		}
	}
	return map[string]any{"sourceReview": map[string]any{
		"required":     behavior.sourceReviewRequired,
		"waitingCount": waiting,
		// Every string left to translate waits, so there is nothing to start.
		"blocksTranslation": blocks,
		"canReview":         behavior.canReviewSource(actor),
	}}, http.StatusOK, nil
}

// refuseJobWaitingForSourceReview refuses AI translation that would have nothing to translate: every
// string it could take waits for its source text to be approved. A file with some strings approved
// goes ahead, and the job leaves the others out. together is true for one job over all the files.
func (api *projectAPI) refuseJobWaitingForSourceReview(ctx context.Context, projectID, branch string, files []nativejob.SourceStoredFile, together bool) error {
	if branch = nativejob.NormalizeBranchName(branch); branch == "" {
		branch = "main"
	}
	ids := make([]string, len(files))
	for i := range files {
		ids[i] = files[i].ID
	}
	rows, err := api.pool.Query(ctx, `
		select bool_and(`+sourcereview.AwaitsSQL("k")+`)
		from project_translation_keys k
		where k.project_id = $1 and k.branch_name = $2 and not k.is_hidden and not k.plural_target_only
			and btrim(k.source_text) <> '' and `+editorCatExcludeCalloutFenceSQL("k")+`
			and k.repository_source_file_id in (
				select v.repository_source_file_id from repository_source_file_versions v
				join repository_source_files sf on sf.id = v.repository_source_file_id
				where v.project_id = $1 and sf.branch_name = $2 and v.stored_file_id = any($3::text[])
			)
		group by k.repository_source_file_id`, projectID, branch, ids)
	if err != nil {
		return fmt.Errorf("check source review of job files: %w", err)
	}
	waits, err := pgx.CollectRows(rows, pgx.RowTo[bool])
	if err != nil {
		return fmt.Errorf("check source review of job files: %w", err)
	}
	waiting := 0
	for _, all := range waits {
		if all {
			waiting++
		}
	}
	if waiting == 0 || (together && waiting < len(waits)) {
		return nil
	}
	return projectFailure(http.StatusConflict, sourcereview.PendingCode,
		"The source text of these files waits for review. Approve it in the content editor, then translate.")
}
