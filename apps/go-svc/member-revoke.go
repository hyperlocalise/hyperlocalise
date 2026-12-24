package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// reconcileRevokedMembership removes the membership and everything tied to it, and logs
// eventType. removeFromWorkos, when set, runs while the workspace's admin lock is held, so
// two admins leaving or removing each other cannot both get past the last-admin check.
func (api *memberAPI) reconcileRevokedMembership(ctx context.Context, actor memberActor, member organizationMember, eventType string, removeFromWorkos func(context.Context) error) error {
	timeout := memberRevokeReconcileTimeout
	if removeFromWorkos != nil {
		timeout += memberWorkosRemoveTimeout
	}
	cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), timeout)
	defer cancel()
	deleted, err := api.revokeOrganizationMembershipAccess(cleanupCtx, actor, member, removeFromWorkos)
	if err != nil {
		return err
	}
	if shouldCleanupPlaceholderUserOnMemberRemoval(member.workosUserID) {
		api.cleanupInvitedPlaceholderUser(cleanupCtx, member.localUserID)
	}
	// The WorkOS webhook may have removed the row first; it logs that removal itself.
	if !deleted {
		return nil
	}
	api.enqueueMemberActivity(cleanupCtx, actor, eventType, "membership", member.membershipID, map[string]any{
		"memberUserId": member.localUserID,
		"membershipId": member.membershipID,
	})
	return nil
}

// revokeOrganizationMembershipAccess removes the membership and what is tied to it, and
// reports whether it removed the membership row.
func (api *memberAPI) revokeOrganizationMembershipAccess(ctx context.Context, actor memberActor, member organizationMember, removeFromWorkos func(context.Context) error) (bool, error) {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// The role is read under the admin lock, so someone promoted to admin while their
	// removal was on its way still counts as one.
	if err := lockOrganizationAdmins(ctx, tx, actor.organizationID); err != nil {
		return false, err
	}
	var role string
	err = tx.QueryRow(ctx, `
        select role from organization_memberships
        where organization_id=$1 and user_id=$2`, actor.organizationID, member.localUserID).Scan(&role)
	found := err == nil
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return false, err
	}
	if role == "admin" {
		if err := requireAnotherAcceptedAdmin(ctx, tx, actor.organizationID, member.localUserID, api.workos != nil); err != nil {
			return false, err
		}
	}
	// Removed locally already, or never here: WorkOS is still told, or the next sign-in
	// check would bring the membership back.
	if removeFromWorkos != nil {
		workosCtx, cancel := context.WithTimeout(ctx, memberWorkosRemoveTimeout)
		err := removeFromWorkos(workosCtx)
		cancel()
		if err != nil {
			return false, err
		}
	}
	if !found {
		return false, tx.Commit(ctx)
	}

	tag, err := tx.Exec(ctx, `
        delete from organization_memberships
        where organization_id=$1 and user_id=$2`, actor.organizationID, member.localUserID)
	if err != nil {
		return false, err
	}
	if tag.RowsAffected() == 0 {
		return false, tx.Commit(ctx)
	}

	if _, err := tx.Exec(ctx, `
        delete from team_memberships
        where user_id=$1
          and team_id in (select id from teams where organization_id=$2)`,
		member.localUserID, actor.organizationID); err != nil {
		return false, err
	}
	// Personal project grants go too: the users row stays, so nothing cascades, and a later
	// re-invite would otherwise bring the grant back.
	if _, err := tx.Exec(ctx, `
        delete from project_access_grants
        where user_id=$1 and organization_id=$2`,
		member.localUserID, actor.organizationID); err != nil {
		return false, err
	}
	if err := releaseRemovedMemberTasks(ctx, tx, actor.organizationID, member.localUserID); err != nil {
		return false, err
	}
	if _, err := tx.Exec(ctx, `
        delete from mcp_sessions
        where user_id=$1 and organization_id=$2`,
		member.localUserID, actor.organizationID); err != nil {
		return false, err
	}
	if _, err := tx.Exec(ctx, `
        update figma_oauth_tokens
        set revoked_at=now(), updated_at=now()
        where user_id=$1 and organization_id=$2 and revoked_at is null`,
		member.localUserID, actor.organizationID); err != nil {
		return false, err
	}
	if _, err := tx.Exec(ctx, `
        update canva_oauth_tokens
        set revoked_at=now(), updated_at=now()
        where user_id=$1 and organization_id=$2 and revoked_at is null`,
		member.localUserID, actor.organizationID); err != nil {
		return false, err
	}
	paused, err := pauseRemovedMemberAutomations(ctx, tx, actor.organizationID, member.workosUserID)
	if err != nil {
		return false, err
	}
	rows, err := tx.Query(ctx, `
        update organization_api_keys
        set revoked_at=now()
        where organization_id=$1 and created_by_user_id=$2 and revoked_at is null
        returning id, key_prefix, name`,
		actor.organizationID, member.localUserID)
	if err != nil {
		return false, err
	}
	type revokedKey struct {
		id, keyPrefix, name string
	}
	var revoked []revokedKey
	for rows.Next() {
		var key revokedKey
		if err := rows.Scan(&key.id, &key.keyPrefix, &key.name); err != nil {
			rows.Close()
			return false, err
		}
		revoked = append(revoked, key)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return false, err
	}
	if err := tx.Commit(ctx); err != nil {
		return false, err
	}

	for _, automation := range paused {
		api.enqueueMemberActivity(ctx, actor, "automation_disabled", "automation", automation.id, map[string]any{
			"automationId": automation.id,
			"name":         automation.name,
			"status":       "paused",
			"reason":       automationPauseReasonMemberRemoved,
			"memberUserId": member.localUserID,
		})
	}
	for _, key := range revoked {
		err := patAuditor{}.emitPatRevoked(ctx, patRevokedAuditInput{
			actorUserID:    actor.userID,
			ownerUserID:    &member.localUserID,
			organizationID: actor.organizationID,
			tokenID:        key.id,
			keyPrefix:      key.keyPrefix,
			reason:         patRevokeReasonMembershipRemoved,
		})
		logPatAuditFailure(ctx, patRevokedAuditAction, actor.organizationID, key.id, err)
		api.enqueueMemberActivity(ctx, actor, "organization_api_key_revoked", "organization_api_key", key.id, map[string]any{
			"apiKeyId":  key.id,
			"keyPrefix": key.keyPrefix,
			"name":      key.name,
			"reason":    patRevokeReasonMembershipRemoved,
		})
	}
	return true, nil
}

// automationPauseReasonMemberRemoved marks an automation paused because the person whose
// connected account it signs in with left the workspace.
const automationPauseReasonMemberRemoved = "member_removed"

type pausedAutomation struct {
	id, name string
}

// pauseRemovedMemberAutomations pauses the active automations whose tools sign in with an
// account the removed person connected, so they stop instead of failing on their next run. Each
// tool that signs in through a connection keeps the connecting person's WorkOS user under
// `workosUserId` in tool_config (the shape the leave preview reads in member-leave.go). An admin
// reconnects the tool and resumes the automation. Keep in step with pauseRemovedMemberAutomations
// in the web app (src/api/auth/workos-sync.ts), which the WorkOS webhook runs.
func pauseRemovedMemberAutomations(ctx context.Context, tx pgx.Tx, organizationID, workosUserID string) ([]pausedAutomation, error) {
	if workosUserID == "" {
		return nil, nil
	}
	rows, err := tx.Query(ctx, `
        update workspace_automations a
        set status='paused', updated_at=now()
        where a.organization_id=$1 and a.status='active'
          and jsonb_typeof(a.tool_config)='object'
          and exists (
              select 1 from jsonb_each(a.tool_config) tool
              where jsonb_typeof(tool.value)='object' and tool.value->>'workosUserId'=$2
          )
        returning a.id::text, a.name`, organizationID, workosUserID)
	if err != nil {
		return nil, fmt.Errorf("pause removed member automations: %w", err)
	}
	defer rows.Close()
	var paused []pausedAutomation
	for rows.Next() {
		var automation pausedAutomation
		if err := rows.Scan(&automation.id, &automation.name); err != nil {
			return nil, err
		}
		paused = append(paused, automation)
	}
	return paused, rows.Err()
}

// releaseRemovedMemberTasks takes the open tasks a removed person owns off them, so nobody who can
// no longer sign in holds work. A task given to a vendor team or another audience goes back to it
// (the web app's job change pump gives an `auto` task out again and tells a `claim` task's audience
// it is available); any other task is left with no owner, and the pump tells its maker and the
// localization managers, who hand it out. The change records no actor: whoever removed the person
// did not give the tasks back, so they hear about them too. Done, failed and cancelled tasks keep
// their owner for the record. Keep in step with releaseRemovedMemberTasks in the web app
// (src/api/auth/workos-sync.ts), which the WorkOS webhook runs.
func releaseRemovedMemberTasks(ctx context.Context, tx pgx.Tx, organizationID, userID string) error {
	_, err := updateJobsTracked(ctx, tx, "",
		`owner_user_id = null, assignee_type = null, updated_at = now()`,
		`j.organization_id = $1 and j.owner_user_id = $2::uuid
            and j.status in ('queued', 'running', 'waiting_for_review')`,
		organizationID, userID)
	if err != nil {
		return fmt.Errorf("release removed member tasks: %w", err)
	}
	return nil
}
