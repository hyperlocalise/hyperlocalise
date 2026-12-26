package main

import (
	"context"
	"fmt"
	"maps"
	"net/http"
	"path"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/jackc/pgx/v5"
)

// Splitting files between several people by words
// (docs/adr/2026-12-24-split-files-by-words-design.md). The picked files' strings are read in the
// order the editor shows them and cut into one part for each person, with about as many words each.
// A part is a task on chosen strings, so everything such a task can do works for it.

// maxSplitPeople is how many people files can be split between, as many as a task's audience holds.
const maxSplitPeople = maxTaskAudienceEntries

// splitString is one string to share out.
type splitString struct {
	id, fileID string
	words      int
}

// createdPart is one job of a split, for the response.
type createdPart struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	StringCount int    `json:"stringCount"`
	WordCount   int    `json:"wordCount"`
}

// splitOwners reads the people the files are split between.
func (b jobCreateBody) splitOwners(reviewerID *string) ([]string, error) {
	if b.AssignToAgent {
		return nil, invalidJobAssignees("Only a task for people can be split between them")
	}
	owners := []string{}
	for _, id := range b.AssigneeUserIDs {
		if owner := nonBlank(id); owner != nil && !slices.Contains(owners, *owner) {
			owners = append(owners, *owner)
		}
	}
	if len(owners) < 2 || len(owners) > maxSplitPeople {
		return nil, invalidJobAssignees(fmt.Sprintf("Name 2 to %d people to split the files between", maxSplitPeople))
	}
	if reviewerID != nil && slices.Contains(owners, *reviewerID) {
		return nil, invalidJobAssignees("The reviewer cannot be one of the people who translate")
	}
	return owners, nil
}

// cutByWords cuts strings with these word counts, in order, into at most parts runs with about as
// many words each, and returns where each run ends. No run is empty or longer than maxStrings.
// The strings must fit: len(words) <= parts*maxStrings.
func cutByWords(words []int, parts, maxStrings int) []int {
	parts = min(parts, len(words))
	left := 0
	for _, count := range words {
		left += count
	}
	weight := func(i int) int { return words[i] }
	if left == 0 {
		// Nothing but placeholders and numbers: share the strings evenly.
		left, weight = len(words), func(int) int { return 1 }
	}
	ends := make([]int, 0, parts)
	start := 0
	for ; parts > 0; parts-- {
		// Leave at least one string, and at most maxStrings, for each part after this one.
		first := max(start+1, len(words)-(parts-1)*maxStrings)
		last := min(start+maxStrings, len(words)-(parts-1))
		end, sum := start, 0
		for end < last {
			next := weight(end)
			// Stop where the part is closest to its share of what is left. The numbers are
			// multiplied by the parts left, to stay whole.
			if end >= first && parts > 1 && (2*sum+next)*parts > 2*left {
				break
			}
			sum += next
			end++
		}
		ends = append(ends, end)
		start, left = end, left-sum
	}
	return ends
}

// createSplitJobs makes one task for each person, on their part of the files' strings, and with a
// review step one proofread task after each, on the same strings. All or none are made.
func (api *projectAPI) createSplitJobs(ctx context.Context, actor projectActor, projectID, sourceLocale string, request jobCreateRequest, files []nativejob.SourceStoredFile) (any, int, error) {
	if err := refuseArchivedProject(ctx, api.pool, projectID); err != nil {
		return nil, 0, err
	}
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	items, err := selectSplitStrings(ctx, tx, actor.organizationID, projectID, request, files)
	if err != nil {
		return nil, 0, err
	}
	items, skipped, err := leaveOutStringsInOpenTasks(ctx, tx, actor, projectID, sourceLocale, request, items)
	if err != nil {
		return nil, 0, mapJobCreateError(err)
	}
	if len(items) > len(request.splitOwners)*maxKeyJobStrings {
		return nil, 0, projectFailure(http.StatusBadRequest, "too_many_strings",
			"Each person's part holds at most 5,000 strings. Add people, or pick fewer files.")
	}

	words := make([]int, len(items))
	for i := range items {
		words[i] = items[i].words
	}
	ends := cutByWords(words, len(request.splitOwners), maxKeyJobStrings)
	jobs := []*newJob{}
	created := []createdPart{}
	start := 0
	for i, end := range ends {
		part := items[start:end]
		start = end
		partJobs := request.splitPart(sourceLocale, files, i, len(ends), part)
		count := 0
		for _, item := range part {
			count += item.words
		}
		for _, job := range partJobs {
			if err := insertNewJob(ctx, tx, actor, projectID, request, job); err != nil {
				return nil, 0, mapJobCreateError(err)
			}
			created = append(created, createdPart{ID: job.id, Title: job.title, StringCount: len(part), WordCount: count})
		}
		jobs = append(jobs, partJobs...)
	}
	if err := setNewJobFields(ctx, tx, actor, request, jobs); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("commit split jobs: %w", err)
	}
	if err := api.startNewJobs(ctx, actor, projectID, sourceLocale, request.locales, jobs); err != nil {
		return nil, 0, err
	}
	return map[string]any{"jobs": created, "skippedStringCount": skipped}, http.StatusCreated, nil
}

// splitPart is one person's task on their part, and the review after it.
func (q jobCreateRequest) splitPart(sourceLocale string, files []nativejob.SourceStoredFile, index, parts int, items []splitString) []*newJob {
	title := q.title
	if title == "" {
		title = path.Base(files[0].Filename)
	}
	q.title = fmt.Sprintf("%s (%d/%d)", title, index+1, parts)
	q.metadata = maps.Clone(q.metadata)
	q.metadata["title"] = q.title

	stringIDs := make([]string, len(items))
	for i := range items {
		stringIDs[i] = items[i].id
	}
	kind := "translation"
	if q.proofread {
		kind = "proofread"
	}
	task := q.keyJob(sourceLocale, nil, kind, q.needing, &q.splitOwners[index])
	task.stringIDs = stringIDs
	if !q.reviewStep {
		return []*newJob{task}
	}
	reviewNeeding := ""
	if q.needing != "" {
		// What another open review already has is left out, as without a split.
		reviewNeeding = "approval"
	}
	review := q.keyJob(sourceLocale, nil, "proofread", reviewNeeding, q.reviewerID)
	review.stringIDs = stringIDs
	review.excludeOwnerBefore = true
	review.waitFor(task)
	return []*newJob{task, review}
}

// selectSplitStrings reads the visible strings of the picked files that the request takes, in the
// order of the editor. Asked for every string, it refuses a file that has none, such as one still
// being imported, instead of leaving it out of everyone's task.
func selectSplitStrings(ctx context.Context, tx pgx.Tx, organizationID, projectID string, request jobCreateRequest, files []nativejob.SourceStoredFile) ([]splitString, error) {
	branch := nativejob.NormalizeBranchName(request.branch)
	if branch == "" {
		branch = "main"
	}
	fileIDs := make([]string, len(files))
	for i := range files {
		fileIDs[i] = files[i].ID
	}
	// Also names $5 when every string is asked for.
	leftToDo := "cardinality($5::text[]) > 0"
	if request.needing != "" {
		leftToDo = `exists (select 1 from unnest($5::text[]) as wanted(locale) where ` + stringLeftToDoSQL(request.needing) + `)`
	}
	rows, err := tx.Query(ctx, `
        with picked as (
            select v.repository_source_file_id as file_id, min(v.stored_file_id) as stored_file_id
            from repository_source_file_versions v
            join repository_source_files sf on sf.id = v.repository_source_file_id
            where v.organization_id = $1 and v.project_id = $2 and sf.branch_name = $3 and v.stored_file_id = any($4::text[])
            group by v.repository_source_file_id
        )
        select k.id::text, p.stored_file_id, k.source_text
        from picked p
        join repository_source_files f on f.id = p.file_id
        join project_translation_keys k on k.repository_source_file_id = p.file_id
        where k.organization_id = $1 and k.project_id = $2 and not k.is_hidden and k.branch_name = $3
            and `+editorCatExcludeCalloutFenceSQL("k")+`
            and `+leftToDo+`
        order by f.source_path, k.position, k.key, k.id
        limit $6`, organizationID, projectID, branch, fileIDs, request.locales, maxSplitPeople*maxKeyJobStrings+1)
	if err != nil {
		return nil, fmt.Errorf("select strings to split: %w", err)
	}
	items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (splitString, error) {
		var item splitString
		var text string
		err := row.Scan(&item.id, &item.fileID, &text)
		item.words = countNativeSourceWords(text)
		return item, err
	})
	if err != nil {
		return nil, fmt.Errorf("select strings to split: %w", err)
	}
	if len(items) == 0 {
		return nil, projectFailure(http.StatusBadRequest, "no_strings_matched", "No visible strings in the project's files match the selection")
	}
	if request.needing == "" && len(items) <= maxSplitPeople*maxKeyJobStrings {
		withStrings := map[string]bool{}
		for i := range items {
			withStrings[items[i].fileID] = true
		}
		for i := range files {
			if !withStrings[files[i].ID] {
				return nil, projectFailureDetails(http.StatusBadRequest, "file_has_no_strings",
					path.Base(files[i].Filename)+" has no strings to split. If it was just uploaded, wait until it is imported.",
					map[string]any{"fileId": files[i].ID})
			}
		}
	}
	return items, nil
}

// leaveOutStringsInOpenTasks takes out the strings that open tasks of the same step already cover
// when only work left to do is asked for, and says how many. It does so before the split, so the
// parts stay even: it writes one task with every string, lets the shared rule take them out, and
// undoes that task. Asked for every string, nothing is left out and a clash refuses the tasks.
func leaveOutStringsInOpenTasks(ctx context.Context, tx pgx.Tx, actor projectActor, projectID, sourceLocale string, request jobCreateRequest, items []splitString) ([]splitString, int, error) {
	if request.needing == "" {
		return items, 0, nil
	}
	trial, err := tx.Begin(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("begin trial split: %w", err)
	}
	defer func() { _ = trial.Rollback(ctx) }()
	request.reviewStep = false
	job := request.splitPart(sourceLocale, []nativejob.SourceStoredFile{{}}, 0, 1, items)[0]
	if err := insertNewJob(ctx, trial, actor, projectID, request, job); err != nil {
		return nil, 0, err
	}
	rows, err := trial.Query(ctx, `select translation_key_id::text from translation_job_keys where job_id = $1`, job.id)
	if err != nil {
		return nil, 0, fmt.Errorf("read trial split: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, 0, fmt.Errorf("read trial split: %w", err)
	}
	kept := make(map[string]bool, len(ids))
	for _, id := range ids {
		kept[id] = true
	}
	left := slices.DeleteFunc(slices.Clone(items), func(item splitString) bool { return !kept[item.id] })
	return left, job.skippedStrings, nil
}
