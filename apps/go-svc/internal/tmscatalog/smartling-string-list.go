package tmscatalog

import (
	"context"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

type smartlingListedString struct {
	Hashcode string  `json:"hashcode"`
	Text     string  `json:"stringText"`
	Variant  *string `json:"stringVariant"`
	Metadata struct {
		Instruction *string `json:"instruction"`
	} `json:"metadata"`
	Keys []struct {
		Key     string `json:"key"`
		FileURI string `json:"fileUri"`
	} `json:"keys"`
}

func (s smartlingListedString) live(fileURI string) LiveString {
	key := ""
	for _, candidate := range s.Keys {
		if key == "" || candidate.FileURI == fileURI {
			key = candidate.Key
		}
	}
	return LiveString{
		ID:         s.Hashcode,
		Key:        firstNonBlank(key, deref(s.Variant), s.Hashcode),
		SourceText: firstNonBlank(s.Text, s.Hashcode),
		Type:       trimmedPtr(s.Variant),
	}
}

func (s *smartling) listedStrings(ctx context.Context, projectID string, params url.Values) (smartlingPage[smartlingListedString], error) {
	var page smartlingPage[smartlingListedString]
	err := s.doData(ctx, http.MethodGet, smartlingStringsAPI+"/projects/"+url.PathEscape(projectID)+"/source-strings?"+params.Encode(), nil, &page)
	return page, err
}

// ListStrings lists a file's strings, or the one string file is.
func (s *smartling) ListStrings(ctx context.Context, projectID string, file File, query StringListQuery) (StringListPage, error) {
	ref := StringRef{ProjectID: projectID, ResourceID: file.ExternalResourceID, ResourceType: file.ResourceType, SourcePath: file.SourcePath}
	fileURI := smartlingFileURI(ref)
	params := url.Values{}
	if fileURI != "" {
		params.Set("fileUri", fileURI)
	}
	keep := func(ctx context.Context, items []smartlingListedString) ([]LiveString, error) {
		found := []LiveString{}
		for _, item := range items {
			if live := item.live(fileURI); live.matches(query.Search) {
				found = append(found, live)
			}
		}
		if query.Filter != "has_issues" || len(found) == 0 {
			return found, nil
		}
		return s.withOpenIssues(ctx, projectID, query.Locale, found)
	}

	if file.ResourceType == "key" {
		hashcode := file.ExternalResourceID
		if _, after, ok := strings.Cut(hashcode, "::"); ok {
			hashcode = after
		} else if index := strings.LastIndex(file.SourcePath, "/keys/"); index > 0 {
			hashcode = firstNonBlank(file.SourcePath[index+len("/keys/"):], hashcode)
		}
		params.Set("hashcodes", hashcode)
		page, err := s.listedStrings(ctx, projectID, params)
		if err != nil {
			return StringListPage{}, err
		}
		found, err := keep(ctx, page.Items)
		if err != nil || len(found) == 0 {
			return StringListPage{Strings: []LiveString{}}, err
		}
		return singleString(found[0], query), nil
	}

	params.Set("limit", strconv.Itoa(stringScanPageSize))
	direct := blank(query.Search) && query.Filter != "has_issues"
	return scanStrings(ctx, query, direct, func(ctx context.Context, number int) ([]LiveString, bool, error) {
		params.Set("offset", strconv.Itoa((number-1)*stringScanPageSize))
		page, err := s.listedStrings(ctx, projectID, params)
		if err != nil {
			return nil, false, err
		}
		found, err := keep(ctx, page.Items)
		more := len(page.Items) == stringScanPageSize
		if page.TotalCount != nil {
			more = more && number*stringScanPageSize < *page.TotalCount
		}
		return found, more, err
	})
}

// withOpenIssues keeps the strings that have an open issue in locale.
func (s *smartling) withOpenIssues(ctx context.Context, projectID, locale string, items []LiveString) ([]LiveString, error) {
	hashcodes := make([]string, len(items))
	for i, item := range items {
		hashcodes[i] = item.ID
	}
	issues, err := s.issues(ctx, projectID, map[string]any{
		"stringFilter":    map[string]any{"hashcodes": hashcodes, "localeIds": []string{locale}},
		"issueStateCodes": []string{"OPENED"},
	})
	if err != nil {
		return nil, err
	}
	open := map[string]bool{}
	for _, issue := range issues {
		open[issue.String.Hashcode] = true
	}
	found := []LiveString{}
	for _, item := range items {
		if open[item.ID] {
			found = append(found, item)
		}
	}
	return found, nil
}

func (s *smartling) ListProjectStrings(context.Context, string, []string, StringListQuery) (StringListPage, *File, error) {
	return StringListPage{}, nil, ErrUnsupported
}

func (s *smartling) StringLabels(context.Context, string) ([]StringLabel, error) {
	return []StringLabel{}, nil
}
