package main

import (
	"context"
	"net/http"
	"net/url"
	"regexp"
	"strings"

	"golang.org/x/sync/errgroup"
	"golang.org/x/text/language"
)

const loopsBaseURL = "https://app.loops.so/api/v1"

// loopsMaxPages bounds a list (50 items a page) whose next cursor never ends.
const loopsMaxPages = 50

// loopsLocaleCopyName matches a name that ends with a language, as those of the copies that a push
// makes do. isLoopsLocaleCopyName in the web app has the same rule.
var loopsLocaleCopyName = regexp.MustCompile(`\[([a-z]{2,3})(?:[-_][A-Za-z0-9]+)*\]$`)

func (api *pipesAPI) pingLoops(ctx context.Context, apiKey string) error {
	status, _, err := api.bearerClient(loopsBaseURL, apiKey).get(ctx, "/api-key")
	switch {
	case err != nil || status == http.StatusTooManyRequests || status >= 500:
		return loopsProvider.failure(http.StatusServiceUnavailable, "temporarily_unavailable", "Loops did not accept the request. Wait a moment and try saving again.")
	case status >= 200 && status <= 299:
		return nil
	default:
		return loopsProvider.failure(http.StatusBadRequest, "credentials_invalid", "Loops rejected this API key. Check the key and try again.")
	}
}

type loopsLibrary struct {
	Transactional []marketingItem `json:"transactional"`
	Campaigns     []marketingItem `json:"campaigns"`
	Workflows     []marketingItem `json:"workflows"`
}

func (api *pipesAPI) getLoopsLibrary(r *http.Request, actor pipesActor) (any, int, error) {
	apiKey, err := api.apiKeyFor(r.Context(), actor.accountRef(), loopsProvider.slug)
	if err != nil {
		return nil, 0, loopsProvider.connectionFailure(err)
	}
	client := api.bearerClient(loopsBaseURL, apiKey)
	var library loopsLibrary
	group, ctx := errgroup.WithContext(r.Context())
	for path, items := range map[string]*[]marketingItem{
		"/transactional-emails": &library.Transactional,
		"/campaigns":            &library.Campaigns,
		"/workflows":            &library.Workflows,
	} {
		group.Go(func() (err error) {
			*items, err = listLoopsItems(ctx, client, path)
			return err
		})
	}
	if err := group.Wait(); err != nil {
		return nil, 0, loopsProvider.listFailure(r.Context(), "library", err)
	}
	return library, http.StatusOK, nil
}

func listLoopsItems(ctx context.Context, client marketingClient, path string) ([]marketingItem, error) {
	items := []marketingItem{}
	cursor := ""
	for range loopsMaxPages {
		var body struct {
			Pagination struct {
				NextCursor string `json:"nextCursor"`
			} `json:"pagination"`
			Data []marketingItem `json:"data"`
		}
		query := "?perPage=50"
		if cursor != "" {
			query += "&cursor=" + url.QueryEscape(cursor)
		}
		if err := client.getJSON(ctx, path+query, &body); err != nil {
			return nil, err
		}
		for _, item := range body.Data {
			if !isLoopsLocaleCopy(item.Name) {
				items = append(items, item)
			}
		}
		if cursor = body.Pagination.NextCursor; cursor == "" {
			break
		}
	}
	return items, nil
}

func isLoopsLocaleCopy(name string) bool {
	match := loopsLocaleCopyName.FindStringSubmatch(strings.TrimSpace(name))
	if match == nil {
		return false
	}
	_, err := language.ParseBase(match[1])
	return err == nil
}
