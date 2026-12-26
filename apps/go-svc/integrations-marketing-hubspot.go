package main

import (
	"context"
	"net/http"
	"net/url"
	"regexp"
	"strings"

	"golang.org/x/sync/errgroup"
)

const (
	hubspotBaseURL  = "https://api.hubapi.com"
	hubspotMaxPages = 50
	// hubspotMaxBodyBytes is larger than usual: a page of 100 emails or posts carries their content.
	hubspotMaxBodyBytes = 32 << 20

	hubspotEmailsPath    = "/marketing/v3/emails/"
	hubspotBlogPostsPath = "/cms/v3/blogs/posts"
	// hubspotFormsPath mirrors HUBSPOT_FORMS_PATH in apps/hyperlocalise-web/src/lib/hubspot/constants.ts.
	hubspotFormsPath = "/marketing/forms/2026-09-beta"
)

// bracketedLocaleCopyName matches the copies automations make in HubSpot and Mailchimp, such as
// "Welcome [fr-FR]". "Newsletter [March]" is a source of its own.
var bracketedLocaleCopyName = regexp.MustCompile(`\[[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*\]$`)

func isBracketedLocaleCopyName(name string) bool {
	return bracketedLocaleCopyName.MatchString(strings.TrimSpace(name))
}

type hubspotLibrary struct {
	Emails           []marketingItem `json:"emails"`
	Forms            []marketingItem `json:"forms"`
	BlogPosts        []marketingItem `json:"blogPosts"`
	LandingPages     []marketingItem `json:"landingPages"`
	WebsitePages     []marketingItem `json:"websitePages"`
	MessageTemplates []marketingItem `json:"messageTemplates"`
	Warnings         []string        `json:"warnings"`
}

func (api *pipesAPI) getHubspotLibrary(r *http.Request, actor pipesActor) (any, int, error) {
	token, err := api.pipeAccessToken(r.Context(), actor, hubspotProvider.slug)
	if err != nil {
		return nil, 0, hubspotProvider.connectionFailure(err)
	}
	client := api.bearerClient(hubspotBaseURL, token)
	client.maxBodyBytes = hubspotMaxBodyBytes
	library, err := listHubspotLibrary(r.Context(), client)
	if err != nil {
		return nil, 0, hubspotProvider.listFailure(r.Context(), "library", err)
	}
	return map[string]any{"library": library}, http.StatusOK, nil
}

// listHubspotLibrary lists emails, forms and blog posts. The kinds automations do not support yet
// stay empty.
func listHubspotLibrary(ctx context.Context, client marketingClient) (hubspotLibrary, error) {
	library := hubspotLibrary{
		LandingPages: []marketingItem{}, WebsitePages: []marketingItem{}, MessageTemplates: []marketingItem{}, Warnings: []string{},
	}
	group, ctx := errgroup.WithContext(ctx)
	group.Go(func() (err error) {
		library.Emails, err = listHubspotItems(ctx, client, hubspotEmailsPath, url.Values{})
		return err
	})
	group.Go(func() (err error) {
		library.BlogPosts, err = listHubspotItems(ctx, client, hubspotBlogPostsPath, url.Values{})
		return err
	})
	group.Go(func() (err error) {
		library.Forms, err = listHubspotItems(ctx, client, hubspotFormsPath, url.Values{"formTypes": {"hubspot"}})
		return err
	})
	return library, group.Wait()
}

// listHubspotItems leaves out translated copies, by name or because HubSpot links them to a source.
func listHubspotItems(ctx context.Context, client marketingClient, path string, query url.Values) ([]marketingItem, error) {
	items := []marketingItem{}
	query.Set("limit", "100")
	for range hubspotMaxPages {
		var page struct {
			Results []struct {
				ID               string `json:"id"`
				Name             string `json:"name"`
				TranslatedFromID string `json:"translatedFromId"`
			} `json:"results"`
			Paging struct {
				Next struct {
					After string `json:"after"`
				} `json:"next"`
			} `json:"paging"`
		}
		if err := client.getJSON(ctx, path+"?"+query.Encode(), &page); err != nil {
			return nil, err
		}
		for _, result := range page.Results {
			id, name := strings.TrimSpace(result.ID), strings.TrimSpace(result.Name)
			if id == "" || strings.TrimSpace(result.TranslatedFromID) != "" || isBracketedLocaleCopyName(name) {
				continue
			}
			if name == "" {
				name = id
			}
			items = append(items, marketingItem{ID: id, Name: name})
		}
		if page.Paging.Next.After == "" {
			break
		}
		query.Set("after", page.Paging.Next.After)
	}
	return items, nil
}
