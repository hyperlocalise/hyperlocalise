package main

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

// addQuery inserts a query in a project and returns its id.
func (f dbFixture) addQuery(t *testing.T, projectID, title string, number int, set string) string {
	t.Helper()
	var id string
	require.NoError(t, f.pool.QueryRow(t.Context(), `
		INSERT INTO issue_sheet_issues (organization_id, project_id, number, identifier, title, reporter_user_id, created_at, updated_at)
		SELECT $1, p.id, $3, p.identifier || '-' || $3::int, $4, $5, now() - make_interval(hours => $3), now() - make_interval(hours => $3)
		FROM projects p WHERE p.id = $2 RETURNING id`,
		f.actor.OrganizationID, projectID, number, title, f.actor.UserID).Scan(&id))
	if set != "" {
		f.exec(t, `UPDATE issue_sheet_issues SET `+set+` WHERE id = $1`, id)
	}
	return id
}

// setPriority gives a query a priority, which the sheet keeps in a column of its own.
func (f dbFixture) setPriority(t *testing.T, queryID, priority string) {
	t.Helper()
	encoded, err := json.Marshal(priority)
	require.NoError(t, err)
	f.exec(t, `INSERT INTO issue_sheet_columns (organization_id, project_id, key, label, type, sort_order)
		VALUES ($1, $2, 'priority', 'Priority', 'select', 1) ON CONFLICT DO NOTHING`, f.actor.OrganizationID, f.project)
	f.exec(t, `INSERT INTO issue_sheet_row_values (organization_id, project_id, issue_id, column_id, value)
		SELECT $1, $2, $3, id, $4::jsonb FROM issue_sheet_columns WHERE project_id = $2 AND key = 'priority'`,
		f.actor.OrganizationID, f.project, queryID, string(encoded))
}

func TestListQueriesFiltersAndOrder(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	colleague := f.member(t, "translator")
	second := "project_" + uuid.NewString()[:8]
	f.exec(t, `INSERT INTO projects (id, organization_id, name, identifier, source) VALUES ($1, $2, 'Website', $3, 'native')`,
		second, f.actor.OrganizationID, "W"+strings.ToUpper(uuid.NewString()[:8]))

	f.sourceFile(t, "locales/en.json")
	key := f.createString(t, "locales/en.json", "cart.title", "Your cart", nil)
	f.addQuery(t, f.project, "mine", 1, `assignee_user_id = reporter_user_id, translation_key_id = '`+key.ID+`', target_locale = 'fr', source_path = 'locales/en.json'`)
	urgent := f.addQuery(t, f.project, "urgent", 2, `status = 'in_progress', issue_type = 'source_mistake', assignee_user_id = '`+colleague.UserID+`'`)
	low := f.addQuery(t, f.project, "low", 3, `status = 'resolved', resolved_at = now(), translation_key_id = '`+key.ID+`'`)
	f.addQuery(t, f.project, "100% off", 4, `status = 'wont_fix', description = 'a_b'`)
	f.addQuery(t, second, "elsewhere", 5, ``)
	f.setPriority(t, urgent, "P0")
	f.setPriority(t, low, "P2")

	list := func(filters queryFilters) ([]string, int) {
		t.Helper()
		if filters.Limit == 0 {
			filters.Limit = 50
		}
		if filters.Sort == "" {
			filters.Sort, filters.SortDir = "created_at", "desc"
		}
		items, total, err := f.store.listQueries(ctx, f.actor, filters)
		require.NoError(t, err)
		titles := []string{}
		for _, item := range items {
			titles = append(titles, item.Title)
		}
		return titles, total
	}
	all := []string{"mine", "urgent", "low", "100% off", "elsewhere"}
	for name, tc := range map[string]struct {
		filters queryFilters
		want    []string
	}{
		"no filter":              {queryFilters{}, all},
		"all of a kind":          {queryFilters{Status: "all", IssueType: "all"}, all},
		"project":                {queryFilters{ProjectID: second}, []string{"elsewhere"}},
		"status":                 {queryFilters{Status: "resolved"}, []string{"low"}},
		"type":                   {queryFilters{IssueType: "source_mistake"}, []string{"urgent"}},
		"priority":               {queryFilters{Priority: "P2"}, []string{"low"}},
		"language":               {queryFilters{Locale: "fr"}, []string{"mine", "low"}}, // "low" is about its string in every language
		"another language":       {queryFilters{Locale: "de"}, []string{"low"}},
		"assigned to me":         {queryFilters{Assignee: "me"}, []string{"mine"}},
		"assigned to a person":   {queryFilters{Assignee: colleague.UserID}, []string{"urgent"}},
		"assigned to no one":     {queryFilters{Assignee: "unassigned"}, []string{"low", "100% off", "elsewhere"}},
		"search for a wildcard":  {queryFilters{Search: "100%"}, []string{"100% off"}},
		"search the description": {queryFilters{Search: "A_B"}, []string{"100% off"}},
		"search the file":        {queryFilters{Search: "locales/en"}, []string{"mine"}},
		"search the project":     {queryFilters{Search: "website"}, []string{"elsewhere"}},
		"two filters":            {queryFilters{Status: "open", Assignee: "unassigned"}, []string{"elsewhere"}},
		"oldest first":           {queryFilters{Sort: "created_at", SortDir: "asc"}, []string{"elsewhere", "100% off", "low", "urgent", "mine"}},
		"most urgent first":      {queryFilters{Sort: "priority", SortDir: "asc"}, []string{"urgent", "low", "mine", "100% off", "elsewhere"}},
		"open first":             {queryFilters{Sort: "status", SortDir: "asc"}, []string{"mine", "elsewhere", "urgent", "low", "100% off"}},
	} {
		got, total := list(tc.filters)
		require.Equal(t, tc.want, got, name)
		require.Equal(t, len(tc.want), total, name)
	}

	page, total := list(queryFilters{Limit: 2, Offset: 1})
	require.Equal(t, []string{"urgent", "low"}, page)
	require.Equal(t, len(all), total, "the total counts every page")
	page, total = list(queryFilters{Offset: 50})
	require.Empty(t, page)
	require.Equal(t, len(all), total)
}

func TestGetQuery(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()
	f.sourceFile(t, "locales/en.json")
	key := f.createString(t, "locales/en.json", "cart.title", "Your cart", nil)
	id := f.addQuery(t, f.project, "Which cart?", 1, `translation_key_id = '`+key.ID+`'`)
	f.setPriority(t, id, "P1")

	item, err := f.store.getQuery(ctx, f.actor, id)
	require.NoError(t, err)
	require.Equal(t, "Which cart?", item.Title)
	require.Equal(t, "Project", item.ProjectName)
	require.Equal(t, "cart.title", *item.Key)
	require.Equal(t, "Your cart", *item.SourceText)
	require.Equal(t, "P1", *item.Priority)
	byIdentifier, err := f.store.getQuery(ctx, f.actor, item.Identifier)
	require.NoError(t, err)
	require.Equal(t, item, byIdentifier)
	_, err = f.store.getQuery(ctx, f.actor, uuid.NewString())
	require.ErrorIs(t, err, errResourceNotFound)

	// Someone outside the project's team, and another workspace, see none of it.
	outsider := f.member(t, "translator")
	other := newDBFixture(t)
	for _, actor := range []principal{outsider, other.actor} {
		_, err = f.store.getQuery(ctx, actor, id)
		require.ErrorIs(t, err, errResourceNotFound)
		items, total, err := f.store.listQueries(ctx, actor, queryFilters{Limit: 50})
		require.NoError(t, err)
		require.Empty(t, items)
		require.Zero(t, total)
	}
	f.joinDefaultTeam(t, outsider.UserID)
	_, total, err := f.store.listQueries(ctx, outsider, queryFilters{Limit: 50})
	require.NoError(t, err)
	require.Equal(t, 1, total)
}
