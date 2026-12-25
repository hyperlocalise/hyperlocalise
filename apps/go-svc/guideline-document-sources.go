package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/notion"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/hyperlocalise/hyperlocalise/internal/textextract"
	"github.com/jackc/pgx/v5"
	"golang.org/x/sync/errgroup"
)

// A guideline can take its text from a document in another tool. The text is copied through the
// same path as an uploaded file, read again on a schedule, and saved as a new version only when it
// changed. When the document can't be read any more, the guideline keeps the text it has.

// Why a linked document can't be read. The first two need someone to act in the other tool, and all
// of them stay on the guideline until a check works again.
const (
	guidelineSourceNotFound     = "source_not_found"
	guidelineSourceTrashed      = "source_trashed"
	guidelineSourceDisconnected = "source_disconnected"
	guidelineSourceEmpty        = "no_text"
	guidelineSourceTooLarge     = "too_large"
)

const (
	// guidelineSourceCheckEvery is how old a check may get before the sweep, which runs every 15
	// minutes, does it again.
	guidelineSourceCheckEvery   = 50 * time.Minute
	guidelineSourceSweepLimit   = 200
	guidelineSourceSweepTimeout = 50 * time.Second
	guidelineSourceReadTimeout  = 20 * time.Second
	guidelineSourceConcurrency  = 4
	guidelineSourceContentType  = "text/markdown"
)

type guidelineDocumentSource struct {
	Provider  string  `json:"provider"`
	URL       string  `json:"url"`
	Title     string  `json:"title"`
	CheckedAt string  `json:"checkedAt"`
	ErrorCode *string `json:"errorCode"`
	// Incomplete is true when a part of the document could not be read.
	Incomplete bool `json:"incomplete"`
}

// guidelineDocumentSourceColumn reads the source of guideline d as JSON, null for an ordinary one.
const guidelineDocumentSourceColumn = `(select jsonb_build_object(
		'provider', s.provider, 'url', s.url, 'title', s.title, 'errorCode', s.error_code, 'incomplete', s.incomplete,
		'checkedAt', to_char(s.checked_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
	) from guideline_document_sources s where s.document_id = d.id)`

// guidelineSourceLink is what a check needs to know about a linked guideline.
type guidelineSourceLink struct {
	documentID, organizationID, provider, externalID string
	title, contentHash                               string
	errorCode                                        string
	account                                          pipesAccountRef
	// accountActive is false once the person who linked the document has left the workspace.
	accountActive bool
}

// guidelineSourceText is a document as it was just read. problem is set instead of the text when
// the document can't be used, and says why.
type guidelineSourceText struct {
	problem    string
	externalID string
	title, url string
	text       string
	truncated  bool
	incomplete bool
	subpages   []notion.Subpage
}

func (t guidelineSourceText) hash() string {
	sum := sha256.Sum256([]byte(t.text))
	return hex.EncodeToString(sum[:])
}

func (t guidelineSourceText) upload() guidelineDocumentUpload {
	name := []rune(strings.ReplaceAll(t.title, "/", "-"))
	if len(name) > guidelineDocumentMaxTitle {
		name = name[:guidelineDocumentMaxTitle]
	}
	return guidelineDocumentUpload{
		data: []byte(t.text), filename: sanitizeGuidelineFilename(string(name) + ".md"), contentType: guidelineSourceContentType,
	}
}

func (api *guidelineDocumentAPI) registerSources(mux *http.ServeMux, verifier SessionVerifier) {
	base := orgRoutePrefix + "/guidelines/documents"
	registerAuthenticated(mux, verifier, "POST "+base+"/links", api.knowledge.handleWith(true, knowledgeMemoryBodyLimit, guidelineDocumentTimeout, api.linkSource))
	registerAuthenticated(mux, verifier, "POST "+base+"/{documentId}/source/check", api.knowledge.handleWith(true, knowledgeMemoryBodyLimit, guidelineDocumentTimeout, api.checkSource))
	registerAuthenticated(mux, verifier, "DELETE "+base+"/{documentId}/source", api.knowledge.handle(true, api.unlinkSource))
}

func (api *guidelineDocumentAPI) requireSourceWriter(actor workspaceActor) error {
	if err := api.requireWriter(actor); err != nil {
		return err
	}
	if api.objects == nil {
		return knowledgeMemoryFailure(503, "object_storage_unavailable", "Guideline document storage is unavailable")
	}
	if api.pipes == nil {
		return knowledgeMemoryFailure(503, "pipes_unavailable", pipesUnavailableMessage)
	}
	return nil
}

func (actor workspaceActor) pipesAccount() pipesAccountRef {
	return pipesAccountRef{workosOrganizationID: actor.workosOrganizationID, workosUserID: actor.workosUserID}
}

// linkSource makes a guideline from a document in another tool.
func (api *guidelineDocumentAPI) linkSource(_ http.ResponseWriter, r *http.Request, actor workspaceActor) (int, any, error) {
	if err := api.requireSourceWriter(actor); err != nil {
		return 0, nil, err
	}
	var body struct {
		Provider   string   `json:"provider"`
		ExternalID string   `json:"externalId"`
		Locales    []string `json:"locales"`
		IsGlobal   bool     `json:"isGlobal"`
		Mandatory  bool     `json:"mandatory"`
	}
	if err := decodeSingleJSON(r.Body, &body); err != nil {
		return 0, nil, invalidGuidelineDocument("body")
	}
	if body.Provider != notionPipesSlug {
		return 0, nil, invalidGuidelineDocument("provider")
	}
	externalID := notion.NormalizeID(body.ExternalID)
	if externalID == "" {
		return 0, nil, invalidGuidelineDocument("externalId")
	}
	locales, err := parseGuidelineLocalesField(strings.Join(body.Locales, ","))
	if err != nil {
		return 0, nil, err
	}
	pool := api.knowledge.workspace.pool
	if err := guidelineSourceTaken(r.Context(), pool, actor.organizationID, body.Provider, externalID); err != nil {
		return 0, nil, err
	}
	source, err := api.readSource(r.Context(), actor.pipesAccount(), externalID)
	if err != nil {
		return 0, nil, err
	}
	if source.problem != "" {
		return 0, nil, guidelineSourceProblem(source.problem)
	}

	scope := guidelineDocumentScope{organizationID: actor.organizationID}
	insert := guidelineDocumentInsert{
		id: uuid.NewString(), revisionID: uuid.NewString(), title: defaultGuidelineTitle(source.title), userID: actor.userID,
		locales: locales, isGlobal: body.IsGlobal, mandatory: body.Mandatory,
	}
	if len(locales) == 1 {
		insert.locale = &locales[0]
	}
	record, err := api.insertLinkedGuideline(r.Context(), scope, insert, actor.workosUserID, source)
	if isUniqueViolation(err) {
		// Someone else linked the same document while this request read it.
		if taken := guidelineSourceTaken(r.Context(), pool, actor.organizationID, body.Provider, externalID); taken != nil {
			return 0, nil, taken
		}
	}
	if err != nil {
		return 0, nil, err
	}
	record = api.publishExtract(r.Context(), record)
	api.publishDocumentActivity(r.Context(), actor, "guideline_document_linked", record)
	subpages := source.subpages
	if subpages == nil {
		subpages = []notion.Subpage{}
	}
	return http.StatusCreated, map[string]any{"guidelineDocument": record, "subpages": subpages}, nil
}

func (api *guidelineDocumentAPI) insertLinkedGuideline(ctx context.Context, scope guidelineDocumentScope, insert guidelineDocumentInsert, workosUserID string, source guidelineSourceText) (record guidelineDocumentRecord, err error) {
	upload := source.upload()
	ref, err := api.storeFile(ctx, scope, insert.id, insert.revisionID, upload)
	if err != nil {
		return record, err
	}
	defer func() {
		if err != nil {
			api.deleteObject(ctx, ref.LocationID, ref.Key)
		}
	}()
	insert.filename, insert.contentType, insert.byteSize = upload.filename, upload.contentType, int64(len(upload.data))
	insert.storageLocationID, insert.storageKey = ref.LocationID, ref.Key
	tx, err := api.knowledge.workspace.pool.Begin(ctx)
	if err != nil {
		return record, fmt.Errorf("begin guideline link: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := insertGuidelineDocument(ctx, tx, scope, insert); err != nil {
		return record, fmt.Errorf("insert linked guideline: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		insert into guideline_document_sources (document_id, organization_id, provider, external_id, url, title, connected_by_workos_user_id, content_hash, incomplete)
		values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		insert.id, scope.organizationID, notionPipesSlug, source.externalID, source.url, source.title, workosUserID, source.hash(), source.incomplete); err != nil {
		return record, fmt.Errorf("insert guideline source: %w", err)
	}
	// The text is already plain, so checks can use it without waiting for the ingest worker, which
	// still builds the search index.
	record, err = scanGuidelineDocument(tx.QueryRow(ctx, `update guideline_documents d set content = $2, truncated = $3, status = 'ready'
		where d.id = $1 returning `+guidelineDocumentColumns, insert.id, source.text, source.truncated), false)
	if err != nil {
		return record, fmt.Errorf("save linked guideline text: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return record, fmt.Errorf("commit guideline link: %w", err)
	}
	return record, nil
}

// guidelineSourceTaken refuses a document that already is a guideline, and names that guideline.
func guidelineSourceTaken(ctx context.Context, db dictionaryDB, organizationID, provider, externalID string) error {
	var id, title string
	err := db.QueryRow(ctx, `select d.id::text, d.title from guideline_document_sources s join guideline_documents d on d.id = s.document_id
		where s.organization_id = $1 and s.provider = $2 and s.external_id = $3`, organizationID, provider, externalID).Scan(&id, &title)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("find linked guideline: %w", err)
	}
	return knowledgeMemoryFailureDetails(409, "guideline_source_already_linked", "This document is already a guideline",
		map[string]any{"documentId": id, "title": title})
}

func guidelineSourceProblem(problem string) error {
	switch problem {
	case guidelineSourceDisconnected:
		return knowledgeMemoryFailure(409, guidelineSourceDisconnected, "Connect Notion in Integrations, then try again")
	case guidelineSourceTrashed:
		return knowledgeMemoryFailure(422, guidelineSourceTrashed, "This page is in the trash in Notion")
	case guidelineSourceEmpty:
		return knowledgeMemoryFailure(422, guidelineSourceEmpty, "This page has no text")
	case guidelineSourceTooLarge:
		return knowledgeMemoryFailure(413, guidelineSourceTooLarge, "Guideline documents must be 25 MB or smaller")
	default:
		return knowledgeMemoryFailure(404, guidelineSourceNotFound, "This page was not found, or it is not shared with Hyperlocalise")
	}
}

func guidelineSourceUnavailable() error {
	return knowledgeMemoryFailure(503, "guideline_source_unavailable", "Notion can't be reached right now. Try again in a minute")
}

// readSource reads a Notion page. A problem that lasts until someone acts is part of the answer; an
// error is one that a later try may not meet.
func (api *guidelineDocumentAPI) readSource(ctx context.Context, account pipesAccountRef, externalID string) (guidelineSourceText, error) {
	ctx, cancel := context.WithTimeout(ctx, guidelineSourceReadTimeout)
	defer cancel()
	client, err := api.pipes.notionClient(ctx, account)
	if err != nil {
		return guidelineSourceReadProblem(ctx, err)
	}
	page, err := client.Page(ctx, externalID)
	if err != nil {
		return guidelineSourceReadProblem(ctx, err)
	}
	if page.Trashed {
		return guidelineSourceText{problem: guidelineSourceTrashed}, nil
	}
	markdown, complete, err := client.Markdown(ctx, externalID)
	if err != nil {
		return guidelineSourceReadProblem(ctx, err)
	}
	body, subpages := notion.PlainMarkdown(markdown)
	if body == "" {
		return guidelineSourceText{problem: guidelineSourceEmpty}, nil
	}
	title := page.Title
	if title == "" {
		title = "Untitled"
	}
	text := "# " + title + "\n\n" + body
	if len(text) > guidelineDocumentMaxBytes {
		return guidelineSourceText{problem: guidelineSourceTooLarge}, nil
	}
	source := guidelineSourceText{externalID: externalID, title: title, url: page.URL, incomplete: !complete, subpages: subpages}
	// The same cleaning and length limit as an uploaded file.
	result, err := api.extractor.Extract(ctx, textextract.Input{
		Filename: "page.md", ContentType: guidelineSourceContentType, Body: strings.NewReader(text), NoVision: true,
	})
	if errors.Is(err, textextract.ErrNoText) {
		return guidelineSourceText{problem: guidelineSourceEmpty}, nil
	}
	if err != nil {
		return guidelineSourceText{}, fmt.Errorf("read guideline source text: %w", err)
	}
	source.text, source.truncated = result.Text, result.Truncated
	return source, nil
}

func guidelineSourceReadProblem(ctx context.Context, err error) (guidelineSourceText, error) {
	var connection *pipesError
	switch {
	case errors.As(err, &connection) && (connection.code == "pipes_not_connected" || connection.code == "pipes_needs_reauthorization"),
		errors.Is(err, notion.ErrUnauthorized):
		return guidelineSourceText{problem: guidelineSourceDisconnected}, nil
	case errors.Is(err, notion.ErrNotFound), errors.Is(err, notion.ErrInvalid):
		return guidelineSourceText{problem: guidelineSourceNotFound}, nil
	case errors.Is(err, notion.ErrTooLarge):
		return guidelineSourceText{problem: guidelineSourceTooLarge}, nil
	}
	slog.WarnContext(ctx, "guideline_source_read_failed", "error", err)
	return guidelineSourceText{}, guidelineSourceUnavailable()
}

// guidelineSourceLinkQuery ends with a condition on s, the source.
const guidelineSourceLinkQuery = `select s.document_id::text, s.organization_id::text, s.provider, s.external_id, s.title, s.content_hash,
		coalesce(s.error_code, ''), s.connected_by_workos_user_id, o.workos_organization_id,
		exists (select 1 from organization_memberships m join users u on u.id = m.user_id
			where m.organization_id = s.organization_id and u.workos_user_id = s.connected_by_workos_user_id
				and m.role in ('admin', 'localization_manager') and ` + contenteditor.ActiveOrgMembershipSQL + `)
	from guideline_document_sources s join organizations o on o.id = s.organization_id where `

func scanGuidelineSourceLink(row pgx.CollectableRow) (guidelineSourceLink, error) {
	var link guidelineSourceLink
	err := row.Scan(&link.documentID, &link.organizationID, &link.provider, &link.externalID, &link.title, &link.contentHash,
		&link.errorCode, &link.account.workosUserID, &link.account.workosOrganizationID, &link.accountActive)
	return link, err
}

func (api *guidelineDocumentAPI) readLink(ctx context.Context, link guidelineSourceLink) (guidelineSourceText, error) {
	if !link.accountActive {
		return guidelineSourceText{problem: guidelineSourceDisconnected}, nil
	}
	return api.readSource(ctx, link.account, link.externalID)
}

// checkSource reads a linked document now. If the account that linked it can't read it any more but
// the person asking can, their account takes over.
func (api *guidelineDocumentAPI) checkSource(_ http.ResponseWriter, r *http.Request, actor workspaceActor) (int, any, error) {
	if err := api.requireSourceWriter(actor); err != nil {
		return 0, nil, err
	}
	id, err := parseGuidelineDocumentID(r.PathValue("documentId"))
	if err != nil {
		return 0, nil, err
	}
	ctx, pool := r.Context(), api.knowledge.workspace.pool
	rows, err := pool.Query(ctx, guidelineSourceLinkQuery+`s.organization_id = $1 and s.document_id = $2`, actor.organizationID, id)
	if err != nil {
		return 0, nil, fmt.Errorf("load guideline source: %w", err)
	}
	link, err := pgx.CollectExactlyOneRow(rows, scanGuidelineSourceLink)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, guidelineSourceNotLinked()
	}
	if err != nil {
		return 0, nil, fmt.Errorf("load guideline source: %w", err)
	}
	source, err := api.readLink(ctx, link)
	if (err != nil || source.problem != "") && link.account.workosUserID != actor.workosUserID {
		own, ownErr := api.readSource(ctx, actor.pipesAccount(), link.externalID)
		if ownErr == nil && own.problem == "" {
			source, err = own, nil
			link.account = actor.pipesAccount()
		}
	}
	if err != nil {
		return 0, nil, err
	}
	changed, err := api.saveSourceCheck(ctx, link, source, &actor)
	if err != nil {
		return 0, nil, err
	}
	record, found, err := loadGuidelineDocument(ctx, pool, guidelineDocumentScope{organizationID: actor.organizationID}, id, true)
	if err != nil {
		return 0, nil, err
	}
	if !found {
		return 0, nil, guidelineDocumentNotFound()
	}
	return http.StatusOK, map[string]any{"guidelineDocument": record, "changed": changed}, nil
}

func guidelineSourceNotLinked() error {
	return knowledgeMemoryFailure(404, "guideline_source_not_linked", "This guideline is not linked to a document")
}

func (api *guidelineDocumentAPI) unlinkSource(_ http.ResponseWriter, r *http.Request, actor workspaceActor) (int, any, error) {
	if err := api.requireKnowledgeMemoryAdmin(actor); err != nil {
		return 0, nil, err
	}
	id, err := parseGuidelineDocumentID(r.PathValue("documentId"))
	if err != nil {
		return 0, nil, err
	}
	pool := api.knowledge.workspace.pool
	tag, err := pool.Exec(r.Context(), `delete from guideline_document_sources where organization_id = $1 and document_id = $2`, actor.organizationID, id)
	if err != nil {
		return 0, nil, fmt.Errorf("unlink guideline source: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return 0, nil, guidelineSourceNotLinked()
	}
	record, found, err := loadGuidelineDocument(r.Context(), pool, guidelineDocumentScope{organizationID: actor.organizationID}, id, true)
	if err != nil {
		return 0, nil, err
	}
	if !found {
		return 0, nil, guidelineDocumentNotFound()
	}
	api.publishDocumentActivity(r.Context(), actor, "guideline_document_unlinked", record)
	return http.StatusOK, map[string]any{"guidelineDocument": record}, nil
}

// saveSourceCheck records what a check found. A nil actor is the schedule. It reports whether the
// guideline has new text.
func (api *guidelineDocumentAPI) saveSourceCheck(ctx context.Context, link guidelineSourceLink, source guidelineSourceText, actor *workspaceActor) (bool, error) {
	pool := api.knowledge.workspace.pool
	if source.problem != "" {
		return false, api.saveSourceProblem(ctx, link, source.problem, actor)
	}
	if source.hash() == link.contentHash {
		_, err := pool.Exec(ctx, `update guideline_document_sources set url = $2, title = $3, incomplete = $4, connected_by_workos_user_id = $5,
				checked_at = now(), attempted_at = now(), error_code = null
			where document_id = $1`, link.documentID, source.url, source.title, source.incomplete, link.account.workosUserID)
		if err != nil {
			return false, fmt.Errorf("save guideline source check: %w", err)
		}
		return false, nil
	}
	record, changed, err := api.replaceSourceText(ctx, link, source)
	if err != nil || !changed {
		return false, err
	}
	record = api.publishExtract(ctx, record)
	api.publishSourceActivity(ctx, "guideline_document_source_changed", record, actor)
	return true, nil
}

// replaceSourceText saves a new version of the guideline. changed is false when the guideline was
// deleted or unlinked, or another check saved this change, while the document was read.
func (api *guidelineDocumentAPI) replaceSourceText(ctx context.Context, link guidelineSourceLink, source guidelineSourceText) (record guidelineDocumentRecord, changed bool, err error) {
	scope := guidelineDocumentScope{organizationID: link.organizationID}
	revisionID, upload := uuid.NewString(), source.upload()
	ref, err := api.storeFile(ctx, scope, link.documentID, revisionID, upload)
	if err != nil {
		return record, false, err
	}
	defer func() {
		if !changed {
			api.deleteObject(ctx, ref.LocationID, ref.Key)
		}
	}()
	tx, err := api.knowledge.workspace.pool.Begin(ctx)
	if err != nil {
		return record, false, fmt.Errorf("begin guideline source update: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	previous, err := scanGuidelineDocument(tx.QueryRow(ctx, `select `+guidelineDocumentColumns+` from guideline_documents d
		where `+guidelineDocumentByIDFilter+` and d.id = $2 for update of d`, scope.organizationID, link.documentID), false)
	if errors.Is(err, pgx.ErrNoRows) {
		return record, false, nil
	}
	if err != nil {
		return record, false, fmt.Errorf("lock linked guideline: %w", err)
	}
	tag, err := tx.Exec(ctx, `update guideline_document_sources set content_hash = $3, url = $4, title = $5, incomplete = $6,
			connected_by_workos_user_id = $7, checked_at = now(), attempted_at = now(), error_code = null
		where document_id = $1 and content_hash = $2`,
		link.documentID, link.contentHash, source.hash(), source.url, source.title, source.incomplete, link.account.workosUserID)
	if err != nil {
		return record, false, fmt.Errorf("save guideline source: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return record, false, nil
	}
	title := previous.Title
	if title == defaultGuidelineTitle(link.title) {
		title = defaultGuidelineTitle(source.title)
	}
	// The guideline stays ready, so a translation that runs right now still follows it.
	record, err = scanGuidelineDocument(tx.QueryRow(ctx, `update guideline_documents d set
			title = $3, content = $4, truncated = $5, revision_id = $6, version = d.version + 1, filename = $7, content_type = $8, byte_size = $9,
			storage_location_id = $10, storage_key = $11, status = 'ready', error_code = null, enqueued_at = now(), sweep_attempts = 0, updated_at = now()
		where `+guidelineDocumentByIDFilter+` and d.id = $2 returning `+guidelineDocumentColumns,
		scope.organizationID, link.documentID, title, source.text, source.truncated, revisionID, upload.filename, upload.contentType, len(upload.data),
		ref.LocationID, ref.Key), false)
	if err != nil {
		return record, false, fmt.Errorf("save linked guideline text: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return record, false, fmt.Errorf("commit guideline source update: %w", err)
	}
	api.deleteObject(ctx, previous.storageLocationID, previous.storageKey)
	return record, true, nil
}

// saveSourceProblem keeps the guideline's text and shows the problem on it. The people who manage
// guidelines hear about it once, until a check works again.
func (api *guidelineDocumentAPI) saveSourceProblem(ctx context.Context, link guidelineSourceLink, problem string, actor *workspaceActor) error {
	pool := api.knowledge.workspace.pool
	var wasWorking bool
	err := pool.QueryRow(ctx, `
		with previous as (select document_id, error_code from guideline_document_sources where document_id = $1 for update)
		update guideline_document_sources s set error_code = $2, attempted_at = now()
		from previous where s.document_id = previous.document_id
		returning previous.error_code is null`, link.documentID, problem).Scan(&wasWorking)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("save guideline source problem: %w", err)
	}
	if !wasWorking {
		return nil
	}
	record, found, err := loadGuidelineDocument(ctx, pool, guidelineDocumentScope{organizationID: link.organizationID}, link.documentID, false)
	if err != nil || !found {
		return err
	}
	api.publishSourceActivity(ctx, "guideline_document_source_failed", record, actor)
	return api.notifySourceProblem(ctx, record, problem, actor)
}

func (api *guidelineDocumentAPI) notifySourceProblem(ctx context.Context, record guidelineDocumentRecord, problem string, actor *workspaceActor) error {
	pool, actorUserID := api.knowledge.workspace.pool, ""
	if actor != nil {
		actorUserID = actor.userID
	}
	rows, err := pool.Query(ctx, `select m.user_id::text from organization_memberships m
		where m.organization_id = $1 and m.role in ('admin', 'localization_manager') and m.user_id::text <> $2
			and `+contenteditor.ActiveOrgMembershipSQL+` and not `+publicauth.VendorTeamMemberSQLFor("m.user_id", "$1"),
		record.organizationID, actorUserID)
	if err != nil {
		return fmt.Errorf("list guideline managers: %w", err)
	}
	managers, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return fmt.Errorf("list guideline managers: %w", err)
	}
	notifications := make([]queries.Notification, 0, len(managers))
	for _, manager := range managers {
		notifications = append(notifications, queries.Notification{
			OrganizationID: record.organizationID, GuidelineDocumentID: record.ID, RecipientID: manager,
			Type: "guideline_source_failed", ActorUserID: actorUserID, DedupeKey: "guideline_source_failed:" + record.ID,
			Payload: map[string]any{"issueTitle": record.Title, "guidelineDocumentId": record.ID, "errorCode": problem},
		})
	}
	if err := queries.Send(ctx, pool, notifications); err != nil {
		return fmt.Errorf("notify guideline managers: %w", err)
	}
	return nil
}

func (api *guidelineDocumentAPI) publishSourceActivity(ctx context.Context, eventType string, record guidelineDocumentRecord, actor *workspaceActor) {
	if actor != nil {
		api.publishDocumentActivity(ctx, *actor, eventType, record)
		return
	}
	publishActivityEvent(ctx, api.knowledge.workspace.activityLog, "guideline", activityLogEventInput{
		ActorKind:      "system",
		EventType:      eventType,
		OrganizationID: record.organizationID,
		Payload:        map[string]any{"name": record.Title, "resourceId": record.ID},
		TargetID:       record.ID,
		TargetKind:     "guideline_document",
	})
}

// sweepSources reads every linked document whose last check is old. Rows are claimed first, so two
// runs never read the same document, and one that fails waits for its next turn.
func (api *guidelineDocumentAPI) sweepSources(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if api.publisher == nil || api.objects == nil || api.pipes == nil || api.knowledge == nil || api.knowledge.workspace == nil || api.knowledge.workspace.pool == nil {
		writeKnowledgeMemoryError(w, r, knowledgeMemoryFailure(503, "guideline_ingest_unavailable", "Guideline document processing is unavailable"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), guidelineSourceSweepTimeout)
	defer cancel()
	links, err := claimGuidelineSources(ctx, api.knowledge.workspace.pool)
	if err != nil {
		writeKnowledgeMemoryError(w, r, err)
		return
	}
	type outcome struct{ changed, problem, failed bool }
	outcomes := make([]outcome, len(links))
	var group errgroup.Group
	group.SetLimit(guidelineSourceConcurrency)
	for i, link := range links {
		group.Go(func() error {
			source, err := api.readLink(ctx, link)
			if err == nil {
				outcomes[i].problem = source.problem != ""
				outcomes[i].changed, err = api.saveSourceCheck(ctx, link, source, nil)
			}
			if err != nil {
				outcomes[i].failed = true
				slog.WarnContext(ctx, "guideline_source_check_failed", "organization_id", link.organizationID, "document_id", link.documentID, "error", err)
			}
			return nil
		})
	}
	_ = group.Wait()
	counts := map[string]int{"checked": len(links), "changed": 0, "unreadable": 0, "failed": 0}
	for _, outcome := range outcomes {
		if outcome.changed {
			counts["changed"]++
		}
		if outcome.problem {
			counts["unreadable"]++
		}
		if outcome.failed {
			counts["failed"]++
		}
	}
	writeKnowledgeMemoryJSON(w, http.StatusOK, counts)
}

func claimGuidelineSources(ctx context.Context, db dictionaryDB) ([]guidelineSourceLink, error) {
	rows, err := db.Query(ctx, `with due as (
			select document_id from guideline_document_sources where attempted_at < now() - make_interval(secs => $1)
			order by attempted_at limit $2 for update skip locked
		)
		update guideline_document_sources s set attempted_at = now() from due where s.document_id = due.document_id
		returning s.document_id::text`, guidelineSourceCheckEvery.Seconds(), guidelineSourceSweepLimit)
	if err != nil {
		return nil, fmt.Errorf("claim guideline sources: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("claim guideline sources: %w", err)
	}
	if len(ids) == 0 {
		return nil, nil
	}
	if rows, err = db.Query(ctx, guidelineSourceLinkQuery+`s.document_id = any($1::uuid[])`, ids); err != nil {
		return nil, fmt.Errorf("load guideline sources: %w", err)
	}
	links, err := pgx.CollectRows(rows, scanGuidelineSourceLink)
	if err != nil {
		return nil, fmt.Errorf("load guideline sources: %w", err)
	}
	return links, nil
}

func parseGuidelineDocumentSource(raw []byte) (*guidelineDocumentSource, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var source guidelineDocumentSource
	if err := json.Unmarshal(raw, &source); err != nil {
		return nil, fmt.Errorf("read guideline source: %w", err)
	}
	return &source, nil
}
