package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"golang.org/x/sync/errgroup"
)

const (
	mailchimpLoginURL = "https://login.mailchimp.com"
	mailchimpPageSize = 100
)

func mailchimpCredentialsInvalid() error {
	return mailchimpProvider.failure(http.StatusBadRequest, "credentials_invalid", "Mailchimp rejected this connection. Reconnect in Integrations and try again.")
}

type mailchimpUnsupportedItem struct {
	marketingItem
	Reason string `json:"reason"`
}

type mailchimpLibrary struct {
	Campaigns            []marketingItem            `json:"campaigns"`
	Templates            []marketingItem            `json:"templates"`
	UnsupportedTemplates []mailchimpUnsupportedItem `json:"unsupportedTemplates"`
	Warnings             []string                   `json:"warnings"`
}

func (api *pipesAPI) getMailchimpLibrary(r *http.Request, actor pipesActor) (any, int, error) {
	token, err := api.pipeAccessToken(r.Context(), actor, mailchimpProvider.slug)
	if err != nil {
		return nil, 0, mailchimpProvider.connectionFailure(err)
	}
	client, err := api.mailchimpClient(r.Context(), token)
	if err != nil {
		return nil, 0, err
	}
	library, err := listMailchimpLibrary(r.Context(), client)
	if err != nil {
		return nil, 0, mailchimpProvider.listFailure(r.Context(), "library", err)
	}
	return map[string]any{"library": library}, http.StatusOK, nil
}

// mailchimpClient asks Mailchimp which data center the account is in.
func (api *pipesAPI) mailchimpClient(ctx context.Context, token string) (marketingClient, error) {
	client := api.bearerClient(mailchimpLoginURL, token)
	var metadata struct {
		APIEndpoint string `json:"api_endpoint"`
	}
	if err := client.getJSON(ctx, "/oauth2/metadata", &metadata); err != nil {
		return marketingClient{}, mailchimpProvider.listFailure(ctx, "metadata", err)
	}
	client.baseURL = mailchimpMarketingBaseURL(metadata.APIEndpoint)
	if client.baseURL == "" {
		return marketingClient{}, mailchimpCredentialsInvalid()
	}
	return client, nil
}

func mailchimpMarketingBaseURL(endpoint string) string {
	endpoint = strings.TrimRight(strings.TrimSpace(endpoint), "/")
	if endpoint == "" || strings.HasSuffix(endpoint, "/3.0") {
		return endpoint
	}
	return endpoint + "/3.0"
}

type mailchimpCampaign struct {
	ID       string `json:"id"`
	Settings struct {
		Title       string `json:"title"`
		SubjectLine string `json:"subject_line"`
	} `json:"settings"`
}

type mailchimpTemplate struct {
	ID          json.Number `json:"id"`
	Name        string      `json:"name"`
	Type        string      `json:"type"`
	ContentType string      `json:"content_type"`
	DragAndDrop bool        `json:"drag_and_drop"`
	Active      *bool       `json:"active"`
}

// skipReason mirrors mailchimpTemplateSkipReason in
// apps/hyperlocalise-web/src/lib/mailchimp/template-importability.ts, which the import uses.
func (t mailchimpTemplate) skipReason() string {
	switch {
	case t.Type != "user":
		return "Mailchimp gallery template"
	case t.Active != nil && !*t.Active:
		return "inactive in Mailchimp"
	case t.ContentType == "multichannel", t.ContentType == "template", t.DragAndDrop && t.ContentType != "html":
		return "drag-and-drop (import campaigns or HTML templates instead)"
	default:
		return ""
	}
}

// mailchimpPreviewCampaignTitle starts the title of the drafts that an import makes to read a template
// (MAILCHIMP_PREVIEW_CAMPAIGN_TITLE in the web app's remote-html.ts), and deletes again.
const mailchimpPreviewCampaignTitle = "HL template preview "

func visibleMailchimpItem(id, name string) (marketingItem, bool) {
	id, name = strings.TrimSpace(id), strings.TrimSpace(name)
	if id == "" || isBracketedLocaleCopyName(name) || strings.HasPrefix(name, mailchimpPreviewCampaignTitle) {
		return marketingItem{}, false
	}
	if name == "" {
		name = id
	}
	return marketingItem{ID: id, Name: name}, true
}

func listMailchimpLibrary(ctx context.Context, client marketingClient) (mailchimpLibrary, error) {
	library := mailchimpLibrary{
		Campaigns: []marketingItem{}, Templates: []marketingItem{},
		UnsupportedTemplates: []mailchimpUnsupportedItem{}, Warnings: []string{},
	}
	var campaigns []mailchimpCampaign
	var templates []mailchimpTemplate
	group, groupCtx := errgroup.WithContext(ctx)
	group.Go(func() (err error) {
		campaigns, err = listMailchimpPages[mailchimpCampaign](groupCtx, client, "/campaigns?type=regular", "campaigns")
		return err
	})
	group.Go(func() (err error) {
		templates, err = listMailchimpPages[mailchimpTemplate](groupCtx, client, "/templates?type=user", "templates")
		return err
	})
	if err := group.Wait(); err != nil {
		return library, err
	}
	for _, campaign := range campaigns {
		title := strings.TrimSpace(campaign.Settings.Title)
		if title == "" {
			title = campaign.Settings.SubjectLine
		}
		if item, ok := visibleMailchimpItem(campaign.ID, title); ok {
			library.Campaigns = append(library.Campaigns, item)
		}
	}
	for _, template := range templates {
		item, ok := visibleMailchimpItem(template.ID.String(), template.Name)
		if !ok {
			continue
		}
		if reason := template.skipReason(); reason != "" {
			library.UnsupportedTemplates = append(library.UnsupportedTemplates, mailchimpUnsupportedItem{marketingItem: item, Reason: reason})
			continue
		}
		library.Templates = append(library.Templates, item)
	}
	switch count := len(library.UnsupportedTemplates); {
	case count == 1:
		library.Warnings = append(library.Warnings, library.UnsupportedTemplates[0].Name+" is drag-and-drop — import the campaign instead.")
	case count > 1:
		library.Warnings = append(library.Warnings, fmt.Sprintf("%d drag-and-drop templates can't be imported — use campaigns or code-your-own HTML templates.", count))
	}
	return library, nil
}

func listMailchimpPages[T any](ctx context.Context, client marketingClient, path, key string) ([]T, error) {
	var all []T
	for {
		var body map[string]json.RawMessage
		if err := client.getJSON(ctx, fmt.Sprintf("%s&count=%d&offset=%d", path, mailchimpPageSize, len(all)), &body); err != nil {
			return nil, err
		}
		var batch []T
		if raw := body[key]; raw != nil {
			if err := json.Unmarshal(raw, &batch); err != nil {
				return nil, errors.New("read " + key + " from Mailchimp: " + err.Error())
			}
		}
		all = append(all, batch...)
		if len(batch) < mailchimpPageSize {
			return all, nil
		}
	}
}
