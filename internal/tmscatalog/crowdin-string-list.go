package tmscatalog

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

type crowdinSourceString struct {
	ID         int             `json:"id"`
	FileID     *int            `json:"fileId"`
	Identifier string          `json:"identifier"`
	Text       json.RawMessage `json:"text"`
	Context    *string         `json:"context"`
	Type       *string         `json:"type"`
	IsHidden   bool            `json:"isHidden"`
}

func (s crowdinSourceString) live() LiveString {
	var text string
	if json.Unmarshal(s.Text, &text) != nil {
		// A plural string's text is an object with a form per key.
		var compact bytes.Buffer
		_ = json.Compact(&compact, s.Text)
		text = compact.String()
	}
	return LiveString{
		ID:         strconv.Itoa(s.ID),
		Key:        firstNonBlank(s.Identifier, strconv.Itoa(s.ID)),
		SourceText: text,
		Context:    s.Context,
		Type:       s.Type,
		Hidden:     s.IsHidden,
	}
}

// stringsPage reads one page of source strings, asking for one more than limit
// to learn whether others follow.
func (c *crowdin) stringsPage(ctx context.Context, projectID int, params url.Values, offset, limit int) ([]crowdinSourceString, bool, error) {
	limit = min(max(limit, 1), crowdinPageLimit)
	ask := min(limit+1, crowdinPageLimit)
	params.Set("limit", strconv.Itoa(ask))
	params.Set("offset", strconv.Itoa(offset))
	var body struct {
		Data []struct {
			Data crowdinSourceString `json:"data"`
		} `json:"data"`
	}
	if err := c.doJSON(ctx, http.MethodGet, "/projects/"+strconv.Itoa(projectID)+"/strings?"+params.Encode(), nil, &body); err != nil {
		return nil, false, err
	}
	items := make([]crowdinSourceString, 0, limit)
	for _, item := range body.Data[:min(limit, len(body.Data))] {
		items = append(items, item.Data)
	}
	return items, len(body.Data) >= ask, nil
}

func (c *crowdin) ListStrings(ctx context.Context, projectID string, file File, query StringListQuery) (StringListPage, error) {
	project, projectErr := crowdinIntID(projectID, "project id")
	fileID, fileErr := crowdinIntID(file.ExternalResourceID, "file id")
	if projectErr != nil || fileErr != nil {
		return StringListPage{}, stringInputError("invalid_crowdin_project_or_file_id", "Crowdin project or file identifier is invalid.")
	}
	return crowdinStringPages(query, func(status string, offset, limit int) ([]LiveString, int, bool, error) {
		params := url.Values{}
		// The plain file parameter keeps Crowdin's file order; CroQL is for filters.
		if croql := crowdinStringsCroql(query, nil, status); croql == "" {
			params.Set("fileId", strconv.Itoa(fileID))
		} else {
			params.Set("croql", crowdinStringsCroql(query, []int{fileID}, status))
		}
		items, more, err := c.stringsPage(ctx, project, params, offset, limit)
		if err != nil {
			return nil, 0, false, err
		}
		out := make([]LiveString, len(items))
		for i, item := range items {
			out[i] = item.live()
		}
		return out, len(items), more, nil
	})
}

// ListProjectStrings lists the strings of every file, or of the files at paths.
func (c *crowdin) ListProjectStrings(ctx context.Context, projectID string, paths []string, query StringListQuery) (StringListPage, *File, error) {
	tooLarge := stringInputError("crowdin_cat_all_files_query_too_large", "This Crowdin project has too many files to open All Files at once. Select a single file to view strings instead.")
	project, err := crowdinIntID(projectID, "project id")
	if err != nil {
		return StringListPage{}, nil, stringInputError("invalid_crowdin_project_or_file_id", "Crowdin project identifier is invalid.")
	}
	all, err := c.ListFiles(ctx, Project{ExternalID: projectID}, "", 0)
	if err != nil {
		return StringListPage{}, nil, err
	}
	files := all
	if len(paths) > 0 {
		files = slices.DeleteFunc(slices.Clone(all), func(file File) bool { return !slices.Contains(paths, file.SourcePath) })
	}
	if len(files) == 0 {
		return StringListPage{Strings: []LiveString{}}, nil, nil
	}
	slices.SortStableFunc(files, func(a, b File) int {
		return cmp.Compare(strings.ToLower(a.SourcePath), strings.ToLower(b.SourcePath))
	})
	ids := make([]int, 0, len(files))
	byID := make(map[int]File, len(files))
	for _, file := range files {
		if id, err := crowdinIntID(file.ExternalResourceID, "file id"); err == nil {
			ids = append(ids, id)
			byID[id] = file
		}
	}

	page, err := crowdinStringPages(query, func(status string, offset, limit int) ([]LiveString, int, bool, error) {
		croql := crowdinStringsCroql(query, ids, status)
		if !croqlFits(croql) {
			// Too many files to name. The whole project can still be read, but a subset
			// can't: most of its pages would come back empty.
			croql = crowdinStringsCroql(query, nil, status)
			if len(files) < len(all) || !croqlFits(croql) {
				return nil, 0, false, tooLarge
			}
		}
		params := url.Values{}
		if croql != "" {
			params.Set("croql", croql)
		}
		items, more, err := c.stringsPage(ctx, project, params, offset, limit)
		if providerStatus(err, http.StatusBadRequest, http.StatusRequestURITooLong) {
			return nil, 0, false, tooLarge
		}
		if err != nil {
			return nil, 0, false, err
		}
		out := []LiveString{}
		for _, item := range items {
			if item.FileID == nil {
				continue
			}
			file, ok := byID[*item.FileID]
			if !ok {
				continue
			}
			live := item.live()
			live.SourcePath, live.Format = file.SourcePath, file.Format
			live.ExternalResourceID, live.ResourceType = file.ExternalResourceID, file.ResourceType
			out = append(out, live)
		}
		return out, len(items), more, nil
	})
	return page, &files[0], err
}

// crowdinStringPages reads a page, walking the three statuses in turn when the
// query sorts untranslated strings first. fetch also answers how many strings
// Crowdin returned before any were left out.
func crowdinStringPages(query StringListQuery, fetch func(status string, offset, limit int) ([]LiveString, int, bool, error)) (StringListPage, error) {
	if query.Sort != "untranslated_first" || slices.Contains(crowdinUntranslatedFirst, query.Filter) {
		items, _, more, err := fetch("", query.Offset, query.Limit)
		return StringListPage{Strings: items, HasMore: more}, err
	}
	page := StringListPage{Strings: []LiveString{}}
	offset := query.SortBucketOffset
	for bucket := query.SortBucket; bucket < len(crowdinUntranslatedFirst); {
		items, read, more, err := fetch(crowdinUntranslatedFirst[bucket], offset, query.Limit-len(page.Strings))
		if err != nil {
			return StringListPage{}, err
		}
		page.Strings = append(page.Strings, items...)
		offset += read
		if !more || read == 0 {
			bucket++
			offset = 0
		}
		if len(page.Strings) >= query.Limit && bucket < len(crowdinUntranslatedFirst) {
			page.HasMore, page.NextSortBucket, page.NextSortBucketOffset = true, &bucket, &offset
			return page, nil
		}
	}
	return page, nil
}

func (c *crowdin) StringLabels(ctx context.Context, projectID string) ([]StringLabel, error) {
	project, err := crowdinIntID(projectID, "project id")
	if err != nil {
		return nil, stringInputError("invalid_crowdin_project_or_file_id", "Crowdin project identifier is invalid.")
	}
	labels, err := crowdinList[struct {
		ID    int    `json:"id"`
		Title string `json:"title"`
	}](ctx, c, "/projects/"+strconv.Itoa(project)+"/labels")
	if err != nil {
		return nil, err
	}
	out := make([]StringLabel, len(labels))
	for i, label := range labels {
		out[i] = StringLabel{ID: strconv.Itoa(label.ID), Title: label.Title}
	}
	return out, nil
}
