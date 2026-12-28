package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strconv"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

// sourceChanges is what the last content sync, or the last upload, added to or changed in a
// branch's source strings.
type sourceChanges struct {
	// FirstImport is true when these are all the strings the branch has, so nothing was updated.
	FirstImport    bool                  `json:"firstImport"`
	Strings        int                   `json:"strings"`
	NewStrings     int                   `json:"newStrings"`
	ChangedStrings int                   `json:"changedStrings"`
	Words          int                   `json:"words"`
	Files          []sourceChangesFile   `json:"files"`
	Locales        []sourceChangesLocale `json:"locales"`
}

type sourceChangesFile struct {
	SourcePath     string `json:"sourcePath"`
	NewStrings     int    `json:"newStrings"`
	ChangedStrings int    `json:"changedStrings"`
	Words          int    `json:"words"`
	// VersionIDs are the file's versions that hold the changes.
	VersionIDs []string `json:"versionIds"`
	// UntranslatedLocales are the target languages where an AI key job can draft some of these strings.
	UntranslatedLocales []string `json:"untranslatedLocales"`
}

// sourceChangesLocale says what is left to do on the changed strings in one target language.
type sourceChangesLocale struct {
	Locale string `json:"locale"`
	// UntranslatedStrings are those an AI key job can draft: no text yet, and not locked. A rejected
	// translation keeps its text, and the job leaves it for a person.
	UntranslatedStrings int `json:"untranslatedStrings"`
	UntranslatedWords   int `json:"untranslatedWords"`
	// OutdatedStrings have a translation of the text the string had before the change, rejected or not.
	OutdatedStrings int `json:"outdatedStrings"`
}

// sourceChangeVersionsSQL selects the source file versions (id, created_at) of the last content sync
// or the last upload, whichever is later.
//
// A content sync writes to the default branch only. Its versions are those stored since the last
// run that succeeded started, with the run's own and those of failed runs just before it: a retry
// skips the files a failed run stored already. A run that has not succeeded is no upload, so its
// versions join the ones before it. A project with several syncs counts the last run of each, so a
// sync of one repository doesn't clear what another one brought in.
//
// The last upload is the newest version and the ones uploaded in the same batch. Versions without
// a batch id (the CLI outside GitHub Actions sends each file on its own) are one upload while each
// came within a minute of the one before, as visual workflows end a batch (UPLOAD_BATCH_QUIET_MS in
// source-batch.ts). It counts when it came after the last sync ended, on another branch, or when
// nothing synced.
//
// The native TypeScript filter (native-content-editor-queue-filter.ts) selects the same versions.
func sourceChangeVersionsSQL(orgN, projectN, branchN int) string {
	org, project, branch := "$"+strconv.Itoa(orgN), "$"+strconv.Itoa(projectN), "$"+strconv.Itoa(branchN)
	versions := `from repository_source_file_versions v
			join repository_source_files vf on vf.id = v.repository_source_file_id
			where v.organization_id = ` + org + ` and v.project_id = ` + project + ` and vf.branch_name = ` + branch
	return `with sync_runs as (
			select r.id::text as id, r.sync_id, r.status, r.started_at, r.completed_at
			from project_content_sync_runs r
			where r.organization_id = ` + org + ` and r.project_id = ` + project + `
				and ` + branch + ` = '` + nativeproject.DefaultBranchName + `'
		), last_sync as (
			select distinct on (r.sync_id) r.sync_id, r.started_at,
				coalesce(r.completed_at, r.started_at) as completed_at,
				(select max(p.started_at) from sync_runs p
					where p.sync_id = r.sync_id and p.status = 'succeeded'
						and p.started_at < r.started_at) as previous_started_at
			from sync_runs r
			where r.status = 'succeeded'
			order by r.sync_id, r.started_at desc
		), uploads as (
			select v.id, v.workflow_run_id, v.created_at
			` + versions + ` and not exists (
				select 1 from last_sync s
				where v.created_at <= s.completed_at or v.workflow_run_id in (select id from sync_runs)
			)
		), last_upload as (
			select id, workflow_run_id, created_at from uploads
			order by created_at desc, id desc
			limit 1
		), unbatched as (
			select id, created_at, created_at - lag(created_at) over (order by created_at) as gap
			from uploads
			where workflow_run_id is null
		)
		select v.id, v.created_at
			` + versions + ` and (
				exists (
					select 1 from last_upload u
					where v.id = u.id or v.workflow_run_id = u.workflow_run_id or v.created_at > u.created_at
						or u.workflow_run_id is null and v.id in (
							select b.id from unbatched b
							where b.created_at >= (
								select max(s.created_at) from unbatched s
								where s.gap is null or s.gap > interval '1 minute'
							)
						)
				)
				or not exists (select 1 from last_upload) and exists (
					select 1 from last_sync s
					where v.created_at >= (select max(started_at) from last_sync) or v.workflow_run_id in (
						select r.id from sync_runs r
						where r.sync_id = s.sync_id
							and (s.previous_started_at is null or r.started_at > s.previous_started_at)
					)
				)
			)`
}

func (api *projectAPI) sourceChangesHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	branch, err := parseProgressBranch(r)
	if err != nil {
		return nil, 0, err
	}
	changes, err := api.sourceChanges(r.Context(), actor, projectID, branch)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"sourceChanges": changes}, http.StatusOK, nil
}

// sourceChanges counts the strings the last sync or upload added or changed on one branch, per
// file, and what is left to translate of them per target language. Hidden strings, callout fences
// and the plural forms ingest adds for some languages are left out.
func (api *projectAPI) sourceChanges(ctx context.Context, actor projectActor, projectID, branch string) (*sourceChanges, error) {
	var exists bool
	var targetLocalesRaw json.RawMessage
	if err := api.pool.QueryRow(ctx, `
		with project as (
			select p.id, p.target_locales
			from projects p
			where p.id = $1 and p.organization_id = $2 and p.source = 'native'
				and `+formatProjectReadAccessSQL(3, 4, 2)+`
		)
		select exists(select 1 from project), coalesce((select target_locales from project), '[]'::jsonb)`,
		projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID,
	).Scan(&exists, &targetLocalesRaw); err != nil {
		return nil, fmt.Errorf("get native project for source changes: %w", err)
	}
	if !exists {
		return nil, projectNotFound()
	}
	var configuredLocales []string
	if err := json.Unmarshal(targetLocalesRaw, &configuredLocales); err != nil {
		return nil, fmt.Errorf("decode native project target locales: %w", err)
	}
	targetLocales := make([]string, 0, len(configuredLocales))
	for _, locale := range configuredLocales {
		if !slices.Contains(targetLocales, locale) {
			targetLocales = append(targetLocales, locale)
		}
	}

	pending, err := api.fillNativeSourceWordCounts(ctx, actor.organizationID, projectID, progressScope{all: true})
	if err != nil {
		return nil, err
	}
	defer api.startProgressSave(ctx, projectID, pending, nil)
	countJoin, args := nativeWordCountJoinSQL(pending, branch,
		[]any{actor.organizationID, projectID, branch, targetLocales})
	// One row per file with its totals (locale ''), then rows per file and language that count the
	// changed strings with nothing to draft: those with a text, and those locked without one. The
	// rest are untranslated.
	const hasTextSQL = `t.text ~ '` + nonSpaceCharPattern + `'`
	rows, err := api.pool.Query(ctx, `
		with versions as (`+sourceChangeVersionsSQL(1, 2, 3)+`),
		changed as materialized (
			select k.id, f.source_path, k.source_changed_version_id as version_id,
				k.created_at >= (select min(created_at) from versions) as is_new,
				`+nativeWordCountSQL+` as words
			from project_translation_keys k
			join repository_source_files f on f.id = k.repository_source_file_id
				and f.organization_id = k.organization_id
				and f.project_id = k.project_id`+countJoin+`
			where `+nativeBranchProgressKeysSQL+` and not k.plural_target_only
				and k.source_changed_version_id in (select id from versions)
		)
		select source_path, '' as locale, count(*)::int, coalesce(sum(words), 0)::int,
			count(*) filter (where is_new)::int, 0,
			array_agg(distinct version_id::text order by version_id::text)
		from changed
		group by source_path
		union all
		select c.source_path, t.target_locale,
			count(*)::int, coalesce(sum(c.words), 0)::int,
			0, count(*) filter (where t.source_outdated)::int,
			null::text[]
		from changed c
		join project_translations t on t.translation_key_id = c.id
			and t.organization_id = $1 and t.project_id = $2 and t.target_locale = any($4::text[])
			and `+hasTextSQL+`
		group by c.source_path, t.target_locale
		union all
		select c.source_path, l.target_locale, count(*)::int, coalesce(sum(c.words), 0)::int, 0, 0, null::text[]
		from changed c
		join project_cat_segment_locks l on l.external_string_id = c.id::text
			and l.organization_id = $1 and l.project_id = $2 and l.target_locale = any($4::text[])
		where not exists (
			select 1 from project_translations t
			where t.translation_key_id = c.id and t.target_locale = l.target_locale and `+hasTextSQL+`
		)
		group by c.source_path, l.target_locale
		order by 1, 2`, args...)
	if err != nil {
		return nil, fmt.Errorf("list native source changes: %w", err)
	}
	defer rows.Close()

	result := &sourceChanges{
		Files:   []sourceChangesFile{},
		Locales: make([]sourceChangesLocale, len(targetLocales)),
	}
	for i, locale := range targetLocales {
		result.Locales[i].Locale = locale
	}
	type fileLocale struct{ sourcePath, locale string }
	settledByFile := make(map[fileLocale]int)
	for rows.Next() {
		var sourcePath, locale string
		var count, words, newStrings, outdated int
		var versionIDs []string
		if err := rows.Scan(&sourcePath, &locale, &count, &words, &newStrings, &outdated, &versionIDs); err != nil {
			return nil, fmt.Errorf("scan native source changes: %w", err)
		}
		if locale == "" {
			result.Files = append(result.Files, sourceChangesFile{
				SourcePath:          sourcePath,
				NewStrings:          newStrings,
				ChangedStrings:      count - newStrings,
				Words:               words,
				VersionIDs:          versionIDs,
				UntranslatedLocales: []string{},
			})
			result.Strings += count
			result.NewStrings += newStrings
			result.ChangedStrings += count - newStrings
			result.Words += words
			continue
		}
		settledByFile[fileLocale{sourcePath, locale}] += count
		row := &result.Locales[slices.Index(targetLocales, locale)]
		row.UntranslatedStrings -= count
		row.UntranslatedWords -= words
		row.OutdatedStrings += outdated
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list native source changes: %w", err)
	}
	if result.Strings > 0 && result.ChangedStrings == 0 {
		if err := api.pool.QueryRow(ctx, `
			with versions as (`+sourceChangeVersionsSQL(1, 2, 3)+`)
			select not exists(
				select 1 from project_translation_keys k
				where `+nativeBranchProgressKeysSQL+` and not k.plural_target_only
					and (k.source_changed_version_id is null
						or k.source_changed_version_id not in (select id from versions))
			)`, actor.organizationID, projectID, branch).Scan(&result.FirstImport); err != nil {
			return nil, fmt.Errorf("check for strings before the source changes: %w", err)
		}
	}
	for i := range result.Locales {
		row := &result.Locales[i]
		row.UntranslatedStrings += result.Strings
		row.UntranslatedWords += result.Words
		for j := range result.Files {
			file := &result.Files[j]
			if settledByFile[fileLocale{file.SourcePath, row.Locale}] < file.NewStrings+file.ChangedStrings {
				file.UntranslatedLocales = append(file.UntranslatedLocales, row.Locale)
			}
		}
	}
	return result, nil
}
