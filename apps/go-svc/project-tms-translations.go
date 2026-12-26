package main

import (
	"context"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmscatalog"
)

// The route behind the web app's translation saves to a connected TMS: the agent's write-back
// and the content editor, which still checks access and reads the strings itself.

const (
	tmsTranslationsTimeout   = 2 * time.Minute
	tmsTranslationsBodyLimit = 16 << 20
)

type tmsTranslationsPayload struct {
	OrganizationID    string `json:"organizationId"`
	ProviderKind      string `json:"providerKind"`
	CredentialID      string `json:"credentialId"`
	ExternalProjectID string `json:"externalProjectId"`
	ExternalFileID    string `json:"externalFileId"`
	TargetLocale      string `json:"targetLocale"`
	Translations      []struct {
		ExternalStringID string `json:"externalStringId"`
		Text             string `json:"text"`
	} `json:"translations"`
}

type tmsTranslationFailure struct {
	ExternalStringID string `json:"externalStringId"`
	Message          string `json:"message"`
}

func (api *projectAPI) registerInternal(mux *http.ServeMux) {
	api.registerInternalTMSStrings(mux)
	api.registerInternalTMSJobs(mux)
	api.registerInternalTMSMatches(mux)
	mux.HandleFunc("POST /internal/tms/translations", internalTMSRoute("tms_translations", api.saveTMSTranslations))
}

// internalTMSRoute serves the web app's server only: it needs the service token,
// and the web app has checked access.
func internalTMSRoute(operation string, run func(*http.Request) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		r.Body = http.MaxBytesReader(w, r.Body, tmsTranslationsBodyLimit)
		extendWriteDeadline(w, tmsLiveRequestTimeout)
		result, err := run(r)
		if err != nil {
			writeProjectError(w, r, operation, err)
			return
		}
		projectJSON(r.Context(), w, http.StatusOK, result)
	}
}

func (api *projectAPI) saveTMSTranslations(r *http.Request) (any, error) {
	var payload tmsTranslationsPayload
	if err := decodeProjectBody(r, &payload); err != nil {
		return nil, err
	}
	for _, required := range []string{payload.OrganizationID, payload.ProviderKind, payload.CredentialID, payload.ExternalProjectID, payload.ExternalFileID, payload.TargetLocale} {
		if strings.TrimSpace(required) == "" {
			return nil, invalidProjectPayload()
		}
	}
	writes := make([]tmscatalog.TranslationWrite, len(payload.Translations))
	for index, translation := range payload.Translations {
		// An empty text would clear the string in the TMS.
		if strings.TrimSpace(translation.ExternalStringID) == "" || strings.TrimSpace(translation.Text) == "" {
			return nil, invalidProjectPayload()
		}
		writes[index] = tmscatalog.TranslationWrite{StringID: translation.ExternalStringID, Text: translation.Text}
	}
	if api.tms == nil {
		return nil, projectFailure(http.StatusServiceUnavailable, "tms_unavailable", "The connected TMS is unavailable on this server")
	}
	ctx, cancel := context.WithTimeout(r.Context(), tmsTranslationsTimeout)
	defer cancel()
	conn := tmsConnection{CredentialID: payload.CredentialID, ProviderKind: payload.ProviderKind, DisplayName: tmsProviderName(payload.ProviderKind)}
	credentials, err := api.tms.credentials(ctx, api.pool, conn, payload.OrganizationID, "")
	if err != nil {
		return nil, asProjectFailure(err)
	}
	writer, err := tmscatalog.NewTranslationWriter(conn.ProviderKind, credentials, api.tms.http)
	if err != nil {
		return nil, projectFailure(http.StatusNotImplemented, "tms_provider_unsupported", "Saving translations to "+conn.DisplayName+" isn't supported here yet")
	}
	failed, err := writer.SaveTranslations(ctx, payload.ExternalProjectID, payload.ExternalFileID, payload.TargetLocale, writes)
	if err != nil {
		return nil, liveProviderFailure(conn, err)
	}
	failures := make([]tmsTranslationFailure, len(failed))
	for index, failure := range failed {
		failures[index] = tmsTranslationFailure{ExternalStringID: failure.StringID, Message: failure.Message}
	}
	return map[string]any{"failures": failures}, nil
}
