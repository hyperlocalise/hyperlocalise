package main

import (
	"context"
	"slices"
	"strconv"

	"github.com/jackc/pgx/v5"
)

// qaFindingPage reads one page of the findings of some scans. A string's findings in a language stay
// together, and the strings with an error come before those with warnings only. An error or a
// warning means one that matches the filter.
type qaFindingPage struct {
	// scans is the SQL of the common table expressions that from and matches use.
	scans string
	// from has one row for each scan, with the scan's id as lr.id.
	from string
	// scanOrder is a column of from that goes before the findings' own order, or empty.
	scanOrder string
	// matches is the SQL of the filter for the findings under an alias, without the scan.
	matches func(alias string) string
	args    []any
}

type qaFindingCounts struct{ total, errors int }

func (page qaFindingPage) matchesSQL(alias string) string {
	return alias + `.run_id = lr.id and ` + page.matches(alias)
}

func (page qaFindingPage) count(ctx context.Context, db dictionaryDB) (qaFindingCounts, error) {
	var counts qaFindingCounts
	err := db.QueryRow(ctx, `with `+page.scans+`
        select count(*), count(*) filter (where f.severity = 'error')
        from `+page.from+`
        inner join translation_qa_findings f on `+page.matchesSQL("f"), page.args...).Scan(&counts.total, &counts.errors)
	return counts, err
}

// read gives the rows of a page to scan: columns of each finding f and its project p, in order.
func (page qaFindingPage) read(ctx context.Context, db dictionaryPool, columns string, counts qaFindingCounts, limit, offset int, scan func(pgx.Rows) error) error {
	if offset >= counts.total {
		return nil
	}
	end := offset + limit
	batch := &pgx.Batch{}
	// These reads look expensive to PostgreSQL, because it plans for all findings. Compiling them
	// would take longer than they do. The setting ends with the batch, which is one transaction.
	batch.Queue(`select set_config('jit', 'off', true)`)
	batch.Queue(page.sql(columns, counts, end), append(slices.Clone(page.args), limit, offset, end)...).Query(scan)
	return db.SendBatch(ctx, batch).Close()
}

// sql puts the page together from each scan's first findings, up to the end of the page. They are
// read in the order of idx_translation_qa_findings_run_locale, and stop there. Sorting a scan's
// findings by whether their string has an error would take all of them for every page.
func (page qaFindingPage) sql(columns string, counts qaFindingCounts, end int) string {
	limitN, offsetN, endN := len(page.args)+1, len(page.args)+2, len(page.args)+3
	const order = `f.target_locale, f.key, f.source_path, f.severity, f.id`
	const findings = `select f.id, f.target_locale, f.key, f.source_path, f.severity`
	stop := `
            order by ` + order + `
            limit $` + strconv.Itoa(endN) + `::bigint`
	hasError := `exists (
                select 1 from translation_qa_findings e
                where ` + page.matchesSQL("e") + ` and e.severity = 'error'
                    and e.target_locale = f.target_locale and e.key = f.key
                    and e.source_path is not distinct from f.source_path)`

	var first string
	switch {
	case counts.errors == 0 || counts.errors == counts.total:
		first = findings + `, 0 as rank
            from translation_qa_findings f
            where ` + page.matchesSQL("f") + stop
	case end <= counts.errors:
		// The page ends before the strings that have only warnings.
		first = findings + `, 0 as rank
            from translation_qa_findings f
            where ` + page.matchesSQL("f") + ` and (f.severity = 'error' or ` + hasError + `)` + stop
	default:
		// The strings with an error are looked up from the errors, which can be a few in many findings.
		first = `(` + findings + `, 0 as rank
            from (
                select distinct e.target_locale, e.key, e.source_path
                from translation_qa_findings e
                where ` + page.matchesSQL("e") + ` and e.severity = 'error'
            ) string
            inner join translation_qa_findings f on f.target_locale = string.target_locale and f.key = string.key
                and f.source_path is not distinct from string.source_path
            where ` + page.matchesSQL("f") + stop + `
            ) union all (` + findings + `, 1 as rank
            from translation_qa_findings f
            where ` + page.matchesSQL("f") + ` and f.severity <> 'error' and not ` + hasError + stop + `)`
	}
	scanOrder := ""
	if page.scanOrder != "" {
		scanOrder = page.scanOrder + `, `
	}
	// The page is put together from ids, and the texts of its findings are read after it.
	return `with ` + page.scans + `,
        page as materialized (
            select f.id, row_number() over (order by f.rank, ` + scanOrder + order + `) as place
            from ` + page.from + `
            cross join lateral (` + first + `
            ) f
            order by place
            limit $` + strconv.Itoa(limitN) + ` offset $` + strconv.Itoa(offsetN) + `
        )
        select ` + columns + `
        from page
        inner join translation_qa_findings f on f.id = page.id
        inner join projects p on p.id = f.project_id
        order by page.place`
}
