package main

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/notion"
)

const (
	notionPipesSlug        = "notion"
	notionMaxQueryLength   = 200
	notionMaxCursorLength  = 512
	notionUnreachableError = "notion_api_error"
)

func (api *pipesAPI) registerNotion(mux *http.ServeMux, verifier SessionVerifier) {
	registerAuthenticated(mux, verifier, "GET "+orgRoutePrefix+"/pipes/notion/pages", api.handle(api.listNotionPages))
}

// notionClient reads Notion with the account that ref names.
func (api *pipesAPI) notionClient(ctx context.Context, ref pipesAccountRef) (notion.Client, error) {
	token, err := api.accessTokenFor(ctx, ref, notionPipesSlug)
	if err != nil {
		return notion.Client{}, err
	}
	return notion.Client{HTTP: api.integrationClient(), Token: token}, nil
}

// listNotionPages finds pages by title for a picker, or databases with kind=database. A link to one
// finds it, also when Notion's search has not caught up with a page that was shared a moment ago.
func (api *pipesAPI) listNotionPages(r *http.Request, actor pipesActor) (any, int, error) {
	query := strings.TrimSpace(r.URL.Query().Get("query"))
	cursor := strings.TrimSpace(r.URL.Query().Get("cursor"))
	kind := r.URL.Query().Get("kind")
	databases := kind == "database"
	pageID := notion.PageIDFromLink(query)
	if (pageID == "" && utf16Length(query) > notionMaxQueryLength) || len(cursor) > notionMaxCursorLength || (!databases && kind != "" && kind != "page") {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_query", "Query parameters are invalid.")
	}
	client, err := api.notionClient(r.Context(), actor.accountRef())
	if err != nil {
		return nil, 0, err
	}
	pages, next := []notion.Page{}, ""
	switch {
	case pageID != "" && databases:
		pages, err = client.Databases(r.Context(), pageID)
	case pageID != "":
		var page notion.Page
		if page, err = client.Page(r.Context(), pageID); err == nil && !page.Trashed {
			pages = append(pages, page)
		}
	case databases:
		pages, next, err = client.SearchDatabases(r.Context(), query, cursor)
	default:
		pages, next, err = client.SearchPages(r.Context(), query, cursor)
	}
	// Nothing is found by a link to a page that is gone or not shared.
	if pageID != "" && errors.Is(err, notion.ErrNotFound) {
		err = nil
	}
	if err != nil {
		return nil, 0, notionFailure(err)
	}
	var nextCursor any
	if next != "" {
		nextCursor = next
	}
	return map[string]any{"pages": append([]notion.Page{}, pages...), "nextCursor": nextCursor}, http.StatusOK, nil
}

func notionFailure(err error) error {
	switch {
	case errors.Is(err, notion.ErrUnauthorized):
		return pipesNeedsReauthorization()
	case errors.Is(err, notion.ErrNotFound):
		return pipesFailure(http.StatusNotFound, "notion_page_not_found", "That Notion page was not found, or it is not shared with Hyperlocalise.")
	case errors.Is(err, notion.ErrInvalid):
		return pipesFailure(http.StatusBadRequest, "invalid_query", "Notion refused the request.")
	default:
		return pipesFailure(http.StatusServiceUnavailable, notionUnreachableError, "Could not reach Notion. Try again in a minute.")
	}
}
