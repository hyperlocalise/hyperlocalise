package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmscatalog"
)

// The routes behind the content editor of a connected TMS project: reading and changing one
// string's translation and comments. The web app checks access, locks and activity, then calls
// these; the provider work is here.

const tmsStringsTimeout = 30 * time.Second

type tmsStringPayload struct {
	OrganizationID     string   `json:"organizationId"`
	ProviderKind       string   `json:"providerKind"`
	CredentialID       string   `json:"credentialId"`
	ActorUserID        string   `json:"actorUserId"`
	ExternalProjectID  string   `json:"externalProjectId"`
	TargetLocale       string   `json:"targetLocale"`
	ExternalStringID   string   `json:"externalStringId"`
	ExternalStringIDs  []string `json:"externalStringIds"`
	ExternalResourceID string   `json:"externalResourceId"`
	ResourceType       string   `json:"resourceType"`
	// SourcePath finds the file when externalResourceId is absent.
	SourcePath        string `json:"sourcePath"`
	Text              string `json:"text"`
	CommentType       string `json:"commentType"`
	IssueType         string `json:"issueType"`
	ExternalCommentID string `json:"externalCommentId"`
	IsHidden          bool   `json:"isHidden"`
}

func (p tmsStringPayload) ref() tmscatalog.StringRef {
	return tmscatalog.StringRef{
		ProjectID:    p.ExternalProjectID,
		StringID:     strings.TrimSpace(p.ExternalStringID),
		Locale:       p.TargetLocale,
		ResourceID:   p.ExternalResourceID,
		ResourceType: p.ResourceType,
		SourcePath:   p.SourcePath,
	}
}

type tmsStringAction struct {
	// needs are the fields, beyond the connection, that can't be blank.
	needs func(tmsStringPayload) []string
	run   func(context.Context, tmscatalog.StringEditor, tmsStringPayload) (any, error)
}

func tmsStringFields(p tmsStringPayload) []string {
	return []string{p.ExternalStringID, p.TargetLocale}
}

var tmsStringActions = map[string]tmsStringAction{
	"translation": {tmsStringFields, func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
		translation, err := editor.StringTranslation(ctx, p.ref())
		return map[string]any{"translation": translation}, err
	}},
	"save-translation": {tmsStringFields, func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
		translation, err := editor.SaveStringTranslation(ctx, p.ref(), p.Text)
		return map[string]any{"translation": translation}, err
	}},
	"comments": {tmsStringFields, func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
		comments, err := editor.StringComments(ctx, p.ref())
		return map[string]any{"comments": comments}, err
	}},
	"add-comment": {
		func(p tmsStringPayload) []string { return append(tmsStringFields(p), p.Text) },
		func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
			comment, err := editor.AddStringComment(ctx, p.ref(), tmscatalog.NewStringComment{Text: p.Text, Issue: p.CommentType == "issue", IssueType: p.IssueType})
			return map[string]any{"comment": comment}, err
		},
	},
	"resolve-comment": {
		func(p tmsStringPayload) []string { return []string{p.ExternalCommentID} },
		func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
			comment, err := editor.ResolveStringComment(ctx, p.ExternalProjectID, p.ExternalCommentID)
			return map[string]any{"comment": comment}, err
		},
	},
	"set-hidden": {
		func(p tmsStringPayload) []string { return p.ExternalStringIDs },
		func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
			updated, err := editor.SetStringsHidden(ctx, p.ExternalProjectID, p.ExternalStringIDs, p.IsHidden)
			return map[string]any{"updatedCount": updated}, err
		},
	},
}

func (api *projectAPI) registerInternalTMSStrings(mux *http.ServeMux) {
	mux.HandleFunc("POST /internal/tms/strings/{action}", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		r.Body = http.MaxBytesReader(w, r.Body, tmsTranslationsBodyLimit)
		result, err := api.runTMSStringAction(r)
		if err != nil {
			writeProjectError(w, r, "tms_strings", err)
			return
		}
		projectJSON(r.Context(), w, http.StatusOK, result)
	})
}

func (api *projectAPI) runTMSStringAction(r *http.Request) (any, error) {
	action, ok := tmsStringActions[r.PathValue("action")]
	if !ok {
		return nil, projectFailure(http.StatusNotFound, "not_found", "Not found")
	}
	var payload tmsStringPayload
	if err := decodeProjectBody(r, &payload); err != nil {
		return nil, err
	}
	required := append([]string{payload.OrganizationID, payload.ProviderKind, payload.CredentialID, payload.ExternalProjectID}, action.needs(payload)...)
	for _, value := range required {
		if strings.TrimSpace(value) == "" {
			return nil, invalidProjectPayload()
		}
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
	editor, err := tmscatalog.NewStringEditor(conn.ProviderKind, credentials, api.tms.http)
	if err != nil {
		return nil, tmsStringFailure(conn, err)
	}
	if payload.SourcePath != "" {
		ref, err := payload.ref().ResolveFile(ctx, conn.ProviderKind, editor)
		if err != nil {
			return nil, tmsStringFailure(conn, err)
		}
		payload.ExternalResourceID, payload.ResourceType = ref.ResourceID, ref.ResourceType
	}
	result, err := action.run(ctx, editor, payload)
	if err != nil {
		return nil, tmsStringFailure(conn, err)
	}
	return result, nil
}

func tmsProviderName(kind string) string {
	switch strings.ToLower(kind) {
	case "crowdin":
		return "Crowdin"
	case "phrase":
		return "Phrase"
	case "lokalise":
		return "Lokalise"
	case "smartling":
		return "Smartling"
	default:
		return kind
	}
}

// tmsStringFailure answers with the codes the web app's editor routes already use.
func tmsStringFailure(conn tmsConnection, err error) error {
	var invalid *tmscatalog.StringInputError
	var refused *tmscatalog.ProviderError
	switch {
	case errors.As(err, &invalid):
		return projectFailure(http.StatusBadRequest, invalid.Code, invalid.Message)
	case errors.Is(err, tmscatalog.ErrStringNotFound):
		return projectFailure(http.StatusNotFound, "cat_segment_not_found", "The string was not found in "+conn.DisplayName)
	case errors.Is(err, tmscatalog.ErrFileNotFound):
		return projectFailure(http.StatusNotFound, "tms_file_not_found", "The file was not found in "+conn.DisplayName)
	case errors.Is(err, tmscatalog.ErrUnsupported):
		return projectFailure(http.StatusNotImplemented, "provider_cat_unsupported", "This isn't available for "+conn.DisplayName+" projects.")
	case errors.As(err, &refused):
		switch {
		case refused.Status == http.StatusUnauthorized, refused.Status == http.StatusForbidden && conn.ProviderKind == "lokalise":
			return projectFailure(http.StatusUnauthorized, conn.ProviderKind+"_auth_invalid", conn.DisplayName+" credentials are invalid.")
		case refused.Status == http.StatusTooManyRequests, refused.Status >= http.StatusInternalServerError:
			return projectFailure(http.StatusServiceUnavailable, "tms_provider_unavailable", "The connected TMS isn't responding. Try again in a few minutes.")
		}
	}
	return liveProviderFailure(conn, err)
}
