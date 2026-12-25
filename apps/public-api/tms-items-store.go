package main

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/languagelog"
	"github.com/jackc/pgx/v5"
)

var (
	errGlossaryTermNotFound     = fmt.Errorf("%w: glossary term", errResourceNotFound)
	errGlossaryConceptNotFound  = fmt.Errorf("%w: glossary concept", errResourceNotFound)
	errGlossaryTermExists       = errors.New("the concept already has this term in this locale")
	errGlossaryConceptNeedsTerm = errors.New("a new concept starts with a source locale term")
	errMemoryEntryNotFound      = fmt.Errorf("%w: translation memory entry", errResourceNotFound)
)

// glossaryTermStatuses are the term statuses go-svc's concept editor and the interchange
// formats use.
var glossaryTermStatuses = []string{"preferred", "admitted", "draft", "obsolete"}

// glossaryTermCreate is one term to add. ConceptID adds it to an existing concept, as a
// translation or a synonym; without one the term starts a new concept and must be in the
// glossary's source locale, which go-svc's createConcept would otherwise fill from it.
type glossaryTermCreate struct {
	ConceptID     *string
	Locale        string
	Term          string
	Description   string
	Note          string
	PartOfSpeech  string
	Status        string
	CaseSensitive bool
	Forbidden     bool
	// Definition and Subject describe a new concept; they are ignored with ConceptID.
	Definition string
	Subject    string
}

// memoryEntryCreate is one translation unit to add to a memory, or to replace the target text of
// the unit with the same source text, locales and context.
type memoryEntryCreate struct {
	SourceLocale string
	TargetLocale string
	SourceText   string
	TargetText   string
	Context      string
	ReviewStatus string
}

// languageLog logs what the token's owner changes for open editors.
func (p principal) languageLog() languagelog.Log {
	return languagelog.Log{OrganizationID: p.OrganizationID, UserID: p.UserID}
}

// createGlossaryTerm adds a term the way go-svc's concept editor does: native glossaries only,
// with its edit rights, and provenance manual. A translator's term is a proposal. Like the glossary import lambda, it does not
// refresh go-svc's glossary read cache, which expires within minutes.
func (s *postgresStore) createGlossaryTerm(ctx context.Context, actor principal, glossaryID string, input glossaryTermCreate) (glossaryTerm, error) {
	item, err := s.getGlossary(ctx, actor, glossaryID)
	if err != nil {
		return glossaryTerm{}, err
	}
	if err := requireGlossaryWrite(ctx, s.pool, actor, item); err != nil {
		return glossaryTerm{}, err
	}
	contributor, err := glossaryContributor(ctx, s.pool, actor, item.ID)
	if err != nil {
		return glossaryTerm{}, err
	}
	reviewStatus := "approved"
	var proposalSource *string
	if contributor {
		source := "contributor"
		reviewStatus, proposalSource = "proposed", &source
	}
	locale := strings.ReplaceAll(input.Locale, "_", "-")
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return glossaryTerm{}, fmt.Errorf("begin transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var conceptID string
	if input.ConceptID != nil {
		if _, err := uuid.Parse(*input.ConceptID); err != nil {
			return glossaryTerm{}, errGlossaryConceptNotFound
		}
		err := tx.QueryRow(ctx, `SELECT id FROM glossary_concepts
			WHERE id = $1 AND glossary_id = $2 AND archived_at IS NULL FOR UPDATE`, *input.ConceptID, item.ID).Scan(&conceptID)
		if errors.Is(err, pgx.ErrNoRows) {
			return glossaryTerm{}, errGlossaryConceptNotFound
		}
		if err != nil {
			return glossaryTerm{}, fmt.Errorf("lock glossary concept: %w", err)
		}
	} else {
		if locale != item.SourceLocale {
			return glossaryTerm{}, errGlossaryConceptNeedsTerm
		}
		if err := tx.QueryRow(ctx, `INSERT INTO glossary_concepts (
				glossary_id, primary_term, subject, definition, translatable, note, created_by_user_id, modified_by_user_id, review_status
			) VALUES ($1, $2, $3, $4, true, '', $5, $5, $6) RETURNING id`,
			item.ID, input.Term, input.Subject, input.Definition, actor.UserID, reviewStatus).Scan(&conceptID); err != nil {
			return glossaryTerm{}, fmt.Errorf("create glossary concept: %w", err)
		}
	}
	// A rejected proposal stays as an archived row that still holds the unique key on concept,
	// locale and term. Adding the same term again replaces it.
	if _, err := tx.Exec(ctx, `DELETE FROM glossary_terms WHERE concept_id = $1 AND locale = $2 AND term = $3
		AND archived_at IS NOT NULL AND review_status = 'rejected'`, conceptID, locale, input.Term); err != nil {
		return glossaryTerm{}, fmt.Errorf("replace rejected glossary term: %w", err)
	}
	var termID string
	err = tx.QueryRow(ctx, `INSERT INTO glossary_terms (
			glossary_id, concept_id, locale, term, source_term, target_term, description, note, part_of_speech,
			status, case_sensitive, forbidden, provenance, created_by_user_id, modified_by_user_id,
			review_status, proposal_source
		) VALUES ($1, $2, $3, $4, $4, $4, $5, $6, $7, $8, $9, $10, 'manual', $11, $11, $12, $13) RETURNING id`,
		item.ID, conceptID, locale, input.Term, input.Description, input.Note, input.PartOfSpeech,
		input.Status, input.CaseSensitive, input.Forbidden, actor.UserID, reviewStatus, proposalSource).Scan(&termID)
	if isUniqueViolation(err) {
		return glossaryTerm{}, errGlossaryTermExists
	}
	if err != nil {
		return glossaryTerm{}, fmt.Errorf("create glossary term: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE glossaries SET updated_at = now() WHERE id = $1`, item.ID); err != nil {
		return glossaryTerm{}, fmt.Errorf("touch glossary: %w", err)
	}
	if err := actor.languageLog().Concepts(ctx, tx, item.ID, conceptID); err != nil {
		return glossaryTerm{}, err
	}
	created, err := scanGlossaryTerm(tx.QueryRow(ctx, `SELECT `+glossaryTermColumns+glossaryTermFrom+` WHERE gt.id = $1`, termID))
	if err != nil {
		return glossaryTerm{}, fmt.Errorf("read glossary term: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return glossaryTerm{}, fmt.Errorf("commit glossary term: %w", err)
	}
	return created, nil
}

// deleteGlossaryTerm removes one term. Deleting a concept's last term removes the concept too,
// so no empty concept is left behind.
func (s *postgresStore) deleteGlossaryTerm(ctx context.Context, actor principal, glossaryID, termID string) error {
	item, err := s.getGlossary(ctx, actor, glossaryID)
	if err != nil {
		return err
	}
	if err := requireGlossaryWrite(ctx, s.pool, actor, item); err != nil {
		return err
	}
	if _, err := uuid.Parse(termID); err != nil {
		return errGlossaryTermNotFound
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var conceptID *string
	err = tx.QueryRow(ctx, `DELETE FROM glossary_terms WHERE id = $1 AND glossary_id = $2 RETURNING concept_id`,
		termID, item.ID).Scan(&conceptID)
	if errors.Is(err, pgx.ErrNoRows) {
		return errGlossaryTermNotFound
	}
	if err != nil {
		return fmt.Errorf("delete glossary term: %w", err)
	}
	if conceptID != nil {
		if _, err := tx.Exec(ctx, `DELETE FROM glossary_concepts c WHERE c.id = $1 AND c.glossary_id = $2
			AND NOT EXISTS (SELECT 1 FROM glossary_terms t WHERE t.concept_id = c.id)`, *conceptID, item.ID); err != nil {
			return fmt.Errorf("delete empty glossary concept: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE glossaries SET updated_at = now() WHERE id = $1`, item.ID); err != nil {
		return fmt.Errorf("touch glossary: %w", err)
	}
	if conceptID != nil {
		if err := actor.languageLog().Concepts(ctx, tx, item.ID, *conceptID); err != nil {
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit glossary term delete: %w", err)
	}
	return nil
}

// writableMemory loads a memory the token can write to: a native one that is not archived, the
// rules memory imports follow.
func (s *postgresStore) writableMemory(ctx context.Context, actor principal, memoryID string) (translationMemory, error) {
	memory, err := s.getMemory(ctx, actor, memoryID)
	if err != nil {
		return translationMemory{}, err
	}
	if memory.Source != "native" {
		return translationMemory{}, errMemoryNotNative
	}
	if memory.Status == "archived" {
		return translationMemory{}, errMemoryArchived
	}
	return memory, nil
}

// createMemoryEntry adds a unit, or replaces the target text of the unit with the same source
// text, locales and context. created reports which. The entry keeps the given review status;
// approved records the token owner as its reviewer.
func (s *postgresStore) createMemoryEntry(ctx context.Context, actor principal, memoryID string, input memoryEntryCreate) (memoryEntry, bool, error) {
	memory, err := s.writableMemory(ctx, actor, memoryID)
	if err != nil {
		return memoryEntry{}, false, err
	}
	candidate := memoryinterchange.Candidate{
		SourceLocale: input.SourceLocale, TargetLocale: input.TargetLocale,
		SourceText: input.SourceText, TargetText: input.TargetText, Context: input.Context,
	}
	normalized := memoryinterchange.NormalizeSourceText(input.SourceText)
	metadata := memoryinterchange.ImportMetadataJSON(candidate)
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return memoryEntry{}, false, fmt.Errorf("begin transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var entryID string
	var created bool
	// xmax = 0 only on a freshly inserted row.
	if err := tx.QueryRow(ctx, `INSERT INTO memory_entries (
			memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text,
			match_score, provenance, created_by_user_id, review_status, reviewed_by_user_id, reviewed_at, metadata
		) VALUES ($1, $2, $3, $4, $5, $6, 100, 'manual', $7, $8,
			CASE WHEN $8 = 'approved' THEN $7::uuid END, CASE WHEN $8 = 'approved' THEN now() END, $9::jsonb)
		ON CONFLICT (memory_id, source_locale, target_locale, normalized_source_text, context_key) DO UPDATE SET
			source_text = excluded.source_text,
			target_text = excluded.target_text,
			provenance = 'manual',
			modified_by_user_id = $7,
			review_status = excluded.review_status,
			reviewed_by_user_id = excluded.reviewed_by_user_id,
			reviewed_at = excluded.reviewed_at,
			version = memory_entries.version + 1,
			updated_at = now()
		RETURNING id, (xmax = 0)`,
		memory.ID, input.SourceLocale, input.TargetLocale, input.SourceText, normalized, input.TargetText,
		actor.UserID, input.ReviewStatus, string(metadata)).Scan(&entryID, &created); err != nil {
		return memoryEntry{}, false, fmt.Errorf("save memory entry: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE memories SET updated_at = now() WHERE id = $1`, memory.ID); err != nil {
		return memoryEntry{}, false, fmt.Errorf("touch memory: %w", err)
	}
	entry, err := scanMemoryEntry(tx.QueryRow(ctx, `SELECT `+memoryEntryColumns+` FROM memory_entries e WHERE e.id = $1`, entryID))
	if err != nil {
		return memoryEntry{}, false, fmt.Errorf("read memory entry: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return memoryEntry{}, false, fmt.Errorf("commit memory entry: %w", err)
	}
	return entry, created, nil
}

func (s *postgresStore) deleteMemoryEntry(ctx context.Context, actor principal, memoryID, entryID string) error {
	memory, err := s.writableMemory(ctx, actor, memoryID)
	if err != nil {
		return err
	}
	if _, err := uuid.Parse(entryID); err != nil {
		return errMemoryEntryNotFound
	}
	tag, err := s.pool.Exec(ctx, `DELETE FROM memory_entries WHERE id = $1 AND memory_id = $2`, entryID, memory.ID)
	if err != nil {
		return fmt.Errorf("delete memory entry: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return errMemoryEntryNotFound
	}
	return nil
}
