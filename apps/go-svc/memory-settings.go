package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
)

// memoryMaxLocaleFallbacks is the most fallback rules a memory can have.
const memoryMaxLocaleFallbacks = 50

// memoryLocaleFallback lets the editor suggest a memory's matches in FallbackLocale for strings in
// Locales that have no match in their own language.
type memoryLocaleFallback struct {
	Locales        []string `json:"locales"`
	FallbackLocale string   `json:"fallbackLocale"`
	Enabled        bool     `json:"enabled"`
}

// memorySettings are how a memory makes suggestions in the editor and what projects add to it.
// They change no saved entry. Pre-translation and Reports have settings of their own.
type memorySettings struct {
	// SuggestionMinScore is the lowest score the editor suggests a match at.
	SuggestionMinScore int `json:"suggestionMinScore"`
	// DraftPenalty is taken off the score of a match from an entry that is not approved.
	DraftPenalty int `json:"draftPenalty"`
	// AutoAddFromProjects lets the projects that write to the memory do so by themselves.
	AutoAddFromProjects bool `json:"autoAddFromProjects"`
	// ProvenanceVisibility is who sees the people and projects behind the memory's entries.
	ProvenanceVisibility string                 `json:"provenanceVisibility"`
	LocaleFallbacks      []memoryLocaleFallback `json:"localeFallbacks"`
}

const memorySettingsColumns = `m.suggestion_min_score, m.draft_penalty, m.auto_add_from_projects, m.provenance_visibility, m.locale_fallbacks`

func scanMemorySettings(row pgx.Row) (memorySettings, error) {
	settings := memorySettings{LocaleFallbacks: []memoryLocaleFallback{}}
	var fallbacks []byte
	if err := row.Scan(&settings.SuggestionMinScore, &settings.DraftPenalty, &settings.AutoAddFromProjects, &settings.ProvenanceVisibility, &fallbacks); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return settings, missingMemory()
		}
		return settings, err
	}
	return settings, json.Unmarshal(fallbacks, &settings.LocaleFallbacks)
}

func (api *memoryAPI) getMemorySettings(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if err := requireNativeMemory(m); err != nil {
		return nil, 0, err
	}
	settings, err := api.loadMemorySettings(r.Context(), actor, m.ID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"settings": settings}, http.StatusOK, nil
}

func (api *memoryAPI) loadMemorySettings(ctx context.Context, actor memoryActor, memoryID string) (memorySettings, error) {
	return scanMemorySettings(api.pool.QueryRow(ctx, `select `+memorySettingsColumns+` from memories m where m.id=$1 and m.organization_id=$2`, memoryID, actor.organizationID))
}

// memorySettingsPayload changes the settings it names and keeps the others.
type memorySettingsPayload struct {
	SuggestionMinScore   *int                    `json:"suggestionMinScore"`
	DraftPenalty         *int                    `json:"draftPenalty"`
	AutoAddFromProjects  *bool                   `json:"autoAddFromProjects"`
	ProvenanceVisibility *string                 `json:"provenanceVisibility"`
	LocaleFallbacks      *[]memoryLocaleFallback `json:"localeFallbacks"`
}

func (p *memorySettingsPayload) normalize() error {
	if p.SuggestionMinScore == nil && p.DraftPenalty == nil && p.AutoAddFromProjects == nil && p.ProvenanceVisibility == nil && p.LocaleFallbacks == nil {
		return invalidMemory()
	}
	if p.SuggestionMinScore != nil && (*p.SuggestionMinScore < memoryinterchange.LowestBandScore || *p.SuggestionMinScore > memoryinterchange.ExactMatchScore) {
		return memoryFailure(400, "invalid_suggestion_min_score", "The minimum match must be from 50 to 100")
	}
	if p.DraftPenalty != nil && (*p.DraftPenalty < 0 || *p.DraftPenalty > maxMatchPenalty) {
		return memoryFailure(400, "invalid_draft_penalty", "The penalty for drafts must be from 0 to 50")
	}
	if p.ProvenanceVisibility != nil && !slices.Contains(memoryProvenanceVisibilities, *p.ProvenanceVisibility) {
		return memoryFailure(400, "invalid_provenance_visibility", "Choose who sees the people and projects behind this memory's entries: everyone, workspace or managers")
	}
	if p.LocaleFallbacks == nil {
		return nil
	}
	return normalizeMemoryLocaleFallbacks(*p.LocaleFallbacks)
}

// normalizeMemoryLocaleFallbacks writes the languages in their canonical form. A language borrows
// from one other at most, so there is never a question of which rule applies.
func normalizeMemoryLocaleFallbacks(rules []memoryLocaleFallback) error {
	invalid := memoryFailure(400, "invalid_locale_fallback", "Choose a language to borrow from and at least one other language to use it for")
	if len(rules) > memoryMaxLocaleFallbacks {
		return memoryFailure(400, "too_many_locale_fallbacks", "A translation memory can have at most 50 fallback rules")
	}
	borrowing := map[string]bool{}
	for i := range rules {
		fallback, ok := parseCanonicalLocale(rules[i].FallbackLocale)
		if !ok {
			return invalid
		}
		locales, ok := canonicalizeTargetLocales(rules[i].Locales)
		if !ok || slices.Contains(locales, fallback) {
			return invalid
		}
		for _, locale := range locales {
			if borrowing[locale] {
				return memoryFailure(400, "duplicate_locale_fallback", "Each language can have only one fallback rule")
			}
			borrowing[locale] = true
		}
		rules[i].FallbackLocale, rules[i].Locales = fallback, locales
	}
	return nil
}

func (api *memoryAPI) patchMemorySettings(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "edit", true, true); denied {
		return nil, 0, err
	}
	var payload memorySettingsPayload
	if err := readMemoryBody(r, []string{"suggestionMinScore", "draftPenalty", "autoAddFromProjects", "provenanceVisibility", "localeFallbacks"}, &payload); err != nil {
		return nil, 0, err
	}
	if err := payload.normalize(); err != nil {
		return nil, 0, err
	}
	var fallbacks []byte
	if payload.LocaleFallbacks != nil {
		encoded, err := json.Marshal(*payload.LocaleFallbacks)
		if err != nil {
			return nil, 0, err
		}
		fallbacks = encoded
	}
	settings, err := scanMemorySettings(api.pool.QueryRow(r.Context(), `update memories as m set
	suggestion_min_score=coalesce($3, m.suggestion_min_score),
	draft_penalty=coalesce($4, m.draft_penalty),
	auto_add_from_projects=coalesce($5, m.auto_add_from_projects),
	locale_fallbacks=coalesce($6::jsonb, m.locale_fallbacks),
	provenance_visibility=coalesce($7, m.provenance_visibility),
	updated_at=now()
where m.id=$1 and m.organization_id=$2 and m.source='native' and m.status<>'archived' returning `+memorySettingsColumns,
		m.ID, actor.organizationID, payload.SuggestionMinScore, payload.DraftPenalty, payload.AutoAddFromProjects, fallbacks, payload.ProvenanceVisibility))
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"settings": settings}, http.StatusOK, nil
}
