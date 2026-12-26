package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/tmscatalog"
)

// The routes behind the content editor of a connected TMS project: listing
// strings, reading and changing one string's translation and comments, and
// reading a file. The web app checks access, locks and activity, then calls
// these; the provider work is here.

const (
	tmsStringsTimeout     = 30 * time.Second
	maxTMSStringListLimit = 100
)

var errTMSTranslationChanged = errors.New("the translation changed in the TMS since it was loaded")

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
	SourcePath string `json:"sourcePath"`
	Text       string `json:"text"`
	// BaseText is the translation the person saw when they saved, blank for none. Absent, the
	// save goes through whatever the TMS holds now.
	BaseText          *string `json:"baseText"`
	CommentType       string  `json:"commentType"`
	IssueType         string  `json:"issueType"`
	ExternalCommentID string  `json:"externalCommentId"`
	IsHidden          bool    `json:"isHidden"`
	// IncludeContent asks "file" for what the file holds.
	IncludeContent bool `json:"includeContent"`
	// SourcePaths narrow list-project to some files.
	SourcePaths []string                   `json:"sourcePaths"`
	List        tmscatalog.StringListQuery `json:"list"`

	file tmscatalog.File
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

func (p tmsStringPayload) listQuery() tmscatalog.StringListQuery {
	query := p.List
	query.Locale = p.TargetLocale
	return query
}

func (p tmsStringPayload) validList() bool {
	list := p.List
	return list.Limit > 0 && list.Limit <= maxTMSStringListLimit &&
		min(list.Offset, list.ScanPage, list.ScanSkip, list.SortBucket, list.SortBucketOffset) >= 0
}

// tmsStringList is a page of the editor's string list, in the shape the web app shows.
type tmsStringList struct {
	SourcePath   string                  `json:"sourcePath,omitempty"`
	Filename     string                  `json:"filename,omitempty"`
	Provider     *liveFileProvider       `json:"provider"`
	TargetLocale string                  `json:"targetLocale"`
	Truncated    bool                    `json:"truncated"`
	Pagination   tmsStringPagination     `json:"pagination"`
	Segments     []tmscatalog.LiveString `json:"segments"`
}

type tmsStringPagination struct {
	Offset        int `json:"offset"`
	Limit         int `json:"limit"`
	ReturnedCount int `json:"returnedCount"`
	// TotalCount is only how many are known so far: no TMS counts a filtered list.
	TotalCount           int  `json:"totalCount"`
	HasMore              bool `json:"hasMore"`
	NextScanPage         *int `json:"nextPhraseScanPage,omitempty"`
	NextScanSkip         *int `json:"nextPhraseScanSkip,omitempty"`
	NextSortBucket       *int `json:"nextSortBucket,omitempty"`
	NextSortBucketOffset *int `json:"nextSortBucketOffset,omitempty"`
}

func newTMSStringList(p tmsStringPayload, file *tmscatalog.File, page tmscatalog.StringListPage) tmsStringList {
	total := p.List.Offset + len(page.Strings)
	if page.HasMore {
		total++
	}
	list := tmsStringList{
		TargetLocale: p.TargetLocale,
		Truncated:    page.HasMore,
		Segments:     page.Strings,
		Pagination: tmsStringPagination{
			Offset: p.List.Offset, Limit: p.List.Limit, ReturnedCount: len(page.Strings), TotalCount: total, HasMore: page.HasMore,
			NextScanPage: page.NextScanPage, NextScanSkip: page.NextScanSkip,
			NextSortBucket: page.NextSortBucket, NextSortBucketOffset: page.NextSortBucketOffset,
		},
	}
	if file != nil {
		record := liveFile(strings.ToLower(p.ProviderKind), p.ExternalProjectID, *file, "")
		list.SourcePath, list.Filename, list.Provider = record.SourcePath, record.Filename, &record.Provider
	}
	return list
}

// tmsSourceFile is a file with its content, nil when the TMS doesn't give it.
type tmsSourceFile struct {
	File    liveFileRecord         `json:"file"`
	Content *tmscatalog.SourceFile `json:"content"`
}

// readTMSSourceFile answers no content when the TMS refuses the file, so its
// details still show. Credentials that no longer work are the caller's to fix.
func readTMSSourceFile(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (*tmscatalog.SourceFile, error) {
	reader, ok := editor.(tmscatalog.SourceFileReader)
	if !ok || !p.IncludeContent || p.file.ResourceType != "file" {
		return nil, nil
	}
	content, err := reader.SourceFile(ctx, p.ExternalProjectID, p.file.ExternalResourceID)
	var refused *tmscatalog.ProviderError
	if err != nil && (!errors.As(err, &refused) || refused.Status != http.StatusUnauthorized) {
		slog.WarnContext(ctx, "tms_source_file_failed", "provider", p.ProviderKind, "organization_id", p.OrganizationID, "error", err)
		return nil, nil
	}
	return content, err
}

// refuseStaleTMSTranslation refuses a save over a translation that changed in the TMS after the
// person loaded it. No TMS can check and save in one step, so a change that lands between this
// read and the save is still overwritten.
func refuseStaleTMSTranslation(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) error {
	if p.BaseText == nil {
		return nil
	}
	translation, err := editor.StringTranslation(ctx, p.ref())
	if err != nil {
		return err
	}
	current := ""
	if translation != nil {
		current = translation.Text
	}
	if current == *p.BaseText || current == p.Text {
		return nil
	}
	return errTMSTranslationChanged
}

var tmsStringActions = map[string]tmsStringAction{
	"list": {
		func(p tmsStringPayload) []string { return []string{p.TargetLocale, p.SourcePath} },
		func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
			page, err := editor.ListStrings(ctx, p.ExternalProjectID, p.file, p.listQuery())
			return newTMSStringList(p, &p.file, page), err
		},
	},
	"list-project": {
		func(p tmsStringPayload) []string { return []string{p.TargetLocale} },
		func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
			page, file, err := editor.ListProjectStrings(ctx, p.ExternalProjectID, p.SourcePaths, p.listQuery())
			return newTMSStringList(p, file, page), err
		},
	},
	"file": {
		func(p tmsStringPayload) []string { return []string{p.SourcePath} },
		func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
			content, err := readTMSSourceFile(ctx, editor, p)
			record := liveFile(strings.ToLower(p.ProviderKind), p.ExternalProjectID, p.file, time.Now().UTC().Format(time.RFC3339Nano))
			return tmsSourceFile{File: record, Content: content}, err
		},
	},
	"labels": {
		func(tmsStringPayload) []string { return nil },
		func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
			labels, err := editor.StringLabels(ctx, p.ExternalProjectID)
			return map[string]any{"labels": labels}, err
		},
	},
	"translation": {tmsStringFields, func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
		translation, err := editor.StringTranslation(ctx, p.ref())
		return map[string]any{"translation": translation}, err
	}},
	"save-translation": {tmsStringFields, func(ctx context.Context, editor tmscatalog.StringEditor, p tmsStringPayload) (any, error) {
		if err := refuseStaleTMSTranslation(ctx, editor, p); err != nil {
			return nil, err
		}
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
	mux.HandleFunc("POST /internal/tms/strings/{action}", internalTMSRoute("tms_strings", api.runTMSStringAction))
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
	if action := r.PathValue("action"); (action == "list" || action == "list-project") && !payload.validList() {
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
	editor, err := tmscatalog.NewStringEditor(conn.ProviderKind, credentials, api.tms.http)
	// A file named by its id still opens on a connection without strings, such as
	// Phrase TMS: nothing is read from the TMS.
	named := r.PathValue("action") == "file" && payload.ExternalResourceID != ""
	if err != nil && (!named || !errors.Is(err, tmscatalog.ErrUnsupported)) {
		return nil, tmsStringFailure(conn, err)
	}
	if payload.SourcePath != "" {
		payload.file, err = payload.ref().ResolveFile(ctx, conn.ProviderKind, editor)
		if err != nil {
			return nil, tmsStringFailure(conn, err)
		}
		payload.ExternalResourceID, payload.ResourceType = payload.file.ExternalResourceID, payload.file.ResourceType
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
	case errors.Is(err, errTMSTranslationChanged):
		return projectFailure(http.StatusConflict, "stale_base", "This translation changed in "+conn.DisplayName+" since you loaded it")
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
