package main

import (
	"context"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/barelocale"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// useRegionalLocales gives candidates in a bare language the locale that the memory's projects use
// for it, or the workspace's projects when the memory has none yet.
func useRegionalLocales(ctx context.Context, pool *pgxpool.Pool, memoryID string, candidates []memoryinterchange.Candidate) error {
	inUse, err := projectLocales(ctx, pool, memoryID)
	if err != nil {
		return err
	}
	for i := range candidates {
		source := barelocale.Regional(candidates[i].SourceLocale, inUse)
		target := barelocale.Regional(candidates[i].TargetLocale, inUse)
		if source == target {
			// The TMS tells en and en-US apart, so the pair keeps its own names.
			continue
		}
		candidates[i].SourceLocale, candidates[i].TargetLocale = source, target
	}
	return nil
}

// projectLocales lists the languages of the memory's projects, or of the workspace's projects when
// the memory has none yet.
func projectLocales(ctx context.Context, pool *pgxpool.Pool, memoryID string) ([]string, error) {
	rows, err := pool.Query(ctx, `
		with attached as (select project_id from project_memories where memory_id=$1)
		select distinct locale.value
		from memories m
		join projects p on p.organization_id = m.organization_id and p.source = 'native'
		cross join lateral (
			select p.source_locale as value
			union all
			select jsonb_array_elements_text(p.target_locales)
		) locale
		where m.id=$1 and locale.value <> ''
		  and (p.id in (select project_id from attached) or not exists (select 1 from attached))
		order by locale.value`, memoryID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// suggestLocales fills in the regional locale behind each bare language of the file. The memory's
// own languages come first: a unit saved as fr never matches a memory that holds fr-FR.
func suggestLocales(ctx context.Context, pool *pgxpool.Pool, memoryID string, locales []memoryinterchange.FileLocale) error {
	if !slices.ContainsFunc(locales, func(locale memoryinterchange.FileLocale) bool { return !strings.Contains(locale.Locale, "-") }) {
		return nil
	}
	rows, err := pool.Query(ctx, `
		select source_locale from memory_entries where memory_id=$1
		union
		select target_locale from memory_entries where memory_id=$1`, memoryID)
	if err != nil {
		return err
	}
	inMemory, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	inProjects, err := projectLocales(ctx, pool, memoryID)
	if err != nil {
		return err
	}
	for i := range locales {
		bare := locales[i].Locale
		language := func(locale string) bool {
			name, _, _ := strings.Cut(locale, "-")
			return strings.EqualFold(name, bare)
		}
		inUse := inProjects
		if slices.ContainsFunc(inMemory, language) {
			inUse = inMemory
		}
		if suggested := barelocale.Regional(bare, inUse); suggested != bare {
			locales[i].SuggestedLocale = suggested
		}
	}
	return nil
}
