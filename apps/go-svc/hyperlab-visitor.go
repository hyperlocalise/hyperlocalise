package main

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/experiment"
)

// What an experiment does with a test visitor. "matched" does not mean the visitor sees the
// variant: `delivery` says whether the experiment runs now, and `pack.status` whether its
// translations can be served.
const (
	visitorMatched         = "matched"
	visitorOutsideAudience = "outside_audience"
	visitorOutsideTraffic  = "outside_traffic"
)

type visitorFlag struct {
	Key     string `json:"key"`
	Enabled bool   `json:"enabled"`
	Value   any    `json:"value"`
	// Another running experiment that answers this flag for the visitor instead.
	AnsweredBy *visitorExperiment `json:"answeredBy"`
}

type visitorExperiment struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type visitorPack struct {
	// served, locale_missing, unpublished, revoked or flag_off
	Status         string   `json:"status"`
	DistributionID string   `json:"distributionId"`
	Name           string   `json:"name"`
	Hash           string   `json:"hash"`
	BaseURL        *string  `json:"baseUrl"`
	Format         string   `json:"format"`
	Sequence       *int     `json:"sequence"`
	Locale         *string  `json:"locale"`
	Locales        []string `json:"locales"`
}

// experimentDelivery is the state visitors see, which the stored status alone does not say: an
// active experiment can still be waiting for its start or be past its end.
func experimentDelivery(item hyperlabExperiment, now time.Time) string {
	switch {
	case item.Status != "active":
		return item.Status
	case now.Before(item.StartAt):
		return "scheduled"
	case now.After(item.EndAt):
		return "ended"
	default:
		return "running"
	}
}

type localeParts struct {
	tag, language, script, region string
}

func isLetters(value string) bool {
	return !strings.ContainsFunc(value, func(r rune) bool { return r < 'a' || r > 'z' })
}

func isDigits(value string) bool {
	return !strings.ContainsFunc(value, func(r rune) bool { return r < '0' || r > '9' })
}

// splitLocale reads a locale as the OTA SDKs do. Chinese always has a script, and Norwegian
// Bokmål is one language whether it is written nb or no.
func splitLocale(locale string) localeParts {
	parts := localeParts{tag: strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))}
	subtags := strings.Split(parts.tag, "-")
	parts.language = subtags[0]
	if parts.language == "nb" {
		parts.language = "no"
	}
	for _, subtag := range subtags[1:] {
		switch {
		case parts.script == "" && len(subtag) == 4 && isLetters(subtag):
			parts.script = subtag
		case parts.region == "" && (len(subtag) == 2 && isLetters(subtag) || len(subtag) == 3 && isDigits(subtag)):
			parts.region = subtag
		}
	}
	if parts.script == "" && parts.language == "zh" {
		parts.script = "hans"
		if parts.region == "tw" || parts.region == "hk" || parts.region == "mo" {
			parts.script = "hant"
		}
	}
	return parts
}

// closestLocale picks a pack's locale the way the OTA SDKs do (apps/ota-js/src/locale.ts): the
// same tag whatever its case or separator, then the same language, in the same script if there is
// one. A pack's mapping rules are not known here.
func closestLocale(locales []string, wanted string) *string {
	target := splitLocale(wanted)
	if target.tag == "" {
		return nil
	}
	best, bestRank := -1, 0
	for i, locale := range locales {
		candidate := splitLocale(locale)
		if candidate.tag == target.tag {
			return &locales[i]
		}
		if candidate.language != target.language {
			continue
		}
		rank := 1
		switch {
		case target.region != "" && candidate.region == target.region:
			rank = 4
		case !strings.Contains(candidate.tag, "-"):
			rank = 3
		case candidate.region == candidate.language:
			rank = 2
		}
		if candidate.script == target.script {
			rank += 4
		}
		if rank > bestRank {
			best, bestRank = i, rank
		}
	}
	if best < 0 {
		return nil
	}
	return &locales[best]
}

func (h *handler) testHyperlabVisitor(r *http.Request, actor workspaceActor) (any, int, error) {
	experimentID, err := pathUUID(r, "experimentId")
	if err != nil {
		return nil, 0, err
	}
	fields, err := readWorkspaceObject(r)
	if err != nil {
		return nil, 0, workspaceFailure(400, "invalid_visitor_payload", "Request payload is invalid")
	}
	targetingKey, err := requiredText(fields, "targetingKey", 255)
	if err != nil {
		return nil, 0, workspaceFailure(400, "invalid_visitor_payload", "Request payload is invalid")
	}
	locale, err := optionalText(fields, "locale", 64)
	if err != nil {
		return nil, 0, workspaceFailure(400, "invalid_visitor_payload", "Request payload is invalid")
	}
	attributes := map[string]any{}
	if raw, ok := fields["attributes"]; ok {
		if err := json.Unmarshal(raw, &attributes); err != nil {
			return nil, 0, workspaceFailure(400, "invalid_visitor_payload", "Request payload is invalid")
		}
	}
	ctx := r.Context()
	item, err := h.findExperiment(ctx, actor.organizationID, experimentID)
	if err != nil {
		return nil, 0, err
	}
	rows, err := h.workspace.pool.Query(ctx, `
		select v.id::text, v.key, e.seed, al.start, al.end, coalesce(va.criterion, ea.criterion)
		from experiment_variants v
		inner join experiments e on e.id = v.experiment_id
		inner join experiment_allocations al on al.variant_id = v.id
		left join experiment_audiences va on va.id = v.audience_id
		left join experiment_audiences ea on ea.id = e.audience_id
		where e.id = $1
		order by v.created_at desc, v.id`, item.ID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var candidates []experiment.EvalRow
	for rows.Next() {
		row := experiment.EvalRow{ExperimentID: item.ID}
		if err := rows.Scan(&row.VariantID, &row.VariantKey, &row.Seed, &row.AllocStart, &row.AllocEnd, &row.Criterion); err != nil {
			return nil, 0, err
		}
		candidates = append(candidates, row)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}

	result := map[string]any{
		"outcome": visitorOutsideTraffic, "delivery": experimentDelivery(item, time.Now()),
		"variant": nil, "flags": []visitorFlag{}, "pack": nil,
	}
	match, inTraffic := experiment.MatchVisitor(candidates, targetingKey, attributes)
	switch {
	case match != nil:
		flags, err := h.visitorFlags(r, actor, item, match.VariantID, targetingKey, attributes)
		if err != nil {
			return nil, 0, err
		}
		pack, err := h.visitorPack(r, match.VariantID, locale, flags)
		if err != nil {
			return nil, 0, err
		}
		result["outcome"] = visitorMatched
		result["variant"] = map[string]any{"id": match.VariantID, "key": match.VariantKey}
		result["flags"] = flags
		if pack != nil {
			result["pack"] = pack
		}
	case inTraffic:
		result["outcome"] = visitorOutsideAudience
	}
	return map[string]any{"result": result}, http.StatusOK, nil
}

// visitorFlags lists what the variant answers for each flag. For a running experiment it also asks
// the real evaluator whether a newer experiment answers first.
func (h *handler) visitorFlags(r *http.Request, actor workspaceActor, item hyperlabExperiment, variantID, targetingKey string, attributes map[string]any) ([]visitorFlag, error) {
	rows, err := h.workspace.pool.Query(r.Context(), `
		select f.id::text, f.key, a.enabled, a.payload
		from experiment_flag_assignments a
		inner join experiment_flags f on f.id = a.flag_id
		where a.variant_id = $1 order by f.key`, variantID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	flags := []visitorFlag{}
	ids := []string{}
	for rows.Next() {
		var flag visitorFlag
		var id string
		var payload json.RawMessage
		if err := rows.Scan(&id, &flag.Key, &flag.Enabled, &payload); err != nil {
			return nil, err
		}
		flag.Value = experiment.AssignmentValue(flag.Enabled, payload)
		flags = append(flags, flag)
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(ids) == 0 || experimentDelivery(item, time.Now()) != "running" {
		return flags, nil
	}
	serving, err := experiment.NewPGStoreFromPool(h.workspace.pool).LoadEvalRows(r.Context(), actor.organizationID, ids)
	if err != nil {
		return nil, err
	}
	for i, id := range ids {
		var sameFlag []experiment.EvalRow
		for _, row := range serving {
			if row.FlagID == id {
				sameFlag = append(sameFlag, row)
			}
		}
		match, _ := experiment.MatchVisitor(sameFlag, targetingKey, attributes)
		if match == nil || match.ExperimentID == item.ID {
			continue
		}
		other, err := h.findExperiment(r.Context(), actor.organizationID, match.ExperimentID)
		if err != nil {
			return nil, err
		}
		flags[i].AnsweredBy = &visitorExperiment{ID: other.ID, Name: other.Name}
	}
	return flags, nil
}

func (h *handler) visitorPack(r *http.Request, variantID string, locale *string, flags []visitorFlag) (*visitorPack, error) {
	var pack visitorPack
	var revoked bool
	var languages json.RawMessage
	err := h.workspace.pool.QueryRow(r.Context(), `
		select d.id::text, d.name, d.public_hash, coalesce(live.format, d.format::text), d.revoked_at is not null, c.public_base_url,
			live.sequence, coalesce(live.languages, '[]'::jsonb)
		from ota_experiment_bindings b
		inner join ota_distributions d on d.id = b.distribution_id
		left join organization_cdn_destinations c on c.id = d.destination_id
		left join lateral (`+liveReleaseSQL+`) live on true
		where b.variant_id = $1`, variantID).
		Scan(&pack.DistributionID, &pack.Name, &pack.Hash, &pack.Format, &revoked, &pack.BaseURL, &pack.Sequence, &languages)
	if isNoRows(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	pack.Format = publicOtaFormat(pack.Format)
	pack.Locales = []string{}
	if err := json.Unmarshal(languages, &pack.Locales); err != nil {
		return nil, err
	}
	if locale != nil {
		pack.Locale = closestLocale(pack.Locales, *locale)
	}
	switch {
	case revoked:
		pack.Status = "revoked"
	case pack.Sequence == nil:
		pack.Status = "unpublished"
	case !slices.ContainsFunc(flags, func(flag visitorFlag) bool { return flag.Enabled && flag.AnsweredBy == nil }):
		pack.Status = "flag_off"
	case locale != nil && *locale != "" && pack.Locale == nil:
		pack.Status = "locale_missing"
	default:
		pack.Status = "served"
	}
	return &pack, nil
}
