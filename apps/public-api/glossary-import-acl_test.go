package main

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestRequireGlossaryWrite(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	t.Cleanup(func() {
		_, _ = f.pool.Exec(context.Background(), `UPDATE glossaries SET team_id = NULL WHERE organization_id = $1`, f.actor.OrganizationID)
	})

	teamID := uuid.NewString()
	f.exec(t, `INSERT INTO teams (id, organization_id, slug, name) VALUES ($1, $2, 'loc', 'Localization')`,
		teamID, f.actor.OrganizationID)

	nativeOrg := glossary{ID: uuid.NewString(), Source: "native", ControlLevel: "org"}
	nativeTeam := glossary{ID: uuid.NewString(), Source: "native", ControlLevel: "team", TeamID: &teamID}
	external := glossary{ID: uuid.NewString(), Source: "external_tms", ControlLevel: "org"}
	f.exec(t, `INSERT INTO glossaries (id, organization_id, name, source_locale, source, control_level)
		VALUES ($1, $2, 'Org terms', 'en', 'native', 'org')`, nativeOrg.ID, f.actor.OrganizationID)
	f.exec(t, `INSERT INTO glossaries (id, organization_id, name, source_locale, source, control_level, team_id)
		VALUES ($1, $2, 'Team terms', 'en', 'native', 'team', $3)`, nativeTeam.ID, f.actor.OrganizationID, teamID)
	f.exec(t, `INSERT INTO glossaries (id, organization_id, name, source_locale, source, control_level)
		VALUES ($1, $2, 'Crowdin terms', 'en', 'external_tms', 'org')`, external.ID, f.actor.OrganizationID)

	admin := f.actor
	admin.Role = "admin"
	translator := f.member(t, "translator")
	outsider := f.member(t, "translator")
	manager := f.member(t, "localization_manager")
	reviewer := f.member(t, "reviewer")
	f.exec(t, `INSERT INTO team_memberships (team_id, user_id, role) VALUES ($1, $2, 'member')`, teamID, translator.UserID)

	require.NoError(t, requireGlossaryWrite(ctx, f.pool, admin, nativeOrg))
	require.NoError(t, requireGlossaryWrite(ctx, f.pool, admin, nativeTeam))
	require.ErrorIs(t, requireGlossaryWrite(ctx, f.pool, admin, external), errGlossaryNotNative)

	require.NoError(t, requireGlossaryWrite(ctx, f.pool, manager, nativeOrg))
	require.NoError(t, requireGlossaryWrite(ctx, f.pool, manager, nativeTeam))
	require.ErrorIs(t, requireGlossaryWrite(ctx, f.pool, manager, external), errGlossaryNotNative)

	require.ErrorIs(t, requireGlossaryWrite(ctx, f.pool, translator, nativeOrg), errGlossaryWriteForbidden)
	require.NoError(t, requireGlossaryWrite(ctx, f.pool, translator, nativeTeam))
	require.ErrorIs(t, requireGlossaryWrite(ctx, f.pool, outsider, nativeTeam), errGlossaryWriteForbidden)
	require.ErrorIs(t, requireGlossaryWrite(ctx, f.pool, translator, external), errGlossaryNotNative)

	require.ErrorIs(t, requireGlossaryWrite(ctx, f.pool, reviewer, nativeOrg), errGlossaryWriteForbidden)
	require.ErrorIs(t, requireGlossaryWrite(ctx, f.pool, reviewer, nativeTeam), errGlossaryWriteForbidden)
}

func (f dbFixture) member(t *testing.T, role string) principal {
	t.Helper()
	suffix := uuid.NewString()
	actor := principal{
		TokenID:        "token-" + suffix,
		UserID:         uuid.NewString(),
		OrganizationID: f.actor.OrganizationID,
		Role:           role,
	}
	f.exec(t, `INSERT INTO users (id, workos_user_id, email) VALUES ($1, $2, $3)`,
		actor.UserID, "user_"+suffix, suffix+"@example.com")
	f.exec(t, `INSERT INTO organization_memberships (organization_id, user_id, workos_membership_id, role)
		VALUES ($1, $2, $3, $4)`, f.actor.OrganizationID, actor.UserID, "om_"+suffix, role)
	t.Cleanup(func() {
		_, _ = f.pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, actor.UserID)
	})
	return actor
}

type recordingGlossaryImportQueue struct{ runIDs []string }

func (q *recordingGlossaryImportQueue) enqueue(_ context.Context, runID string) error {
	q.runIDs = append(q.runIDs, runID)
	return nil
}

// translatorTeamGlossary creates a team glossary and a translator on its team.
func translatorTeamGlossary(t *testing.T, f dbFixture, allowProposals bool) (string, principal) {
	t.Helper()
	glossaryID, teamID := uuid.NewString(), uuid.NewString()
	translator := f.member(t, "translator")
	f.exec(t, `INSERT INTO teams (id, organization_id, slug, name) VALUES ($1, $2, $3, 'Localization')`, teamID, f.actor.OrganizationID, "team-"+teamID)
	f.exec(t, `INSERT INTO team_memberships (team_id, user_id, role) VALUES ($1, $2, 'member')`, teamID, translator.UserID)
	f.exec(t, `INSERT INTO glossaries (id, organization_id, name, source_locale, source, control_level, team_id, allow_proposals)
		VALUES ($1, $2, 'Team terms', 'en', 'native', 'team', $3, $4)`, glossaryID, f.actor.OrganizationID, teamID, allowProposals)
	t.Cleanup(func() { _, _ = f.pool.Exec(context.Background(), `DELETE FROM glossaries WHERE id = $1`, glossaryID) })
	return glossaryID, translator
}

func TestQueueGlossaryImportNeedsProposalsForTranslators(t *testing.T) {
	f := newDBFixture(t)
	glossaryID, translator := translatorTeamGlossary(t, f, false)
	queue := &recordingGlossaryImportQueue{}
	store := &postgresStore{pool: f.pool, objects: screenshotObjects(t), glossaryImports: queue}

	_, err := store.queueGlossaryImport(t.Context(), translator, glossaryID, glossaryImportInput{Format: "csv", Mode: "merge", Body: []byte("en\ncart\n")})
	require.ErrorIs(t, err, errGlossaryProposalsDisabled)
	require.Empty(t, queue.runIDs)
}

func TestCreateGlossaryTermProposesTranslatorTerms(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	store := &postgresStore{pool: f.pool}
	glossaryID, translator := translatorTeamGlossary(t, f, true)
	manager := f.member(t, "localization_manager")

	source, err := store.createGlossaryTerm(ctx, translator, glossaryID, glossaryTermCreate{Locale: "en", Term: "Cart", Status: "preferred"})
	require.NoError(t, err)
	require.Equal(t, "proposed", source.ReviewStatus)
	var conceptStatus, proposalSource string
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT c.review_status, t.proposal_source FROM glossary_terms t
		JOIN glossary_concepts c ON c.id = t.concept_id WHERE t.id = $1`, source.ID).Scan(&conceptStatus, &proposalSource))
	require.Equal(t, []string{"proposed", "contributor"}, []string{conceptStatus, proposalSource})

	// A rejected proposal can be added again.
	input := glossaryTermCreate{ConceptID: &source.ConceptID, Locale: "fr", Term: "Panier", Status: "preferred"}
	rejected, err := store.createGlossaryTerm(ctx, translator, glossaryID, input)
	require.NoError(t, err)
	f.exec(t, `UPDATE glossary_terms SET review_status = 'rejected', archived_at = now() WHERE id = $1`, rejected.ID)
	approved, err := store.createGlossaryTerm(ctx, manager, glossaryID, input)
	require.NoError(t, err)
	require.Equal(t, "approved", approved.ReviewStatus)

	f.exec(t, `UPDATE glossaries SET allow_proposals = false WHERE id = $1`, glossaryID)
	_, err = store.createGlossaryTerm(ctx, translator, glossaryID, glossaryTermCreate{Locale: "en", Term: "Parcel", Status: "preferred"})
	require.ErrorIs(t, err, errGlossaryProposalsDisabled)
	_, err = store.createGlossaryTerm(ctx, manager, glossaryID, glossaryTermCreate{Locale: "en", Term: "Parcel", Status: "preferred"})
	require.NoError(t, err)
}
