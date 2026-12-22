package main

import (
	"context"

	"github.com/jackc/pgx/v5"
)

// proposalSourceContributor marks a proposal by someone who may edit the glossary but not manage it.
const proposalSourceContributor = "contributor"

// termWrite is one term of the file, ready to store. The set flags say which values the file
// gave: an existing term keeps the rest.
type termWrite struct {
	glossaryID, conceptID string
	term                  interchangeTerm
	// termsOnly keeps everything about an existing term but its text and the fields that are set.
	termsOnly                                     bool
	partOfSpeechSet, statusSet, reviewStatusSet   bool
	caseSensitive, includeWordForms               bool
	proposalSource, createdByUserID, reviewStatus string
	status, provenance                            string
}

func newTermWrite(glossaryID, conceptID string, t interchangeTerm, termsOnly bool, options saveConceptOptions) termWrite {
	w := termWrite{
		glossaryID: glossaryID, conceptID: conceptID, term: t, termsOnly: termsOnly,
		partOfSpeechSet: !termsOnly || t.PartOfSpeech != "",
		statusSet:       !termsOnly || t.Status != "",
		reviewStatusSet: t.ReviewStatus != "",
		reviewStatus:    t.ReviewStatus, status: t.Status, provenance: t.Provenance,
		caseSensitive: t.CaseSensitive, includeWordForms: options.defaultIncludeWordForms,
	}
	if !t.CaseSensitiveSet {
		w.caseSensitive = options.defaultCaseSensitive
	}
	if options.contributor {
		// A file cannot approve terms for someone who cannot.
		w.reviewStatus, w.reviewStatusSet = "", false
		w.proposalSource, w.createdByUserID = proposalSourceContributor, options.createdByUserID
	}
	if w.reviewStatus == "" {
		// As for a term added by hand: a manager's is approved at once (HL-1779).
		w.reviewStatus = "approved"
		if options.contributor || t.Unreviewed {
			w.reviewStatus = "proposed"
		}
	}
	if w.status == "" {
		w.status = "draft"
	}
	if w.provenance == "" {
		w.provenance = "manual"
	}
	return w
}

// upsertTermSQL adds a term, or updates the one its concept has with the same locale and text.
// An archived term, such as a rejected proposal, still holds the unique key: it comes back as a
// new term would be. A live term keeps what the file does not say, and a row that says nothing
// new about it (wide layout) does not touch it.
const upsertTermSQL = `insert into glossary_terms as t (
		glossary_id, concept_id, locale, term, source_term, target_term, description, note, part_of_speech, gender,
		term_type, url, lemma, status, case_sensitive, forbidden, provenance, review_status, include_word_forms,
		proposal_source, created_by_user_id
	) values ($1,$2,$3,$4,$4,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,nullif($18,''),nullif($19,'')::uuid)
	` + upsertTermConflictSQL

// upsertTermConflictSQL is what upsertTermSQL and upsertTermsSQL do with a term the concept has.
const upsertTermConflictSQL = `on conflict (concept_id,locale,term) where concept_id is not null and locale is not null and term is not null do update set
		description = case when $20 and t.archived_at is null then t.description else excluded.description end,
		note = case when $20 and t.archived_at is null then t.note else excluded.note end,
		part_of_speech = case when not $21 and t.archived_at is null then t.part_of_speech else excluded.part_of_speech end,
		gender = case when $20 and t.archived_at is null then t.gender else excluded.gender end,
		term_type = case when $20 and t.archived_at is null then t.term_type else excluded.term_type end,
		url = case when $20 and t.archived_at is null then t.url else excluded.url end,
		lemma = case when $20 and t.archived_at is null then t.lemma else excluded.lemma end,
		status = case when not $22 and t.archived_at is null then t.status else excluded.status end,
		case_sensitive = case when not $23 and t.archived_at is null then t.case_sensitive else excluded.case_sensitive end,
		forbidden = case when $20 and t.archived_at is null then t.forbidden else excluded.forbidden end,
		provenance = case when $20 and t.archived_at is null then t.provenance else excluded.provenance end,
		review_status = case when not $24 and t.archived_at is null then t.review_status else excluded.review_status end,
		include_word_forms = case when t.archived_at is null then t.include_word_forms else excluded.include_word_forms end,
		proposal_source = case when t.archived_at is null then t.proposal_source else excluded.proposal_source end,
		proposal_reason = case when t.archived_at is null then t.proposal_reason end,
		created_by_user_id = case when t.archived_at is null then t.created_by_user_id else coalesce(excluded.created_by_user_id, t.created_by_user_id) end,
		reviewed_by_user_id = case when t.archived_at is null then t.reviewed_by_user_id end,
		reviewed_at = case when t.archived_at is null then t.reviewed_at end,
		review_reason = case when t.archived_at is null then t.review_reason end,
		archived_at = null,
		archived_by_user_id = null,
		updated_at = now()
	where not $20 or t.archived_at is not null
		or ($21 and t.part_of_speech is distinct from excluded.part_of_speech)
		or ($22 and t.status is distinct from excluded.status)`

func (w termWrite) upsert(ctx context.Context, tx pgx.Tx) error {
	t := w.term
	_, err := tx.Exec(ctx, upsertTermSQL, w.glossaryID, w.conceptID, t.Locale, t.Term, t.Description, t.Note, t.PartOfSpeech, t.Gender,
		t.TermType, t.URL, t.Lemma, w.status, w.caseSensitive, t.Forbidden, w.provenance, w.reviewStatus, w.includeWordForms,
		w.proposalSource, w.createdByUserID, w.termsOnly, w.partOfSpeechSet, w.statusSet, t.CaseSensitiveSet, w.reviewStatusSet)
	return err
}

// updateTermSQL overwrites a live term with the imported values, including its text.
const updateTermSQL = `update glossary_terms set locale=$2, term=$3, source_term=$3, target_term=$3,
		description = case when $14 then description else $4 end,
		note = case when $14 then note else $5 end,
		part_of_speech = case when $15 then $6 else part_of_speech end,
		gender = case when $14 then gender else $7 end,
		term_type = case when $14 then term_type else $8 end,
		url = case when $14 then url else $9 end,
		lemma = case when $14 then lemma else $10 end,
		status = case when $16 then $11 else status end,
		case_sensitive = case when $17 then $12 else case_sensitive end,
		forbidden = case when $14 then forbidden else $13 end,
		provenance = case when $14 then provenance else $19 end,
		review_status = case when $18 then $20 else review_status end,
		updated_at = now()
	where id=$1 and (not $14 or locale is distinct from $2 or term is distinct from $3
		or ($15 and part_of_speech is distinct from $6) or ($16 and status is distinct from $11))`

func (w termWrite) update(ctx context.Context, tx pgx.Tx, termID string) error {
	t := w.term
	// An archived term with the new text would hold the unique key. The live term replaces it.
	if _, err := tx.Exec(ctx, `delete from glossary_terms where concept_id=$1 and locale=$2 and term=$3 and id<>$4 and archived_at is not null`, w.conceptID, t.Locale, t.Term, termID); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, updateTermSQL, termID, t.Locale, t.Term, t.Description, t.Note, t.PartOfSpeech, t.Gender,
		t.TermType, t.URL, t.Lemma, w.status, t.CaseSensitive, t.Forbidden, w.termsOnly, w.partOfSpeechSet, w.statusSet,
		t.CaseSensitiveSet, w.reviewStatusSet, w.provenance, w.reviewStatus)
	return err
}
