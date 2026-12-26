package main

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// customerIoMaxPages bounds a list (100 items a page) whose next token never ends.
const customerIoMaxPages = 50

var customerIoBaseURLs = map[string]string{
	"us": "https://api.customer.io/v1",
	"eu": "https://api-eu.customer.io/v1",
}

// pingCustomerIo checks that the key can list every kind of message the automations translate.
func (api *pipesAPI) pingCustomerIo(ctx context.Context, apiKey, region string) error {
	client := api.bearerClient(customerIoBaseURLs[region], apiKey)
	for _, path := range []string{"/broadcasts?limit=1", "/campaigns?limit=1", "/newsletters?limit=1", "/transactional?limit=1"} {
		status, _, err := client.get(ctx, path)
		switch {
		case err == nil && status >= 200 && status <= 299:
			continue
		case err == nil && (status == http.StatusUnauthorized || status == http.StatusForbidden):
			return customerIoProvider.failure(http.StatusBadRequest, "credentials_invalid", "Customer.io rejected this API key for that region. Check both and try again.")
		case err == nil && (status == http.StatusTooManyRequests || status >= 500):
			return customerIoProvider.failure(http.StatusServiceUnavailable, "temporarily_unavailable", "Customer.io did not accept the request. Wait a moment and try saving again.")
		default:
			return customerIoProvider.failure(http.StatusBadRequest, "region_unreachable", "Could not reach that Customer.io region. Confirm the region matches the workspace that issued the key.")
		}
	}
	return nil
}

// customerIoClientFor uses the signed-in member's own key and region.
func (api *pipesAPI) customerIoClientFor(ctx context.Context, actor pipesActor) (marketingClient, error) {
	region, err := api.savedMarketingSetting(ctx, actor, pipesSettingsCustomerIo)
	if err != nil {
		return marketingClient{}, err
	}
	if region == "" {
		return marketingClient{}, customerIoProvider.failure(http.StatusBadRequest, "region_missing", "Save a Customer.io region in Integrations before using it.")
	}
	apiKey, err := api.apiKeyFor(ctx, actor.accountRef(), customerIoProvider.slug)
	if err != nil {
		return marketingClient{}, customerIoProvider.connectionFailure(err)
	}
	return api.bearerClient(customerIoBaseURLs[region], apiKey), nil
}

// getCustomerIoList answers one list under responseKey. Customer.io has used more than one name for
// some collections, so the first of collectionKeys that holds a list wins.
func (api *pipesAPI) getCustomerIoList(responseKey, path string, collectionKeys ...string) func(*http.Request, pipesActor) (any, int, error) {
	return func(r *http.Request, actor pipesActor) (any, int, error) {
		if _, err := optionalQueryID(r, "projectId", 128); err != nil {
			return nil, 0, err
		}
		client, err := api.customerIoClientFor(r.Context(), actor)
		if err != nil {
			return nil, 0, err
		}
		items, err := listCustomerIoSummaries(r.Context(), client, path, collectionKeys)
		if err != nil {
			return nil, 0, customerIoProvider.listFailure(r.Context(), responseKey, err)
		}
		if len(items) == 0 {
			slog.InfoContext(r.Context(), "customer_io_library_list_empty", "list", responseKey)
		}
		return map[string]any{responseKey: items}, http.StatusOK, nil
	}
}

func (api *pipesAPI) getCustomerIoActions(r *http.Request, actor pipesActor) (any, int, error) {
	id, err := requiredQueryID(r, "id", 128)
	if err != nil {
		return nil, 0, err
	}
	path, key, ok := customerIoActionsPath(r.URL.Query().Get("kind"), id)
	if !ok {
		return nil, 0, invalidMarketingQuery()
	}
	client, err := api.customerIoClientFor(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	actions, err := listCustomerIoActions(r.Context(), client, path, key)
	if err != nil {
		return nil, 0, customerIoProvider.listFailure(r.Context(), "actions", err)
	}
	return map[string]any{"actions": actions}, http.StatusOK, nil
}

// customerIoActionsPath also refuses the ids . and .., which a server may read as path segments.
func customerIoActionsPath(kind, id string) (path, collectionKey string, ok bool) {
	if id == "." || id == ".." {
		return "", "", false
	}
	id = url.PathEscape(id)
	switch kind {
	case "broadcast":
		return "/broadcasts/" + id + "/actions", "actions", true
	case "campaign":
		return "/campaigns/" + id + "/actions", "actions", true
	case "newsletter":
		return "/newsletters/" + id + "/contents", "contents", true
	case "transactional":
		return "/transactional/" + id + "/contents", "contents", true
	default:
		return "", "", false
	}
}

type customerIoSummary struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	UpdatedAt *string `json:"updatedAt"`
}

func listCustomerIoSummaries(ctx context.Context, client marketingClient, path string, collectionKeys []string) ([]customerIoSummary, error) {
	summaries := []customerIoSummary{}
	next, lastNext := path, ""
	for range customerIoMaxPages {
		body, err := readCustomerIo(ctx, client, next)
		if err != nil {
			return nil, err
		}
		for _, item := range customerIoCollection(body, collectionKeys...) {
			id := customerIoID(item["id"])
			if id == "" {
				continue
			}
			// Unnamed drafts still belong in the picker, so they show their id.
			name := strings.TrimSpace(stringValue(item["name"]))
			if name == "" {
				name = id
			}
			updatedAt := customerIoTime(item["updated_at"])
			if updatedAt == nil {
				updatedAt = customerIoTime(item["updated"])
			}
			summaries = append(summaries, customerIoSummary{ID: id, Name: name, UpdatedAt: updatedAt})
		}
		token := stringValue(body["next"])
		if strings.TrimSpace(token) == "" || token == lastNext {
			break
		}
		lastNext = token
		separator := "?"
		if strings.Contains(path, "?") {
			separator = "&"
		}
		next = path + separator + "start=" + url.QueryEscape(token)
	}
	return summaries, nil
}

type customerIoAction struct {
	ID            string  `json:"id"`
	Name          string  `json:"name"`
	Type          string  `json:"type"`
	Language      string  `json:"language"`
	Subject       *string `json:"subject,omitempty"`
	PreheaderText *string `json:"preheaderText,omitempty"`
	Title         *string `json:"title,omitempty"`
	Body          *string `json:"body,omitempty"`
	UpdatedAt     *string `json:"updatedAt"`
}

func listCustomerIoActions(ctx context.Context, client marketingClient, path, collectionKey string) ([]customerIoAction, error) {
	body, err := readCustomerIo(ctx, client, path)
	if err != nil {
		return nil, err
	}
	actions := []customerIoAction{}
	for _, item := range customerIoCollection(body, collectionKey) {
		id, kind := customerIoID(item["id"]), stringValue(item["type"])
		if id == "" || kind == "" {
			continue
		}
		actions = append(actions, customerIoAction{
			ID:            id,
			Name:          stringValue(item["name"]),
			Type:          kind,
			Language:      stringValue(item["language"]),
			Subject:       optionalString(item["subject"]),
			PreheaderText: optionalString(item["preheader_text"]),
			Title:         optionalString(item["title"]),
			Body:          optionalString(item["body"]),
			UpdatedAt:     customerIoTime(item["updated"]),
		})
	}
	return actions, nil
}

// readCustomerIo returns an empty object for a 2xx answer that is not a JSON object.
func readCustomerIo(ctx context.Context, client marketingClient, path string) (map[string]any, error) {
	raw, err := client.getOK(ctx, path)
	if err != nil {
		return nil, err
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	var body map[string]any
	if decoder.Decode(&body) != nil {
		return map[string]any{}, nil //nolint:nilerr // documented above: not a JSON object reads as empty
	}
	return body, nil
}

func customerIoCollection(body map[string]any, keys ...string) []map[string]any {
	for _, key := range keys {
		list, ok := body[key].([]any)
		if !ok {
			continue
		}
		items := make([]map[string]any, 0, len(list))
		for _, entry := range list {
			if item, ok := entry.(map[string]any); ok {
				items = append(items, item)
			}
		}
		return items
	}
	return nil
}

func customerIoID(value any) string {
	if number, ok := value.(json.Number); ok {
		return number.String()
	}
	return stringValue(value)
}

func customerIoTime(value any) *string {
	number, ok := value.(json.Number)
	if !ok {
		return nil
	}
	seconds, err := number.Float64()
	if err != nil {
		return nil
	}
	formatted := formatPipesTime(time.UnixMilli(int64(seconds * 1000)))
	return &formatted
}

func optionalString(value any) *string {
	text, ok := value.(string)
	if !ok {
		return nil
	}
	return &text
}
