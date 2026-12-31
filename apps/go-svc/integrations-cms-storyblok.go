package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	storyblokPipesSlug      = "storyblok"
	storyblokName           = "Storyblok"
	storyblokDefaultRegion  = "eu"
	storyblokMaxFolderSlug  = 512
	storyblokPageSize       = 100
	storyblokExportVersion  = "2"
	storyblokMaxRetries     = 3
	storyblokRetryBaseDelay = time.Second

	storyblokInvalidTokenMessage      = "Invalid or expired Storyblok personal access token."
	storyblokUnreachableMessage       = "Couldn't reach Storyblok in this region. Check the space's region."
	storyblokReconnectMessage         = "Reconnect Storyblok with a valid personal access token."
	storyblokExportUnavailableMessage = "This space's Storyblok plan doesn't include translation export and import. Upgrade the space to a plan that includes it, then try again."
)

// storyblokRegionBaseURLs holds the Management API host of each region. A space only answers on
// the host of the region it was created in.
var storyblokRegionBaseURLs = map[string]string{
	"eu": "https://mapi.storyblok.com/v1",
	"us": "https://api-us.storyblok.com/v1",
	"ca": "https://api-ca.storyblok.com/v1",
	"ap": "https://api-ap.storyblok.com/v1",
	"cn": "https://app.storyblokchina.cn/v1",
}

var storyblokSpaceIDPattern = regexp.MustCompile(`^\d{1,20}$`)

type storyblokConnection struct {
	ID                string   `json:"id"`
	OrganizationID    string   `json:"organizationId"`
	DisplayName       string   `json:"displayName"`
	SpaceID           string   `json:"spaceId"`
	Region            string   `json:"region"`
	FolderSlugs       []string `json:"folderSlugs"`
	PipesWorkosUserID string   `json:"pipesWorkosUserId"`
	Enabled           bool     `json:"enabled"`
	ValidationStatus  string   `json:"validationStatus"`
	ValidationMessage *string  `json:"validationMessage"`
	LastValidatedAt   *string  `json:"lastValidatedAt"`
	MaskedTokenSuffix *string  `json:"maskedTokenSuffix"`
	lastValidated     *time.Time
}

const storyblokConnectionColumns = `id::text, organization_id::text, display_name, space_id, region, folder_slugs,
            pipes_workos_user_id, enabled, validation_status, validation_message, last_validated_at, masked_token_suffix`

func scanStoryblokConnection(row pgx.Row) (storyblokConnection, error) {
	var connection storyblokConnection
	var folderSlugs []byte
	err := row.Scan(&connection.ID, &connection.OrganizationID, &connection.DisplayName, &connection.SpaceID, &connection.Region,
		&folderSlugs, &connection.PipesWorkosUserID, &connection.Enabled, &connection.ValidationStatus,
		&connection.ValidationMessage, &connection.lastValidated, &connection.MaskedTokenSuffix)
	if errors.Is(err, pgx.ErrNoRows) {
		return connection, storyblokConnectionNotFound()
	}
	if err != nil {
		return connection, err
	}
	if err := json.Unmarshal(folderSlugs, &connection.FolderSlugs); err != nil {
		return connection, err
	}
	if connection.FolderSlugs == nil {
		connection.FolderSlugs = []string{}
	}
	if _, ok := storyblokRegionBaseURLs[connection.Region]; !ok {
		connection.Region = storyblokDefaultRegion
	}
	if connection.lastValidated != nil {
		formatted := formatPipesTime(*connection.lastValidated)
		connection.LastValidatedAt = &formatted
	}
	return connection, nil
}

func storyblokConnectionNotFound() error {
	return pipesFailure(http.StatusNotFound, "storyblok_connection_not_found", "")
}

func storyblokConnectionID(r *http.Request) (string, error) {
	id := r.PathValue("connectionId")
	if !isCMSConnectionID(id) {
		return "", pipesFailure(http.StatusBadRequest, "invalid_storyblok_connection_id", "")
	}
	return id, nil
}

func loadStoryblokConnection(ctx context.Context, db dictionaryDB, organizationID, id string) (storyblokConnection, error) {
	return scanStoryblokConnection(db.QueryRow(ctx, `select `+storyblokConnectionColumns+`
        from storyblok_connections where organization_id=$1 and id=$2`, organizationID, id))
}

func (f *cmsFields) storyblokSpaceID() *string {
	value := f.text("spaceId", cmsMaxResourceID)
	if value != nil && !storyblokSpaceIDPattern.MatchString(*value) {
		f.invalid = true
	}
	return value
}

func (f *cmsFields) storyblokRegion() *string {
	var value string
	if !f.decode("region", &value) {
		return nil
	}
	if _, ok := storyblokRegionBaseURLs[value]; !ok {
		f.invalid = true
	}
	return &value
}

// normalizeStoryblokFolderSlugs keeps slugs without slashes at the ends: they are matched as
// prefixes.
func normalizeStoryblokFolderSlugs(slugs []string) []string {
	seen := map[string]struct{}{}
	normalized := []string{}
	for _, slug := range slugs {
		slug = strings.Trim(strings.TrimSpace(slug), "/")
		if _, dup := seen[slug]; dup || slug == "" {
			continue
		}
		seen[slug] = struct{}{}
		normalized = append(normalized, slug)
	}
	return normalized
}

func (api *pipesAPI) listStoryblokConnections(r *http.Request, actor pipesActor) (any, int, error) {
	rows, err := api.pool.Query(r.Context(), `select `+storyblokConnectionColumns+`
        from storyblok_connections where organization_id=$1 order by created_at desc`, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	connections, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (storyblokConnection, error) {
		return scanStoryblokConnection(row)
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"storyblokConnections": connections}, http.StatusOK, nil
}

func (api *pipesAPI) getStoryblokConnection(r *http.Request, actor pipesActor) (any, int, error) {
	id, err := storyblokConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	connection, err := loadStoryblokConnection(r.Context(), api.pool, actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"storyblokConnection": connection}, http.StatusOK, nil
}

func (api *pipesAPI) discoverStoryblokConnection(r *http.Request, actor pipesActor) (any, int, error) {
	fields := readCMSFields(r)
	region := cmsDeref(fields.storyblokRegion())
	spaceID := cmsDeref(fields.storyblokSpaceID())
	token := cmsDeref(fields.text("accessToken", cmsMaxSecret))
	connectionID := fields.connectionID()
	if fields.invalid || (token == "" && connectionID == "") {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_storyblok_discover_payload", "")
	}
	if token == "" {
		connection, err := loadStoryblokConnection(r.Context(), api.pool, actor.organizationID, connectionID)
		var failure *pipesError
		if err != nil && !errors.As(err, &failure) {
			return nil, 0, err
		}
		if err == nil {
			token = api.cmsConnectionToken(r.Context(), actor, storyblokPipesSlug, connection.PipesWorkosUserID)
		}
		if token == "" {
			return nil, 0, pipesFailure(http.StatusBadRequest, "storyblok_not_connected", storyblokReconnectMessage)
		}
		if region == "" {
			region = connection.Region
		}
	}
	if region == "" {
		region = storyblokDefaultRegion
	}
	discovery, err := api.discoverStoryblok(r.Context(), token, region, spaceID)
	if err != nil {
		return nil, 0, storyblokFailure("storyblok_discovery_failed", err)
	}
	return map[string]any{"storyblokDiscovery": discovery}, http.StatusOK, nil
}

// storyblokFailure is the answer for a token or space that Storyblok turned down.
func storyblokFailure(code string, err error) error {
	var failure *cmsRequestError
	if !errors.As(err, &failure) {
		return err
	}
	return pipesFailure(http.StatusBadRequest, code, failure.message)
}

func (api *pipesAPI) createStoryblokConnection(r *http.Request, actor pipesActor) (any, int, error) {
	fields := readCMSFields(r)
	displayName := fields.requiredText("displayName", cmsMaxDisplayName)
	spaceID := fields.storyblokSpaceID()
	region := fields.storyblokRegion()
	folderSlugs := fields.textList("folderSlugs", storyblokMaxFolderSlug)
	token := fields.requiredText("accessToken", cmsMaxSecret)
	enabledField := fields.flag("enabled")
	if fields.invalid || spaceID == nil || region == nil {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_storyblok_connection_payload", "")
	}
	if folderSlugs == nil {
		folderSlugs = &[]string{}
	}
	foldersJSON, err := json.Marshal(normalizeStoryblokFolderSlugs(*folderSlugs))
	if err != nil {
		return nil, 0, err
	}
	enabled := enabledField == nil || *enabledField

	ctx := r.Context()
	var connection storyblokConnection
	create := func(db dictionaryDB) error {
		// Check before storing, so a wrong region, space or plan never leaves a stray token behind.
		if err := api.checkStoryblokToken(ctx, token, *region, *spaceID); err != nil {
			return storyblokFailure("storyblok_validation_failed", err)
		}
		saved, err := api.upsertAPIKey(ctx, actor, storyblokPipesSlug, token)
		if err != nil {
			return cmsCredentialError(storyblokPipesSlug, storyblokName, http.StatusBadRequest, err)
		}
		connection, err = scanStoryblokConnection(db.QueryRow(ctx, `
        insert into storyblok_connections (organization_id, created_by_user_id, updated_by_user_id, display_name, space_id,
            region, folder_slugs, pipes_workos_user_id, enabled, validation_status, last_validated_at, masked_token_suffix)
        values ($1, $2, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, now(), $10)
        returning `+storyblokConnectionColumns,
			actor.organizationID, actor.userID, displayName, *spaceID, *region, string(foldersJSON), actor.workosUserID,
			enabled, cmsValid, cmsTokenSuffix(saved, nil)))
		return err
	}
	if enabled {
		err = api.withIntegrationLimit(ctx, actor, storyblokPipesSlug, func(tx pgx.Tx) error { return create(tx) })
	} else {
		err = create(api.pool)
	}
	if err != nil {
		return nil, 0, err
	}
	api.publishCMSActivity(ctx, actor, integrationConnectedEvent, storyblokPipesSlug, connection.ID)
	return map[string]any{"storyblokConnection": connection}, http.StatusCreated, nil
}

func (api *pipesAPI) updateStoryblokConnection(r *http.Request, actor pipesActor) (any, int, error) {
	id, err := storyblokConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	fields := readCMSFields(r)
	displayName := fields.text("displayName", cmsMaxDisplayName)
	spaceID := fields.storyblokSpaceID()
	region := fields.storyblokRegion()
	folderSlugs := fields.textList("folderSlugs", storyblokMaxFolderSlug)
	token := fields.text("accessToken", cmsMaxSecret)
	enabled := fields.flag("enabled")
	if fields.invalid {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_storyblok_connection_payload", "")
	}
	var foldersJSON *string
	if folderSlugs != nil {
		encoded, err := json.Marshal(normalizeStoryblokFolderSlugs(*folderSlugs))
		if err != nil {
			return nil, 0, err
		}
		value := string(encoded)
		foldersJSON = &value
	}

	ctx := r.Context()
	existing, err := loadStoryblokConnection(ctx, api.pool, actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	targetSpace, targetRegion := existing.SpaceID, existing.Region
	if spaceID != nil {
		targetSpace = *spaceID
	}
	if region != nil {
		targetRegion = *region
	}
	var connection storyblokConnection
	update := func(db dictionaryDB) error {
		next := existing
		switch {
		case token != nil:
			if err := api.checkStoryblokToken(ctx, *token, targetRegion, targetSpace); err != nil {
				return storyblokFailure("storyblok_validation_failed", err)
			}
			saved, err := api.upsertAPIKey(ctx, actor, storyblokPipesSlug, *token)
			if err != nil {
				return cmsCredentialError(storyblokPipesSlug, storyblokName, http.StatusBadRequest, err)
			}
			now := time.Now()
			next.MaskedTokenSuffix = cmsTokenSuffix(saved, existing.MaskedTokenSuffix)
			// The token is stored under this member, so only a new token moves the connection to
			// them. A name change by another admin must not orphan the stored one.
			next.PipesWorkosUserID = actor.workosUserID
			next.ValidationStatus, next.ValidationMessage, next.lastValidated = cmsValid, nil, &now
		case targetSpace != existing.SpaceID || targetRegion != existing.Region:
			// The stored token may not reach the new space, so it is checked before anything is saved.
			stored := api.cmsConnectionToken(ctx, actor, storyblokPipesSlug, existing.PipesWorkosUserID)
			if stored == "" {
				return pipesFailure(http.StatusBadRequest, "storyblok_not_connected", storyblokReconnectMessage)
			}
			if err := api.checkStoryblokToken(ctx, stored, targetRegion, targetSpace); err != nil {
				return storyblokFailure("storyblok_validation_failed", err)
			}
			now := time.Now()
			next.ValidationStatus, next.ValidationMessage, next.lastValidated = cmsValid, nil, &now
		}
		connection, err = scanStoryblokConnection(db.QueryRow(ctx, `
        update storyblok_connections set updated_by_user_id=$3, updated_at=now(),
            display_name=coalesce($4, display_name), space_id=coalesce($5, space_id), region=coalesce($6, region),
            folder_slugs=coalesce($7::jsonb, folder_slugs), enabled=coalesce($8, enabled),
            validation_status=$9, validation_message=$10, last_validated_at=$11, masked_token_suffix=$12, pipes_workos_user_id=$13
        where organization_id=$1 and id=$2
        returning `+storyblokConnectionColumns,
			actor.organizationID, id, actor.userID, displayName, spaceID, region, foldersJSON, enabled,
			next.ValidationStatus, next.ValidationMessage, next.lastValidated, next.MaskedTokenSuffix, next.PipesWorkosUserID))
		return err
	}
	// Only turning a connection on is checked against the plan.
	if enabled != nil && *enabled && !existing.Enabled {
		err = api.withIntegrationLimit(ctx, actor, storyblokPipesSlug, func(tx pgx.Tx) error { return update(tx) })
	} else {
		err = update(api.pool)
	}
	if err != nil {
		return nil, 0, err
	}
	if token != nil {
		api.publishCMSActivity(ctx, actor, integrationCredentialRotatedEvent, storyblokPipesSlug, id)
	}
	return map[string]any{"storyblokConnection": connection}, http.StatusOK, nil
}

func (api *pipesAPI) deleteStoryblokConnection(r *http.Request, actor pipesActor) (any, int, error) {
	id, err := storyblokConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	deleted, err := api.pool.Exec(r.Context(), `delete from storyblok_connections where organization_id=$1 and id=$2`, actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	if deleted.RowsAffected() == 0 {
		return nil, 0, storyblokConnectionNotFound()
	}
	api.publishCMSActivity(r.Context(), actor, integrationDisconnectedEvent, storyblokPipesSlug, id)
	return nil, http.StatusNoContent, nil
}

func (api *pipesAPI) validateStoryblokConnection(r *http.Request, actor pipesActor) (any, int, error) {
	id, err := storyblokConnectionID(r)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	connection, err := loadStoryblokConnection(ctx, api.pool, actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	reconnect := storyblokReconnectMessage
	status, message := cmsNeedsReauthorization, &reconnect
	if token := api.cmsConnectionToken(ctx, actor, storyblokPipesSlug, connection.PipesWorkosUserID); token != "" {
		status, message = cmsValid, nil
		if err := api.checkStoryblokToken(ctx, token, connection.Region, connection.SpaceID); err != nil {
			var failure *cmsRequestError
			if !errors.As(err, &failure) {
				return nil, 0, err
			}
			status, message = cmsInvalid, &failure.message
		}
	}
	connection, err = scanStoryblokConnection(api.pool.QueryRow(ctx, `
        update storyblok_connections set validation_status=$3, validation_message=$4, last_validated_at=now(), updated_at=now()
        where organization_id=$1 and id=$2
        returning `+storyblokConnectionColumns, actor.organizationID, id, status, message))
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"storyblokConnection": connection}, http.StatusOK, nil
}

type storyblokLanguage struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

type storyblokSpaceSummary struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Region *string `json:"region"`
}

type storyblokSpace struct {
	storyblokSpaceSummary
	// Languages leaves out the space's default language, as Storyblok does.
	Languages []storyblokLanguage `json:"languages"`
}

type storyblokStory struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Slug      string  `json:"slug"`
	FullSlug  string  `json:"fullSlug"`
	IsFolder  bool    `json:"isFolder"`
	UpdatedAt *string `json:"updatedAt"`
}

type storyblokDiscovery struct {
	Spaces                     []storyblokSpaceSummary `json:"spaces"`
	Space                      *storyblokSpace         `json:"space"`
	Folders                    []storyblokStory        `json:"folders"`
	TranslationExportAvailable bool                    `json:"translationExportAvailable"`
}

// checkStoryblokToken fails with a cmsRequestError when the token cannot export translations
// from the space.
func (api *pipesAPI) checkStoryblokToken(ctx context.Context, token, region, spaceID string) error {
	discovery, err := api.discoverStoryblok(ctx, token, region, spaceID)
	if err != nil {
		return err
	}
	if discovery.Space == nil {
		return &cmsRequestError{status: http.StatusNotFound, message: "Space not found for this token and region."}
	}
	if !discovery.TranslationExportAvailable {
		return &cmsRequestError{status: http.StatusForbidden, message: storyblokExportUnavailableMessage}
	}
	return nil
}

// discoverStoryblok reads the space, or the first one when spaceID is empty.
func (api *pipesAPI) discoverStoryblok(ctx context.Context, token, region, spaceID string) (storyblokDiscovery, error) {
	client := storyblokClient{api: api, token: token, baseURL: storyblokRegionBaseURLs[region]}
	discovery, err := client.discover(ctx, spaceID)
	if failure, ok := errors.AsType[*cmsRequestError](err); ok {
		switch failure.status {
		case http.StatusUnauthorized:
			err = &cmsRequestError{status: failure.status, message: storyblokInvalidTokenMessage}
		case 0:
			err = &cmsRequestError{message: storyblokUnreachableMessage}
		}
	}
	return discovery, err
}

type storyblokClient struct {
	api            *pipesAPI
	token, baseURL string
}

func (c storyblokClient) discover(ctx context.Context, spaceID string) (storyblokDiscovery, error) {
	discovery := storyblokDiscovery{Spaces: []storyblokSpaceSummary{}, Folders: []storyblokStory{}}
	body, err := c.getObject(ctx, "/spaces", nil)
	if err != nil {
		return discovery, err
	}
	for _, raw := range cmsObjects(body["spaces"]) {
		discovery.Spaces = append(discovery.Spaces, parseStoryblokSpaceSummary(raw))
	}
	if spaceID == "" && len(discovery.Spaces) > 0 {
		spaceID = discovery.Spaces[0].ID
	}
	if spaceID == "" {
		return discovery, nil
	}
	spacePath := "/spaces/" + url.PathEscape(spaceID)
	body, err = c.getObject(ctx, spacePath, nil)
	if err != nil {
		return discovery, err
	}
	rawSpace := cmsObject(body["space"])
	if rawSpace == nil {
		return discovery, &cmsRequestError{status: http.StatusNotFound, message: "Space not found."}
	}
	discovery.Space = parseStoryblokSpace(rawSpace)
	for page := 1; ; page++ {
		folders, err := c.stories(ctx, spacePath, "folder_only", page)
		if err != nil {
			return discovery, err
		}
		discovery.Folders = append(discovery.Folders, folders...)
		if len(folders) < storyblokPageSize {
			break
		}
	}
	discovery.TranslationExportAvailable, err = c.canExport(ctx, spacePath)
	return discovery, err
}

func (c storyblokClient) stories(ctx context.Context, spacePath, only string, page int) ([]storyblokStory, error) {
	stories := []storyblokStory{}
	body, err := c.getObject(ctx, spacePath+"/stories", url.Values{
		"page": {strconv.Itoa(page)}, "per_page": {strconv.Itoa(storyblokPageSize)}, only: {"true"}, "sort_by": {"updated_at:asc"},
	})
	if err != nil {
		return stories, err
	}
	for _, raw := range cmsObjects(body["stories"]) {
		stories = append(stories, parseStoryblokStory(raw))
	}
	return stories, nil
}

// canExport tries the translation export on one story. 403 and 422 mean the plan does not
// include it. An empty space cannot be tried, so the first import gives the real answer.
func (c storyblokClient) canExport(ctx context.Context, spacePath string) (bool, error) {
	stories, err := c.stories(ctx, spacePath, "story_only", 1)
	if err != nil || len(stories) == 0 {
		return err == nil, err
	}
	value, err := c.get(ctx, spacePath+"/stories/"+url.PathEscape(stories[0].ID)+"/export.json", url.Values{"version": {storyblokExportVersion}})
	var failure *cmsRequestError
	if errors.As(err, &failure) && (failure.status == http.StatusForbidden || failure.status == http.StatusUnprocessableEntity) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if cmsObject(value) == nil {
		return false, &cmsRequestError{status: http.StatusBadGateway, message: "Storyblok returned an export in an unexpected format."}
	}
	return true, nil
}

func (c storyblokClient) getObject(ctx context.Context, path string, query url.Values) (map[string]any, error) {
	value, err := c.get(ctx, path, query)
	return cmsObject(value), err
}

func (c storyblokClient) get(ctx context.Context, path string, query url.Values) (any, error) {
	endpoint := c.baseURL + path
	if len(query) > 0 {
		endpoint += "?" + query.Encode()
	}
	// Personal access tokens are sent as they are, without a Bearer prefix.
	status, _, body, err := c.api.cmsGet(ctx, endpoint, http.Header{"Authorization": {c.token}}, cmsRetry{
		attempts: storyblokMaxRetries,
		status:   func(status int) bool { return status == http.StatusTooManyRequests },
		delay:    storyblokRetryDelay,
	})
	if err != nil {
		return nil, &cmsRequestError{message: cmsNetworkErrorMessage}
	}
	value, decoded := cmsDecode(body)
	if !isCMSSuccess(status) {
		return nil, &cmsRequestError{status: status, message: storyblokErrorMessage(status, value)}
	}
	if !decoded {
		return nil, &cmsRequestError{status: status, message: "Invalid JSON response from Storyblok"}
	}
	return value, nil
}

func storyblokRetryDelay(attempt int, header http.Header) time.Duration {
	if seconds, err := strconv.ParseFloat(strings.TrimSpace(header.Get("Retry-After")), 64); err == nil && seconds >= 0 && seconds < 3600 {
		return time.Duration(seconds * float64(time.Second))
	}
	return storyblokRetryBaseDelay << attempt
}

func storyblokErrorMessage(status int, value any) string {
	if text, ok := value.(string); ok && strings.TrimSpace(text) != "" {
		return text
	}
	object := cmsObject(value)
	for _, key := range []string{"error", "message"} {
		if text := cmsString(object, key); strings.TrimSpace(text) != "" {
			return text
		}
	}
	if text := http.StatusText(status); text != "" {
		return text
	}
	return "Storyblok request failed"
}

func parseStoryblokSpaceSummary(raw map[string]any) storyblokSpaceSummary {
	name := cmsString(raw, "name")
	if strings.TrimSpace(name) == "" {
		name = "Space"
	}
	return storyblokSpaceSummary{ID: cmsID(raw, "id"), Name: name, Region: cmsOptionalString(raw, "region")}
}

func parseStoryblokSpace(raw map[string]any) *storyblokSpace {
	space := &storyblokSpace{storyblokSpaceSummary: parseStoryblokSpaceSummary(raw), Languages: []storyblokLanguage{}}
	languages := cmsObject(raw["options"])["languages"]
	if languages == nil {
		languages = raw["languages"]
	}
	for _, entry := range cmsObjects(languages) {
		if code := strings.TrimSpace(cmsString(entry, "code")); code != "" {
			space.Languages = append(space.Languages, storyblokLanguage{Code: code, Name: cmsString(entry, "name")})
		}
	}
	return space
}

func parseStoryblokStory(raw map[string]any) storyblokStory {
	slug := cmsString(raw, "slug")
	fullSlug := cmsString(raw, "full_slug")
	if fullSlug == "" {
		fullSlug = slug
	}
	return storyblokStory{
		ID:        cmsID(raw, "id"),
		Name:      cmsFirstString(raw, slug, "name"),
		Slug:      slug,
		FullSlug:  fullSlug,
		IsFolder:  raw["is_folder"] == true,
		UpdatedAt: cmsOptionalString(raw, "updated_at"),
	}
}
