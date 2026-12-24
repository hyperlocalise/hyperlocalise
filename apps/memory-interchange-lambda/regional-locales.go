package main

import (
	"context"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/barelocale"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// useRegionalLocales gives candidates in a bare language the locale that the memory's projects use
// for it, or the workspace's projects when the memory has none yet.
func useRegionalLocales(ctx context.Context, pool *pgxpool.Pool, memoryID string, candidates []memoryinterchange.Candidate) error {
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
		return err
	}
	inUse, err := pgx.CollectRows(rows, pgx.RowTo[string])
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
