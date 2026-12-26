package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	cmsMaxDisplayName = 256
	cmsMaxResourceID  = 128
	cmsMaxSecret      = 4096
	cmsMaxListItems   = 50

	cmsValid                = "valid"
	cmsInvalid              = "invalid"
	cmsUnvalidated          = "unvalidated"
	cmsNeedsReauthorization = "needs_reauthorization"

	integrationDisconnectedEvent      = "integration_disconnected"
	integrationCredentialRotatedEvent = "integration_credential_rotated"
)

// registerCMS adds the routes for Webflow, Storyblok, Sanity and Intercom.
func (api *pipesAPI) registerCMS(mux *http.ServeMux, verifier SessionVerifier) {
	route := func(pattern string, fn func(*http.Request, pipesActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn))
	}
	// Discovery is a POST because it can carry a token, but it only reads.
	readRoute := func(pattern string, fn func(*http.Request, pipesActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handleCapability("integrations:read", fn))
	}

	webflow := orgRoutePrefix + "/webflow-connections"
	route("GET "+webflow, api.listWebflowConnections)
	route("POST "+webflow, api.createWebflowConnection)
	readRoute("POST "+webflow+"/discover", api.discoverWebflowConnection)
	route("GET "+webflow+"/{connectionId}", api.getWebflowConnection)
	route("PATCH "+webflow+"/{connectionId}", api.updateWebflowConnection)
	route("DELETE "+webflow+"/{connectionId}", api.deleteWebflowConnection)
	route("POST "+webflow+"/{connectionId}/validate", api.validateWebflowConnection)

	storyblok := orgRoutePrefix + "/storyblok-connections"
	route("GET "+storyblok, api.listStoryblokConnections)
	route("POST "+storyblok, api.createStoryblokConnection)
	readRoute("POST "+storyblok+"/discover", api.discoverStoryblokConnection)
	route("GET "+storyblok+"/{connectionId}", api.getStoryblokConnection)
	route("PATCH "+storyblok+"/{connectionId}", api.updateStoryblokConnection)
	route("DELETE "+storyblok+"/{connectionId}", api.deleteStoryblokConnection)
	route("POST "+storyblok+"/{connectionId}/validate", api.validateStoryblokConnection)

	sanity := orgRoutePrefix + "/sanity"
	route("PUT "+sanity, api.putSanityToken)
	route("GET "+sanity+"/projects", api.listSanityProjects)
	route("GET "+sanity+"/projects/{projectId}/datasets", api.listSanityDatasets)
	route("GET "+sanity+"/projects/{projectId}/datasets/{dataset}/types", api.listSanityTypes)
	route("GET "+sanity+"/projects/{projectId}/datasets/{dataset}/locales", api.listSanityLocales)
	route("GET "+sanity+"/projects/{projectId}/datasets/{dataset}/document-types", api.listSanityDocumentTypes)

	intercom := orgRoutePrefix + "/intercom/help-centers"
	route("GET "+intercom, api.listIntercomHelpCenters)
	route("GET "+intercom+"/{helpCenterId}/collections", api.listIntercomCollections)
}

// cmsFields reads a JSON object one field at a time. It tells a missing field from a null one,
// which is always invalid, and ignores fields it is not asked for.
type cmsFields struct {
	values  map[string]json.RawMessage
	invalid bool
}

func readCMSFields(r *http.Request) *cmsFields {
	fields := &cmsFields{}
	raw, err := io.ReadAll(r.Body)
	if err != nil || json.Unmarshal(raw, &fields.values) != nil || fields.values == nil {
		fields.invalid = true
	}
	return fields
}

func (f *cmsFields) decode(key string, dest any) bool {
	raw, ok := f.values[key]
	if !ok {
		return false
	}
	if string(raw) == "null" || json.Unmarshal(raw, dest) != nil {
		f.invalid = true
		return false
	}
	return true
}

// text trims a string field, which must then hold 1 to limit characters.
func (f *cmsFields) text(key string, limit int) *string {
	var value string
	if !f.decode(key, &value) {
		return nil
	}
	value, ok := cmsTrimmed(value, limit)
	if !ok {
		f.invalid = true
		return nil
	}
	return &value
}

func (f *cmsFields) requiredText(key string, limit int) string {
	value := f.text(key, limit)
	if value == nil {
		f.invalid = true
		return ""
	}
	return *value
}

func (f *cmsFields) flag(key string) *bool {
	var value *bool
	if !f.decode(key, &value) {
		return nil
	}
	return value
}

func (f *cmsFields) textList(key string, itemLimit int) *[]string {
	var items []*string
	if !f.decode(key, &items) {
		return nil
	}
	if len(items) > cmsMaxListItems {
		f.invalid = true
		return nil
	}
	values := make([]string, 0, len(items))
	for _, item := range items {
		if item == nil {
			f.invalid = true
			return nil
		}
		value, ok := cmsTrimmed(*item, itemLimit)
		if !ok {
			f.invalid = true
			return nil
		}
		values = append(values, value)
	}
	return &values
}

func (f *cmsFields) connectionID() string {
	value := f.text("connectionId", cmsMaxResourceID)
	if value == nil {
		return ""
	}
	if !isCMSConnectionID(*value) {
		f.invalid = true
	}
	return *value
}

func cmsTrimmed(value string, limit int) (string, bool) {
	value = strings.TrimSpace(value)
	return value, value != "" && utf16Length(value) <= limit
}

func isCMSConnectionID(value string) bool {
	// Parse also takes the urn: and braced forms, which Postgres ids never use.
	return len(value) == 36 && uuid.Validate(value) == nil
}

func cmsDeref(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

// cmsCredentialError turns a shared Pipes failure into the provider's own code.
func cmsCredentialError(provider, name string, status int, err error) error {
	var failure *pipesError
	if !errors.As(err, &failure) {
		return err
	}
	switch failure.code {
	case "pipes_not_connected":
		return pipesFailure(status, provider+"_not_connected", "Connect "+name+" in Integrations before using it.")
	case "pipes_needs_reauthorization":
		return pipesFailure(status, provider+"_pipes_needs_reauthorization", "Reconnect "+name+" in Integrations, then try again.")
	}
	return pipesFailure(status, provider+"_pipes_unavailable", name+" isn't available right now. Contact support if this continues.")
}

// cmsConnectionToken is the token saved with a connection, by whichever member saved it. It is
// empty when that member's token can no longer be read.
func (api *pipesAPI) cmsConnectionToken(ctx context.Context, actor pipesActor, provider, workosUserID string) string {
	token, err := api.apiKeyFor(ctx, pipesAccountRef{workosOrganizationID: actor.workosOrganizationID, workosUserID: workosUserID}, provider)
	if err != nil {
		return ""
	}
	return token
}

func cmsTokenSuffix(status pipesStatus, fallback *string) *string {
	if status.APIKeyLast4 == nil {
		return fallback
	}
	suffix := "…" + *status.APIKeyLast4
	return &suffix
}

func (api *pipesAPI) publishCMSActivity(ctx context.Context, actor pipesActor, eventType, provider, connectionID string) {
	publishActivityEvent(ctx, api.activityLog, "pipes", activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      eventType,
		OrganizationID: actor.organizationID,
		Payload:        map[string]any{"connectionId": connectionID, "integrationKind": provider},
		TargetID:       connectionID,
		TargetKind:     "integration",
	})
}

// cmsRequestError is a provider call that failed. Status is 0 when no answer came back. Message
// may be shown to people and saved on the connection.
type cmsRequestError struct {
	status  int
	message string
}

func (e *cmsRequestError) Error() string { return e.message }

const cmsNetworkErrorMessage = "Network request failed"

// cmsRetry says when a provider call is worth repeating and how long to wait first.
type cmsRetry struct {
	attempts int
	// network also repeats a call that got no answer.
	network bool
	status  func(status int) bool
	delay   func(attempt int, header http.Header) time.Duration
}

// cmsGet calls a provider, repeating as retry allows. It stops early, with the last answer, when
// the wait would outlast the request.
func (api *pipesAPI) cmsGet(ctx context.Context, endpoint string, header http.Header, retry cmsRetry) (int, http.Header, []byte, error) {
	for attempt := 0; ; attempt++ {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
		if err != nil {
			return 0, nil, nil, err
		}
		req.Header = header.Clone()
		req.Header.Set("Accept", "application/json")
		status, responseHeader, body, err := api.sendIntegration(req)
		again := err == nil && retry.status != nil && retry.status(status)
		if err != nil {
			again = retry.network && !errors.Is(err, errIntegrationBodyTooLarge)
		}
		if !again || attempt >= retry.attempts || !cmsWait(ctx, retry.delay(attempt, responseHeader)) {
			return status, responseHeader, body, err
		}
	}
}

func cmsWait(ctx context.Context, delay time.Duration) bool {
	if deadline, ok := ctx.Deadline(); ok && time.Until(deadline) <= delay {
		return false
	}
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}

func isCMSSuccess(status int) bool { return status >= 200 && status < 300 }

// cmsDecode keeps numbers as written, so a large id is not rounded.
func cmsDecode(body []byte) (any, bool) {
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.UseNumber()
	var value any
	if decoder.Decode(&value) != nil {
		return nil, false
	}
	return value, true
}

func cmsObject(value any) map[string]any {
	object, _ := value.(map[string]any)
	return object
}

func cmsObjects(value any) []map[string]any {
	items, _ := value.([]any)
	objects := make([]map[string]any, 0, len(items))
	for _, item := range items {
		if object := cmsObject(item); object != nil {
			objects = append(objects, object)
		}
	}
	return objects
}

func cmsString(object map[string]any, key string) string {
	value, _ := object[key].(string)
	return value
}

func cmsOptionalString(object map[string]any, key string) *string {
	value, ok := object[key].(string)
	if !ok {
		return nil
	}
	return &value
}

// cmsFirstString is the first of keys that holds a string, even an empty one.
func cmsFirstString(object map[string]any, fallback string, keys ...string) string {
	for _, key := range keys {
		if value, ok := object[key].(string); ok {
			return value
		}
	}
	return fallback
}

func cmsID(object map[string]any, key string) string {
	switch value := object[key].(type) {
	case string:
		return value
	case json.Number:
		return value.String()
	}
	return ""
}
