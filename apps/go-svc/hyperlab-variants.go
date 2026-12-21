package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	maxExperimentVariants = 20
	maxVariantFlags       = 50
)

type variantFlagInput struct {
	FlagID     *string         `json:"flagId"`
	NewFlagKey *string         `json:"newFlagKey"`
	Enabled    *bool           `json:"enabled"`
	Payload    json.RawMessage `json:"payload"`
}

type variantInput struct {
	Key               string             `json:"key"`
	IsControl         bool               `json:"isControl"`
	RolloutPercentage int                `json:"rolloutPercentage"`
	AudienceID        *string            `json:"audienceId"`
	DistributionID    *string            `json:"distributionId"`
	Flags             []variantFlagInput `json:"flags"`
}

var errInvalidVariants = errors.New("invalid variants")

// parseVariantInputs reads the variants a new experiment starts with. Nil when the caller sent
// none: older clients get one control and add the rest themselves.
func parseVariantInputs(raw json.RawMessage) ([]variantInput, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	var variants []variantInput
	if err := json.Unmarshal(raw, &variants); err != nil {
		return nil, err
	}
	if len(variants) == 0 || len(variants) > maxExperimentVariants {
		return nil, errInvalidVariants
	}
	keys := map[string]struct{}{}
	controls, total := 0, 0
	for _, variant := range variants {
		if len(variant.Key) > 255 || !experimentFlagKeyPattern.MatchString(variant.Key) ||
			variant.RolloutPercentage < 0 || len(variant.Flags) > maxVariantFlags {
			return nil, errInvalidVariants
		}
		if _, taken := keys[variant.Key]; taken {
			return nil, workspaceFailure(409, "variant_key_taken", "A variant with this key already exists")
		}
		keys[variant.Key] = struct{}{}
		if variant.IsControl {
			controls++
		}
		total += variant.RolloutPercentage
		for _, id := range []*string{variant.AudienceID, variant.DistributionID} {
			if id != nil && uuid.Validate(*id) != nil {
				return nil, errInvalidVariants
			}
		}
		for _, flag := range variant.Flags {
			byID, byKey := flag.FlagID != nil, flag.NewFlagKey != nil
			if byID == byKey || (byID && uuid.Validate(*flag.FlagID) != nil) ||
				(byKey && (len(*flag.NewFlagKey) > 255 || !experimentFlagKeyPattern.MatchString(*flag.NewFlagKey))) {
				return nil, errInvalidVariants
			}
		}
	}
	if controls != 1 {
		return nil, workspaceFailure(400, "invalid_variant_control", "Exactly one variant must be the control")
	}
	if total != experimentBucketCount {
		return nil, workspaceFailure(400, "invalid_variant_rollouts", "Variant rollouts must add up to 100%")
	}
	return variants, nil
}

// insertVariants saves the variants of a new experiment with their flags and packs.
func (h *handler) insertVariants(ctx context.Context, tx pgx.Tx, actor workspaceActor, experimentID string, variants []variantInput) error {
	createdFlags := map[string]string{}
	for index, variant := range variants {
		if err := assertAudienceIn(ctx, tx, actor.organizationID, variant.AudienceID); err != nil {
			return err
		}
		var variantID string
		// now() is the same for the whole transaction, and variants are listed by creation time.
		if err := tx.QueryRow(ctx, `
			insert into experiment_variants
				(experiment_id, key, audience_id, rollout_percentage, is_control, created_at)
			values ($1,$2,$3,$4,$5, now() + $6 * interval '1 millisecond') returning id::text`,
			experimentID, variant.Key, variant.AudienceID, variant.RolloutPercentage, variant.IsControl, index).
			Scan(&variantID); err != nil {
			return err
		}
		if variant.DistributionID != nil {
			if err := bindVariantPack(ctx, tx, actor, variantID, *variant.DistributionID); err != nil {
				return err
			}
		}
		for _, flag := range variant.Flags {
			flagID, err := resolveVariantFlag(ctx, tx, actor.organizationID, flag, createdFlags)
			if err != nil {
				return err
			}
			var payload any
			if len(flag.Payload) > 0 && string(flag.Payload) != "null" {
				payload = string(flag.Payload)
			}
			_, err = tx.Exec(ctx, `insert into experiment_flag_assignments (flag_id, variant_id, enabled, payload)
				values ($1,$2,$3,$4::jsonb)`, flagID, variantID, flag.Enabled == nil || *flag.Enabled, payload)
			if isUniqueViolation(err) {
				return workspaceFailure(409, "assignment_exists", "This flag is already attached to the variant")
			}
			if err != nil {
				return err
			}
		}
	}
	return nil
}

func resolveVariantFlag(ctx context.Context, tx pgx.Tx, organizationID string, flag variantFlagInput, created map[string]string) (string, error) {
	var id string
	if flag.FlagID != nil {
		var kind string
		err := tx.QueryRow(ctx, `select id::text, kind::text from experiment_flags where id=$1 and organization_id=$2`,
			*flag.FlagID, organizationID).Scan(&id, &kind)
		if isNoRows(err) {
			return "", workspaceFailure(404, "flag_not_found", "Flag was not found.")
		}
		if err == nil && kind == "config" {
			return "", workspaceFailure(400, "flag_is_config", "An always-on setting cannot be used in an experiment")
		}
		return id, err
	}
	// Two variants can use the same new flag with different values.
	if known, ok := created[*flag.NewFlagKey]; ok {
		return known, nil
	}
	err := tx.QueryRow(ctx, `insert into experiment_flags (organization_id, key, kind)
		values ($1,$2,'experiment') returning id::text`, organizationID, *flag.NewFlagKey).Scan(&id)
	if isUniqueViolation(err) {
		return "", workspaceFailure(409, "flag_key_taken", "A flag with this key already exists")
	}
	if err != nil {
		return "", err
	}
	created[*flag.NewFlagKey] = id
	return id, nil
}

type boundPack struct {
	id, name, hash, branch, format string
}

func bindVariantPack(ctx context.Context, tx pgx.Tx, actor workspaceActor, variantID, distributionID string) error {
	_, err := bindPack(ctx, tx, actor, variantID, distributionID)
	return err
}

func bindPack(ctx context.Context, tx pgx.Tx, actor workspaceActor, variantID, distributionID string) (boundPack, error) {
	var pack boundPack
	err := tx.QueryRow(ctx, `
		select id::text, name, public_hash, branch_name, format
		from ota_distributions
		where id=$1 and organization_id=$2 and revoked_at is null
		for key share`, distributionID, actor.organizationID).
		Scan(&pack.id, &pack.name, &pack.hash, &pack.branch, &pack.format)
	if isNoRows(err) {
		return pack, workspaceFailure(404, "ota_distribution_not_found", "CDN distribution was not found.")
	}
	if err != nil {
		return pack, err
	}
	_, err = tx.Exec(ctx, `
		insert into ota_experiment_bindings (organization_id, variant_id, distribution_id, created_by_user_id)
		values ($1,$2,$3,$4)
		on conflict (variant_id) do update
		set distribution_id=excluded.distribution_id, updated_at=now()`,
		actor.organizationID, variantID, pack.id, actor.userID)
	return pack, err
}

func assertAudienceIn(ctx context.Context, db hyperlabQueryer, organizationID string, audienceID *string) error {
	if audienceID == nil {
		return nil
	}
	var id string
	err := db.QueryRow(ctx, `select id::text from experiment_audiences where id=$1 and organization_id=$2`,
		*audienceID, organizationID).Scan(&id)
	if isNoRows(err) {
		return workspaceFailure(http.StatusNotFound, "audience_not_found", "Audience was not found.")
	}
	return err
}
