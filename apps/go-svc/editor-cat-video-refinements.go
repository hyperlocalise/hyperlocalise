package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"sort"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// What people want from the translation of a video, kept with the source video for each language.
//
// Keep in step with apps/hyperlocalise-web/src/lib/projects/files/video-refinements.ts and
// project-video-refinements.route.ts, which read and write the same metadata.

const (
	editorCatVideoRefinementsBodyLimit  = 1 << 20
	editorCatVideoRefinementsMaxTexts   = 20
	editorCatVideoRefinementsMaxText    = 4000
	editorCatVideoRefinementsMaxSound   = 2000
	editorCatVideoRefinementsMaxID      = 128
	editorCatVideoRefinementsMaxLocale  = 64
	editorCatVideoRefinementsMetadataAt = "videoRefinements"
)

type editorCatVideoTextMadeWith struct {
	Replacement  string `json:"replacement"`
	KeepOriginal bool   `json:"keepOriginal"`
	Text         string `json:"text"`
}

type editorCatVideoTextElement struct {
	ID           string                    `json:"id"`
	Timestamp    float64                   `json:"timestamp"`
	Text         string                    `json:"text"`
	Bounds       *editorCatImageTextBounds `json:"bounds,omitempty"`
	Replacement  string                    `json:"replacement"`
	KeepOriginal bool                      `json:"keepOriginal"`
	// MadeWith is what the translated video was last made with. Missing until it was made with
	// this text.
	MadeWith *editorCatVideoTextMadeWith `json:"madeWith,omitempty"`
}

type editorCatVideoRefinements struct {
	PreserveSpeech bool                        `json:"preserveSpeech"`
	Voice          string                      `json:"voice"`
	Background     string                      `json:"background"`
	Elements       []editorCatVideoTextElement `json:"elements"`
}

// editorCatSavedVideoRefinements has a new revision with each save, and none while nobody has
// saved the language.
type editorCatSavedVideoRefinements struct {
	Revision    *string                    `json:"revision"`
	Refinements *editorCatVideoRefinements `json:"refinements"`
}

type editorCatStoredVideoRefinements struct {
	editorCatSavedVideoRefinements
	SourceHash string `json:"sourceHash"`
}

func (refinements *editorCatVideoRefinements) valid() bool {
	if refinements == nil || refinements.Elements == nil ||
		len(refinements.Elements) > editorCatVideoRefinementsMaxTexts ||
		utf16Length(refinements.Voice) > editorCatVideoRefinementsMaxSound ||
		utf16Length(refinements.Background) > editorCatVideoRefinementsMaxSound {
		return false
	}
	seen := map[string]bool{}
	for _, element := range refinements.Elements {
		if element.ID == "" || utf16Length(element.ID) > editorCatVideoRefinementsMaxID || seen[element.ID] ||
			element.Timestamp < 0 ||
			utf16Length(element.Text) > editorCatVideoRefinementsMaxText ||
			utf16Length(element.Replacement) > editorCatVideoRefinementsMaxText {
			return false
		}
		seen[element.ID] = true
		if element.Bounds != nil && !validEditorCatImageTextBounds(*element.Bounds) {
			return false
		}
		if made := element.MadeWith; made != nil &&
			(utf16Length(made.Text) > editorCatVideoRefinementsMaxText ||
				utf16Length(made.Replacement) > editorCatVideoRefinementsMaxText) {
			return false
		}
	}
	return true
}

func storedEditorCatVideoRefinements(metadataJSON []byte) map[string]json.RawMessage {
	var metadata map[string]json.RawMessage
	if json.Unmarshal(metadataJSON, &metadata) != nil {
		return nil
	}
	var stored map[string]json.RawMessage
	if json.Unmarshal(metadata[editorCatVideoRefinementsMetadataAt], &stored) != nil {
		return nil
	}
	return stored
}

// readEditorCatVideoRefinements gives what is saved for one language. A language that nobody has
// worked on starts with the texts found for another one, because finding them uses AI credit.
func readEditorCatVideoRefinements(metadataJSON []byte, sourceHash, locale string) editorCatSavedVideoRefinements {
	stored := storedEditorCatVideoRefinements(metadataJSON)
	locales := make([]string, 0, len(stored))
	for key := range stored {
		locales = append(locales, key)
	}
	sort.Strings(locales)

	found := []editorCatVideoTextElement{}
	for _, key := range locales {
		var saved editorCatStoredVideoRefinements
		if json.Unmarshal(stored[key], &saved) != nil || saved.SourceHash != sourceHash || !saved.Refinements.valid() {
			continue
		}
		if key == locale {
			return saved.editorCatSavedVideoRefinements
		}
		if len(saved.Refinements.Elements) > len(found) {
			found = saved.Refinements.Elements
		}
	}
	elements := make([]editorCatVideoTextElement, 0, len(found))
	for _, element := range found {
		elements = append(elements, editorCatVideoTextElement{
			ID: element.ID, Timestamp: element.Timestamp, Text: element.Text, Bounds: element.Bounds,
		})
	}
	return editorCatSavedVideoRefinements{Refinements: &editorCatVideoRefinements{Elements: elements}}
}

func (api *editorCatAPI) registerProjectVideoRefinements(mux *http.ServeMux, verifier SessionVerifier) {
	base := orgRoutePrefix + "/projects/{projectId}/assets/{fileId}/refinements"
	registerAuthenticated(mux, verifier, "GET "+base, api.projectVideoRefinementsHandler(getProjectVideoRefinements))
	registerAuthenticated(mux, verifier, "PUT "+base, api.projectVideoRefinementsHandler(api.putProjectVideoRefinements))
}

func (api *editorCatAPI) projectVideoRefinementsHandler(
	fn func(r *http.Request, actor editorCatActor, file editorCatStoredAssetFile, locale string) (editorCatSavedVideoRefinements, error),
) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		r.Body = http.MaxBytesReader(w, r.Body, editorCatVideoRefinementsBodyLimit)
		if denyBrowserMutation(r) {
			writeEditorCatError(w, r, "origin_guard", editorCatFailure(403, "forbidden", "Cross-origin request denied"))
			return
		}
		if api.Pool == nil {
			writeEditorCatError(w, r, "availability", editorCatFailure(503, "editor_unavailable", "Editor service unavailable"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), editorCatRequestTimeout)
		defer cancel()
		r = r.WithContext(ctx)

		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writeEditorCatError(w, r, "auth", editorCatFailure(401, "unauthorized", "Authentication required"))
			return
		}
		actor, err := api.actorFor(ctx, claims, r.PathValue("organizationSlug"), true)
		if err != nil {
			writeEditorCatError(w, r, "resolve_actor", err)
			return
		}
		locale := trimEditorCat(r.URL.Query().Get("locale"))
		if locale == "" || utf16Length(locale) > editorCatVideoRefinementsMaxLocale {
			writeEditorCatError(w, r, "locale", editorCatFailure(400, "invalid_locale", "Invalid language"))
			return
		}
		project, file, err := api.resolveEditorCatVideoFrameFile(ctx, actor, r)
		if err != nil {
			writeEditorCatError(w, r, "resolve_file", err)
			return
		}
		if !actor.IsVendor() && !project.ViaTeam && !actor.HasOrgWideProjectAccess() {
			// Through grants only, people get the languages that are shared with them.
			if actor.GrantScope, err = loadProjectGrantScope(ctx, api.Pool, actor.OrganizationID, actor.UserID, project.ID, actor.Role); err != nil {
				writeEditorCatError(w, r, "resolve_grant_scope", err)
				return
			}
			if actor.GrantScope != nil && !actor.GrantScope.AllowsLocale(projectGrantRead, locale) {
				writeEditorCatError(w, r, "grant_scope", editorCatFailure(403, "forbidden", "This language is not shared with you on this project"))
				return
			}
		}
		saved, err := fn(r, actor, file, locale)
		if err != nil {
			writeEditorCatError(w, r, "video_refinements", err)
			return
		}
		editorJSON(ctx, w, http.StatusOK, saved)
	})
}

func getProjectVideoRefinements(_ *http.Request, _ editorCatActor, file editorCatStoredAssetFile, locale string) (editorCatSavedVideoRefinements, error) {
	return readEditorCatVideoRefinements(file.Metadata, file.SHA256, locale), nil
}

func (api *editorCatAPI) putProjectVideoRefinements(r *http.Request, actor editorCatActor, file editorCatStoredAssetFile, locale string) (editorCatSavedVideoRefinements, error) {
	var none editorCatSavedVideoRefinements
	if !actor.CanEditLocale(locale) {
		return none, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	var input editorCatSavedVideoRefinements
	if err := readEditorCatJSON(r, &input); err != nil {
		return none, err
	}
	if !input.Refinements.valid() {
		return none, editorCatFailure(400, "invalid_video_refinements", "Invalid video refinements")
	}
	conflict := editorCatFailure(409, "video_refinements_conflict", "Someone else saved these refinements. Reload before saving.")
	current := readEditorCatVideoRefinements(file.Metadata, file.SHA256, locale).Revision
	if (input.Revision == nil) != (current == nil) || (current != nil && *input.Revision != *current) {
		return none, conflict
	}

	revision := uuid.NewString()
	saved := editorCatSavedVideoRefinements{Revision: &revision, Refinements: input.Refinements}
	entry, err := json.Marshal(editorCatStoredVideoRefinements{editorCatSavedVideoRefinements: saved, SourceHash: file.SHA256})
	if err != nil {
		return none, err
	}
	before := storedEditorCatVideoRefinements(file.Metadata)[locale]
	if before == nil {
		before = json.RawMessage("null")
	}
	// Only this language, so people who work on two languages don't undo each other.
	var updated int
	err = api.Pool.QueryRow(r.Context(), `
        update stored_files
        set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{videoRefinements}',
              coalesce(metadata->'videoRefinements', '{}'::jsonb) || jsonb_build_object($4::text, $5::jsonb)),
            updated_at = now()
        where id=$1 and organization_id=$2 and sha256=$3
          and coalesce(metadata->'videoRefinements'->$4::text, 'null'::jsonb) = $6::jsonb
        returning 1`,
		file.ID, file.OrganizationID, file.SHA256, locale, string(entry), string(before),
	).Scan(&updated)
	if errors.Is(err, pgx.ErrNoRows) {
		return none, conflict
	}
	return saved, err
}
