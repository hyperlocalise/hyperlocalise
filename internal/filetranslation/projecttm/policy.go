package projecttm

import (
	"context"
	"errors"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
)

// LoadPretranslation reads the project's pre-translation settings, or the defaults when the
// project is not found (loadProjectPretranslationPolicy).
func LoadPretranslation(ctx context.Context, db DB, organizationID, projectID string) (nativeproject.Pretranslation, error) {
	var policy nativeproject.Pretranslation
	err := db.QueryRow(ctx, `
		select pretranslation_memory_threshold, pretranslation_confirm_exact_matches,
			pretranslation_lock_exact_matches, pretranslation_ai_fill, pretranslation_strict_terminology
		from projects where id = $1 and organization_id = $2 limit 1`,
		projectID, organizationID).Scan(&policy.MemoryThreshold, &policy.ConfirmExactMatches,
		&policy.LockExactMatches, &policy.AIFill, &policy.StrictTerminology)
	if errors.Is(err, pgx.ErrNoRows) {
		return nativeproject.DefaultPretranslation(), nil
	}
	if err != nil {
		return nativeproject.Pretranslation{}, err
	}
	return policy, nil
}

// ResolvePretranslation is the project's settings with a job's overrides (the job payload's
// "pretranslation" object) on top. Locking needs confirmation, so nothing is locked without being
// confirmed (resolvePretranslationPolicy).
func ResolvePretranslation(project nativeproject.Pretranslation, override *nativeproject.PretranslationPatch) nativeproject.Pretranslation {
	resolved := project
	if override != nil {
		resolved = override.ApplyTo(project)
	}
	resolved.LockExactMatches = resolved.ConfirmExactMatches && resolved.LockExactMatches
	return resolved
}
