package main

import (
	"regexp"
	"strconv"
	"strings"

	"github.com/google/uuid"
)

// The "translated_by" queue filter keeps strings whose current translation text was written by
// one author. Its qualifier names the author:
//
//	agent        the AI agent or a translation job
//	user:<uuid>  a workspace member (users.id)
//	job:<id>     one job
const (
	editorCatTranslatedByAgent      = "agent"
	editorCatTranslatedByUserPrefix = "user:"
	editorCatTranslatedByJobPrefix  = "job:"
)

var editorCatJobIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,59}$`)

// parseEditorCatTranslatedByQualifier returns the canonical qualifier, or "" when the value names
// no author (the filter then keeps every translated string).
func parseEditorCatTranslatedByQualifier(value string) string {
	trimmed := trimEditorCat(value)
	switch {
	case trimmed == editorCatTranslatedByAgent:
		return trimmed
	case strings.HasPrefix(trimmed, editorCatTranslatedByUserPrefix):
		id, err := uuid.Parse(strings.TrimPrefix(trimmed, editorCatTranslatedByUserPrefix))
		if err != nil {
			return ""
		}
		return editorCatTranslatedByUserPrefix + id.String()
	case strings.HasPrefix(trimmed, editorCatTranslatedByJobPrefix):
		id := strings.TrimPrefix(trimmed, editorCatTranslatedByJobPrefix)
		if !editorCatJobIDPattern.MatchString(id) {
			return ""
		}
		return trimmed
	default:
		return ""
	}
}

// editorCatTranslationAuthorSQL is a lateral join that finds the revision which wrote the
// translation's current text: the first revision carrying that text after the last revision with
// different text. A later status-only change (an approval) does not change the author. It reads
// idx_project_translation_revisions_translation, so it costs one index range per string.
const editorCatTranslationAuthorSQL = `left join lateral (
                select r.actor_kind, r.actor_user_id, r.provenance::text as provenance, r.source_job_id
                from project_translation_revisions r
                where r.translation_id = t.id and r.text = t.text
                  and r.created_at > coalesce((
                      select max(p.created_at) from project_translation_revisions p
                      where p.translation_id = t.id and p.text <> t.text
                  ), '-infinity'::timestamptz)
                order by r.created_at asc, r.id asc
                limit 1
            ) a on true`

// editorCatTranslatedBySQL matches strings with a translation in the locale, narrowed to the
// author the qualifier names. Translations written before revisions were recorded have no author
// revision, so they fall back to the provenance and job on the translation row.
func editorCatTranslatedBySQL(orgN, projectN, localeN int, qualifier string, args *[]any) string {
	authorSQL := ""
	switch {
	case qualifier == editorCatTranslatedByAgent:
		authorSQL = ` and (case when a.actor_kind is null then t.provenance::text in ('agent', 'translation_job')
                else a.actor_kind = 'agent' or (a.actor_kind <> 'user' and a.provenance in ('agent', 'translation_job')) end)`
	case strings.HasPrefix(qualifier, editorCatTranslatedByUserPrefix):
		*args = append(*args, strings.TrimPrefix(qualifier, editorCatTranslatedByUserPrefix))
		authorSQL = ` and a.actor_kind = 'user' and a.actor_user_id = $` + strconv.Itoa(len(*args)) + `::uuid`
	case strings.HasPrefix(qualifier, editorCatTranslatedByJobPrefix):
		*args = append(*args, strings.TrimPrefix(qualifier, editorCatTranslatedByJobPrefix))
		n := strconv.Itoa(len(*args))
		authorSQL = ` and (case when a.actor_kind is null then t.source_job_id = $` + n + `
                else a.actor_kind <> 'user' and a.source_job_id = $` + n + ` end)`
	}
	if authorSQL == "" {
		return `exists (select 1 from project_translations t where ` + editorCatTranslationMatchSQL(orgN, projectN, localeN) +
			` and trim(t.text) != '')`
	}
	return `exists (
            select 1 from project_translations t
            ` + editorCatTranslationAuthorSQL + `
            where ` + editorCatTranslationMatchSQL(orgN, projectN, localeN) + ` and trim(t.text) != ''` + authorSQL + `
        )`
}
