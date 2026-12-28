package main

import (
	"fmt"
	"strings"
)

// jobSort orders a jobs list by one column or by one of the workspace's own fields:
// `sortField=<column or field id>`, with a `-` before it for the other way round.
type jobSort struct {
	// One of jobSortColumns, or empty when the list is sorted by a field.
	column     string
	fieldID    string
	descending bool
}

// jobShownNameSQL is about the name the job lists show (getJobName in the web app's job-row.tsx).
// The words that name puts before some of them, such as "Review:", are the reader's own language,
// so the web app puts the jobs it gets in their final order.
const jobShownNameSQL = `lower(coalesce(nullif(e.title, ''), nullif(j.input_payload->'metadata'->>'title', ''),
                case j.kind
                    when 'review' then 'review: ' || nullif(r.criteria, '')
                    when 'sync' then concat_ws(' ', coalesce(s.direction::text, 'sync'), s.connector_kind::text)
                    when 'asset_management' then concat_ws(' ', coalesce(a.operation::text, 'manage'), a.asset_type::text)
                    when 'research' then 'research: ' || nullif(j.input_payload->>'scope', '')
                end,
                nullif(left(j.input_payload->>'sourceText', 72), ''),
                nullif(j.input_payload->'metadata'->>'sourcePath', ''), nullif(j.input_payload->'metadata'->>'sourceFilename', ''),
                (select coalesce(nullif(f.metadata->>'sourcePath', ''), f.filename) from stored_files f
                    where f.organization_id = j.organization_id and f.id = j.input_payload->>'sourceFileId'),
                j.id))`

// jobSortColumns are the columns that sort. What needs work comes first by status, as in the web
// app's job-sort.ts, which has the same order.
var jobSortColumns = map[string]string{
	"name": jobShownNameSQL,
	"status": `case j.status when 'waiting_for_review' then 0 when 'failed' then 1 when 'queued' then 2
                when 'running' then 3 when 'succeeded' then 4 else 5 end`,
	"project": "lower(p.name)",
	"due":     jobDueAtSQL,
	"updated": "j.updated_at",
}

func parseJobSort(raw string) (*jobSort, bool) {
	if raw == "" {
		return nil, true
	}
	id, descending := strings.CutPrefix(raw, "-")
	if _, ok := jobSortColumns[id]; ok {
		return &jobSort{column: id, descending: descending}, true
	}
	if !isUUID36(id) {
		return nil, false
	}
	return &jobSort{fieldID: id, descending: descending}, true
}

func (s jobSort) direction() string {
	if s.descending {
		return "desc"
	}
	return "asc"
}

// columnOrderSQL orders jobs (aliased j, with their details joined as in jobRecordFromSQL) by the
// column. Jobs without a value stay last either way.
func (s jobSort) columnOrderSQL() string {
	order := jobSortColumns[s.column] + " " + s.direction() + " nulls last, " + jobListOrderSQL(false)
	if s.column == "due" {
		// Nobody waits for a finished job, and there are far more of them than one list holds.
		return "(j.status in ('succeeded', 'cancelled')), " + order
	}
	return order
}

// fieldOrderSQL orders jobs (aliased j) by the field: numbers by amount, choices in their list's
// order, the rest as text. Jobs without a value stay last either way.
func (s jobSort) fieldOrderSQL(fieldParam int) string {
	direction := s.direction()
	from := fmt.Sprintf(` from job_custom_field_values fv where fv.job_id = j.id and fv.field_id = $%d::uuid)`, fieldParam)
	return `(select case jsonb_typeof(fv.value)
                when 'number' then (fv.value #>> '{}')::numeric
                when 'boolean' then (fv.value = 'true'::jsonb)::int
                else (select min(o.position) from custom_field_options o
                    where o.field_id = fv.field_id and fv.value ? o.id::text) end` + from + " " + direction + ` nulls last,
            (select lower(fv.value #>> '{}')` + from + " " + direction + ` nulls last,
            ` + jobListOrderSQL(false)
}
