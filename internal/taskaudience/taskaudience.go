// Package taskaudience holds the SQL for tasks given to several people and teams
// (docs/adr/2026-12-05-task-audiences-design.md), shared by go-svc and the public API service.
//
// A task for people can be given to an audience (job_audience_entries) instead of one person,
// with jobs.assignment_mode 'claim' or 'auto'. While nobody owns it, anyone eligible may see it,
// open its page and claim it. For a translate, post-edit or proofread task on a file the
// audience is the grant, as being named owner is; the claimer of a task on chosen strings must
// be able to open its project.
//
// The web app keeps the same rule in src/lib/projects/jobs/task-audience.ts. Keep them in step.
package taskaudience

import "fmt"

// JobWorkerRolesSQL lists the workspace roles that work on jobs (jobs:write).
const JobWorkerRolesSQL = `('admin', 'localization_manager', 'developer', 'reviewer', 'translator')`

// FileTaskStepSQL matches the kind and status of a task for people (aliased j): a post-edit or
// proofread task, both stored as proofread jobs, that is open or, with includeWaiting, waiting
// for the task before it; or an open translate task. A translate task is a translation job whose
// stored step is translate, which any caller can set, so it only counts while it waits for
// review: no AI translation job is ever in that status. It never waits for an earlier task.
// It says nothing of the job's file, owner or provider. The same rule as openFileTaskWhere in
// the web app's open-file-task.ts and isFileTaskForPeople in job-owner.ts.
func FileTaskStepSQL(includeWaiting bool) string {
	status := "j.status = 'waiting_for_review'"
	if includeWaiting {
		status = "(j.status = 'waiting_for_review' or (j.status = 'queued' and j.after_job_id is not null))"
	}
	return `((j.kind = 'proofread' and ` + status + `)
                or (j.kind = 'translation' and j.status = 'waiting_for_review'
                    and coalesce(j.input_payload->'metadata'->>'workflowTaskStep', '') = 'translate'))`
}

// FileTaskSQL matches a translate, post-edit or proofread task on a file (aliased j) that is
// open, or, with includeWaiting, a post-edit or proofread task waiting for the task before it
// (FileTaskStepSQL). Neither belongs to an agent or a provider.
func FileTaskSQL(includeWaiting bool) string {
	return FileTaskStepSQL(includeWaiting) + `
            and (j.assignee_type is null or j.assignee_type <> 'agent')
            and coalesce(j.input_payload->>'sourceFileId', '') <> ''
            and not exists (select 1 from external_job_details vx where vx.job_id = j.id)`
}

// FileJoinSQL joins a job (aliased j) to the one file it is on: the file, on its branch, of the
// upload the job was made for. A stored file can have uploads on several branches (creating or
// merging a branch copies them), so the stored file id alone does not name a branch. A job saved
// without that upload falls back to an upload of its stored file on the job's own branch. The
// file is the same whatever upload names it, and the editor opens its latest one. Keep in step
// with `taskFileVersionIdSql` in apps/hyperlocalise-web/src/lib/projects/jobs/task-access.ts.
const FileJoinSQL = `join translation_job_details tjd on tjd.job_id = j.id
        join repository_source_file_versions tv on tv.id = coalesce(tjd.source_file_version_id, (
                select fv.id
                from repository_source_file_versions fv
                join repository_source_files ff on ff.id = fv.repository_source_file_id
                where fv.organization_id = j.organization_id and fv.project_id = j.project_id
                    and fv.stored_file_id = j.input_payload->>'sourceFileId'
                    and ff.branch_name = coalesce(nullif(j.input_payload->>'branch', ''), 'main')
                order by fv.created_at desc, fv.id desc
                limit 1))
            and tv.organization_id = j.organization_id and tv.project_id = j.project_id
        join repository_source_files sf on sf.id = tv.repository_source_file_id`

// OwnedTaskKeysSQL selects, by id, which of the keys in $5 (a uuid array) an open task owned by
// the user ($3) covers in the language ($4), in the organization ($1) and project ($2): a task on
// a file covers every string of the file, a task on chosen strings covers those strings. Someone
// whose workspace role is translator may only write to these. It reads the person's open tasks
// once, however many keys it is asked about: an editor queue asks about a whole page. Keep in step
// with taskRuleAllowsStringWrite in the web app's translator-task-strings.ts.
func OwnedTaskKeysSQL() string {
	return `with open_task as (
            select j.id from jobs j
            where j.organization_id = $1 and j.project_id = $2 and j.owner_user_id = $3::uuid
                and ` + FileTaskStepSQL(false) + `
                and (j.assignee_type is null or j.assignee_type <> 'agent')
                and not exists (select 1 from external_job_details x where x.job_id = j.id)
                and exists (
                    select 1 from jsonb_array_elements_text(coalesce(j.input_payload->'targetLocales', '[]'::jsonb)) tl(locale)
                    where lower(replace(btrim(tl.locale), '_', '-')) = lower(replace(btrim($4::text), '_', '-')))
        )
        select jk.translation_key_id::text
        from translation_job_keys jk
        join open_task on open_task.id = jk.job_id
        where jk.translation_key_id = any($5::uuid[])
        union
        select wk.id::text
        from open_task
        join jobs j on j.id = open_task.id
        ` + FileJoinSQL + `
        join project_translation_keys wk on wk.repository_source_file_id = sf.id
        where wk.id = any($5::uuid[])
            and coalesce(j.input_payload->>'sourceFileId', '') <> ''`
}

// OpenTaskOwnersSQL lists who has an open task on a string or a whole file, oldest task first: the
// owner, the task, and whether the task is on a file, which its owner can open without the project.
// It takes the organization ($1), the project ($2), the language ($3), the string's id or an empty
// text for a whole file ($4), and the file's id ($5). Which strings a task covers is the rule of
// OwnedTaskKeysSQL.
func OpenTaskOwnersSQL() string {
	return `with open_task as (
            select j.id from jobs j
            where j.organization_id = $1 and j.project_id = $2 and j.owner_user_id is not null
                and ` + FileTaskStepSQL(false) + `
                and (j.assignee_type is null or j.assignee_type <> 'agent')
                and not exists (select 1 from external_job_details x where x.job_id = j.id)
                and exists (
                    select 1 from jsonb_array_elements_text(coalesce(j.input_payload->'targetLocales', '[]'::jsonb)) tl(locale)
                    where lower(replace(btrim(tl.locale), '_', '-')) = lower(replace(btrim($3::text), '_', '-')))
        ), covering_task as (
            select jk.job_id as id
            from translation_job_keys jk
            join open_task on open_task.id = jk.job_id
            where jk.translation_key_id = nullif($4::text, '')::uuid
            union
            select j.id
            from open_task
            join jobs j on j.id = open_task.id
            ` + FileJoinSQL + `
            where sf.id = nullif($5::text, '')::uuid
                and coalesce(j.input_payload->>'sourceFileId', '') <> ''
        )
        select j.owner_user_id::text, j.id::text, coalesce(j.input_payload->>'sourceFileId', '') <> ''
        from covering_task
        join jobs j on j.id = covering_task.id
        order by j.created_at, j.id`
}

// OwnedFileTaskOfKeySQL selects the id of an open task on a file, owned by the user ($3), through
// which they open the string ($5) in the language ($4), in the organization ($1) and project ($2),
// and that language. When $4 is null, it is the first language of their oldest such task.
// Keep in step with findOwnedFileTaskOfString in the web app's task-access.ts.
func OwnedFileTaskOfKeySQL() string {
	return `select j.id, task_locale.locale
        from jobs j
        ` + FileJoinSQL + `
        join project_translation_keys wk on wk.repository_source_file_id = sf.id
        cross join lateral (
            select btrim(tl.locale) as locale
            from jsonb_array_elements_text(coalesce(j.input_payload->'targetLocales', '[]'::jsonb))
                with ordinality tl(locale, nth)
            where $4::text is null or btrim(tl.locale) = $4::text
            order by tl.nth
            limit 1) task_locale
        where j.organization_id = $1 and j.project_id = $2 and j.owner_user_id = $3::uuid
            and wk.id = $5::uuid
            and ` + FileTaskSQL(false) + `
        order by j.created_at, j.id
        limit 1`
}

// StringsTaskSQL matches a task on chosen strings (aliased j), of several files perhaps. It names
// no file, so its owner cannot reach it through the task and works through project access, as for
// a translate task. Keep in step with stringsTaskSql in task-audience.ts.
const StringsTaskSQL = `(coalesce(j.input_payload->>'sourceFileId', '') = '' and exists (
                      select 1 from translation_job_details tsd where tsd.job_id = j.id and tsd.type = 'keys'))`

// TranslateTaskSQL matches a translate task for a person (aliased j).
const TranslateTaskSQL = `(j.kind = 'translation'
                      and coalesce(j.input_payload->'metadata'->>'workflowTaskStep', '') = 'translate')`

// translateTaskWithoutFileSQL matches a translate task that names no file (aliased j): its owner
// cannot reach it through the task and works through project access. A translate task on a file
// is reached through the task, as a post-edit or proofread task is.
const translateTaskWithoutFileSQL = `(` + TranslateTaskSQL + `
                      and coalesce(j.input_payload->>'sourceFileId', '') = '')`

// CoversTaskLocalesSQLFor matches when the user expression may work in every target language of
// a task (aliased j, input_payload.targetLocales): they see the whole project (a role that sees
// every project, or the project's team), they reach it through no project access grant, or one of
// their grants covers every language, by an empty list or by naming each (compared
// case-insensitively, with _ as -). Someone shared a project only for French is not given its
// German task. The same rule as coversTaskLocalesSql in task-audience.ts.
func CoversTaskLocalesSQLFor(userExpr, roleExpr string) string {
	grantOf := `tlg.project_id = j.project_id and (tlg.user_id = %[1]s or exists (
                          select 1 from team_memberships tlgm
                          where tlgm.team_id = tlg.team_id and tlgm.user_id = %[1]s))`
	return fmt.Sprintf(`(%[2]s in ('admin', 'localization_manager')
                  or exists (
                      select 1 from projects tlp join team_memberships tlpm on tlpm.team_id = tlp.team_id
                      where tlp.id = j.project_id and tlpm.user_id = %[1]s)
                  or not exists (select 1 from project_access_grants tlg where `+grantOf+`)
                  or exists (
                      select 1 from project_access_grants tlg
                      where `+grantOf+`
                        and (cardinality(tlg.locales) = 0 or not exists (
                            select 1 from jsonb_array_elements_text(case
                                when jsonb_typeof(j.input_payload->'targetLocales') = 'array'
                                then j.input_payload->'targetLocales' else '[]'::jsonb end) tlt(locale)
                            where not exists (
                                select 1 from unnest(tlg.locales) tll(locale)
                                where lower(replace(tll.locale, '_', '-')) = lower(replace(tlt.locale, '_', '-')))))))`,
		userExpr, roleExpr)
}

// EligibleOwnerSQL matches a task (aliased j) the person in argument userArg may own.
func EligibleOwnerSQL(userArg int) string {
	return EligibleOwnerSQLFor(fmt.Sprintf("$%d::uuid", userArg))
}

// EligibleOwnerSQLFor matches a task (aliased j) the user expression may own: in its audience,
// directly or through a team they are in now, with a role the entry allows; an active member
// whose role works on jobs; not left out of the task, nor the owner of an earlier or later task
// when the later of the two asks for a different reviewer (ExcludedOwnerSQLFor); whose project access
// grants cover the task's languages (CoversTaskLocalesSQLFor); and, for a task on chosen
// strings or a translate task with no file, someone who can open its project and is not a
// vendor. The same rule as eligibilitySql in task-audience.ts.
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
                  and not `+ExcludedOwnerSQLFor("%[1]s")+`
                  and `+CoversTaskLocalesSQLFor("%[1]s", "tam.role::text")+`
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
            )`, userExpr, JobWorkerRolesSQL, translateTaskWithoutFileSQL, StringsTaskSQL)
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

// DeclinedSQLFor is true when the user expression declined the task (aliased j) when it was given
// or offered to them (job_task_answers). They are not offered it again until its audience changes,
// but a manager may still give it to them. The same rule as declinedTaskSql in task-audience.ts.
func DeclinedSQLFor(userExpr string) string {
	return `exists (select 1 from job_task_answers jta
                where jta.job_id = j.id and jta.user_id = ` + userExpr + ` and jta.answer = 'declined')`
}

// AcceptTaskSQL records that the person in $2 accepted the job in $1. It keeps the time of an
// earlier acceptance. Claiming a task accepts it.
const AcceptTaskSQL = `insert into job_task_answers (job_id, user_id, organization_id, answer)
        select j.id, $2::uuid, j.organization_id, 'accepted' from jobs j where j.id = $1
        on conflict (job_id, user_id) do update set answer = 'accepted', reason = null, answered_at = now()
            where job_task_answers.answer <> 'accepted'`

// ForgetAnswerSQL drops the answer of the person in $2 to the job in $1: they gave the task back,
// so being given it again is a new offer.
const ForgetAnswerSQL = `delete from job_task_answers where job_id = $1 and user_id = $2::uuid`

// AvailableTaskSQL matches an open or waiting task with an audience that nobody owns yet and
// that the person may claim and has not declined: their Available list. An `auto` task nobody could
// be given to has become a `claim` task by then.
func AvailableTaskSQL(organizationArg, userArg int) string {
	return fmt.Sprintf(`(j.organization_id = $%d and j.assignment_mode = 'claim' and j.owner_user_id is null
            and %s and %s and not %s)`, organizationArg, TaskSQL(), EligibleOwnerSQL(userArg),
		DeclinedSQLFor(fmt.Sprintf("$%d::uuid", userArg)))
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

// MaxEarlierSteps is how far back exclude_all_earlier_owners looks: a job template has at most 10
// steps. The same as MAX_EARLIER_STEPS in different-reviewer.ts.
const MaxEarlierSteps = 10

// excludedAsEarlierOwnerSQL is true when the user expression owns a job before the task (aliased
// j) that the task's different-reviewer setting rules out: the job right before it with
// exclude_after_job_owner, or any job reached by following after_job_id back with
// exclude_all_earlier_owners. The same rule as excludedAsEarlierOwnerSql in different-reviewer.ts.
func excludedAsEarlierOwnerSQL(userExpr string) string {
	return fmt.Sprintf(`(
                      (j.exclude_after_job_owner and not j.exclude_all_earlier_owners and exists (
                          select 1 from jobs tpj where tpj.id = j.after_job_id and tpj.owner_user_id = %[1]s))
                      or (j.exclude_all_earlier_owners and exists (
                          with recursive earlier(id, depth) as (
                              select j.after_job_id, 1
                              union all
                              select ej.after_job_id, e.depth + 1 from jobs ej join earlier e on ej.id = e.id
                              where ej.after_job_id is not null and e.depth < %[2]d)
                          select 1 from earlier e join jobs eo on eo.id = e.id where eo.owner_user_id = %[1]s)))`,
		userExpr, MaxEarlierSteps)
}

// excludedAsLaterOwnerSQL is true when the user expression owns a job after the task (aliased j)
// whose different-reviewer setting rules out the task's owner. A waiting task can be claimed before
// it opens, so without this its owner could then take a step before it and review their own work.
// The same rule as excludedAsLaterOwnerSql in different-reviewer.ts.
func excludedAsLaterOwnerSQL(userExpr string) string {
	return fmt.Sprintf(`exists (
                          with recursive later(id, depth) as (
                              select lj.id, 1 from jobs lj where lj.after_job_id = j.id
                              union all
                              select lj.id, l.depth + 1 from jobs lj join later l on lj.after_job_id = l.id
                              where l.depth < %[2]d)
                          select 1 from later l join jobs lo on lo.id = l.id
                          where lo.owner_user_id = %[1]s and lo.status <> 'cancelled'
                            and (lo.exclude_all_earlier_owners or (lo.exclude_after_job_owner and l.depth = 1)))`,
		userExpr, MaxEarlierSteps)
}

// ExcludedOwnerSQLFor is true when the user expression may never own the task (aliased j): left
// out by excluded_user_ids, the owner of an earlier job its different-reviewer setting rules out,
// or the owner of a later job whose setting rules this one out. Checked for everyone in an audience,
// and where a task is given to a named person outside its audience rule, such as a vendor manager's
// hand-out. The same rule as excludedOwnerSql in different-reviewer.ts. EligibleOwnerSQLFor passes
// "%[1]s" and fills it in with its own Sprintf.
func ExcludedOwnerSQLFor(userExpr string) string {
	return fmt.Sprintf(`(%[1]s = any(j.excluded_user_ids) or %[2]s or %[3]s)`,
		userExpr, excludedAsEarlierOwnerSQL(userExpr), excludedAsLaterOwnerSQL(userExpr))
}
