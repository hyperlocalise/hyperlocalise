package main

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/jackc/pgx/v5"
)

// The guidance a person reads while they translate: the project's style guide and the guideline
// documents in scope for it. The workspace guideline routes and the project's page are closed to
// someone here only through a task, so the editor reads both from here, limited to this project.

// guidelineDocumentInProjectSQL matches a guideline document (aliased d) that applies to the
// project: a global one, or one assigned to it. projectArg is the position of the project id.
func guidelineDocumentInProjectSQL(projectArg int) string {
	return fmt.Sprintf(`(d.project_id is null and (d.is_global or exists (
            select 1 from guideline_document_projects g
            where g.document_id = d.id and g.organization_id = d.organization_id and g.project_id = $%d)))`, projectArg)
}

func (api *editorCatAPI) guidelinesEnabled(r *http.Request, actor editorCatActor) bool {
	return api.autumn != nil && api.autumn.BooleanFeatureEnabled(r.Context(), actor.OrganizationID, autumn.Guidelines)
}

// getGuidance returns the style guide and, on a plan with guidelines, the project's guideline
// documents without their text.
func (api *editorCatAPI) getGuidance(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	var styleGuide string
	err := api.Pool.QueryRow(r.Context(), `select translation_context from projects where id = $1 and organization_id = $2`,
		project.ID, actor.OrganizationID).Scan(&styleGuide)
	if err != nil {
		return nil, 0, fmt.Errorf("load style guide: %w", err)
	}
	documents := []guidelineDocumentRecord{}
	if api.guidelinesEnabled(r, actor) {
		rows, err := api.Pool.Query(r.Context(), `select `+guidelineDocumentColumns+` from guideline_documents d
            where d.organization_id = $1 and `+guidelineDocumentInProjectSQL(2)+`
            order by d.created_at desc, d.id desc`, actor.OrganizationID, project.ID)
		if err != nil {
			return nil, 0, fmt.Errorf("list project guidelines: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			document, err := scanGuidelineDocument(rows, false)
			if err != nil {
				return nil, 0, fmt.Errorf("scan project guideline: %w", err)
			}
			documents = append(documents, document)
		}
		if err := rows.Err(); err != nil {
			return nil, 0, fmt.Errorf("iterate project guidelines: %w", err)
		}
	}
	return map[string]any{"guidance": map[string]any{
		"styleGuide":         styleGuide,
		"projectSource":      project.Source,
		"guidelineDocuments": documents,
		// The project's own pages are closed to someone here only through a task.
		"taskScoped": actor.TaskScope != nil,
	}}, http.StatusOK, nil
}

// getGuidanceDocument returns one guideline document with its text, if it applies to the project.
func (api *editorCatAPI) getGuidanceDocument(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	notFound := editorCatFailure(404, "guideline_document_not_found", "Guideline document not found")
	if !api.guidelinesEnabled(r, actor) {
		return nil, 0, editorCatFailure(403, "feature_unavailable", "Guidelines are not enabled for this organization")
	}
	id, err := parseGuidelineDocumentID(r.PathValue("documentId"))
	if err != nil {
		return nil, 0, notFound
	}
	document, err := scanGuidelineDocument(api.Pool.QueryRow(r.Context(), `select `+guidelineDocumentColumns+`, d.content
        from guideline_documents d
        where d.organization_id = $1 and d.id = $3 and `+guidelineDocumentInProjectSQL(2),
		actor.OrganizationID, project.ID, id), true)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, notFound
	}
	if err != nil {
		return nil, 0, fmt.Errorf("load project guideline: %w", err)
	}
	return map[string]any{"guidelineDocument": document}, http.StatusOK, nil
}
