package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines"
	"github.com/jackc/pgx/v5"
)

// AIPolicy tells whether AI is switched off for a scope, for guidelines.WithAIPolicy.
func AIPolicy(db aipolicy.DB) func(context.Context, guidelines.Scope) (bool, error) {
	return func(ctx context.Context, scope guidelines.Scope) (bool, error) {
		disabledBy, err := aipolicy.Read(ctx, db, scope.OrganizationID, scope.ProjectID)
		return disabledBy != aipolicy.On, err
	}
}

// AIOffSQL is SQL that is true for a guideline document no model may read: AI is off for its
// workspace, or for every project it applies to. A document for all projects, or for none yet,
// belongs to the workspace, and one that a project with AI on uses too is shared on purpose. The
// name is the query's alias of guideline_documents. The web app has the same rule in
// guidelineHiddenFromAiSql.
func AIOffSQL(document string) string {
	level := func(project string) string {
		return `(select ` + aipolicy.Level("ai_o", "ai_t", "ai_p") + `
			from projects ai_p
			join organizations ai_o on ai_o.id = ai_p.organization_id
			left join teams ai_t on ai_t.id = ai_p.team_id
			where ai_p.id = ` + project + `)`
	}
	return fmt.Sprintf(`(
		coalesce((select o.ai_disabled from organizations o where o.id = %[1]s.organization_id), false)
		or (%[1]s.project_id is not null and coalesce(%[2]s, '') <> '')
		or (%[1]s.project_id is null and not %[1]s.is_global
			and exists (select 1 from guideline_document_projects link where link.document_id = %[1]s.id)
			and not exists (select 1 from guideline_document_projects link
				where link.document_id = %[1]s.id and coalesce(%[3]s, '') = ''))
	)`, document, level(document+".project_id"), level("link.project_id"))
}

// DocumentAIOff tells whether a model must not read a guideline document. A caller that gets an
// error must not call a model.
func DocumentAIOff(ctx context.Context, db aipolicy.DB, organizationID, documentID string) (bool, error) {
	var off bool
	err := db.QueryRow(ctx, `select `+AIOffSQL("d")+` from guideline_documents d
		where d.id = $1 and d.organization_id = $2`, documentID, organizationID).Scan(&off)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return true, fmt.Errorf("read guideline AI policy: %w", err)
	}
	return off, nil
}
