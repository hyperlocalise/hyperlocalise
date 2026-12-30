package memoryentries

// Why an entry is an orphan.
const (
	// OrphanProjectDeleted is for an entry whose project was deleted.
	OrphanProjectDeleted = "projectDeleted"
	// OrphanTextRemoved is for an entry whose string is gone from its project.
	OrphanTextRemoved = "textRemoved"
	// OrphanTextChanged is for an entry whose string has a new source text.
	OrphanTextChanged = "textChanged"
)

// OrphanReasons are the values of Filters.Orphan.
var OrphanReasons = []string{OrphanProjectDeleted, OrphanTextRemoved, OrphanTextChanged}

// OrphansSQL selects the suggested entries of a memory ($1) that came from a string of a project and
// whose source text no project has any more: id, reason, and current_key_id, the string that has a
// new text. It has no "?", so that it fits in Where.
//
// People delete these entries, so when in doubt an entry is no orphan:
//   - Only entries that a job or an approval wrote for a string count. Imported entries, the ones made
//     by hand and texts on images had no string to lose.
//   - A text counts as used in every project that uses the memory, on every branch, also when only its
//     case differs. An upload hides the strings it removes, and those are gone. Strings that a person
//     hid are not.
//   - A job writes the text it read from the file. Where that has the internal markers of inline markup
//     (chr(30)), the string can spell it in another way, so such a draft is left out.
//   - The strings of a connected TMS are not stored here, so its projects are left out. The same goes
//     for a file that we have but keep no strings of.
//
// project_translation_keys.normalized_source_text is lowercased, the one of memory_entries is not.
const OrphansSQL = `with origin as materialized (
		select e.id, e.metadata->>'projectId' as project_id, e.metadata->>'sourcePath' as source_path,
			e.metadata->>'segmentKey' as key, lower(e.normalized_source_text) as source
		from memory_entries e
		where e.memory_id=$1 and e.review_status in ('approved', 'pending') and e.provenance in ('approved_job', 'file_job')
			and e.metadata->>'projectId' <> '' and e.metadata->>'imageVariantId' is null
			and (e.provenance='approved_job' or strpos(e.source_text, chr(30))=0)
	), project as materialized (
		select o.project_id, p.id is null as deleted, coalesce(p.source='native', false) as native
		from (select distinct project_id from origin) o left join projects p on p.id=o.project_id
	), used as materialized (
		select distinct k.normalized_source_text as source
		from project_translation_keys k
		where k.hidden_by_sync_at is null and k.project_id in (
			select project_id from project union select project_id from project_memories where memory_id=$1)
	), unused as materialized (
		select o.* from origin o where not exists (select 1 from used u where u.source=o.source)
	), file as materialized (
		select f.project_id, f.source_path,
			bool_or(exists (select 1 from project_translation_keys k where k.repository_source_file_id=f.id)) as has_strings
		from repository_source_files f where f.project_id in (select project_id from project)
		group by f.project_id, f.source_path
	), known as materialized (
		-- Whether we would know the strings of a project: it has some, or it has no files.
		select p.project_id from project p
		where exists (select 1 from project_translation_keys k where k.project_id=p.project_id)
			or not exists (select 1 from file f where f.project_id=p.project_id)
	)
	select u.id, case when p.deleted then '` + OrphanProjectDeleted + `'
			when current.id is not null then '` + OrphanTextChanged + `'
			else '` + OrphanTextRemoved + `' end as reason, current.id as current_key_id
	from unused u
	join project p on p.project_id=u.project_id
	left join file f on f.project_id=u.project_id and f.source_path=u.source_path
	left join lateral (
		select k.id from project_translation_keys k
		left join repository_source_files kf on kf.id=k.repository_source_file_id
		where k.project_id=u.project_id and k.key=u.key and k.hidden_by_sync_at is null
			and (u.source_path is null or kf.source_path=u.source_path)
		order by (k.branch_name='main') desc, k.id limit 1
	) current on not p.deleted
	where p.deleted or p.native and (
		f.has_strings or f.project_id is null and p.project_id in (select project_id from known))`
