package main

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

// projects.delivery_requirement: what a translation needs before it leaves the project. The web
// app's lib/projects/delivery/delivery-requirement.ts holds the whole rule and applies it to
// strings; this file applies it to translations saved as whole files, which the public API serves
// from here. Keep the two in step.

// jobOutputHeldMessage answers for a job's own output file, which holds text as the job wrote it,
// before any review. public-api answers the same.
const jobOutputHeldMessage = "This project delivers translations only after review. Download the translated file instead of the job's output."

type deliveryQuerier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

// jobOutputHeldForReview is whether the stored file is a job's own output in a project that
// delivers translations only after review.
func jobOutputHeldForReview(ctx context.Context, db deliveryQuerier, organizationID, fileID string) (bool, error) {
	var held bool
	if err := db.QueryRow(ctx, `
		select exists (
			select 1 from stored_files f
			join projects p on p.id = f.project_id
			where f.id = $1 and f.organization_id = $2 and f.source_kind = 'job_output'
				and p.delivery_requirement <> 'any'
		)`, fileID, organizationID).Scan(&held); err != nil {
		return false, fmt.Errorf("check stored file delivery: %w", err)
	}
	return held, nil
}

func loadDeliveryRequirement(ctx context.Context, db deliveryQuerier, organizationID, projectID string) (string, error) {
	var requirement string
	if err := db.QueryRow(ctx, `
		select delivery_requirement from projects where id = $1 and organization_id = $2`,
		projectID, organizationID).Scan(&requirement); err != nil {
		return "", fmt.Errorf("load delivery requirement: %w", err)
	}
	return requirement, nil
}

// editsAnotherPersonsTranslationSQL is whether the post-edit task j checks another person's work: it
// comes after a translate task that someone else finished, at most 10 jobs back (a job template has
// at most 10 steps). A post-edit of AI text is not a review.
const editsAnotherPersonsTranslationSQL = `exists (
					with recursive earlier(id, depth) as (
						select j.after_job_id, 1
						union all
						select ej.after_job_id, e.depth + 1 from jobs ej join earlier e on ej.id = e.id
						where ej.after_job_id is not null and e.depth < 10
					)
					select 1 from earlier e join jobs tj on tj.id = e.id
					where tj.kind = 'translation'
						and tj.status = 'succeeded'
						and tj.input_payload -> 'metadata' ->> 'workflowTaskStep' = 'translate'
						and tj.assignee_type is distinct from 'agent'
						and tj.owner_user_id <> j.owner_user_id
				)`

// fileVariantDeliverableSQL is whether the project may deliver the saved file w, a row of
// project_image_variants or project_video_variants.
func fileVariantDeliverableSQL(requirement string) string {
	reviews := 0
	switch requirement {
	case nativeproject.DeliveryAny:
		return "true"
	case nativeproject.DeliveryOneReview:
		reviews = 1
	case nativeproject.DeliveryTwoReviews:
		reviews = 2
	}
	if reviews == 0 {
		return "w.status = 'approved'"
	}
	return fmt.Sprintf(`w.status = 'approved' and (
		select count(distinct j.owner_user_id) >= %d
			and max(j.completed_at) >= coalesce(w.reviewed_at, w.updated_at)
		from jobs j
		join translation_job_details d on d.job_id = j.id
		join repository_source_file_versions v on v.id = d.source_file_version_id
		where j.organization_id = w.organization_id
			and j.project_id = w.project_id
			and v.repository_source_file_id = w.repository_source_file_id
			and j.kind = 'proofread'
			and j.status = 'succeeded'
			and (
				coalesce(j.input_payload -> 'metadata' ->> 'workflowTaskStep', '') <> 'edit'
				or `+editsAnotherPersonsTranslationSQL+`
			)
			and j.owner_user_id is not null
			and j.assignee_type is distinct from 'agent'
			and j.completed_at >= w.created_at
			and exists (
				select 1 from jsonb_array_elements_text(
					case when jsonb_typeof(j.input_payload -> 'targetLocales') = 'array'
						then j.input_payload -> 'targetLocales' else '[]'::jsonb end
				) l(locale)
				where lower(replace(l.locale, '_', '-')) = lower(replace(w.target_locale, '_', '-'))
			)
			and not exists (select 1 from translation_job_keys own where own.job_id = j.id)
			and not exists (select 1 from external_job_details x where x.job_id = j.id)
			and not exists (
				select 1 from repository_source_file_versions newer
				where newer.repository_source_file_id = w.repository_source_file_id
					and newer.created_at > j.completed_at
					and newer.created_at <= coalesce(w.reviewed_at, w.updated_at)
			)
	)`, reviews)
}
