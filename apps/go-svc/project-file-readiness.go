package main

// nativeFileLocaleReadinessCTEs returns common table expressions that build each listed file's
// localeReadiness object: one entry per target locale, derived from the file's strings rather
// than its jobs, so hand-translated strings count, a new upload keeps its translations, and a
// failed later job does not hide finished work. Hidden strings and callout fences are left out,
// as in locale progress.
//
//   - missing: the file has no countable strings, or none is translated in the locale
//   - in_progress: some but not all strings are translated
//   - needs_review: every string is translated but not every one is approved
//   - ready: every string is approved
//
// Rejected translations do not count as translated. The web app's
// buildNativeFileLocaleReadinessFromCounts applies the same rules.
//
// filesSQL selects the listed files as (file_id, project_id, target_locales). The counts are
// grouped once for all of them, so a page costs one pass over its files' keys and translations
// rather than one per file and locale.
//
// readiness_key_counts reads each key's translations in every locale with one index lookup, and
// only then are the locales matched. Joined the plain way, the planner expects far fewer keys than
// there are and looks up every key once per locale. "offset 0" keeps it from flattening the lateral
// query back into that join. "materialized" makes it run once: with the same low estimate, the
// planner otherwise repeats the count for every listed file.
//
// The last expression, file_locale_readiness, has one row per file with target locales:
// (file_id, locale_readiness). Join it on file_id.
func nativeFileLocaleReadinessCTEs(filesSQL, organizationIDExpr string) string {
	return `readiness_files as (
			select distinct f.file_id, f.project_id, f.target_locales
			from (` + filesSQL + `) f
			where jsonb_array_length(f.target_locales) > 0
		),
		readiness_locales as (
			select distinct f.file_id, f.project_id, locale.value as target_locale
			from readiness_files f
			cross join lateral jsonb_array_elements_text(f.target_locales) locale(value)
		),
		readiness_keys as (
			select k.id, k.project_id, k.repository_source_file_id as file_id, k.plural_target_only, k.plural_category
			from readiness_files f
			join project_translation_keys k on k.organization_id = ` + organizationIDExpr + `
				and k.project_id = f.project_id
				and k.repository_source_file_id = f.file_id
			where k.is_hidden = false
				and ` + editorCatExcludeCalloutFenceSQL("k") + `
		),
		readiness_key_groups as (
			select k.file_id, k.plural_target_only, k.plural_category, count(*)::int as keys
			from readiness_keys k
			group by k.file_id, k.plural_target_only, k.plural_category
		),
		readiness_totals as (
			select l.file_id, l.target_locale, sum(g.keys)::int as total
			from readiness_locales l
			join readiness_key_groups g on g.file_id = l.file_id
			where ` + pluralFormAppliesSQL("g", "l.target_locale") + `
			group by l.file_id, l.target_locale
		),
		readiness_key_counts as materialized (
			select k.file_id, t.target_locale, k.plural_target_only, k.plural_category,
				count(*) filter (where ` + nativeTranslatedSQL + `)::int as translated,
				count(*) filter (where ` + nativeApprovedSQL + `)::int as approved
			from readiness_keys k
			cross join lateral (
				select t.target_locale, t.status, t.text
				from project_translations t
				where t.translation_key_id = k.id
					and t.organization_id = ` + organizationIDExpr + `
					and t.project_id = k.project_id
				offset 0
			) t
			group by k.file_id, t.target_locale, k.plural_target_only, k.plural_category
		),
		readiness_counts as (
			select l.file_id, l.target_locale,
				sum(c.translated)::int as translated,
				sum(c.approved)::int as approved
			from readiness_locales l
			join readiness_key_counts c on c.file_id = l.file_id and c.target_locale = l.target_locale
			where ` + pluralFormAppliesSQL("c", "l.target_locale") + `
			group by l.file_id, l.target_locale
		),
		file_locale_readiness as (
			select l.file_id, jsonb_object_agg(l.target_locale, case
				when coalesce(st.total, 0) = 0 or coalesce(c.translated, 0) = 0 then 'missing'
				when c.translated < st.total then 'in_progress'
				when c.approved < st.total then 'needs_review'
				else 'ready'
			end) as locale_readiness
			from readiness_locales l
			left join readiness_totals st on st.file_id = l.file_id and st.target_locale = l.target_locale
			left join readiness_counts c on c.file_id = l.file_id and c.target_locale = l.target_locale
			group by l.file_id
		)`
}
