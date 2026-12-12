package main

// nativeFileLocaleReadinessSQL returns a scalar subquery that builds a file's localeReadiness
// object: one entry per target locale, derived from the file's strings rather than its jobs, so
// hand-translated strings count, a new upload keeps its translations, and a failed later job does
// not hide finished work. Hidden strings and callout fences are left out, as in locale progress.
//
//   - missing: the file has no countable strings, or none is translated in the locale
//   - in_progress: some but not all strings are translated
//   - needs_review: every string is translated but not every one is approved
//   - ready: every string is approved
//
// Rejected translations do not count as translated. The web app's
// buildNativeFileLocaleReadinessFromCounts applies the same rules.
func nativeFileLocaleReadinessSQL(fileIDExpr, targetLocalesExpr, organizationIDExpr, projectIDExpr string) string {
	return `(
		select jsonb_object_agg(locale.value, case
			when st.total = 0 or st.translated = 0 then 'missing'
			when st.translated < st.total then 'in_progress'
			when st.approved < st.total then 'needs_review'
			else 'ready'
		end)
		from jsonb_array_elements_text(` + targetLocalesExpr + `) locale(value)
		cross join lateral (
			select count(*)::int as total,
				count(*) filter (where ` + nativeTranslatedSQL + `)::int as translated,
				count(*) filter (where ` + nativeApprovedSQL + `)::int as approved
			from project_translation_keys k
			left join project_translations t on t.translation_key_id = k.id
				and t.organization_id = k.organization_id
				and t.project_id = k.project_id
				and t.target_locale = locale.value
			where k.organization_id = ` + organizationIDExpr + `
				and k.project_id = ` + projectIDExpr + `
				and k.repository_source_file_id = ` + fileIDExpr + `
				and k.is_hidden = false
				and ` + pluralFormAppliesSQL("k", "locale.value") + `
				and ` + editorCatExcludeCalloutFenceSQL("k") + `
		) st
	)`
}
