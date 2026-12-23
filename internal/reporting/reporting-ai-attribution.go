package reporting

// reportingLaraLineItems are the billing line items of Lara machine translation, counted in source
// characters: standard Lara and each effort of Lara Think, as in proto/billing/v1/line-items.json.
// reportingLaraSource stands for Lara work whose own source is not known; the web app's ai-usage-origins.ts names it.
const (
	reportingLaraLineItems = `'mt.lara.characters', 'mt.lara_think.low.characters'`
	reportingLaraSource    = "lara_translation"
	reportingLaraModel     = "lara/lara"
)

// reportingLaraUsageSQL is one workspace's Lara translations as rows like those of usage_events.
// Lara has no tokens and writes no usage_events row: the web app records its characters in
// usage_outbox (src/lib/billing/lara-usage.ts), a row per target language under the key
// "<work>:<engine>:<locale>", where the engine is lara or a Lara Think one such as lara-think-low.
// The languages one engine translated in one piece of work are one row here, as an LLM job is one
// run. The work's key says where it ran, and leads to the parent row of a job or of a connected
// TMS's agent run. A charge stays
// null until billing has answered for every language.
func reportingLaraUsageSQL(organizationParam string) string {
	const work = `regexp_replace(o.operation_key, ':lara[^:]*:[^:]*$', '')`
	return `
        select ` + organizationParam + `::uuid as organization_id, l.created_at, l.model_id, l.credential_source,
            l.amount_usd, l.actor_user_id, l.job_id,
            jsonb_build_object('project_id', l.project_id, 'parent_operation_key',
                case when starts_with(l.work, 'agent-run:') then l.work || ':agent_runs' else l.work end) as dimensions,
            0::numeric as quantity, l.characters,
            case when l.job_id is not null then 'translation_job_create'
                when starts_with(l.work, 'translate_string:') then 'chat_translate_string'
                when starts_with(l.work, 'editor-suggestion:') then 'content_editor_ai_suggestion'
                when starts_with(l.work, 'contentful-run:') then 'contentful_field_translation'
                else '` + reportingLaraSource + `' end as source
        from (
            select ` + work + ` as work, o.created_at,
                coalesce(nullif(o.payload ->> 'modelId', ''), '` + reportingLaraModel + `') as model_id,
                case max(o.payload ->> 'credentialSource')
                    when 'CREDENTIAL_SOURCE_GATEWAY' then 'gateway' when 'CREDENTIAL_SOURCE_BYOK' then 'byok' end as credential_source,
                case when bool_and(o.amount_usd is not null) then sum(o.amount_usd) end as amount_usd,
                nullif(max(o.payload ->> 'actorUserId'), '') as actor_user_id,
                nullif(max(o.payload ->> 'jobId'), '') as job_id,
                nullif(max(o.payload ->> 'projectId'), '') as project_id,
                sum((o.payload ->> 'quantity')::numeric) as characters
            from usage_outbox o
            where o.organization_id = ` + organizationParam + ` and o.payload ->> 'lineItemId' in (` + reportingLaraLineItems + `)
            group by 1, 2, 3
        ) l`
}

// reportingAttributedUsageSQL is billing's rows of AI used in one workspace, LLM calls (the ai_tokens
// rows of usage_events) and Lara translations (reportingLaraUsageSQL), refused ones left out, each with
// the task and project it belongs to, so AI usage and AI spending place every call the same way.
// A row's parent is the row its dimensions.parent_operation_key names: the job, run or call it
// was part of.
//
// A row belongs to a task through its own task, its parent's, or the connected TMS run its parent
// stands for, and then to that task's project only (none, for a task outside any project). With
// no task, it belongs to the project recorded on it or on its parent, or to its automation's
// project. A recorded id that is not one of the workspace's projects, such as a connected TMS's
// own project id or a deleted project, counts as none. Columns: model_id,
// credential_source, amount_usd, quantity, characters (Lara's, 0 for an LLM call), dimensions, created_at, source (the parent's when
// there is one), agent_run_kind, automation_id (the automation its parent ran for, as text),
// job_id (null with no task), project_id (null with no project) and via_api_key.
//
// Only rows from when Reports started for the workspace (reporting_workspaces.started_at) on,
// so AI usage and AI spending begin where Reports' own records do; none before it starts.
// organizationParam is the parameter holding the workspace's id; where narrows the rows (u).
// A condition on u.created_at reaches the indexes of both tables.
func reportingAttributedUsageSQL(organizationParam, where string) string {
	const uuidPattern = `'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'`
	return `
        select u.model_id, u.credential_source, u.amount_usd, u.quantity, u.characters,
            u.dimensions, u.actor_user_id,
            u.created_at, coalesce(p.source, u.source) as source, ar.kind as agent_run_kind,
            a.id::text as automation_id,
            t.id as job_id, t.api_key_id is not null as via_api_key,
            case when t.id is not null then t.project_id
                else coalesce(own_project.id, parent_project.id, a.project_id) end as project_id
        from (
            select e.organization_id, e.created_at, e.model_id, e.credential_source, e.amount_usd,
                e.actor_user_id::text as actor_user_id, e.job_id, e.dimensions, e.quantity::numeric as quantity,
                0::numeric as characters, e.source
            from usage_events e
            where e.organization_id = ` + organizationParam + ` and e.feature_id = 'ai_tokens' and e.status <> 'rejected'
            union all
            (` + reportingLaraUsageSQL(organizationParam) + `)
        ) u
        left join usage_events p on p.organization_id = u.organization_id
            and p.feature_id <> 'ai_tokens'
            and p.operation_key = u.dimensions ->> 'parent_operation_key'
        left join workspace_automation_runs wr on wr.organization_id = u.organization_id
            and wr.id = case when starts_with(p.operation_key, 'workspace-')
                and split_part(p.operation_key, ':', 2) ~ ` + uuidPattern + `
                then split_part(p.operation_key, ':', 2)::uuid end
        left join workspace_automations a on a.organization_id = u.organization_id
            and a.id = coalesce(case when p.dimensions ->> 'automation_id' ~ ` + uuidPattern + `
                then (p.dimensions ->> 'automation_id')::uuid end, wr.automation_id)
        left join agent_runs ar on ar.organization_id = u.organization_id and ar.id = case
            when p.source = 'agent_run_create' and split_part(p.operation_key, ':', 2) ~ ` + uuidPattern + `
            then split_part(p.operation_key, ':', 2)::uuid end
        left join jobs t on t.organization_id = u.organization_id
            and t.id = coalesce(u.job_id, p.job_id, ar.hyperlocalise_job_id)
        left join projects own_project on own_project.organization_id = u.organization_id
            and own_project.id = u.dimensions ->> 'project_id'
        left join projects parent_project on parent_project.organization_id = u.organization_id
            and parent_project.id = p.dimensions ->> 'project_id'
        where u.created_at >= (select rw.started_at from reporting_workspaces rw
                where rw.organization_id = ` + organizationParam + `)
            and ` + where
}
