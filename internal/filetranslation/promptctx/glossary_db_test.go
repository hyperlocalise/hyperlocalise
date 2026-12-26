package promptctx

import (
	"context"
	"os"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// TestListGlossaryTermsForProjectDB runs against DATABASE_URL in a transaction it rolls back.
func TestListGlossaryTermsForProjectDB(t *testing.T) {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		t.Skip("DATABASE_URL is not set")
	}
	ctx := context.Background()
	conn, err := pgx.Connect(ctx, databaseURL)
	require.NoError(t, err)
	defer func() { _ = conn.Close(ctx) }()
	tx, err := conn.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()

	var orgID, otherOrgID string
	require.NoError(t, tx.QueryRow(ctx, `insert into organizations (workos_organization_id, name) values ('promptctx-test-org', 'Org') returning id::text`).Scan(&orgID))
	require.NoError(t, tx.QueryRow(ctx, `insert into organizations (workos_organization_id, name) values ('promptctx-test-other', 'Other') returning id::text`).Scan(&otherOrgID))
	_, err = tx.Exec(ctx, `insert into projects (id, organization_id, name) values ('promptctx-project', $1, 'P')`, orgID)
	require.NoError(t, err)

	glossary := func(name, org, sourceLocale, status string) string {
		var id string
		require.NoError(t, tx.QueryRow(ctx, `insert into glossaries (organization_id, name, source_locale, status) values ($1, $2, $3, $4) returning id::text`,
			org, name, sourceLocale, status).Scan(&id))
		return id
	}
	attach := func(glossaryID string, priority int) {
		_, err := tx.Exec(ctx, `insert into project_glossaries (organization_id, project_id, glossary_id, priority) values ($1, 'promptctx-project', $2, $3)`,
			orgID, glossaryID, priority)
		require.NoError(t, err)
	}
	concept := func(glossaryID string, translatable bool, terms ...[3]string) {
		var conceptID string
		require.NoError(t, tx.QueryRow(ctx, `insert into glossary_concepts (glossary_id, primary_term, translatable) values ($1, $2, $3) returning id::text`,
			glossaryID, terms[0][1], translatable).Scan(&conceptID))
		for _, term := range terms {
			_, err := tx.Exec(ctx, `
insert into glossary_terms (glossary_id, concept_id, locale, term, status, source_term, target_term)
values ($1, $2, $3, $4, $5, $4, $4)`, glossaryID, conceptID, term[0], term[1], term[2])
			require.NoError(t, err)
		}
	}

	first := glossary("Brand", orgID, "en", "active")
	second := glossary("Alpha", orgID, "en", "active")
	archived := glossary("Archived", orgID, "en", "archived")
	foreign := glossary("Foreign", otherOrgID, "en", "active")
	attach(first, 0)
	attach(second, 1)
	attach(archived, 2)
	attach(foreign, 3)
	concept(first, true, [3]string{"en", "cart", "preferred"}, [3]string{"de-DE", "Warenkorb", "preferred"},
		[3]string{"de-DE", "Korb", "admitted"}, [3]string{"de-DE", "Einkaufswagen", "not_recommended"})
	concept(first, true, [3]string{"en", "refund", "preferred"}, [3]string{"de", "Erstattung", "preferred"})
	concept(first, false, [3]string{"en", "Hyperlocalise", "preferred"})
	concept(second, true, [3]string{"en", "apple", "preferred"}, [3]string{"de-DE", "Apfel", "preferred"})
	concept(archived, true, [3]string{"en", "ghost", "preferred"}, [3]string{"de-DE", "Geist", "preferred"})

	query := ProjectGlossaryQuery{OrganizationID: orgID, ProjectID: "promptctx-project", SourceLocale: "en", TargetLocales: []string{"de-DE"}}
	all, err := ListGlossaryTermsForProject(ctx, tx, query)
	require.NoError(t, err)
	type pairSummary struct {
		source, target string
		forbidden      bool
		accepted       []string
	}
	var got []pairSummary
	for _, pair := range all {
		got = append(got, pairSummary{pair.SourceTerm, pair.TargetTerm, pair.Forbidden, pair.AcceptedTargetTerms})
	}
	require.Equal(t, []pairSummary{
		{"cart", "Warenkorb", false, []string{"Korb"}},
		{"cart", "Einkaufswagen", true, nil},
		{"Hyperlocalise", "Hyperlocalise", false, nil},
		{"refund", "Erstattung", false, nil},
		{"apple", "Apfel", false, nil},
	}, got)

	for _, limit := range []int{1, 2, 3, 5, 500} {
		query.MaxPairs = limit
		capped, err := ListGlossaryTermsForProject(ctx, tx, query)
		require.NoError(t, err)
		require.Equal(t, all[:min(limit, len(all))], capped, "limit %d", limit)
	}

	terms := FileJobGlossaryTerms(all, "Your cart has an Apple")
	require.Len(t, terms, 3)
	require.Equal(t, "Warenkorb", terms[0].TargetTerm)
	require.True(t, *terms[1].Forbidden)
	require.Equal(t, "Apfel", terms[2].TargetTerm)

	query.ProjectID = "missing"
	none, err := ListGlossaryTermsForProject(ctx, tx, query)
	require.NoError(t, err)
	require.Empty(t, none)
}
