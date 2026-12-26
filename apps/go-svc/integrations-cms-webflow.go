package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	webflowPipesSlug  = "webflow"
	webflowName       = "Webflow"
	webflowAPIBaseURL = "https://api.webflow.com/v2"
)

type webflowConnection struct {
	ID                string   `json:"id"`
	OrganizationID    string   `json:"organizationId"`
	DisplayName       string   `json:"displayName"`
	SiteID            string   `json:"siteId"`
	CollectionIDs     []string `json:"collectionIds"`
	PipesWorkosUserID string   `json:"pipesWorkosUserId"`
	Enabled           bool     `json:"enabled"`
	ValidationStatus  string   `json:"validationStatus"`
	ValidationMessage *string  `json:"validationMessage"`
	LastValidatedAt   *string  `json:"lastValidatedAt"`
	MaskedTokenSuffix *string  `json:"maskedTokenSuffix"`
	lastValidated     *time.Time
}

const webflowConnectionColumns = `id::text, organization_id::text, display_name, site_id, collection_ids,
            pipes_workos_user_id, enabled, validation_status, validation_message, last_validated_at, masked_token_suffix`

func scanWebflowConnection(row pgx.Row) (webflowConnection, error) {
	var connection webflowConnection
	var collectionIDs []byte
	err := row.Scan(&connection.ID, &connection.OrganizationID, &connection.DisplayName, &connection.SiteID, &collectionIDs,
		&connection.PipesWorkosUserID, &connection.Enabled, &connection.ValidationStatus, &connection.ValidationMessage,
		&connection.lastValidated, &connection.MaskedTokenSuffix)
	if errors.Is(err, pgx.ErrNoRows) {
		return connection, webflowConnectionNotFound()
	}
	if err != nil {
		return connection, err
	}
	if err := json.Unmarshal(collectionIDs, &connection.CollectionIDs); err != nil {
		return connection, err
	}
	if connection.CollectionIDs == nil {
		connection.CollectionIDs = []string{}
	}
	if connection.lastValidated != nil {
		formatted := formatPipesTime(*connection.lastValidated)
		connection.LastValidatedAt = &formatted
	}
	return connection, nil
}

func webflowConnectionNotFound() error {
	return pipesFailure(http.StatusNotFound, "webflow_connection_not_found", "")
}

func webflowConnectionID(r *http.Request) (string, error) {
	id := r.PathValue("connectionId")
	if !isCMSConnectionID(id) {
		return "", pipesFailure(http.StatusBadRequest, "invalid_webflow_connection_id", "")
	}
	return id, nil
}

func loadWebflowConnection(ctx context.Context, db dictionaryDB, organizationID, id string) (webflowConnection, error) {
	return scanWebflowConnection(db.QueryRow(ctx, `select `+webflowConnectionColumns+`
        from webflow_connections where organization_id=$1 and id=$2`, organizationID, id))
}

func (api *pipesAPI) listWebflowConnections(r *http.Request, actor pipesActor) (any, int, error) {
	rows, err := api.pool.Query(r.Context(), `select `+webflowConnectionColumns+`
        from webflow_connections where organization_id=$1 order by created_at desc`, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	connections, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (webflowConnection, error) {
		return scanWebflowConnection(row)
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"webflowConnections": connections}, http.StatusOK, nil
}

func (api *pipesAPI) getWebflowConnection(r *http.Request, actor pipesActor) (any, int, error) {
	id, err := webflowConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	connection, err := loadWebflowConnection(r.Context(), api.pool, actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"webflowConnection": connection}, http.StatusOK, nil
}

func (api *pipesAPI) discoverWebflowConnection(r *http.Request, actor pipesActor) (any, int, error) {
	fields := readCMSFields(r)
	siteID := cmsDeref(fields.text("siteId", cmsMaxResourceID))
	token := cmsDeref(fields.text("siteToken", cmsMaxSecret))
	connectionID := fields.connectionID()
	if fields.invalid || (token == "" && connectionID == "") {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_webflow_discover_payload", "")
	}
	if token == "" {
		connection, err := loadWebflowConnection(r.Context(), api.pool, actor.organizationID, connectionID)
		var failure *pipesError
		switch {
		case err == nil:
			token = api.cmsConnectionToken(r.Context(), actor, webflowPipesSlug, connection.PipesWorkosUserID)
			if siteID == "" {
				siteID = connection.SiteID
			}
		case !errors.As(err, &failure):
			return nil, 0, err
		}
	}
	discovery := emptyWebflowDiscovery()
	if token != "" {
		found, err := api.checkWebflowToken(r.Context(), token, siteID)
		var failure *cmsRequestError
		switch {
		case err == nil:
			discovery = found
		case errors.As(err, &failure):
			// A rejected token is an answer, not an error: the panel shows what the token can read.
			discovery.Scopes.SitesRead = failure.status != http.StatusUnauthorized
		default:
			return nil, 0, err
		}
	}
	return map[string]any{"webflowDiscovery": discovery}, http.StatusOK, nil
}

// webflowFailure is the answer for a token or site that Webflow turned down.
func webflowFailure(err error) error {
	var failure *cmsRequestError
	if !errors.As(err, &failure) {
		return err
	}
	return pipesFailure(http.StatusBadRequest, "webflow_validation_failed", failure.message)
}

func (api *pipesAPI) createWebflowConnection(r *http.Request, actor pipesActor) (any, int, error) {
	fields := readCMSFields(r)
	displayName := fields.requiredText("displayName", cmsMaxDisplayName)
	siteID := fields.requiredText("siteId", cmsMaxResourceID)
	collectionIDs := fields.textList("collectionIds", cmsMaxResourceID)
	token := fields.requiredText("siteToken", cmsMaxSecret)
	enabledField := fields.flag("enabled")
	if fields.invalid {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_webflow_connection_payload", "")
	}
	if collectionIDs == nil {
		collectionIDs = &[]string{}
	}
	collectionsJSON, err := json.Marshal(*collectionIDs)
	if err != nil {
		return nil, 0, err
	}
	enabled := enabledField == nil || *enabledField

	ctx := r.Context()
	var connection webflowConnection
	create := func(db dictionaryDB) error {
		// Check before storing: the token would replace the member's earlier one, which may work.
		if _, err := api.checkWebflowToken(ctx, token, siteID); err != nil {
			return webflowFailure(err)
		}
		saved, err := api.upsertAPIKey(ctx, actor, webflowPipesSlug, token)
		if err != nil {
			return cmsCredentialError(webflowPipesSlug, webflowName, http.StatusBadRequest, err)
		}
		connection, err = scanWebflowConnection(db.QueryRow(ctx, `
        insert into webflow_connections (organization_id, created_by_user_id, updated_by_user_id, display_name, site_id,
            collection_ids, pipes_workos_user_id, enabled, validation_status, last_validated_at, masked_token_suffix)
        values ($1, $2, $2, $3, $4, $5::jsonb, $6, $7, $8, now(), $9)
        returning `+webflowConnectionColumns,
			actor.organizationID, actor.userID, displayName, siteID, string(collectionsJSON), actor.workosUserID, enabled,
			cmsValid, cmsTokenSuffix(saved, nil)))
		return err
	}
	if enabled {
		err = api.withIntegrationLimit(ctx, actor, webflowPipesSlug, func(tx pgx.Tx) error { return create(tx) })
	} else {
		err = create(api.pool)
	}
	if err != nil {
		return nil, 0, err
	}
	api.publishCMSActivity(ctx, actor, integrationConnectedEvent, webflowPipesSlug, connection.ID)
	return map[string]any{"webflowConnection": connection}, http.StatusCreated, nil
}

func (api *pipesAPI) updateWebflowConnection(r *http.Request, actor pipesActor) (any, int, error) {
	id, err := webflowConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	fields := readCMSFields(r)
	displayName := fields.text("displayName", cmsMaxDisplayName)
	siteID := fields.text("siteId", cmsMaxResourceID)
	collectionIDs := fields.textList("collectionIds", cmsMaxResourceID)
	token := fields.text("siteToken", cmsMaxSecret)
	enabled := fields.flag("enabled")
	if fields.invalid {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_webflow_connection_payload", "")
	}
	var collectionsJSON *string
	if collectionIDs != nil {
		encoded, err := json.Marshal(*collectionIDs)
		if err != nil {
			return nil, 0, err
		}
		value := string(encoded)
		collectionsJSON = &value
	}

	ctx := r.Context()
	existing, err := loadWebflowConnection(ctx, api.pool, actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	var connection webflowConnection
	update := func(db dictionaryDB) error {
		next := existing
		if token != nil {
			site := existing.SiteID
			if siteID != nil {
				site = *siteID
			}
			if _, err := api.checkWebflowToken(ctx, *token, site); err != nil {
				return webflowFailure(err)
			}
			saved, err := api.upsertAPIKey(ctx, actor, webflowPipesSlug, *token)
			if err != nil {
				return cmsCredentialError(webflowPipesSlug, webflowName, http.StatusBadRequest, err)
			}
			now := time.Now()
			next.MaskedTokenSuffix = cmsTokenSuffix(saved, existing.MaskedTokenSuffix)
			// The token is stored under this member, so only a new token moves the connection to
			// them. A name change by another admin must not orphan the stored one.
			next.PipesWorkosUserID = actor.workosUserID
			next.ValidationStatus, next.ValidationMessage, next.lastValidated = cmsValid, nil, &now
		}
		connection, err = scanWebflowConnection(db.QueryRow(ctx, `
        update webflow_connections set updated_by_user_id=$3, updated_at=now(),
            display_name=coalesce($4, display_name), site_id=coalesce($5, site_id),
            collection_ids=coalesce($6::jsonb, collection_ids), enabled=coalesce($7, enabled),
            validation_status=$8, validation_message=$9, last_validated_at=$10, masked_token_suffix=$11, pipes_workos_user_id=$12
        where organization_id=$1 and id=$2
        returning `+webflowConnectionColumns,
			actor.organizationID, id, actor.userID, displayName, siteID, collectionsJSON, enabled,
			next.ValidationStatus, next.ValidationMessage, next.lastValidated, next.MaskedTokenSuffix, next.PipesWorkosUserID))
		return err
	}
	// Only turning a connection on takes up a place in the plan.
	if enabled != nil && *enabled && !existing.Enabled {
		err = api.withIntegrationLimit(ctx, actor, webflowPipesSlug, func(tx pgx.Tx) error { return update(tx) })
	} else {
		err = update(api.pool)
	}
	if err != nil {
		return nil, 0, err
	}
	if token != nil {
		api.publishCMSActivity(ctx, actor, integrationCredentialRotatedEvent, webflowPipesSlug, id)
	}
	return map[string]any{"webflowConnection": connection}, http.StatusOK, nil
}

func (api *pipesAPI) deleteWebflowConnection(r *http.Request, actor pipesActor) (any, int, error) {
	id, err := webflowConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	deleted, err := api.pool.Exec(r.Context(), `delete from webflow_connections where organization_id=$1 and id=$2`, actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	if deleted.RowsAffected() == 0 {
		return nil, 0, webflowConnectionNotFound()
	}
	api.publishCMSActivity(r.Context(), actor, integrationDisconnectedEvent, webflowPipesSlug, id)
	return nil, http.StatusNoContent, nil
}

func (api *pipesAPI) validateWebflowConnection(r *http.Request, actor pipesActor) (any, int, error) {
	id, err := webflowConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	connection, err := loadWebflowConnection(ctx, api.pool, actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	reconnect := "Reconnect Webflow with a valid site token."
	status, message := cmsNeedsReauthorization, &reconnect
	if token := api.cmsConnectionToken(ctx, actor, webflowPipesSlug, connection.PipesWorkosUserID); token != "" {
		status, message, err = api.webflowValidation(ctx, token, connection.SiteID)
		if err != nil {
			return nil, 0, err
		}
	}
	connection, err = scanWebflowConnection(api.pool.QueryRow(ctx, `
        update webflow_connections set validation_status=$3, validation_message=$4, last_validated_at=now(), updated_at=now()
        where organization_id=$1 and id=$2
        returning `+webflowConnectionColumns, actor.organizationID, id, status, message))
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"webflowConnection": connection}, http.StatusOK, nil
}

// webflowValidation is the status and message to save for a token. The error is only for a
// failure that says nothing about the token.
func (api *pipesAPI) webflowValidation(ctx context.Context, token, siteID string) (string, *string, error) {
	_, err := api.checkWebflowToken(ctx, token, siteID)
	if err == nil {
		return cmsValid, nil, nil
	}
	var failure *cmsRequestError
	if !errors.As(err, &failure) {
		return "", nil, err
	}
	return cmsInvalid, &failure.message, nil
}

type webflowLocale struct {
	ID           string  `json:"id"`
	CmsLocaleID  string  `json:"cmsLocaleId"`
	Tag          string  `json:"tag"`
	Enabled      bool    `json:"enabled"`
	Subdirectory *string `json:"subdirectory"`
}

type webflowLocales struct {
	Primary   webflowLocale   `json:"primary"`
	Secondary []webflowLocale `json:"secondary"`
}

type webflowSiteSummary struct {
	ID            string  `json:"id"`
	DisplayName   string  `json:"displayName"`
	LastPublished *string `json:"lastPublished"`
	LastUpdated   *string `json:"lastUpdated"`
}

type webflowSite struct {
	webflowSiteSummary
	Locales *webflowLocales `json:"locales"`
}

type webflowCollection struct {
	ID          string  `json:"id"`
	DisplayName string  `json:"displayName"`
	Slug        string  `json:"slug"`
	LastUpdated *string `json:"lastUpdated"`
}

type webflowScopes struct {
	SitesRead      bool `json:"sitesRead"`
	CmsRead        bool `json:"cmsRead"`
	CmsWrite       bool `json:"cmsWrite"`
	ComponentsRead bool `json:"componentsRead"`
}

type webflowDiscovery struct {
	Sites       []webflowSiteSummary `json:"sites"`
	Site        *webflowSite         `json:"site"`
	Collections []webflowCollection  `json:"collections"`
	Locales     *webflowLocales      `json:"locales"`
	Scopes      webflowScopes        `json:"scopes"`
}

func emptyWebflowDiscovery() webflowDiscovery {
	return webflowDiscovery{Sites: []webflowSiteSummary{}, Collections: []webflowCollection{}}
}

// checkWebflowToken discovers the site, or the first one when siteID is empty, and fails with a
// cmsRequestError when the token cannot read it.
func (api *pipesAPI) checkWebflowToken(ctx context.Context, token, siteID string) (webflowDiscovery, error) {
	discovery, err := api.discoverWebflow(ctx, token, siteID)
	if err != nil {
		var failure *cmsRequestError
		if errors.As(err, &failure) && failure.status == http.StatusUnauthorized {
			return discovery, &cmsRequestError{status: failure.status, message: "Invalid or expired Webflow site token."}
		}
		return discovery, err
	}
	if discovery.Site == nil {
		return discovery, &cmsRequestError{status: http.StatusNotFound, message: "Site not found for this token."}
	}
	if !discovery.Scopes.CmsRead {
		return discovery, &cmsRequestError{status: http.StatusForbidden, message: "Missing cms:read scope. Add CMS read access to the site token."}
	}
	return discovery, nil
}

func (api *pipesAPI) discoverWebflow(ctx context.Context, token, siteID string) (webflowDiscovery, error) {
	discovery := emptyWebflowDiscovery()
	sites, err := api.webflowSites(ctx, token)
	if err != nil {
		return discovery, err
	}
	discovery.Sites = sites
	discovery.Scopes.SitesRead = true
	if siteID == "" && len(sites) > 0 {
		siteID = sites[0].ID
	}
	if siteID != "" {
		site, err := api.webflowSite(ctx, token, siteID)
		if err != nil {
			return discovery, err
		}
		discovery.Site, discovery.Locales = site, site.Locales
		if discovery.Collections, err = api.webflowCollections(ctx, token, siteID); err != nil {
			return discovery, err
		}
	}
	if len(sites) > 0 && sites[0].ID != "" {
		discovery.Scopes.CmsRead = api.webflowCmsReadable(ctx, token, sites[0].ID, siteID, discovery.Collections)
	}
	return discovery, nil
}

// webflowCmsReadable probes CMS access on the token's first site, reusing what discovery already
// read when that is the chosen site.
func (api *pipesAPI) webflowCmsReadable(ctx context.Context, token, firstSiteID, chosenSiteID string, collections []webflowCollection) bool {
	if firstSiteID != chosenSiteID {
		if _, err := api.webflowSite(ctx, token, firstSiteID); err != nil {
			return false
		}
		var err error
		if collections, err = api.webflowCollections(ctx, token, firstSiteID); err != nil {
			return false
		}
	}
	if len(collections) == 0 {
		return true
	}
	_, err := api.webflowGet(ctx, token, "/collections/"+url.PathEscape(collections[0].ID))
	return err == nil
}

func (api *pipesAPI) webflowGet(ctx context.Context, token, path string) (map[string]any, error) {
	header := http.Header{"Authorization": {"Bearer " + token}}
	status, responseHeader, body, err := api.cmsGet(ctx, webflowAPIBaseURL+path, header, cmsRetry{})
	if err != nil {
		return nil, &cmsRequestError{message: cmsNetworkErrorMessage}
	}
	if status == http.StatusTooManyRequests {
		message := "Rate limited by Webflow API."
		if retryAfter := responseHeader.Get("Retry-After"); retryAfter != "" {
			message = "Rate limited. Retry after " + retryAfter + "s."
		}
		return nil, &cmsRequestError{status: status, message: message}
	}
	value, decoded := cmsDecode(body)
	object := cmsObject(value)
	if !isCMSSuccess(status) {
		message := http.StatusText(status)
		for _, key := range []string{"code", "message"} {
			if text := cmsString(object, key); text != "" {
				message = text
			}
		}
		if message == "" {
			message = "Webflow request failed"
		}
		return nil, &cmsRequestError{status: status, message: message}
	}
	if !decoded {
		return nil, &cmsRequestError{status: status, message: "Invalid JSON response from Webflow"}
	}
	return object, nil
}

func (api *pipesAPI) webflowSites(ctx context.Context, token string) ([]webflowSiteSummary, error) {
	body, err := api.webflowGet(ctx, token, "/sites")
	if err != nil {
		return nil, err
	}
	sites := []webflowSiteSummary{}
	for _, raw := range cmsObjects(body["sites"]) {
		sites = append(sites, parseWebflowSite(raw))
	}
	return sites, nil
}

func (api *pipesAPI) webflowSite(ctx context.Context, token, siteID string) (*webflowSite, error) {
	body, err := api.webflowGet(ctx, token, "/sites/"+url.PathEscape(siteID))
	if err != nil {
		return nil, err
	}
	rawLocales := cmsObject(body["locales"])
	primary := cmsObject(rawLocales["primary"])
	if primary == nil {
		return nil, &cmsRequestError{status: http.StatusOK, message: "Site response missing locales"}
	}
	locales := &webflowLocales{Primary: parseWebflowLocale(primary), Secondary: []webflowLocale{}}
	for _, raw := range cmsObjects(rawLocales["secondary"]) {
		locales.Secondary = append(locales.Secondary, parseWebflowLocale(raw))
	}
	return &webflowSite{webflowSiteSummary: parseWebflowSite(body), Locales: locales}, nil
}

func (api *pipesAPI) webflowCollections(ctx context.Context, token, siteID string) ([]webflowCollection, error) {
	body, err := api.webflowGet(ctx, token, "/sites/"+url.PathEscape(siteID)+"/collections")
	if err != nil {
		return []webflowCollection{}, err
	}
	collections := []webflowCollection{}
	for _, raw := range cmsObjects(body["collections"]) {
		collections = append(collections, webflowCollection{
			ID:          cmsString(raw, "id"),
			DisplayName: cmsFirstString(raw, "Collection", "displayName", "name"),
			Slug:        cmsString(raw, "slug"),
			LastUpdated: cmsOptionalString(raw, "lastUpdated"),
		})
	}
	return collections, nil
}

func parseWebflowSite(raw map[string]any) webflowSiteSummary {
	return webflowSiteSummary{
		ID:            cmsString(raw, "id"),
		DisplayName:   cmsFirstString(raw, "Site", "displayName", "shortName", "name"),
		LastPublished: cmsOptionalString(raw, "lastPublished"),
		LastUpdated:   cmsOptionalString(raw, "lastUpdated"),
	}
}

func parseWebflowLocale(raw map[string]any) webflowLocale {
	return webflowLocale{
		ID:           cmsString(raw, "id"),
		CmsLocaleID:  cmsFirstString(raw, "", "cmsLocaleId", "id"),
		Tag:          cmsString(raw, "tag"),
		Enabled:      raw["enabled"] != false,
		Subdirectory: cmsOptionalString(raw, "subdirectory"),
	}
}
