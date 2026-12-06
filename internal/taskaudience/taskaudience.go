// Package taskaudience holds the SQL for tasks given to several people and teams
// (docs/adr/2026-12-05-task-audiences-design.md), shared by go-svc and the public API service.
//
// A task for people can be given to an audience (job_audience_entries) instead of one person,
// with jobs.assignment_mode 'claim' or 'auto'. While nobody owns it, anyone eligible may see it,
// open its page and claim it. For a post-edit or proofread task the audience is the grant, as
// being named owner is; a translate task's claimer must be able to open its project.
//
// The web app keeps the same rule in src/lib/projects/jobs/task-audience.ts. Keep them in step.
package taskaudience

import "fmt"

// JobWorkerRolesSQL lists the workspace roles that work on jobs (jobs:write).
const JobWorkerRolesSQL = `('admin', 'localization_manager', 'developer', 'reviewer', 'translator')`

// FileTaskSQL matches a post-edit or proofread task on a file (aliased j) that is open, or,
// with includeWaiting, waiting for the task before it. Neither belongs to an agent or a provider.
func FileTaskSQL(includeWaiting bool) string {
	status := "j.status = 'waiting_for_review'"
	if includeWaiting {
		status = "(j.status = 'waiting_for_review' or (j.status = 'queued' and j.after_job_id is not null))"
	}
	return `j.kind = 'proofread'
            and (j.assignee_type is null or j.assignee_type <> 'agent')
            and coalesce(j.input_payload->>'sourceFileId', '') <> ''
            and not exists (select 1 from external_job_details vx where vx.job_id = j.id)
            and ` + status
}

// StringsTaskSQL matches a task on chosen strings (aliased j), of several files perhaps. It names
// no file, so its owner cannot reach it through the task and works through project access, as for
// a translate task. Keep in step with stringsTaskSql in task-audience.ts.
const StringsTaskSQL = `(coalesce(j.input_payload->>'sourceFileId', '') = '' and exists (
                      select 1 from translation_job_details tsd where tsd.job_id = j.id and tsd.type = 'keys'))`

// TranslateTaskSQL matches a translate task for a person (aliased j).
const TranslateTaskSQL = `(j.kind = 'translation'
                      and coalesce(j.input_payload->'metadata'->>'workflowTaskStep', '') = 'translate')`

// EligibleOwnerSQL matches a task (aliased j) the person in argument userArg may own.
func EligibleOwnerSQL(userArg int) string {
	return EligibleOwnerSQLFor(fmt.Sprintf("$%d::uuid", userArg))
}

// EligibleOwnerSQLFor matches a task (aliased j) the user expression may own: in its audience,
// directly or through a team they are in now, with a role the entry allows; an active member
// whose role works on jobs; not left out of the task, nor the owner of the task before it when
// the task asks for a different reviewer; and, for a translate task, someone who can open its
// project and is not a vendor. The same rule as eligibilitySql in task-audience.ts.
func EligibleOwnerSQLFor(userExpr string) string {
	return fmt.Sprintf(`exists (
                select 1 from job_audience_entries tae
                join organization_memberships tam
                    on tam.organization_id = j.organization_id and tam.user_id = %[1]s
                where tae.job_id = j.id
                  and (tae.user_id = %[1]s or exists (
                      select 1 from team_memberships tatm
                      where tatm.team_id = tae.team_id and tatm.user_id = %[1]s))
                  and (tae.roles is null or tam.role = any(tae.roles))
                  and tam.role::text in %[2]s
                  and coalesce(tam.workos_membership_id, '') <> ''
                  and tam.workos_membership_id <> 'replacing'
                  and tam.workos_membership_id not like 'replacing:%%'
                  and not (%[1]s = any(j.excluded_user_ids))
                  and not (j.exclude_after_job_owner and exists (
                      select 1 from jobs tpj where tpj.id = j.after_job_id and tpj.owner_user_id = %[1]s))
                  and (not (%[3]s or %[4]s) or (
                      not exists (
                          select 1 from team_memberships tvm join teams tvt on tvt.id = tvm.team_id
                          where tvm.user_id = %[1]s and tvt.organization_id = j.organization_id and tvt.is_vendor)
                      and (tam.role::text in ('admin', 'localization_manager') or exists (
                          select 1 from projects tap join team_memberships tapm on tapm.team_id = tap.team_id
                          where tap.id = j.project_id and tapm.user_id = %[1]s)
                        or exists (
                          select 1 from project_access_grants tag
                          where tag.project_id = j.project_id and tag.role <> 'viewer'
                            and (tag.user_id = %[1]s or exists (
                              select 1 from team_memberships tagm
                              where tagm.team_id = tag.team_id and tagm.user_id = %[1]s))))))
            )`, userExpr, JobWorkerRolesSQL, TranslateTaskSQL, StringsTaskSQL)
}

// TaskSQL matches a task that can have an audience (aliased j): a post-edit or proofread task on
// a file, open or waiting, or an open translate task. Neither belongs to an agent or a provider.
func TaskSQL() string {
	return `((` + FileTaskSQL(true) + `) or (j.status = 'waiting_for_review'
                and (j.assignee_type is null or j.assignee_type <> 'agent')
                and ` + TranslateTaskSQL + `
                and not exists (select 1 from external_job_details tx where tx.job_id = j.id))
            or (j.kind = 'proofread'
                and (j.status = 'waiting_for_review' or (j.status = 'queued' and j.after_job_id is not null))
                and (j.assignee_type is null or j.assignee_type <> 'agent')
                and ` + StringsTaskSQL + `
                and not exists (select 1 from external_job_details tsx where tsx.job_id = j.id)))`
}

// AvailableTaskSQL matches an open or waiting task with an audience that nobody owns yet and
// that the person may claim: their Available list. An `auto` task nobody could be given to has
// become a `claim` task by then.
func AvailableTaskSQL(organizationArg, userArg int) string {
	return fmt.Sprintf(`(j.organization_id = $%d and j.assignment_mode = 'claim' and j.owner_user_id is null
            and %s and %s)`, organizationArg, TaskSQL(), EligibleOwnerSQL(userArg))
}

// VendorTeamSQL is the vendor team a task (aliased j) was given to: the first vendor team in its
// audience, or null.
const VendorTeamSQL = `(select vte.team_id from job_audience_entries vte
                join teams vt on vt.id = vte.team_id
                where vte.job_id = j.id and vt.is_vendor
                order by vte.position, vte.created_at limit 1)`

// ManagedTeamEntrySQL matches an audience entry (aliased mte) of a task (aliased j) for a vendor
// team the person in userArg manages (team role manager), in the workspace in organizationArg.
func ManagedTeamEntrySQL(organizationArg, userArg int) string {
	return fmt.Sprintf(`mte.job_id = j.id and exists (
                select 1 from team_memberships mtm join teams mt on mt.id = mtm.team_id
                where mtm.team_id = mte.team_id and mtm.user_id = $%[2]d and mtm.role = 'manager'
                  and mt.is_vendor and mt.organization_id = $%[1]d)`, organizationArg, userArg)
}

// JSONSQL is a task's audience (aliased j) as a JSON array of {kind, id, name, roles}, in the
// order it was given.
const JSONSQL = `coalesce((
                select jsonb_agg(jsonb_build_object(
                    'kind', tae.kind::text,
                    'id', coalesce(tae.user_id, tae.team_id)::text,
                    'name', case when tae.kind = 'user'
                        then coalesce(nullif(trim(concat_ws(' ', tau.first_name, tau.last_name)), ''), tau.email)
                        else tat.name end,
                    'roles', to_jsonb(tae.roles)
                ) order by tae.position, tae.created_at)
                from job_audience_entries tae
                left join users tau on tau.id = tae.user_id
                left join teams tat on tat.id = tae.team_id
                where tae.job_id = j.id
            ), '[]'::jsonb)`
