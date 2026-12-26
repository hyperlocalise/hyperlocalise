package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/jackc/pgx/v5"
)

// A proposal is a glossary term with review_status 'proposed'. Members who cannot edit a glossary
// propose terms, and a manager approves or rejects them. A rejected term stays as an archived row
// so its reason can be read back.

const (
	glossaryMaxProposalReason  = 1000
	glossaryMaxReviewBatch     = 200
	glossaryProposalPreferred  = "preferred"
	glossaryProposalSourceUser = "contributor"
)

// glossaryNotRejectedTermSQL leaves out the archived rows of rejected proposals.
const glossaryNotRejectedTermSQL = `(archived_at is null or review_status <> 'rejected')`

// glossaryUsableTermSQL matches the terms (aliased alias) that may be used outside the review
// queue: every term except a proposal nobody has approved yet.
func glossaryUsableTermSQL(alias string) string {
	return `(` + alias + `.proposal_source is null or ` + alias + `.review_status='approved')`
}

var (
	glossaryProposalSources = []string{glossaryProposalSourceUser, "content_editor", "qa_check"}
	// glossaryRejectReasons are the reasons a manager can pick, with the text kept on the term.
	glossaryRejectReasons = map[string]string{
		"already_in_glossary":  "Already in glossary",
		"wrong_meaning":        "Wrong meaning",
		"style_guide_conflict": "Style guide conflict",
	}
)

func glossaryReviewStatusFor(proposal *glossaryProposalOrigin) string {
	if proposal != nil {
		return "proposed"
	}
	return "approved"
}

// contributorProposal is how terms the actor adds are stored: nil when the actor manages
// glossaries, so they are approved at once, and a proposal for everyone else.
func contributorProposal(actor glossaryActor, g glossaryRecord) (*glossaryProposalOrigin, error) {
	if actor.canManageGlossaries() {
		return nil, nil
	}
	if !g.AllowProposals {
		return nil, glossaryProposalsDisabled()
	}
	return &glossaryProposalOrigin{source: glossaryProposalSourceUser}, nil
}

func glossaryProposalsDisabled() error {
	return glossaryFailure(403, "glossary_proposals_disabled", "This glossary does not accept proposals")
}

type glossaryProposalPayload struct {
	SourceTerm  string  `json:"sourceTerm"`
	Locale      string  `json:"locale"`
	Translation string  `json:"translation"`
	Status      *string `json:"status"`
	Reason      string  `json:"reason"`
	Source      string  `json:"source"`
	ConceptID   string  `json:"conceptId"`
}

func (p *glossaryProposalPayload) validate(g glossaryRecord) error {
	p.SourceTerm = trimGlossaryInput(p.SourceTerm)
	p.Translation = trimGlossaryInput(p.Translation)
	p.Locale = strings.ReplaceAll(trimGlossaryInput(p.Locale), "_", "-")
	p.Reason = trimGlossaryInput(p.Reason)
	if p.Source == "" {
		p.Source = glossaryProposalSourceUser
	}
	if p.Status == nil {
		status := glossaryProposalPreferred
		p.Status = &status
	}
	switch {
	case p.SourceTerm == "" && p.ConceptID == "",
		p.Translation == "", p.Locale == "", p.Locale == g.SourceLocale,
		utf16Length(p.SourceTerm) > 1000, utf16Length(p.Translation) > 1000, utf16Length(p.Locale) > 50,
		utf16Length(p.Reason) > glossaryMaxProposalReason,
		!slices.Contains(glossaryProposalSources, p.Source),
		!slices.Contains(glossaryConceptLinguisticStatuses, *p.Status),
		p.ConceptID != "" && !validGlossaryID(p.ConceptID):
		return invalidGlossary()
	}
	return nil
}

func (api *glossaryAPI) createGlossaryProposal(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if err := requireNativeGlossary(g); err != nil {
		return nil, 0, err
	}
	if !g.AllowProposals && !actor.canManageGlossaries() {
		return nil, 0, glossaryProposalsDisabled()
	}
	var payload glossaryProposalPayload
	if err := readGlossaryBody(r, []string{"sourceTerm", "locale", "translation", "status", "reason", "source", "conceptId"}, &payload); err != nil {
		return nil, 0, err
	}
	if err := payload.validate(g); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Serialize duplicate checks with other writers of this glossary.
	if err := lockGlossary(ctx, tx, actor, g.ID); err != nil {
		return nil, 0, err
	}

	conceptID, conceptPrimary, err := findProposalConcept(ctx, tx, g, payload)
	if err != nil {
		return nil, 0, err
	}
	var duplicate bool
	if err := tx.QueryRow(ctx, `select exists(select 1 from glossary_terms where glossary_id=$1 and locale=$2 and lower(term)=lower($3) and ($4='' or concept_id::text=$4) and `+glossaryNotRejectedTermSQL+`)`, g.ID, payload.Locale, payload.Translation, conceptID).Scan(&duplicate); err != nil {
		return nil, 0, err
	}
	if duplicate {
		return nil, 0, glossaryFailure(409, "duplicate_glossary_concept_term", "A term with the same locale and text already exists in this glossary")
	}

	origin := &glossaryProposalOrigin{source: payload.Source, reason: payload.Reason}
	if conceptID == "" {
		concept, conceptErr := scanGlossaryConcept(tx.QueryRow(ctx, `insert into glossary_concepts as c (glossary_id, primary_term, created_by_user_id, modified_by_user_id, review_status) values ($1,$2,$3,$3,'proposed') returning `+glossaryConceptColumns, g.ID, payload.SourceTerm, actor.userID))
		if conceptErr != nil {
			return nil, 0, conceptErr
		}
		conceptID, conceptPrimary = concept.ID, concept.PrimaryTerm
		if err := appendGlossaryHistory(ctx, tx, glossaryHistoryInput{
			organizationID: actor.organizationID, glossaryID: g.ID, conceptID: conceptID, resourceKind: "concept",
			eventType: "created", actorUserID: actor.userID, version: concept.version, cascade: true,
			changes: diffGlossaryHistoryFields(nil, glossaryConceptHistorySnapshot(concept), glossaryConceptHistoryFields),
		}); err != nil {
			return nil, 0, err
		}
		preferred := glossaryProposalPreferred
		sourceTerm, sourceErr := insertGlossaryTerm(ctx, tx, g, conceptID, actor.userID, glossaryConceptTermInput{Locale: g.SourceLocale, Term: payload.SourceTerm, Status: &preferred, proposal: origin})
		if sourceErr != nil {
			return nil, 0, sourceErr
		}
		if err := appendGlossaryTermHistory(ctx, tx, actor, sourceTerm, "proposed", payload.Reason, true); err != nil {
			return nil, 0, err
		}
	}
	term, err := insertGlossaryTerm(ctx, tx, g, conceptID, actor.userID, glossaryConceptTermInput{Locale: payload.Locale, Term: payload.Translation, Status: payload.Status, proposal: origin})
	if err != nil {
		return nil, 0, err
	}
	if err := appendGlossaryTermHistory(ctx, tx, actor, term, "proposed", payload.Reason, false); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.bumpGlossaryCache(ctx, actor, g.ID)
	return map[string]any{"proposal": map[string]any{
		"termId": term.ID, "conceptId": conceptID, "primaryTerm": conceptPrimary, "term": term.Term,
		"locale": term.Locale, "status": term.Status, "createdAt": term.CreatedAt,
	}}, 201, nil
}

func lockGlossary(ctx context.Context, db dictionaryDB, actor glossaryActor, glossaryID string) error {
	var locked string
	err := db.QueryRow(ctx, `select id from glossaries where id=$1 and organization_id=$2 for update`, glossaryID, actor.organizationID).Scan(&locked)
	if errors.Is(err, pgx.ErrNoRows) {
		return missingGlossary()
	}
	return err
}

// findProposalConcept returns the concept a proposal adds to: the one it names, else the one
// that already has its source term. An empty id means the proposal is a new concept.
func findProposalConcept(ctx context.Context, db dictionaryDB, g glossaryRecord, payload glossaryProposalPayload) (id, primary string, err error) {
	if payload.ConceptID != "" {
		err = db.QueryRow(ctx, `select id, primary_term from glossary_concepts where id=$1 and glossary_id=$2 and archived_at is null`, payload.ConceptID, g.ID).Scan(&id, &primary)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", "", glossaryFailure(404, "glossary_concept_not_found", "Concept not found")
		}
		return id, primary, err
	}
	err = db.QueryRow(ctx, `select c.id, c.primary_term from glossary_terms t join glossary_concepts c on c.id=t.concept_id
where t.glossary_id=$1 and t.locale=$2 and lower(t.term)=lower($3) and t.archived_at is null and c.archived_at is null
order by (t.review_status='approved') desc, (t.term=$3) desc, t.created_at, t.id limit 1`, g.ID, g.SourceLocale, payload.SourceTerm).Scan(&id, &primary)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", nil
	}
	return id, primary, err
}

// glossaryOpenProposalSQL matches the queue's rows, with t, c and g joined. A new concept is one
// row for its translation, so its proposed source term is left out while a translation waits.
const glossaryOpenProposalSQL = `t.archived_at is null and c.archived_at is null and t.review_status='proposed'
and not (t.locale=g.source_locale and c.review_status='proposed' and exists(
    select 1 from glossary_terms o where o.concept_id=t.concept_id and o.archived_at is null and o.review_status='proposed' and o.locale<>g.source_locale))`

func (api *glossaryAPI) countGlossaryProposals(ctx context.Context, g glossaryRecord) (int, error) {
	var count int
	err := api.pool.QueryRow(ctx, `select count(*) from glossary_terms t join glossary_concepts c on c.id=t.concept_id join glossaries g on g.id=t.glossary_id where t.glossary_id=$1 and ($2::text[] is null or t.locale=any($2)) and `+glossaryOpenProposalSQL, g.ID, g.readLocales).Scan(&count)
	return count, err
}

func (api *glossaryAPI) listGlossaryProposals(r *http.Request, _ glossaryActor, g glossaryRecord) (any, int, error) {
	if err := requireNativeGlossary(g); err != nil {
		return nil, 0, err
	}
	limit, offset, err := glossaryPage(r, 50, 100)
	if err != nil {
		return nil, 0, err
	}
	where, args := `t.glossary_id=$1 and `+glossaryOpenProposalSQL, []any{g.ID}
	add := func(clause string, value any) {
		args = append(args, value)
		where += ` and ` + strings.ReplaceAll(clause, "?", "$"+strconv.Itoa(len(args)))
	}
	if g.readLocales != nil {
		add(`t.locale=any(?::text[])`, g.readLocales)
	}
	query := r.URL.Query()
	if locale := strings.ReplaceAll(trimGlossaryInput(query.Get("locale")), "_", "-"); locale != "" {
		add(`t.locale=?`, locale)
	}
	switch source := trimGlossaryInput(query.Get("source")); {
	case source == "":
	case source == "import":
		where += ` and t.proposal_source is null`
	case slices.Contains(glossaryProposalSources, source):
		add(`t.proposal_source=?`, source)
	default:
		return nil, 0, invalidGlossary()
	}
	if search := trimGlossaryInput(query.Get("search")); search != "" {
		add(`(t.term ilike ? or c.primary_term ilike ?)`, containsPattern(search))
	}
	from := ` from glossary_terms t join glossary_concepts c on c.id=t.concept_id join glossaries g on g.id=t.glossary_id left join users u on u.id=t.created_by_user_id where ` + where
	var total int
	if err := api.pool.QueryRow(r.Context(), `select count(*)`+from, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, limit, offset)
	rows, err := api.pool.Query(r.Context(), `select t.id, c.id, c.primary_term, c.review_status, t.term, t.locale, t.status, t.forbidden, coalesce(t.proposal_source,'import'), t.proposal_reason, t.created_by_user_id, case when u.id is null then null else `+glossaryUserNameSQL+` end, u.avatar_url, t.created_at`+from+` order by t.created_at desc, t.id desc limit $`+strconv.Itoa(len(args)-1)+` offset $`+strconv.Itoa(len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	proposals := []map[string]any{}
	for rows.Next() {
		var termID, conceptID, primary, conceptStatus, term, locale, status, source string
		var reason, userID, userName, avatar *string
		var forbidden bool
		var created time.Time
		if err := rows.Scan(&termID, &conceptID, &primary, &conceptStatus, &term, &locale, &status, &forbidden, &source, &reason, &userID, &userName, &avatar, &created); err != nil {
			return nil, 0, err
		}
		kind := "add_term"
		if conceptStatus == "proposed" {
			kind = "new_concept"
		}
		var proposer any
		if userID != nil {
			proposer = map[string]any{"userId": *userID, "displayName": userName, "avatarUrl": avatar}
		}
		proposals = append(proposals, map[string]any{
			"termId": termID, "conceptId": conceptID, "primaryTerm": primary, "kind": kind,
			"term": term, "locale": locale, "status": status, "forbidden": forbidden,
			"source": source, "reason": reason, "proposedBy": proposer, "createdAt": formatGlossaryTime(created),
		})
	}
	return map[string]any{"proposals": proposals, "total": total}, 200, rows.Err()
}

type glossaryReviewPayload struct {
	TermIDs    []string `json:"termIds"`
	Decision   string   `json:"decision"`
	ReasonCode string   `json:"reasonCode"`
	Note       string   `json:"note"`
}

func (p *glossaryReviewPayload) validate() error {
	p.Note = trimGlossaryInput(p.Note)
	if len(p.TermIDs) == 0 || len(p.TermIDs) > glossaryMaxReviewBatch || utf16Length(p.Note) > glossaryMaxProposalReason {
		return invalidGlossary()
	}
	for _, id := range p.TermIDs {
		if !validGlossaryID(id) {
			return invalidGlossary()
		}
	}
	if p.Decision != "approve" && p.Decision != "reject" {
		return invalidGlossary()
	}
	if p.ReasonCode != "" && glossaryRejectReasons[p.ReasonCode] == "" {
		return invalidGlossary()
	}
	return nil
}

func (p *glossaryReviewPayload) reviewStatus() string {
	if p.Decision == "reject" {
		return "rejected"
	}
	return "approved"
}

// reasonText is the reason in words, for the term, its history and the proposer's inbox.
func (p *glossaryReviewPayload) reasonText() string {
	return strings.Join(slices.DeleteFunc([]string{glossaryRejectReasons[p.ReasonCode], p.Note}, func(s string) bool { return s == "" }), ": ")
}

type reviewedGlossaryTerm struct {
	term       glossaryConceptTermRecord
	proposerID *string
	proposed   bool // someone proposed it, so they hear about the decision
	implied    bool // the source term of a concept that was approved or rejected with it
}

// reviewGlossaryProposals approves or rejects one or more proposals. Proposals another manager
// has already reviewed are left as they are and returned in skippedTermIds.
func (api *glossaryAPI) reviewGlossaryProposals(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if !actor.canManageGlossaries() {
		return nil, 0, glossaryFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeGlossary(g); err != nil {
		return nil, 0, err
	}
	var payload glossaryReviewPayload
	if err := readGlossaryBody(r, []string{"termIds", "decision", "reasonCode", "note"}, &payload); err != nil {
		return nil, 0, err
	}
	if err := payload.validate(); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := lockGlossary(ctx, tx, actor, g.ID); err != nil {
		return nil, 0, err
	}

	reviewed, err := decideGlossaryTerms(ctx, tx, actor, g, payload)
	if err != nil {
		return nil, 0, err
	}
	if len(reviewed) == 0 {
		return nil, 0, glossaryFailure(409, "glossary_proposals_already_reviewed", "These proposals have already been reviewed")
	}
	conceptIDs := []string{}
	reviewedIDs := []string{}
	for _, item := range reviewed {
		reviewedIDs = append(reviewedIDs, item.term.ID)
		if !slices.Contains(conceptIDs, item.term.ConceptID) {
			conceptIDs = append(conceptIDs, item.term.ConceptID)
		}
	}
	implied, err := reviewProposedConcepts(ctx, tx, actor, g, payload, conceptIDs)
	if err != nil {
		return nil, 0, err
	}
	for _, item := range append(slices.Clone(reviewed), implied...) {
		if err := appendGlossaryHistory(ctx, tx, glossaryHistoryInput{
			organizationID: actor.organizationID, glossaryID: g.ID, conceptID: item.term.ConceptID, termID: item.term.ID,
			resourceKind: "term", eventType: "reviewed", actorUserID: actor.userID, version: item.term.version,
			reason: payload.reasonText(), cascade: item.implied,
			changes:    []glossaryHistoryChange{{Field: "reviewStatus", Before: "proposed", After: item.term.ReviewStatus}},
			attributes: map[string]any{"decision": payload.Decision, "reasonCode": payload.ReasonCode},
		}); err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.bumpGlossaryCache(ctx, actor, g.ID)
	if err := queries.Send(ctx, api.pool, glossaryReviewNotifications(actor, g, payload, reviewed)); err != nil {
		// The review is saved; a missing inbox notice must not make the client retry it.
		slog.WarnContext(ctx, "glossary_review_notification_failed", "organization_id", actor.organizationID, "glossary_id", g.ID, "error", err)
	}
	skipped := []string{}
	for _, id := range payload.TermIDs {
		if !slices.Contains(reviewedIDs, id) && !slices.Contains(skipped, id) {
			skipped = append(skipped, id)
		}
	}
	remaining, err := api.countGlossaryProposals(ctx, g)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"reviewedTermIds": reviewedIDs, "skippedTermIds": skipped, "proposalCount": remaining}, 200, nil
}

// decideGlossaryTerms writes the decision on the chosen terms that are still proposed.
func decideGlossaryTerms(ctx context.Context, db dictionaryDB, actor glossaryActor, g glossaryRecord, payload glossaryReviewPayload) ([]reviewedGlossaryTerm, error) {
	reason := payload.reasonText()
	rows, err := db.Query(ctx, `update glossary_terms as t set review_status=$2, reviewed_by_user_id=$3, reviewed_at=now(), review_reason=$4,
archived_at=case when $2='rejected' then now() end, archived_by_user_id=case when $2='rejected' then $3::uuid end, version=t.version+1, updated_at=now()
from glossary_concepts c
where c.id=t.concept_id and c.archived_at is null and t.glossary_id=$1 and c.glossary_id=$1 and t.archived_at is null and t.review_status='proposed' and t.id=any($5::uuid[])
returning `+glossaryTermColumns+`, t.created_by_user_id, t.proposal_source is not null`, g.ID, payload.reviewStatus(), actor.userID, emptyToNil(&reason), payload.TermIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []reviewedGlossaryTerm
	for rows.Next() {
		var item reviewedGlossaryTerm
		term, err := scanGlossaryTerm(trailingScanRow{Row: rows, trailing: []any{&item.proposerID, &item.proposed}}, g.SourceLocale)
		if err != nil {
			return nil, err
		}
		item.term = term
		out = append(out, item)
	}
	return out, rows.Err()
}

// trailingScanRow scans columns selected after the ones a shared scan function reads.
type trailingScanRow struct {
	pgx.Row
	trailing []any
}

func (r trailingScanRow) Scan(dest ...any) error {
	return r.Row.Scan(append(dest, r.trailing...)...)
}

// reviewProposedConcepts carries a decision to concepts that are proposals themselves: approving
// a term approves its concept and source term, and a concept left with nothing but its source
// term after a rejection is rejected too.
func reviewProposedConcepts(ctx context.Context, db dictionaryDB, actor glossaryActor, g glossaryRecord, payload glossaryReviewPayload, conceptIDs []string) ([]reviewedGlossaryTerm, error) {
	reason := payload.reasonText()
	set, condition := `review_status='approved'`, ` and $5::text<>''`
	if payload.Decision == "reject" {
		set = `review_status='rejected', archived_at=now(), archived_by_user_id=$3`
		condition = ` and not exists(select 1 from glossary_terms t where t.concept_id=c.id and t.archived_at is null and (t.locale<>$5 or t.review_status<>'proposed'))`
	}
	rows, err := db.Query(ctx, `update glossary_concepts as c set `+set+`, reviewed_by_user_id=$3, reviewed_at=now(), review_reason=$4, updated_at=now()
where c.glossary_id=$1 and c.id=any($2::uuid[]) and c.archived_at is null and c.review_status='proposed'`+condition+` returning c.id`,
		g.ID, conceptIDs, actor.userID, emptyToNil(&reason), g.SourceLocale)
	if err != nil {
		return nil, err
	}
	changed, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil || len(changed) == 0 {
		return nil, err
	}
	// The concept is archived by now when it was rejected, so match its terms directly.
	implied, err := decideSourceTerms(ctx, db, actor, g, payload, changed)
	for i := range implied {
		implied[i].implied = true
	}
	return implied, err
}

func decideSourceTerms(ctx context.Context, db dictionaryDB, actor glossaryActor, g glossaryRecord, payload glossaryReviewPayload, conceptIDs []string) ([]reviewedGlossaryTerm, error) {
	reason := payload.reasonText()
	rows, err := db.Query(ctx, `update glossary_terms as t set review_status=$4, reviewed_by_user_id=$5, reviewed_at=now(), review_reason=$6,
archived_at=case when $4='rejected' then now() end, archived_by_user_id=case when $4='rejected' then $5::uuid end, version=t.version+1, updated_at=now()
where t.glossary_id=$1 and t.concept_id=any($2::uuid[]) and t.locale=$3 and t.archived_at is null and t.review_status='proposed'
returning `+glossaryTermColumns, g.ID, conceptIDs, g.SourceLocale, payload.reviewStatus(), actor.userID, emptyToNil(&reason))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []reviewedGlossaryTerm
	for rows.Next() {
		term, err := scanGlossaryTerm(rows, g.SourceLocale)
		if err != nil {
			return nil, err
		}
		out = append(out, reviewedGlossaryTerm{term: term})
	}
	return out, rows.Err()
}

// glossaryReviewNotifications tells each proposer, once per review, what became of their
// proposals.
func glossaryReviewNotifications(actor glossaryActor, g glossaryRecord, payload glossaryReviewPayload, reviewed []reviewedGlossaryTerm) []queries.Notification {
	byProposer := map[string][]reviewedGlossaryTerm{}
	order := []string{}
	for _, item := range reviewed {
		if !item.proposed || item.proposerID == nil || *item.proposerID == actor.userID {
			continue
		}
		if len(byProposer[*item.proposerID]) == 0 {
			order = append(order, *item.proposerID)
		}
		byProposer[*item.proposerID] = append(byProposer[*item.proposerID], item)
	}
	batch := uuid.NewString()
	notifType, excerpt := "glossary_proposal_approved", "Your proposal was approved."
	if payload.Decision == "reject" {
		notifType, excerpt = "glossary_proposal_rejected", payload.reasonText()
		if excerpt == "" {
			excerpt = "Your proposal was rejected."
		}
	}
	rows := make([]queries.Notification, 0, len(order))
	for _, proposerID := range order {
		first := byProposer[proposerID][0].term
		rows = append(rows, queries.Notification{
			OrganizationID: actor.organizationID, GlossaryID: g.ID, RecipientID: proposerID, ActorUserID: actor.userID,
			Type: notifType, DedupeKey: notifType + ":" + batch,
			Payload: map[string]any{
				"issueTitle": first.Term, "glossaryId": g.ID, "glossaryName": g.Name, "conceptId": first.ConceptID,
				"targetLocale": first.Locale, "proposalCount": len(byProposer[proposerID]),
				"reasonCode": payload.ReasonCode, "reviewNote": payload.Note,
				// Older clients show the excerpt under a notification type they do not know.
				"commentExcerpt": excerpt,
			},
		})
	}
	return rows
}

// glossaryMissingRequiredLocaleCount counts the concepts without a usable preferred term in one
// of the glossary's required languages.
func (api *glossaryAPI) glossaryMissingRequiredLocaleCount(ctx context.Context, g glossaryRecord) (int, error) {
	if g.Source != "native" || len(g.RequiredLocales) == 0 {
		return 0, nil
	}
	required, err := json.Marshal(g.RequiredLocales)
	if err != nil {
		return 0, err
	}
	var count int
	err = api.pool.QueryRow(ctx, `select count(*) from glossary_concepts c where c.glossary_id=$1 and `+glossaryConceptIncompleteSQL("$2"), g.ID, string(required)).Scan(&count)
	return count, err
}

// glossaryConceptIncompleteSQL matches live concepts (aliased c) that lack a usable preferred
// term in one of the required languages, a JSON array at requiredArg. Proposed concepts wait in
// the queue and do not count.
func glossaryConceptIncompleteSQL(requiredArg string) string {
	return `c.archived_at is null and c.review_status<>'proposed' and exists(
    select 1 from jsonb_array_elements_text(` + requiredArg + `::jsonb) required(locale)
    where not exists(select 1 from glossary_terms t where t.concept_id=c.id and t.locale=required.locale and t.archived_at is null
        and t.status='preferred' and not t.forbidden and ` + glossaryUsableTermSQL("t") + `))`
}
