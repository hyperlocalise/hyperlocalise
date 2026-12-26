package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	intercomPipesSlug = "intercom"
	intercomName      = "Intercom"
	// intercomAPIVersion matches INTERCOM_API_VERSION in the web app, which reads the same articles.
	intercomAPIVersion      = "2.16"
	intercomMaxHelpCenterID = 64
	intercomPageCap         = 10
	intercomMaxRetries      = 2
	intercomRetryBaseDelay  = time.Second
	// intercomProbeTimeout leaves time to list after trying every region.
	intercomProbeTimeout = 7 * time.Second
)

type intercomRegion struct {
	key, baseURL string
}

// intercomRegions are tried in this order: a token only works on its own region's host.
var intercomRegions = []intercomRegion{
	{"us", "https://api.intercom.io"},
	{"eu", "https://api.eu.intercom.io"},
	{"au", "https://api.au.intercom.io"},
}

type intercomHelpCenter struct {
	ID            string   `json:"id"`
	DisplayName   string   `json:"displayName"`
	DefaultLocale *string  `json:"defaultLocale"`
	Locales       []string `json:"locales"`
}

type intercomCollection struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	HelpCenterID *string  `json:"helpCenterId"`
	Locales      []string `json:"locales"`
}

type intercomClient struct {
	api    *pipesAPI
	token  string
	region intercomRegion
}

func (api *pipesAPI) listIntercomHelpCenters(r *http.Request, actor pipesActor) (any, int, error) {
	client, err := api.connectedIntercomClient(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	records, err := client.list(r.Context(), "/help_center/help_centers")
	if err != nil {
		return nil, 0, intercomProviderError(err)
	}
	helpCenters := []intercomHelpCenter{}
	for _, record := range records {
		if helpCenter := record.helpCenter(); helpCenter.ID != "" {
			helpCenters = append(helpCenters, helpCenter)
		}
	}
	return map[string]any{"restEndpoint": client.region.key, "helpCenters": helpCenters}, http.StatusOK, nil
}

func (api *pipesAPI) listIntercomCollections(r *http.Request, actor pipesActor) (any, int, error) {
	helpCenterID, ok := cmsTrimmed(r.PathValue("helpCenterId"), intercomMaxHelpCenterID)
	if !ok {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_help_center_id", "Help Center id is invalid.")
	}
	client, err := api.connectedIntercomClient(r.Context(), actor)
	if err != nil {
		return nil, 0, err
	}
	records, err := client.list(r.Context(), "/help_center/collections")
	if err != nil {
		return nil, 0, intercomProviderError(err)
	}
	wanted, filter := intercomNumber(helpCenterID)
	collections := []intercomCollection{}
	for _, record := range records {
		collection := record.collection()
		if collection.ID == "" {
			continue
		}
		// A collection that names no Help Center could belong to any, so it stays.
		if owner, known := intercomNumber(cmsDeref(collection.HelpCenterID)); filter && known && owner != wanted {
			continue
		}
		collections = append(collections, collection)
	}
	return map[string]any{"collections": collections}, http.StatusOK, nil
}

func (api *pipesAPI) connectedIntercomClient(ctx context.Context, actor pipesActor) (intercomClient, error) {
	token, err := api.apiKeyFor(ctx, actor.accountRef(), intercomPipesSlug)
	if err != nil {
		return intercomClient{}, cmsCredentialError(intercomPipesSlug, intercomName, http.StatusServiceUnavailable, err)
	}
	rejected := 0
	for _, region := range intercomRegions {
		client := intercomClient{api: api, token: token, region: region}
		err := client.probe(ctx)
		if err == nil {
			return client, nil
		}
		if isIntercomRejection(err) {
			rejected++
		}
	}
	if rejected == len(intercomRegions) {
		return intercomClient{}, intercomUnauthorized()
	}
	return intercomClient{}, pipesFailure(http.StatusBadRequest, "intercom_region_unresolved", "Could not determine the Intercom region for this connected account.")
}

// intercomProviderError reports a rejected token; any other failure stays unexpected.
func intercomProviderError(err error) error {
	if isIntercomRejection(err) {
		return intercomUnauthorized()
	}
	return err
}

func isIntercomRejection(err error) bool {
	var failure *cmsRequestError
	return errors.As(err, &failure) && (failure.status == http.StatusUnauthorized || failure.status == http.StatusForbidden)
}

func intercomUnauthorized() error {
	return pipesFailure(http.StatusUnauthorized, "intercom_unauthorized", "Intercom no longer accepts this connection. Disconnect Intercom, then connect it again.")
}

// probe asks the client's region whether it knows the token.
func (c intercomClient) probe(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, intercomProbeTimeout)
	defer cancel()
	_, err := c.get(ctx, "/me")
	return err
}

func (c intercomClient) get(ctx context.Context, path string) ([]byte, error) {
	header := http.Header{"Authorization": {"Bearer " + c.token}, "Intercom-Version": {intercomAPIVersion}}
	status, _, body, err := c.api.cmsGet(ctx, c.region.baseURL+path, header, cmsRetry{
		attempts: intercomMaxRetries,
		status: func(status int) bool {
			return status == http.StatusRequestTimeout || status == http.StatusTooManyRequests || status >= 500
		},
		delay: intercomRetryDelay,
	})
	if err != nil {
		return nil, fmt.Errorf("intercom request: %w", err)
	}
	if !isCMSSuccess(status) {
		return nil, &cmsRequestError{status: status, message: "intercom answered with status " + strconv.Itoa(status)}
	}
	return body, nil
}

func intercomRetryDelay(attempt int, header http.Header) time.Duration {
	if seconds, err := strconv.Atoi(header.Get("Retry-After")); err == nil && seconds > 0 {
		return time.Duration(min(seconds, 60)) * time.Second
	}
	if reset, err := strconv.ParseInt(header.Get("X-RateLimit-Reset"), 10, 64); err == nil {
		if wait := time.Until(time.Unix(reset, 0)); wait > 0 {
			return min(wait, time.Minute)
		}
	}
	return intercomRetryBaseDelay << attempt
}

type intercomRecord struct {
	ID                any             `json:"id"`
	DisplayName       string          `json:"display_name"`
	Identifier        string          `json:"identifier"`
	Name              string          `json:"name"`
	DefaultLocale     *string         `json:"default_locale"`
	Locales           []string        `json:"locales"`
	HelpCenterID      any             `json:"help_center_id"`
	TranslatedContent json.RawMessage `json:"translated_content"`
}

// list reads up to intercomPageCap pages.
func (c intercomClient) list(ctx context.Context, path string) ([]intercomRecord, error) {
	records := []intercomRecord{}
	seen := map[string]struct{}{}
	for page := 1; page <= intercomPageCap; page++ {
		pagePath := path
		if page > 1 {
			pagePath += "?" + url.Values{"page": {strconv.Itoa(page)}}.Encode()
		}
		body, err := c.get(ctx, pagePath)
		if err != nil {
			return nil, err
		}
		var result struct {
			Data  []intercomRecord `json:"data"`
			Pages struct {
				Next any `json:"next"`
			} `json:"pages"`
		}
		decoder := json.NewDecoder(bytes.NewReader(body))
		decoder.UseNumber()
		if err := decoder.Decode(&result); err != nil {
			return nil, fmt.Errorf("intercom response: %w", err)
		}
		for _, record := range result.Data {
			if id := intercomID(record.ID); id != "" {
				if _, dup := seen[id]; dup {
					continue
				}
				seen[id] = struct{}{}
			}
			records = append(records, record)
		}
		if !intercomHasNext(result.Pages.Next) {
			break
		}
	}
	return records, nil
}

// intercomHasNext reads pages.next, which is a URL on some lists and a cursor object on others.
func intercomHasNext(next any) bool {
	switch value := next.(type) {
	case string:
		return strings.TrimSpace(value) != ""
	case map[string]any:
		return strings.TrimSpace(cmsString(value, "starting_after")) != "" || value["page"] != nil
	}
	return false
}

func intercomID(value any) string {
	return cmsID(map[string]any{"id": value}, "id")
}

func intercomNumber(value string) (float64, bool) {
	number, err := strconv.ParseFloat(strings.TrimSpace(value), 64)
	return number, err == nil && !math.IsInf(number, 0) && !math.IsNaN(number)
}

func (r intercomRecord) helpCenter() intercomHelpCenter {
	id := intercomID(r.ID)
	locales := []string{}
	for _, locale := range r.Locales {
		if strings.TrimSpace(locale) != "" {
			locales = append(locales, locale)
		}
	}
	if len(locales) == 0 {
		locales = intercomTranslatedLocales(r.TranslatedContent)
	}
	defaultLocale := r.DefaultLocale
	if defaultLocale == nil && len(locales) > 0 {
		defaultLocale = &locales[0]
	}
	return intercomHelpCenter{
		ID:            id,
		DisplayName:   intercomLabel("Help Center", id, r.DisplayName, r.Identifier),
		DefaultLocale: defaultLocale,
		Locales:       locales,
	}
}

func (r intercomRecord) collection() intercomCollection {
	id := intercomID(r.ID)
	locales := []string{}
	seen := map[string]struct{}{}
	for _, locale := range append([]string{cmsDeref(r.DefaultLocale)}, intercomTranslatedLocales(r.TranslatedContent)...) {
		locale = strings.TrimSpace(locale)
		if _, dup := seen[locale]; dup || locale == "" {
			continue
		}
		seen[locale] = struct{}{}
		locales = append(locales, locale)
	}
	collection := intercomCollection{ID: id, Name: intercomLabel("Collection", id, r.Name), Locales: locales}
	if helpCenterID := intercomID(r.HelpCenterID); r.HelpCenterID != nil {
		collection.HelpCenterID = &helpCenterID
	}
	return collection
}

func intercomLabel(kind, id string, names ...string) string {
	for _, name := range names {
		if name = strings.TrimSpace(name); name != "" {
			return name
		}
	}
	if id == "" {
		return kind
	}
	return kind + " " + id
}

// intercomTranslatedLocales lists the locale keys in the order Intercom sent them, which decides
// the default locale when Intercom names none.
func intercomTranslatedLocales(raw json.RawMessage) []string {
	locales := []string{}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if opening, err := decoder.Token(); err != nil || opening != json.Delim('{') {
		return locales
	}
	for decoder.More() {
		key, err := decoder.Token()
		if err != nil {
			return locales
		}
		var skipped json.RawMessage
		if decoder.Decode(&skipped) != nil {
			return locales
		}
		if locale, ok := key.(string); ok && locale != "type" {
			locales = append(locales, locale)
		}
	}
	return locales
}
