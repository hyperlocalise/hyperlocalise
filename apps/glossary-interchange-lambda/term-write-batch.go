package main

import "context"

// termUpsertFlags are the flags of upsertTermSQL. ON CONFLICT cannot read them from a row, so
// terms with different flags go in different statements.
type termUpsertFlags struct {
	termsOnly, partOfSpeechSet, statusSet, caseSensitiveSet, reviewStatusSet bool
}

// termColumns holds the values of several terms, one slice per column.
type termColumns struct {
	ids, conceptIDs, locales, terms, descriptions, notes, partsOfSpeech, genders, termTypes, urls, lemmas []string
	statuses, provenances, reviewStatuses                                                                 []string
	// newCaseSensitive is what a new term gets: the glossary's default when the file does not say.
	newCaseSensitive, caseSensitive, forbidden                               []bool
	termsOnly, partOfSpeechSet, statusSet, caseSensitiveSet, reviewStatusSet []bool
}

// add appends a term. id is the stored term it updates, or blank to add one.
func (c *termColumns) add(id string, w termWrite) {
	t := w.term
	c.ids = append(c.ids, id)
	c.conceptIDs = append(c.conceptIDs, w.conceptID)
	c.locales = append(c.locales, t.Locale)
	c.terms = append(c.terms, t.Term)
	c.descriptions = append(c.descriptions, t.Description)
	c.notes = append(c.notes, t.Note)
	c.partsOfSpeech = append(c.partsOfSpeech, t.PartOfSpeech)
	c.genders = append(c.genders, t.Gender)
	c.termTypes = append(c.termTypes, t.TermType)
	c.urls = append(c.urls, t.URL)
	c.lemmas = append(c.lemmas, t.Lemma)
	c.statuses = append(c.statuses, w.status)
	c.provenances = append(c.provenances, w.provenance)
	c.reviewStatuses = append(c.reviewStatuses, w.reviewStatus)
	c.newCaseSensitive = append(c.newCaseSensitive, w.caseSensitive)
	c.caseSensitive = append(c.caseSensitive, t.CaseSensitive)
	c.forbidden = append(c.forbidden, t.Forbidden)
	c.termsOnly = append(c.termsOnly, w.termsOnly)
	c.partOfSpeechSet = append(c.partOfSpeechSet, w.partOfSpeechSet)
	c.statusSet = append(c.statusSet, w.statusSet)
	c.caseSensitiveSet = append(c.caseSensitiveSet, t.CaseSensitiveSet)
	c.reviewStatusSet = append(c.reviewStatusSet, w.reviewStatusSet)
}

// upsertTermsSQL is upsertTermSQL for many terms. The parameters have the same numbers.
const upsertTermsSQL = `insert into glossary_terms as t (
		glossary_id, concept_id, locale, term, source_term, target_term, description, note, part_of_speech, gender,
		term_type, url, lemma, status, case_sensitive, forbidden, provenance, review_status, include_word_forms,
		proposal_source, created_by_user_id
	)
	select $1::uuid, n.concept_id, n.locale, n.term, n.term, n.term, n.description, n.note, n.part_of_speech, n.gender,
		n.term_type, n.url, n.lemma, n.status, n.case_sensitive, n.forbidden, n.provenance::glossary_term_provenance, n.review_status, $17::bool,
		nullif($18::text,''), nullif($19::text,'')::uuid
	from unnest($2::uuid[],$3::text[],$4::text[],$5::text[],$6::text[],$7::text[],$8::text[],$9::text[],$10::text[],$11::text[],$12::text[],$13::bool[],$14::bool[],$15::text[],$16::text[])
	  as n(concept_id, locale, term, description, note, part_of_speech, gender, term_type, url, lemma, status, case_sensitive, forbidden, provenance, review_status)
	` + upsertTermConflictSQL

func (b conceptBatch) upsertTerms(ctx context.Context, flags termUpsertFlags, c termColumns) error {
	proposalSource, createdByUserID := "", ""
	if b.options.contributor {
		proposalSource, createdByUserID = proposalSourceContributor, b.options.createdByUserID
	}
	_, err := b.tx.Exec(ctx, upsertTermsSQL, b.glossaryID, c.conceptIDs, c.locales, c.terms, c.descriptions, c.notes, c.partsOfSpeech, c.genders,
		c.termTypes, c.urls, c.lemmas, c.statuses, c.newCaseSensitive, c.forbidden, c.provenances, c.reviewStatuses, b.options.defaultIncludeWordForms,
		proposalSource, createdByUserID, flags.termsOnly, flags.partOfSpeechSet, flags.statusSet, flags.caseSensitiveSet, flags.reviewStatusSet)
	return err
}

// updateTermsSQL is updateTermSQL for many terms.
const updateTermsSQL = `update glossary_terms t set locale=u.locale, term=u.term, source_term=u.term, target_term=u.term,
		description = case when u.terms_only then t.description else u.description end,
		note = case when u.terms_only then t.note else u.note end,
		part_of_speech = case when u.part_of_speech_set then u.part_of_speech else t.part_of_speech end,
		gender = case when u.terms_only then t.gender else u.gender end,
		term_type = case when u.terms_only then t.term_type else u.term_type end,
		url = case when u.terms_only then t.url else u.url end,
		lemma = case when u.terms_only then t.lemma else u.lemma end,
		status = case when u.status_set then u.status else t.status end,
		case_sensitive = case when u.case_sensitive_set then u.case_sensitive else t.case_sensitive end,
		forbidden = case when u.terms_only then t.forbidden else u.forbidden end,
		provenance = case when u.terms_only then t.provenance else u.provenance::glossary_term_provenance end,
		review_status = case when u.review_status_set then u.review_status else t.review_status end,
		updated_at = now()
	from unnest($1::uuid[],$2::text[],$3::text[],$4::text[],$5::text[],$6::text[],$7::text[],$8::text[],$9::text[],$10::text[],$11::text[],
		$12::bool[],$13::bool[],$14::text[],$15::text[],$16::bool[],$17::bool[],$18::bool[],$19::bool[],$20::bool[])
	  as u(id, locale, term, description, note, part_of_speech, gender, term_type, url, lemma, status,
		case_sensitive, forbidden, provenance, review_status, terms_only, part_of_speech_set, status_set, case_sensitive_set, review_status_set)
	where t.id=u.id and (not u.terms_only or t.locale is distinct from u.locale or t.term is distinct from u.term
		or (u.part_of_speech_set and t.part_of_speech is distinct from u.part_of_speech) or (u.status_set and t.status is distinct from u.status))`

func (b conceptBatch) updateTerms(ctx context.Context, c termColumns) error {
	if len(c.ids) == 0 {
		return nil
	}
	// An archived term with the new text would hold the unique key. The live term replaces it.
	if _, err := b.tx.Exec(ctx, `delete from glossary_terms t using unnest($1::uuid[],$2::text[],$3::text[],$4::uuid[]) as u(concept_id, locale, term, id)
		where t.concept_id=u.concept_id and t.locale=u.locale and t.term=u.term and t.id<>u.id and t.archived_at is not null`,
		c.conceptIDs, c.locales, c.terms, c.ids); err != nil {
		return err
	}
	_, err := b.tx.Exec(ctx, updateTermsSQL, c.ids, c.locales, c.terms, c.descriptions, c.notes, c.partsOfSpeech, c.genders, c.termTypes, c.urls, c.lemmas, c.statuses,
		c.caseSensitive, c.forbidden, c.provenances, c.reviewStatuses, c.termsOnly, c.partOfSpeechSet, c.statusSet, c.caseSensitiveSet, c.reviewStatusSet)
	return err
}
