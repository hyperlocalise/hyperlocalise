package main

import (
	"net/http"
	"sort"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
)

// Visual context coverage: how many of a branch's strings have a picture.
//
// A string is covered when it has a manual binding, or when the latest working version of an
// HTML preview, video or image capture shows it. Accepting an automatic match makes it manual,
// so covered means someone or the app itself placed it. A string with only automatic bindings
// is pending: matching found it but nobody has reviewed it. Hidden strings are left out, as
// they are from progress.

type editorCatVisualContextCoverageCounts struct {
	TotalStrings     int `json:"totalStrings"`
	CoveredStrings   int `json:"coveredStrings"`
	PendingStrings   int `json:"pendingStrings"`
	UncoveredStrings int `json:"uncoveredStrings"`
}

func (c *editorCatVisualContextCoverageCounts) add(other editorCatVisualContextCoverageCounts) {
	c.TotalStrings += other.TotalStrings
	c.CoveredStrings += other.CoveredStrings
	c.PendingStrings += other.PendingStrings
	c.UncoveredStrings += other.UncoveredStrings
}

type editorCatVisualContextCoverageFile struct {
	// Null for strings that belong to no source file.
	SourcePath *string `json:"sourcePath"`
	editorCatVisualContextCoverageCounts
}

type editorCatVisualContextCoverage struct {
	Branch string `json:"branch"`
	editorCatVisualContextCoverageCounts
	// Least covered first, so the files that need screenshots lead.
	Files []editorCatVisualContextCoverageFile `json:"files"`
}

// visualContextCoverageSQL counts a branch's visible strings per source file. Bindings and
// capture occurrences are folded to one row per key first, so the count is one pass over the
// branch's keys however many pictures a key is on.
var visualContextCoverageSQL = `
    select f.source_path,
           count(*)::int,
           count(*) filter (where b.has_manual)::int,
           count(*) filter (where not b.has_manual)::int
    from project_translation_keys k
    left join (
        select p.translation_key_id, bool_or(p.placed) as has_manual
        from (
            select vb.translation_key_id, vb.source = 'manual' as placed
            from project_visual_context_bindings vb
            where vb.organization_id=$1 and vb.project_id=$2
            union all
            select vo.translation_key_id, true
            from (
                select distinct on (v.capture_id) v.id
                from project_visual_context_asset_revisions v
                where v.organization_id=$1 and v.project_id=$2 and v.status = 'ready'
                order by v.capture_id, v.revision desc
            ) latest
            join project_visual_context_occurrences vo on vo.revision_id = latest.id
        ) p
        group by p.translation_key_id
    ) b on b.translation_key_id = k.id
    left join repository_source_files f on f.id = k.repository_source_file_id
    where k.organization_id=$1 and k.project_id=$2 and k.branch_name=$3
      and k.is_hidden = false and ` + editorCatExcludeCalloutFenceSQL("k") + `
    group by f.source_path`

// getVisualContextCoverage serves `GET .../visual-context/coverage?branch=`.
func (api *editorCatAPI) getVisualContextCoverage(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	branch := nativeproject.ResolveBranchName(r.URL.Query().Get("branch"))
	rows, err := api.Pool.Query(r.Context(), visualContextCoverageSQL, actor.OrganizationID, project.ID, branch)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	coverage := editorCatVisualContextCoverage{Branch: branch, Files: []editorCatVisualContextCoverageFile{}}
	for rows.Next() {
		var file editorCatVisualContextCoverageFile
		if err := rows.Scan(&file.SourcePath, &file.TotalStrings, &file.CoveredStrings, &file.PendingStrings); err != nil {
			return nil, 0, err
		}
		file.UncoveredStrings = file.TotalStrings - file.CoveredStrings - file.PendingStrings
		coverage.add(file.editorCatVisualContextCoverageCounts)
		coverage.Files = append(coverage.Files, file)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	sortVisualContextCoverageFiles(coverage.Files)
	return map[string]any{"coverage": coverage}, http.StatusOK, nil
}

// sortVisualContextCoverageFiles puts the least covered files first, then the larger one,
// then by path. File-less strings go last among equals.
func sortVisualContextCoverageFiles(files []editorCatVisualContextCoverageFile) {
	sort.SliceStable(files, func(i, j int) bool {
		a, b := files[i], files[j]
		// Compare covered/total without floating point: a.c/a.t < b.c/b.t.
		left, right := a.CoveredStrings*b.TotalStrings, b.CoveredStrings*a.TotalStrings
		if left != right {
			return left < right
		}
		if a.TotalStrings != b.TotalStrings {
			return a.TotalStrings > b.TotalStrings
		}
		if (a.SourcePath == nil) != (b.SourcePath == nil) {
			return b.SourcePath == nil
		}
		return a.SourcePath != nil && *a.SourcePath < *b.SourcePath
	})
}
