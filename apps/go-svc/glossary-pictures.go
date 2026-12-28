package main

import (
	"context"
	"errors"
	"io"
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/glossarypicture"
)

// uploadGlossaryPicture stores a picture for a concept that is being written, with the picture in
// the form field file. The concept takes it when it is saved with the picture's id as its figure.
func (api *glossaryAPI) uploadGlossaryPicture(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireConceptWrite(ctx, actor, g); err != nil {
		return nil, 0, err
	}
	objects := api.objects.ObjectStorage()
	if objects == nil {
		return nil, 0, glossaryFailure(503, "glossary_unavailable", "Glossary service unavailable")
	}
	tooLarge := glossaryFailure(413, "file_upload_too_large", "File upload is too large")
	if err := r.ParseMultipartForm(glossaryBodyLimit); err != nil {
		var limit *http.MaxBytesError
		if errors.As(err, &limit) {
			return nil, 0, tooLarge
		}
		return nil, 0, glossaryFailure(400, "invalid_upload_payload", "Invalid upload payload")
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	headers := r.MultipartForm.File["file"]
	if len(headers) == 0 {
		return nil, 0, glossaryFailure(400, "file_required", "An image file is required.")
	}
	file, err := headers[0].Open()
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = file.Close() }()
	content, err := io.ReadAll(io.LimitReader(file, glossarypicture.MaxBytes+1))
	if err != nil {
		return nil, 0, err
	}
	picture, err := glossarypicture.New(headers[0].Filename, content)
	switch {
	case errors.Is(err, glossarypicture.ErrTooLarge):
		return nil, 0, tooLarge
	case errors.Is(err, glossarypicture.ErrUnsupported):
		return nil, 0, glossaryFailure(415, "unsupported_image_type", "Only PNG, JPEG, and WebP images are supported.")
	case err != nil:
		return nil, 0, err
	}
	id, err := glossarypicture.Store(ctx, api.pool, objects, glossarypicture.Owner{
		OrganizationID: actor.organizationID, GlossaryID: g.ID, UserID: actor.userID,
	}, picture)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"file": map[string]any{
		"id":          id,
		"url":         orgEditorFilePath(r.PathValue("organizationSlug"), id),
		"filename":    picture.Filename,
		"contentType": picture.ContentType,
		"byteSize":    len(picture.Content),
	}}, http.StatusCreated, nil
}

// checkGlossaryFigure refuses a stored picture that is not one of the glossary's. Anything else is
// a reference to something elsewhere and is kept as it is.
func checkGlossaryFigure(ctx context.Context, db dictionaryDB, g glossaryRecord, figure *string) error {
	if figure == nil || !glossarypicture.IsFileID(*figure) {
		return nil
	}
	known, err := glossarypicture.Exists(ctx, db, g.OrganizationID, g.ID, *figure)
	if err != nil {
		return err
	}
	if !known {
		return glossaryFailure(400, "glossary_picture_not_found", "The picture does not belong to this glossary")
	}
	return nil
}

// uploadedPictureID is the id of a concept's stored picture, or blank for a reference to something
// elsewhere, which an editor never opens on its own: it would tell another site who works on what.
func uploadedPictureID(figure string) string {
	if glossarypicture.IsFileID(figure) {
		return figure
	}
	return ""
}

// glossaryPictureSQL reads the glossary a stored file is a picture of, empty for any other file.
const glossaryPictureSQL = `
            case when metadata->>'uploadSurface' = '` + glossarypicture.Surface + `' then coalesce(metadata->>'glossaryId', '') else '' end`

// mayReadGlossaryPicture follows the glossary: whoever may open it, and the owner of an open task
// in a project that uses it, a vendor included, because the editor shows them its terms. The web
// app keeps the same rule in src/lib/glossary/glossary-picture-access.ts.
func (api *editorCatAPI) mayReadGlossaryPicture(ctx context.Context, actor editorCatActor, glossaryID string) (bool, error) {
	if !validGlossaryID(glossaryID) {
		return false, nil
	}
	var allowed bool
	err := api.Pool.QueryRow(ctx, `
        select exists (select 1 from glossaries g where g.id = $4 and ($5 and `+glossaryAccessPredicate("g", 1, 2, 3)+`))
            or exists (
                select 1 from project_glossaries pg
                join jobs j on j.project_id = pg.project_id
                where pg.glossary_id = $4 and pg.organization_id = $1 and `+contenteditor.OwnedFileTaskSQL(1, 2, false)+`)`,
		actor.OrganizationID, actor.UserID, actor.HasOrgWideProjectAccess(), glossaryID, !actor.IsVendor() && actor.CanRead()).Scan(&allowed)
	return allowed, err
}
