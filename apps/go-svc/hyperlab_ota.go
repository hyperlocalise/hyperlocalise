package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
)

func publicOtaFormat(format string) string {
	switch strings.ReplaceAll(format, "_", "-") {
	case "android-xml":
		return "android-xml"
	case "ios-strings":
		return "ios-strings"
	default:
		return "json"
	}
}

func (h *handler) listHyperlabOtaDistributions(r *http.Request, actor workspaceActor) (any, int, error) {
	rows, err := h.workspace.pool.Query(r.Context(), `
		select d.id, d.name, d.public_hash, d.branch_name, coalesce(live.format, d.format::text), d.project_id, p.name,
			c.name, live.sequence, coalesce(live.languages, '[]'::jsonb)
		from ota_distributions d
		inner join projects p on p.id = d.project_id
		left join organization_cdn_destinations c on c.id = d.destination_id
		left join lateral (`+liveReleaseSQL+`) live on true
		where d.organization_id=$1 and d.revoked_at is null
		order by p.name, d.name`, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	distributions := []any{}
	for rows.Next() {
		var id, name, hash, branch, format, projectID, projectName string
		var destinationName *string
		var sequence *int
		var languages json.RawMessage
		if err := rows.Scan(&id, &name, &hash, &branch, &format, &projectID, &projectName,
			&destinationName, &sequence, &languages); err != nil {
			return nil, 0, err
		}
		distributions = append(distributions, map[string]any{
			"id": id, "name": name, "hash": hash, "branch": branch,
			"format": publicOtaFormat(format), "projectId": projectID, "projectName": projectName,
			// Null on the Hyperlocalise CDN.
			"destinationName": nullableString(destinationName),
			// Null, with no locales, until the first release: such a pack cannot be tested yet.
			"releaseSequence": sequence, "locales": languages,
		})
	}
	return map[string]any{"distributions": distributions}, http.StatusOK, rows.Err()
}

func (h *handler) upsertHyperlabVariantOta(r *http.Request, actor workspaceActor) (any, int, error) {
	variantID, err := pathUUID(r, "variantId")
	if err != nil {
		return nil, 0, err
	}
	_, experimentID, err := h.findOwnedVariant(r.Context(), actor.organizationID, variantID)
	if err != nil {
		return nil, 0, err
	}
	fields, err := readWorkspaceObject(r)
	if err != nil {
		return nil, 0, workspaceFailure(400, "invalid_variant_ota_payload", "Request payload is invalid")
	}
	distributionID, err := optionalUUID(fields, "distributionId")
	if err != nil {
		return nil, 0, workspaceFailure(400, "invalid_variant_ota_payload", "Request payload is invalid")
	}
	var ota any
	_, _, err = h.mutateExperiment(r.Context(), actor.organizationID, experimentID, func(tx pgx.Tx, _ hyperlabExperiment) error {
		if distributionID == nil {
			_, err := tx.Exec(r.Context(), `
				delete from ota_experiment_bindings where organization_id=$1 and variant_id=$2`,
				actor.organizationID, variantID)
			return err
		}
		pack, err := bindPack(r.Context(), tx, actor, variantID, *distributionID)
		if err != nil {
			return err
		}
		ota = map[string]any{
			"distributionId": pack.id, "hash": pack.hash, "branch": pack.branch,
			"format": publicOtaFormat(pack.format), "name": pack.name,
		}
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	h.publishExperimentPartActivity(r.Context(), actor, experimentID, "packs")
	return map[string]any{"ota": ota}, http.StatusOK, nil
}

func (h *handler) otaBindingsByVariant(ctx context.Context, organizationID string, variants []hyperlabVariant) (map[string]any, error) {
	out := map[string]any{}
	if len(variants) == 0 {
		return out, nil
	}
	ids := make([]string, len(variants))
	for i, variant := range variants {
		ids[i] = variant.ID
	}
	rows, err := h.workspace.pool.Query(ctx, `
		select b.variant_id, d.id, d.public_hash, d.branch_name, coalesce(live.format, d.format::text), d.name, d.project_id,
			d.revoked_at is not null, live.sequence, coalesce(live.languages, '[]'::jsonb)
		from ota_experiment_bindings b
		inner join ota_distributions d on d.id = b.distribution_id
		left join lateral (`+liveReleaseSQL+`) live on true
		where b.organization_id=$1 and b.variant_id = any($2::uuid[])`, organizationID, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var variantID, distributionID, hash, branch, format, name, projectID string
		var revoked bool
		var sequence *int
		var languages json.RawMessage
		if err := rows.Scan(&variantID, &distributionID, &hash, &branch, &format, &name, &projectID,
			&revoked, &sequence, &languages); err != nil {
			return nil, err
		}
		out[variantID] = map[string]any{
			"distributionId": distributionID, "hash": hash, "branch": branch,
			"format": publicOtaFormat(format), "name": name, "projectId": projectID,
			"revoked": revoked, "releaseSequence": sequence, "locales": languages,
		}
	}
	return out, rows.Err()
}
