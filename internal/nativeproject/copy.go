package nativeproject

import (
	"context"
	"fmt"
)

// copySettingsSQL copies the settings Create has no input for. Languages the copy does not have are
// left out. The owning team keeps its language limit only when the copy stays in the same team, and
// a limit with none of the copy's languages is kept as it is: an empty one would mean every language.
const copySettingsSQL = `
	update projects c set
		icon = s.icon,
		ai_disabled = s.ai_disabled,
		qa_scan_cadence = s.qa_scan_cadence,
		issue_template_config = s.issue_template_config,
		locale_code_mapping = coalesce((
			select jsonb_object_agg(m.key, m.value) from jsonb_each(s.locale_code_mapping) m
			where c.target_locales ? m.key or m.key = c.source_locale), '{}'::jsonb),
		owning_team_locales = case
			when c.team_id is distinct from s.team_id then '{}'::text[]
			when s.owning_team_locales && kept.locales then array(
				select l from unnest(s.owning_team_locales) l where l = any(kept.locales))
			else s.owning_team_locales end
	from projects s
	cross join lateral (
		select array(select jsonb_array_elements_text(target_locales)) as locales from projects where id = $2
	) kept
	where c.id = $2 and s.id = $1`

// copyAttachmentsSQL copies what is attached to a project besides its memories and glossaries,
// which Create attaches. $1 is the project copied from, $2 the copy.
var copyAttachmentsSQL = []string{
	`update project_memories c set match_penalty = s.match_penalty
	from project_memories s
	where s.project_id = $1 and c.project_id = $2 and c.memory_id = s.memory_id`,
	`insert into project_spellcheck_word_libraries (organization_id, project_id, library_id, priority)
	select organization_id, $2, library_id, priority from project_spellcheck_word_libraries where project_id = $1
	on conflict (project_id, library_id) do nothing`,
	`insert into guideline_document_projects (organization_id, document_id, project_id)
	select organization_id, document_id, $2 from guideline_document_projects where project_id = $1
	on conflict (document_id, project_id) do nothing`,
}

// CopySettings gives projectID, a project just made by Create from sourceProjectID's settings, the
// rest of that project's settings: icon, whether AI is switched off, QA schedule, language codes, query columns and templates,
// custom field values, dictionaries, guidelines and match penalties. Files, translations, jobs,
// queries, connections and automations stay behind.
func CopySettings(ctx context.Context, tx DB, actor Actor, sourceProjectID, projectID string) error {
	if _, err := tx.Exec(ctx, copySettingsSQL, sourceProjectID, projectID); err != nil {
		return fmt.Errorf("copy project settings: %w", err)
	}
	for _, sql := range copyAttachmentsSQL {
		if _, err := tx.Exec(ctx, sql, sourceProjectID, projectID); err != nil {
			return fmt.Errorf("copy project attachments: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `
		insert into project_custom_field_values (project_id, field_id, value, updated_by_user_id)
		select $2, field_id, value, $3 from project_custom_field_values where project_id = $1
		on conflict (project_id, field_id) do nothing`, sourceProjectID, projectID, actor.UserID); err != nil {
		return fmt.Errorf("copy project custom fields: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		insert into issue_sheet_columns (
			organization_id, project_id, key, label, layer, type, config, sort_order, hidden, icon, created_by_user_id
		)
		select organization_id, $2, key, label, layer, type, config, sort_order, hidden, icon, $3
		from issue_sheet_columns where project_id = $1
		on conflict (project_id, key) do nothing`, sourceProjectID, projectID, actor.UserID); err != nil {
		return fmt.Errorf("copy project query columns: %w", err)
	}
	return nil
}

// CopyAccessGrants shares projectID with the teams and people sourceProjectID is shared with, in the
// same roles, and returns how many. Someone limited to languages the copy does not have is left out,
// as are the copy's own team, vendors and people who left the workspace.
func CopyAccessGrants(ctx context.Context, tx DB, actor Actor, sourceProjectID, projectID string) (int64, error) {
	tag, err := tx.Exec(ctx, `
		insert into project_access_grants (organization_id, project_id, team_id, user_id, role, locales, created_by_user_id)
		select g.organization_id, c.id, g.team_id, g.user_id, g.role, kept.locales, $3
		from project_access_grants g
		join projects c on c.id = $2 and c.organization_id = g.organization_id
		cross join lateral (
			select array(select l from unnest(g.locales) l where c.target_locales ? l) as locales
		) kept
		where g.project_id = $1
			and (cardinality(g.locales) = 0 or cardinality(kept.locales) > 0)
			and g.team_id is distinct from c.team_id
			and not exists (select 1 from teams t where t.id = g.team_id and t.is_vendor)
			and (g.user_id is null or (
				exists (select 1 from organization_memberships m
					where m.user_id = g.user_id and m.organization_id = g.organization_id)
				and not exists (select 1 from team_memberships vm join teams vt on vt.id = vm.team_id
					where vm.user_id = g.user_id and vt.organization_id = g.organization_id and vt.is_vendor)
			))
		on conflict do nothing`, sourceProjectID, projectID, actor.UserID)
	if err != nil {
		return 0, fmt.Errorf("copy project access: %w", err)
	}
	return tag.RowsAffected(), nil
}
