package projecttm

import (
	"context"
	"errors"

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

// translatedSQL is a SQL predicate, true when the translation aliased `alias` counts as one: it is not
// blank or rejected (shouldPrefillTranslation).
func translatedSQL(alias string) string {
	return `(` + alias + `.text ~ '\S' and ` + alias + `.status <> 'rejected')`
}

// UntranslatedInput is one language of a file job whose strings are written (writeStrings).
type UntranslatedInput struct {
	OrganizationID string
	ProjectID      string
	JobID          string
	SourcePath     string
	TargetLocale   string
	// PlaceholderPatterns are the file's custom placeholder patterns: an unapproved translation that
	// breaks them is translated again.
	PlaceholderPatterns []string
	Entries             []SourceEntry
}

// Untranslated is what one language of a file still needs.
type Untranslated struct {
	// Entries are the strings without a translation, in file order.
	Entries []SourceEntry
	// WaitingKeys are those that wait for their source text to be approved, so the job leaves them
	// alone (internal/sourcereview).
	WaitingKeys []string
	// KeptKeys are the other strings: the project has a translation of them, or hides them.
	KeptKeys []string
}

// jobFileKeysSQL reads the project's strings of a file ($4) that a job ($1) has, with their
// translation in a language ($5): from here on, k is the string and t its translation, if any.
//
// It must not get slow when PostgreSQL has no statistics, as for a project that was just imported:
// then it picks any index of the project for a lookup, and reads the whole project for each string. So
// the file's strings are read once, and the "offset 0" lookups name only the columns of one index.
const jobFileKeysSQL = `
from project_translation_keys k
cross join lateral (
	select 1 from file_translation_strings where job_id = $1 and key = k.key offset 0
) st
left join lateral (
	select id, text, status from project_translations where translation_key_id = k.id and target_locale = $5 offset 0
) t on true
where k.organization_id = $2 and k.project_id = $3 and k.repository_source_file_id = $4`

// untranslatedSQL says for each string of the file whether it needs work in a language. Only keys come
// back for the ones already translated, never their text. These need work:
//
//   - a string without a translation, or with a rejected one;
//   - a draft that copies a source of two or more words (isSameAsSource);
//   - a string the project does not have, which has no row here.
//
// With custom placeholders ($6), unapproved translations come back with their text to be checked.
var untranslatedSQL = `
select key, state, case when state = 'check' then text end from (
	select k.key, t.text, case
		when k.is_hidden then 'kept'
		when t.id is null or not ` + translatedSQL("t") + ` then
			case when ` + sourcereview.AwaitsSQL("k") + ` then 'waiting' else 'untranslated' end
		when t.status = 'needs_review' and btrim(t.text, E' \t\r\n') = btrim(k.source_text, E' \t\r\n')
			and k.source_text ~ '\S\s+\S' then
			case when ` + sourcereview.AwaitsSQL("k") + ` then 'kept' else 'untranslated' end
		when $6 and t.status <> 'approved' then
			case when ` + sourcereview.AwaitsSQL("k") + ` then 'kept' else 'check' end
		else 'kept'
	end as state` + jobFileKeysSQL + `
	and ` + excludeCalloutFenceKeysSQL + `
) strings`

// LoadUntranslated finds the strings of a file that one language still needs. A file that is not in
// the project needs all of them.
func LoadUntranslated(ctx context.Context, db DB, in UntranslatedInput) (Untranslated, error) {
	fileID, found, err := ResolveJobSourceFileID(ctx, db, in.OrganizationID, in.ProjectID, in.JobID, in.SourcePath)
	if err != nil {
		return Untranslated{}, err
	}
	if !found {
		return Untranslated{Entries: in.Entries}, nil
	}
	rows, err := db.Query(ctx, untranslatedSQL,
		in.JobID, in.OrganizationID, in.ProjectID, fileID, in.TargetLocale, len(in.PlaceholderPatterns) > 0)
	if err != nil {
		return Untranslated{}, err
	}
	const kept, waiting, check = "kept", "waiting", "check"
	states := map[string]string{}
	drafts := map[string]string{}
	var (
		key, state string
		text       *string
	)
	if _, err := pgx.ForEachRow(rows, []any{&key, &state, &text}, func() error {
		states[key] = state
		if state == check {
			drafts[key] = *text
		}
		return nil
	}); err != nil {
		return Untranslated{}, err
	}
	if len(drafts) > 0 {
		sources := make(map[string]string, len(drafts))
		for _, entry := range in.Entries {
			if _, ok := drafts[entry.Key]; ok {
				sources[entry.Key] = entry.SourceText
			}
		}
		intact, _ := KeepCustomPlaceholders(sources, drafts, in.PlaceholderPatterns)
		for key := range intact {
			states[key] = kept
		}
	}
	out := Untranslated{KeptKeys: make([]string, 0, len(states))}
	for _, entry := range in.Entries {
		state := states[entry.Key]
		if state == kept {
			out.KeptKeys = append(out.KeptKeys, entry.Key)
			continue
		}
		out.Entries = append(out.Entries, entry)
		if state == waiting {
			out.WaitingKeys = append(out.WaitingKeys, entry.Key)
		}
	}
	return out, nil
}

// SavedInput is one language of a file job whose strings the project already has.
type SavedInput struct {
	OrganizationID string
	ProjectID      string
	JobID          string
	SourcePath     string
	TargetLocale   string
}

// SavedTranslation is what the project has now of one string in one language.
type SavedTranslation struct {
	// Text is nil without a translation that counts as one (translatedSQL).
	Text     *string
	Approved bool
	Hidden   bool
}

var savedTranslationsSQL = `
select k.key, k.is_hidden, case when ` + translatedSQL("t") + ` then t.text end, coalesce(t.status = 'approved', false)` + jobFileKeysSQL

// LoadSavedTranslations reads the project's translations of a job's strings, by key. A string that is
// not in the project is left out, and so is every string when the file is not.
func LoadSavedTranslations(ctx context.Context, db DB, in SavedInput) (map[string]SavedTranslation, error) {
	if in.SourcePath == "" {
		return nil, nil
	}
	fileID, found, err := ResolveJobSourceFileID(ctx, db, in.OrganizationID, in.ProjectID, in.JobID, in.SourcePath)
	if err != nil || !found {
		return nil, err
	}
	rows, err := db.Query(ctx, savedTranslationsSQL, in.JobID, in.OrganizationID, in.ProjectID, fileID, in.TargetLocale)
	if err != nil {
		return nil, err
	}
	saved := map[string]SavedTranslation{}
	var (
		key         string
		translation SavedTranslation
	)
	if _, err := pgx.ForEachRow(rows, []any{&key, &translation.Hidden, &translation.Text, &translation.Approved}, func() error {
		saved[key] = translation
		return nil
	}); err != nil {
		return nil, err
	}
	return saved, nil
}
