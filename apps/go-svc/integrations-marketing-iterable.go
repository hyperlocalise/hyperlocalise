package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strings"

	"golang.org/x/sync/errgroup"
)

var iterableBaseURLs = map[string]string{
	"us": "https://api.iterable.com",
	"eu": "https://api.eu.iterable.com",
}

// iterableMediums is also the order templates are listed in.
var iterableMediums = []string{"Email", "InApp", "Push", "SMS"}

// iterableLocalizedCopyName matches the templates that a push makes. isIterableLocalizedCopyName in the web
// app has the same rule.
var iterableLocalizedCopyName = regexp.MustCompile(`^HL .+ \(localized(?: in-app)?(?: \d+)?\)$`)

func (api *pipesAPI) iterableClient(apiKey, region string) marketingClient {
	return marketingClient{
		api: api, baseURL: iterableBaseURLs[region], header: "Api-Key",
		credential: strings.TrimSpace(apiKey), maxBodyBytes: integrationMaxBodyBytes,
	}
}

func (api *pipesAPI) pingIterable(ctx context.Context, apiKey, region string) error {
	status, _, err := api.iterableClient(apiKey, region).get(ctx, "/api/templates?page=1&pageSize=1")
	switch {
	case err == nil && status >= 200 && status <= 299:
		return nil
	case err == nil && (status == http.StatusUnauthorized || status == http.StatusForbidden):
		return iterableProvider.failure(http.StatusBadRequest, "credentials_invalid", "Iterable rejected this API key for that data center. Check both and try again.")
	case err == nil && (status == http.StatusTooManyRequests || status >= 500):
		return iterableProvider.failure(http.StatusServiceUnavailable, "temporarily_unavailable", "Iterable did not accept the request. Wait a moment and try saving again.")
	default:
		return iterableProvider.failure(http.StatusBadRequest, "region_unreachable", "Could not reach that Iterable data center. Confirm the region matches the project that issued the key.")
	}
}

type iterableLibrary struct {
	Templates []marketingItem `json:"templates"`
	Snippets  []marketingItem `json:"snippets"`
}

func (api *pipesAPI) getIterableLibrary(r *http.Request, actor pipesActor) (any, int, error) {
	if _, err := optionalQueryID(r, "projectId", 0); err != nil {
		return nil, 0, err
	}
	apiKey, err := api.apiKeyFor(r.Context(), actor.accountRef(), iterableProvider.slug)
	if err != nil {
		return nil, 0, iterableProvider.connectionFailure(err)
	}
	region, err := api.savedMarketingSetting(r.Context(), actor, pipesSettingsIterable)
	if err != nil {
		return nil, 0, err
	}
	if region == "" {
		return nil, 0, iterableProvider.failure(http.StatusBadRequest, "region_missing", "Save an Iterable data center in Integrations before using it.")
	}
	library, err := listIterableLibrary(r.Context(), api.iterableClient(apiKey, region))
	if err != nil {
		return nil, 0, iterableProvider.listFailure(r.Context(), "library", err)
	}
	return library, http.StatusOK, nil
}

func listIterableLibrary(ctx context.Context, client marketingClient) (iterableLibrary, error) {
	library := iterableLibrary{Templates: []marketingItem{}, Snippets: []marketingItem{}}
	byMedium := make([][]marketingItem, len(iterableMediums))
	group, ctx := errgroup.WithContext(ctx)
	for i, medium := range iterableMediums {
		group.Go(func() (err error) {
			byMedium[i], err = listIterableTemplates(ctx, client, medium)
			return err
		})
	}
	group.Go(func() error {
		var body struct {
			Snippets []struct {
				Name string `json:"name"`
			} `json:"snippets"`
		}
		if err := client.getJSON(ctx, "/api/snippets", &body); err != nil {
			return err
		}
		// Iterable addresses a snippet by its name.
		for _, snippet := range body.Snippets {
			library.Snippets = append(library.Snippets, marketingItem{ID: snippet.Name, Name: snippet.Name})
		}
		return nil
	})
	if err := group.Wait(); err != nil {
		return iterableLibrary{}, err
	}
	for _, templates := range byMedium {
		library.Templates = append(library.Templates, templates...)
	}
	return library, nil
}

func listIterableTemplates(ctx context.Context, client marketingClient, medium string) ([]marketingItem, error) {
	var items []marketingItem
	for page := 1; ; page++ {
		var body struct {
			Templates []struct {
				ID   json.Number `json:"templateId"`
				Name string      `json:"name"`
			} `json:"templates"`
			NextPageURL string `json:"nextPageUrl"`
		}
		if err := client.getJSON(ctx, fmt.Sprintf("/api/templates?messageMedium=%s&page=%d&pageSize=1000", medium, page), &body); err != nil {
			return nil, err
		}
		for _, template := range body.Templates {
			if iterableLocalizedCopyName.MatchString(strings.TrimSpace(template.Name)) {
				continue
			}
			items = append(items, marketingItem{ID: template.ID.String(), Name: template.Name})
		}
		if body.NextPageURL == "" || len(body.Templates) == 0 {
			return items, nil
		}
	}
}
