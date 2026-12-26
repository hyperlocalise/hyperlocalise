package main

import (
	"context"
	"net/http"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmscatalog"
)

// maxTMSMatches caps a memory search, and the texts one search looks up.
const maxTMSMatches = 50

type tmsMatchPayload struct {
	OrganizationID string `json:"organizationId"`
	ProviderKind   string `json:"providerKind"`
	CredentialID   string `json:"credentialId"`
	ActorUserID    string `json:"actorUserId"`
	// ExternalProjectID may be absent for a Crowdin glossary search.
	ExternalProjectID string   `json:"externalProjectId"`
	Expressions       []string `json:"expressions"`
	SourceLanguage    string   `json:"sourceLanguage"`
	TargetLanguage    string   `json:"targetLanguage"`
	ExternalMemoryID  string   `json:"externalMemoryId"`
	ExternalJobID     string   `json:"externalJobId"`
	CheckTranslatable bool     `json:"checkTranslatable"`
	Limit             int      `json:"limit"`
}

type tmsMatchSearch struct {
	valid func(tmsMatchPayload) bool
	run   func(context.Context, tmscatalog.MatchSearcher, tmscatalog.MatchQuery) (any, error)
}

var tmsMatchSearches = map[string]tmsMatchSearch{
	"glossary": {
		func(p tmsMatchPayload) bool {
			return strings.TrimSpace(p.ExternalProjectID) != "" || strings.EqualFold(p.ProviderKind, "crowdin")
		},
		func(ctx context.Context, searcher tmscatalog.MatchSearcher, query tmscatalog.MatchQuery) (any, error) {
			matches, err := searcher.SearchGlossary(ctx, query)
			return map[string]any{"matches": matches}, err
		},
	},
	"memory": {
		func(p tmsMatchPayload) bool {
			return strings.TrimSpace(p.ExternalProjectID) != "" && p.Limit > 0 && p.Limit <= maxTMSMatches
		},
		func(ctx context.Context, searcher tmscatalog.MatchSearcher, query tmscatalog.MatchQuery) (any, error) {
			matches, err := searcher.SearchMemory(ctx, query)
			return map[string]any{"matches": matches}, err
		},
	},
}

func (api *projectAPI) registerInternalTMSMatches(mux *http.ServeMux) {
	mux.HandleFunc("POST /internal/tms/matches/{kind}", internalTMSRoute("tms_matches", api.searchTMSMatches))
}

func (api *projectAPI) searchTMSMatches(r *http.Request) (any, error) {
	search, ok := tmsMatchSearches[r.PathValue("kind")]
	if !ok {
		return nil, projectFailure(http.StatusNotFound, "not_found", "Not found")
	}
	var payload tmsMatchPayload
	if err := decodeProjectBody(r, &payload); err != nil {
		return nil, err
	}
	required := append([]string{payload.OrganizationID, payload.ProviderKind, payload.CredentialID, payload.SourceLanguage, payload.TargetLanguage}, payload.Expressions...)
	blank := slices.ContainsFunc(required, func(value string) bool { return strings.TrimSpace(value) == "" })
	if blank || len(payload.Expressions) == 0 || len(payload.Expressions) > maxTMSMatches || !search.valid(payload) {
		return nil, invalidProjectPayload()
	}
	if api.tms == nil {
		return nil, projectFailure(http.StatusServiceUnavailable, "tms_unavailable", "The connected TMS is unavailable on this server")
	}
	ctx, cancel := context.WithTimeout(r.Context(), tmsStringsTimeout)
	defer cancel()
	conn := tmsConnection{CredentialID: payload.CredentialID, ProviderKind: strings.ToLower(payload.ProviderKind), DisplayName: tmsProviderName(payload.ProviderKind)}
	credentials, err := api.tms.credentials(ctx, api.pool, conn, payload.OrganizationID, payload.ActorUserID)
	if err != nil {
		return nil, asProjectFailure(err)
	}
	searcher, err := tmscatalog.NewMatchSearcher(conn.ProviderKind, credentials, api.tms.http)
	if err != nil {
		return nil, tmsStringFailure(conn, err)
	}
	result, err := search.run(ctx, searcher, tmscatalog.MatchQuery{
		ProjectID:         strings.TrimSpace(payload.ExternalProjectID),
		Expressions:       payload.Expressions,
		SourceLanguage:    payload.SourceLanguage,
		TargetLanguage:    payload.TargetLanguage,
		MemoryID:          strings.TrimSpace(payload.ExternalMemoryID),
		JobID:             strings.TrimSpace(payload.ExternalJobID),
		CheckTranslatable: payload.CheckTranslatable,
		Limit:             payload.Limit,
	})
	if err != nil {
		return nil, tmsStringFailure(conn, err)
	}
	return result, nil
}
