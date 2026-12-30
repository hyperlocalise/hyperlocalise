package main

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"
)

// maxMemorySearchLocales bounds the languages one search can name.
const maxMemorySearchLocales = 50

// maxMemoryProviderKindLength bounds the name of a TMS in the provider filter.
const maxMemoryProviderKindLength = 32

// localeWordPattern matches a search word that can be part of a language code, such as fr or fr-FR.
var localeWordPattern = regexp.MustCompile(`^[A-Za-z]{2,3}([-_][A-Za-z0-9]{1,8})*$`)

// memoryLinkedProjectSQL is true when project p is linked to the TMS project that memory m comes from.
const memoryLinkedProjectSQL = `p.organization_id=m.organization_id and p.external_provider_kind=m.external_provider_kind and p.external_project_id=m.external_project_id`

// memoryLibraryFilter narrows the translation memory library. It leaves out the source, so that one
// query can count the matches of each source.
type memoryLibraryFilter struct {
	where string
	args  []any
}

func (f *memoryLibraryFilter) arg(value any) string {
	f.args = append(f.args, value)
	return "$" + itoa(len(f.args))
}

// newMemoryLibraryFilter starts from the memories the actor can open. Parameters 1 to 3 are the
// workspace, the person, and whether they can open every memory.
func newMemoryLibraryFilter(actor memoryActor) *memoryLibraryFilter {
	return &memoryLibraryFilter{
		where: `(` + memoryAccessPredicate("m", 1, 2, 3) + `)`,
		args:  []any{actor.organizationID, actor.userID, actor.orgWideAccess()},
	}
}

// addProject keeps the memories a project uses. With linked, that includes those synced from the TMS
// project it is linked to.
func (f *memoryLibraryFilter) addProject(projectID string, linked bool) {
	project := f.arg(projectID)
	used := `exists(select 1 from project_memories pm where pm.memory_id=m.id and pm.organization_id=$1 and pm.project_id=` + project + `)`
	if linked {
		used = `(` + used + ` or exists(select 1 from projects p where p.id=` + project + ` and ` + memoryLinkedProjectSQL + `))`
	}
	f.where += ` and ` + used
}

// addQuery adds the search and the filters of a request, all of which must match.
func (f *memoryLibraryFilter) addQuery(actor memoryActor, query url.Values) error {
	invalid := func(name string) error {
		return memoryFailure(http.StatusBadRequest, "invalid_query", name+" is not valid")
	}
	search := query.Get("search")
	switch query.Get("searchIn") {
	case "", "name":
		if patterns := nameSearchPatterns(search); len(patterns) > 0 {
			f.where += ` and m.name ilike all(` + f.arg(patterns) + `::text[])`
		}
	case "all":
		locales := query["searchLocale"]
		if len(locales) > maxMemorySearchLocales {
			return invalid("searchLocale")
		}
		f.addFullSearch(search, locales)
	default:
		return invalid("searchIn")
	}
	if provider := query.Get("provider"); provider != "" {
		if len(provider) > maxMemoryProviderKindLength {
			return invalid("provider")
		}
		f.where += ` and m.external_provider_kind::text=` + f.arg(provider)
	}
	switch sync := query.Get("syncState"); sync {
	case "":
	case "synced", "stale", "syncing":
		f.where += ` and m.sync_state=` + f.arg(sync) + `::glossary_sync_state`
	case "error":
		f.where += ` and m.last_sync_error_at is not null`
	default:
		return invalid("syncState")
	}
	// The same rule as the edit capability (memoryCapabilitiesFor).
	canEdit := `false`
	if actor.canWriteMemories() {
		canEdit = `(m.source='native' and m.status<>'archived')`
	}
	switch query.Get("access") {
	case "":
	case "edit":
		f.where += ` and ` + canEdit
	case "view":
		f.where += ` and not ` + canEdit
	default:
		return invalid("access")
	}
	switch query.Get("hasDrafts") {
	case "", "false":
	case "true":
		f.where += ` and m.source='native' and exists(select 1 from memory_entries e where e.memory_id=m.id and e.review_status='pending' and ` + memoryEntryReadPredicate("m", "e", 1, 2, 3) + `)`
	default:
		return invalid("hasDrafts")
	}
	return nil
}

// addFullSearch matches each word against the name, the languages and the projects of a memory, or
// all of the text against languages: locales are the codes whose name holds what was typed.
func (f *memoryLibraryFilter) addFullSearch(search string, locales []string) {
	patterns := nameSearchPatterns(search)
	if len(patterns) == 0 {
		return
	}
	localePatterns := []string{}
	for i, word := range strings.Fields(search) {
		if i < len(patterns) && localeWordPattern.MatchString(word) {
			localePatterns = append(localePatterns, patterns[i])
		}
	}
	all, codes := f.arg(patterns), f.arg(localePatterns)
	word := `m.name ilike word.pattern or m.external_project_id ilike word.pattern or m.external_memory_id ilike word.pattern
      or exists(select 1 from project_memories a join projects p on p.id=a.project_id where a.memory_id=m.id and a.organization_id=$1 and p.name ilike word.pattern and ` + memoryProjectAccessSQL(1, 3, 2) + `)
      or exists(select 1 from projects p where ` + memoryLinkedProjectSQL + ` and p.name ilike word.pattern and ` + memoryProjectAccessSQL(1, 3, 2) + `)
      or (word.pattern=any(` + codes + `::text[]) and ` + memoryLocaleMatchSQL(func(locale string) string { return locale + ` ilike word.pattern` }) + `)`
	where := `not exists(select 1 from unnest(` + all + `::text[]) word(pattern) where (` + word + `) is not true)`
	if len(locales) > 0 {
		named := f.arg(locales)
		where += ` or ` + memoryLocaleMatchSQL(func(locale string) string { return locale + `=any(` + named + `::text[])` })
	}
	f.where += ` and (` + where + `)`
}

// memoryLocaleMatchSQL is true when one of the languages the person sees on memory m matches. A
// native memory has the languages of its entries and those chosen for it; a TMS reports its own.
func memoryLocaleMatchSQL(matches func(locale string) string) string {
	readable := func(entry string) string { return memoryEntryReadPredicate("m", entry, 1, 2, 3) }
	return `(case when m.source='native' then
      ` + `coalesce(` + matches("m.source_locale") + `, false)
      or exists(select 1 from jsonb_array_elements_text(coalesce(m.target_locales, '[]'::jsonb)) chosen(target_locale) where ` + matches("chosen.target_locale") + ` and ` + readable("chosen") + `)
      or exists(` + memoryLocalePairsSQL("m") + ` select 1 from locale_pair e where (` + matches("e.source_locale") + ` or ` + matches("e.target_locale") + `) and ` + readable("e") + `)
    else exists(select 1 from jsonb_array_elements_text(m.locale_coverage) covered(locale) where ` + matches("covered.locale") + `) end)`
}

// memoryLocalePairsSQL starts a query with locale_pair, the distinct language pairs in the entries of
// a memory (aliased alias). A memory can have millions of entries but few pairs, so it steps from
// each pair to the next in the index on memory_entries (memory_id, source_locale, target_locale, …)
// and leaves the entries in between unread.
func memoryLocalePairsSQL(alias string) string {
	next := func(after string) string {
		return `select p.source_locale, p.target_locale from memory_entries p where p.memory_id=` + alias + `.id` + after + ` order by p.source_locale, p.target_locale limit 1`
	}
	return `with recursive locale_pair as (
        (` + next("") + `)
        union all
        select following.* from locale_pair last cross join lateral (` + next(` and (p.source_locale, p.target_locale)>(last.source_locale, last.target_locale)`) + `) following
      )`
}

// readMemoryLibrary runs queries that use memoryLocalePairsSQL, in one transaction set up
// for them. JIT compilation takes longer than these queries do. Without sorts, PostgreSQL has to
// find each next pair in the index: right after a large import, when it still takes a memory for a
// small one, it would read and sort all its entries instead, once for each pair.
func readMemoryLibrary(ctx context.Context, pool dictionaryPool, read func(pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `select set_config('jit', 'off', true), set_config('enable_sort', 'off', true), set_config('enable_incremental_sort', 'off', true)`); err != nil {
			return err
		}
		return read(tx)
	})
}

// memorySourceCounts are how many memories match, by where they come from.
type memorySourceCounts struct {
	Native      int `json:"native"`
	ExternalTMS int `json:"external_tms"`
}

func (c memorySourceCounts) total(source string) int {
	switch source {
	case "native":
		return c.Native
	case "external_tms":
		return c.ExternalTMS
	default:
		return c.Native + c.ExternalTMS
	}
}

func countMemoriesBySource(ctx context.Context, tx pgx.Tx, filter *memoryLibraryFilter) (memorySourceCounts, error) {
	var counts memorySourceCounts
	err := tx.QueryRow(ctx, `select count(*) filter (where m.source='native'), count(*) filter (where m.source='external_tms') from memories m where `+filter.where, filter.args...).Scan(&counts.Native, &counts.ExternalTMS)
	return counts, err
}

// memoryLibraryTotals sums up every memory the actor can open, whatever page or filter is shown.
type memoryLibraryTotals struct {
	Memories memorySourceCounts `json:"memories"`
	// Units leaves out the memories whose TMS reports no count. UncountedMemories says how many.
	Units             int `json:"units"`
	UncountedMemories int `json:"uncountedMemories"`
	// Projects are the projects that use at least one of the memories, each once.
	Projects int `json:"projects"`
}

// memoryLibraryTotalsHandler serves GET /v1/orgs/{slug}/translation-memories/totals. With source,
// it only sums up the memories from there.
func (api *memoryAPI) memoryLibraryTotalsHandler(r *http.Request, actor memoryActor) (any, int, error) {
	filter := newMemoryLibraryFilter(actor)
	switch source := r.URL.Query().Get("source"); source {
	case "":
	case "native", "external_tms":
		filter.where += ` and m.source=` + filter.arg(source)
	default:
		return nil, 0, memoryFailure(http.StatusBadRequest, "invalid_query", "source is not valid")
	}
	// The languages a person may read are checked once for each language pair, not for each entry.
	// Archived entries are taken off after the count, which then needs only an index.
	units := `(select count(*) from readable m join memory_entries e on e.memory_id=m.id where m.source='native')
    - (select count(*) from readable m join memory_entries e on e.memory_id=m.id where m.source='native' and e.review_status='archived')`
	if !actor.orgWideAccess() {
		units = `(select count(*) from readable m
    cross join lateral (
      select array_agg(distinct e.target_locale) as locales
      from (` + memoryLocalePairsSQL("m") + ` select * from locale_pair) e
      where ` + memoryEntryReadPredicate("m", "e", 1, 2, 3) + `
    ) readable_locales
    join memory_entries e on e.memory_id=m.id and e.target_locale=any(readable_locales.locales)
    where m.source='native')
    - (select count(*) from readable m join memory_entries e on e.memory_id=m.id
      where m.source='native' and e.review_status='archived' and ` + memoryEntryReadPredicate("m", "e", 1, 2, 3) + `)`
	}
	var totals memoryLibraryTotals
	err := readMemoryLibrary(r.Context(), api.pool, func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), fmt.Sprintf(`
with readable as materialized (
  select m.* from memories m where %s
)
select
  (select count(*) from readable where source='native'),
  (select count(*) from readable where source='external_tms'),
  %s
    + (select coalesce(sum(segment_count), 0) from readable where source='external_tms'),
  (select count(*) from readable where source='external_tms' and segment_count is null),
  -- A memory synced from a TMS project is used by the project linked to it, if there is one.
  (select count(distinct used.project) from (
    select p.id as project
    from readable m
    join project_memories a on a.memory_id=m.id and a.organization_id=$1
    join projects p on p.id=a.project_id and %s
    union all
    select coalesce(linked.id, m.external_provider_kind::text || ':' || m.external_project_id)
    from readable m
    left join lateral (
      select p.id from projects p
      where %s
      order by p.id limit 1
    ) linked on true
    where m.source='external_tms' and m.external_project_id is not null
  ) used)`, filter.where, units, memoryProjectAccessSQL(1, 3, 2), memoryLinkedProjectSQL), filter.args...).
			Scan(&totals.Memories.Native, &totals.Memories.ExternalTMS, &totals.Units, &totals.UncountedMemories, &totals.Projects)
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"totals": totals}, http.StatusOK, nil
}
