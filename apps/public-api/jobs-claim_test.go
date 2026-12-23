package main

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestJobClaimDatabase(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	// A second member, a translator, who is in the task's audience through a team.
	otherID := uuid.NewString()
	otherEmail := otherID + "@example.com"
	f.exec(t, `INSERT INTO users (id, workos_user_id, email) VALUES ($1, $2, $3)`, otherID, "user_"+otherID, otherEmail)
	f.exec(t, `INSERT INTO organization_memberships (organization_id, user_id, workos_membership_id, role)
		VALUES ($1, $2, $3, 'translator')`, f.actor.OrganizationID, otherID, "om_"+otherID)
	t.Cleanup(func() { _, _ = f.pool.Exec(t.Context(), `DELETE FROM users WHERE id = $1`, otherID) })
	var teamID string
	require.NoError(t, f.pool.QueryRow(ctx, `INSERT INTO teams (organization_id, name, slug) VALUES ($1, 'Reviewers', $2) RETURNING id`,
		f.actor.OrganizationID, "reviewers-"+otherID[:8]).Scan(&teamID))
	f.exec(t, `INSERT INTO team_memberships (team_id, user_id) VALUES ($1, $2)`, teamID, otherID)

	insertTask := func(t *testing.T, mode string) string {
		id := "job_" + uuid.NewString()
		f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, kind, status, input_payload, assignment_mode)
			VALUES ($1, $2, $3, 'proofread', 'waiting_for_review', '{"sourceFileId":"file_1","metadata":{}}'::jsonb, $4::job_assignment_mode)`,
			id, f.actor.OrganizationID, f.project, mode)
		f.exec(t, `INSERT INTO job_audience_entries (organization_id, job_id, position, kind, team_id)
			VALUES ($1, $2, 0, 'team', $3)`, f.actor.OrganizationID, id, teamID)
		return id
	}
	other := principal{TokenID: "token-other", UserID: otherID, OrganizationID: f.actor.OrganizationID, Role: "translator"}

	t.Run("a member of the team claims and gives back the task", func(t *testing.T) {
		jobID := insertTask(t, "claim")
		claimed, err := f.store.claimJob(ctx, other, jobID)
		require.NoError(t, err)
		require.True(t, claimed.Claimed)
		require.Equal(t, "claim", claimed.Assignment.Mode)
		require.Equal(t, []jobAssignee{{TeamID: &teamID}}, claimed.Assignees)

		_, err = f.store.claimJob(ctx, other, jobID)
		require.ErrorIs(t, err, errTaskAlreadyClaimed)

		released, err := f.store.releaseJob(ctx, other, jobID)
		require.NoError(t, err)
		require.False(t, released.Claimed)
		var releasers int
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM job_change_events
			WHERE job_id = $1 AND type = 'job.assignee_changed' AND assignee_type IS NULL AND actor_user_id = $2`,
			jobID, otherID).Scan(&releasers))
		require.Equal(t, 1, releasers)
	})

	t.Run("someone outside the audience cannot claim it", func(t *testing.T) {
		jobID := insertTask(t, "claim")
		_, err := f.store.claimJob(ctx, f.actor, jobID)
		require.ErrorIs(t, err, errNotInTaskAudience)
	})

	t.Run("a task for one person cannot be claimed or given back", func(t *testing.T) {
		jobID := insertTask(t, "direct")
		_, err := f.store.claimJob(ctx, other, jobID)
		require.ErrorIs(t, err, errJobActionUnavailable)
		_, err = f.store.releaseJob(ctx, other, jobID)
		require.ErrorIs(t, err, errJobNotFound)
	})

	t.Run("an owner change keeps to the audience", func(t *testing.T) {
		jobID := insertTask(t, "claim")
		actorEmail := f.ownerEmail(t)
		_, err := f.store.updateJob(ctx, f.actor, jobID, jobPatch{OwnerEmail: optionalString{Set: true, Value: &actorEmail}})
		require.ErrorIs(t, err, errJobOwnerNotAudience)
		updated, err := f.store.updateJob(ctx, f.actor, jobID, jobPatch{OwnerEmail: optionalString{Set: true, Value: &otherEmail}})
		require.NoError(t, err)
		require.True(t, updated.Claimed)
	})

	t.Run("a task for one person is not given to whoever did an earlier step, nor to someone left out", func(t *testing.T) {
		earlier, jobID := insertTask(t, "direct"), insertTask(t, "direct")
		f.exec(t, `UPDATE jobs SET owner_user_id = $2, assignee_type = 'user' WHERE id = $1`, earlier, otherID)
		f.exec(t, `UPDATE jobs SET after_job_id = $2, exclude_after_job_owner = true WHERE id = $1`, jobID, earlier)
		give := func(email string) error {
			_, err := f.store.updateJob(ctx, f.actor, jobID, jobPatch{OwnerEmail: optionalString{Set: true, Value: &email}})
			return err
		}
		require.ErrorIs(t, give(otherEmail), errJobOwnerExcluded)
		actorEmail := f.ownerEmail(t)
		require.NoError(t, give(actorEmail))

		// Naming whoever has it already changes nothing, so it is not refused.
		f.exec(t, `UPDATE jobs SET excluded_user_ids = array[$2::uuid] WHERE id = $1`, jobID, f.actor.UserID)
		require.NoError(t, give(actorEmail))
		f.exec(t, `UPDATE jobs SET owner_user_id = NULL WHERE id = $1`, jobID)
		require.ErrorIs(t, give(actorEmail), errJobOwnerExcluded)
	})

	t.Run("whoever has a review is not given a step before it", func(t *testing.T) {
		first, second, review := insertTask(t, "claim"), insertTask(t, "direct"), insertTask(t, "claim")
		f.exec(t, `UPDATE jobs SET after_job_id = $2 WHERE id = $1`, second, first)
		f.exec(t, `UPDATE jobs SET after_job_id = $2, exclude_after_job_owner = true, exclude_all_earlier_owners = true
			WHERE id = $1`, review, second)
		_, err := f.store.claimJob(ctx, other, review)
		require.NoError(t, err)

		_, err = f.store.claimJob(ctx, other, first)
		require.ErrorIs(t, err, errNotInTaskAudience)
		_, err = f.store.updateJob(ctx, f.actor, second, jobPatch{OwnerEmail: optionalString{Set: true, Value: &otherEmail}})
		require.ErrorIs(t, err, errJobOwnerExcluded)

		// Only the step right before the review is ruled out.
		f.exec(t, `UPDATE jobs SET exclude_all_earlier_owners = false WHERE id = $1`, review)
		_, err = f.store.claimJob(ctx, other, first)
		require.NoError(t, err)
	})

	t.Run("taking an auto task off its owner leaves it to be claimed", func(t *testing.T) {
		jobID := insertTask(t, "auto")
		f.exec(t, `UPDATE jobs SET owner_user_id = $2, assignee_type = 'user' WHERE id = $1`, jobID, otherID)
		updated, err := f.store.updateJob(ctx, f.actor, jobID, jobPatch{OwnerEmail: optionalString{Set: true}})
		require.NoError(t, err)
		require.Equal(t, "claim", updated.Assignment.Mode)
	})

	t.Run("a vendor claims a translate task on a file, not one with no file", func(t *testing.T) {
		// From here on the team is a vendor team, and the other member a vendor.
		f.exec(t, `UPDATE teams SET is_vendor = true WHERE id = $1`, teamID)
		insertTranslateTask := func(t *testing.T, payload string) string {
			id := "job_" + uuid.NewString()
			f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, kind, status, input_payload, assignment_mode)
				VALUES ($1, $2, $3, 'translation', 'waiting_for_review', $4::jsonb, 'claim')`,
				id, f.actor.OrganizationID, f.project, payload)
			f.exec(t, `INSERT INTO job_audience_entries (organization_id, job_id, position, kind, team_id)
				VALUES ($1, $2, 0, 'team', $3)`, f.actor.OrganizationID, id, teamID)
			return id
		}
		onFile := insertTranslateTask(t, `{"sourceFileId":"file_1","metadata":{"workflowTaskStep":"translate"}}`)
		claimed, err := f.store.claimJob(ctx, other, onFile)
		require.NoError(t, err)
		require.True(t, claimed.Claimed)

		noFile := insertTranslateTask(t, `{"metadata":{"workflowTaskStep":"translate"}}`)
		_, err = f.store.claimJob(ctx, other, noFile)
		require.ErrorIs(t, err, errNotInTaskAudience)
	})

	t.Run("a vendor can be named owner of a translate task on a file, not of an AI job", func(t *testing.T) {
		direct := func(t *testing.T, status, payload string) string {
			id := "job_" + uuid.NewString()
			f.exec(t, `INSERT INTO jobs (id, organization_id, project_id, kind, status, input_payload, assignment_mode)
				VALUES ($1, $2, $3, 'translation', $4::job_status, $5::jsonb, 'direct')`,
				id, f.actor.OrganizationID, f.project, status, payload)
			return id
		}
		task := direct(t, "waiting_for_review", `{"sourceFileId":"file_1","metadata":{"workflowTaskStep":"translate"}}`)
		_, err := f.store.updateJob(ctx, f.actor, task, jobPatch{OwnerEmail: optionalString{Set: true, Value: &otherEmail}})
		require.NoError(t, err)
		aiJob := direct(t, "queued", `{"sourceFileId":"file_1","metadata":{"workflowTaskStep":"translate"}}`)
		_, err = f.store.updateJob(ctx, f.actor, aiJob, jobPatch{OwnerEmail: optionalString{Set: true, Value: &otherEmail}})
		require.ErrorIs(t, err, errJobOwnerVendor)
	})
}

func (f dbFixture) ownerEmail(t *testing.T) string {
	t.Helper()
	var email string
	require.NoError(t, f.pool.QueryRow(t.Context(), `SELECT email FROM users WHERE id = $1`, f.actor.UserID).Scan(&email))
	return email
}
