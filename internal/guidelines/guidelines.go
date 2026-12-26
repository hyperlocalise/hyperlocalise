// Package guidelines separates canonical instructions from a rebuildable search index.
package guidelines

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/language"
)

// ErrInvalidInput identifies invalid or inconsistent guideline identities.
var ErrInvalidInput = errors.New("invalid guideline input")

// Scope must be authorized by the application before invoking this package.
// An empty ProjectID means organization-wide guidance only.
type Scope struct {
	OrganizationID string `json:"organizationId"`
	ProjectID      string `json:"projectId,omitempty"`
	Locale         string `json:"locale,omitempty"`
}

// Document is a canonical revision. Versions increase monotonically per ID.
// Mandatory instructions are included independently of search ranking.
type Document struct {
	ID         string `json:"id"`
	RevisionID string `json:"revisionId"`
	Version    int64  `json:"version"`
	Scope      Scope  `json:"scope"`
	Content    string `json:"content"`
	Mandatory  bool   `json:"mandatory"`
	// AIDisabled is set when no model may read the text, because AI is switched off for every
	// project the document applies to.
	AIDisabled bool `json:"-"`
}

// Source loads current authorized documents from the primary database.
type Source interface {
	Current(context.Context, Scope) ([]Document, error)
}

// Chunk is a deterministic passage from one immutable revision.
type Chunk struct {
	ID         string `json:"id"`
	DocumentID string `json:"documentId"`
	RevisionID string `json:"revisionId"`
	Text       string `json:"text"`
}

// Query explicitly identifies the current documents the index may search.
type Query struct {
	Scope     Scope
	Text      string
	Documents []Document
	Limit     int
}

// Index owns only derived data. DeleteThrough removes a tombstoned version and
// older versions; a delayed deletion must preserve newer indexed revisions.
type Index interface {
	Upsert(context.Context, Document) error
	DeleteThrough(context.Context, Scope, string, int64) error
	Search(context.Context, Query) ([]Chunk, error)
}

// Result contains canonical text only, even when the index returns stale data.
type Result struct {
	Mandatory       []Document `json:"mandatory"`
	Passages        []Chunk    `json:"passages"`
	SearchAvailable bool       `json:"searchAvailable"`
	// Relevance is the reranker's score of each passage, by chunk ID. It is nil when the passages
	// are in index order. Search always returns the nearest passages, however far they are, so a
	// caller that must leave out unrelated ones compares this score.
	Relevance map[string]float64 `json:"-"`
}

// Ranked is one passage's place in a ranking. Index points into the ranked passages, and Score is
// its relevance from 0 to 1.
type Ranked struct {
	Index int
	Score float64
}

// Reranker returns up to topN passages, most relevant first.
type Reranker interface {
	Rerank(ctx context.Context, query string, passages []string, topN int) ([]Ranked, error)
}

// rerankCandidates is how many index hits are reranked down to the caller's limit.
const rerankCandidates = 32

// Service combines a canonical source with an optional search index.
type Service struct {
	source   Source
	index    Index
	reranker Reranker
	aiOff    func(context.Context, Scope) (bool, error)
}

// Option configures optional Service dependencies.
type Option func(*Service)

// WithReranker reorders search hits. A reranker failure keeps index order.
func WithReranker(reranker Reranker) Option {
	return func(s *Service) { s.reranker = reranker }
}

// ErrAIDisabled means a document was not indexed because AI is switched off for its workspace,
// team or project. The index computes embeddings, so nothing is sent to it.
var ErrAIDisabled = errors.New("AI is switched off")

// WithAIPolicy asks off before guideline text or a query is sent to the index or the reranker.
// Mandatory guidelines are still returned. Deletions are not held back.
func WithAIPolicy(off func(ctx context.Context, scope Scope) (bool, error)) Option {
	return func(s *Service) { s.aiOff = off }
}

func (s *Service) aiDisabled(ctx context.Context, scope Scope) (bool, error) {
	if s.aiOff == nil {
		return false, nil
	}
	return s.aiOff(ctx, scope)
}

// NewService wires dependencies without creating a new process or database.
func NewService(source Source, index Index, opts ...Option) *Service {
	s := &Service{source: source, index: index}
	for _, opt := range opts {
		opt(s)
	}
	return s
}

// ValidateDocument enforces the same limits as canonical guideline content.
func ValidateDocument(doc Document) error {
	if strings.TrimSpace(doc.ID) == "" || doc.RevisionID == "" || doc.Version < 1 || strings.TrimSpace(doc.Scope.OrganizationID) == "" || !utf8.ValidString(doc.Content) || utf8.RuneCountInString(doc.Content) > 50000 {
		return ErrInvalidInput
	}
	return nil
}

// Chunks splits at paragraph boundaries, then bounds long passages by rune count.
// Hashes include revision identity so delayed writes cannot replace newer chunks.
func Chunks(doc Document) []Chunk {
	const maxChunkRunes = 1200
	chunks := make([]Chunk, 0)
	for _, paragraph := range strings.Split(strings.ReplaceAll(doc.Content, "\r\n", "\n"), "\n\n") {
		remaining := []rune(strings.TrimSpace(paragraph))
		for len(remaining) > 0 {
			count := min(len(remaining), maxChunkRunes)
			text := string(remaining[:count])
			sum := sha256.Sum256(fmt.Appendf(nil, "%s\x00%s\x00%d\x00%s", doc.ID, doc.RevisionID, len(chunks), text))
			chunks = append(chunks, Chunk{ID: hex.EncodeToString(sum[:]), DocumentID: doc.ID, RevisionID: doc.RevisionID, Text: text})
			remaining = remaining[count:]
		}
	}
	return chunks
}

func inScope(doc Document, scope Scope) bool {
	return doc.Scope.OrganizationID == scope.OrganizationID && (doc.Scope.ProjectID == "" || doc.Scope.ProjectID == scope.ProjectID) && (doc.Scope.Locale == "" || doc.Scope.Locale == scope.Locale)
}

func (s *Service) current(ctx context.Context, scope Scope) ([]Document, error) {
	if strings.TrimSpace(scope.OrganizationID) == "" {
		return nil, ErrInvalidInput
	}
	docs, err := s.source.Current(ctx, scope)
	if err != nil {
		return nil, fmt.Errorf("load guidelines: %w", err)
	}
	for _, doc := range docs {
		if err := ValidateDocument(doc); err != nil {
			return nil, err
		}
		if !inScope(doc, scope) {
			return nil, ErrInvalidInput
		}
	}
	return docs, nil
}

// forModels leaves out the documents no model may read. The index and the reranker are models.
func forModels(docs []Document) []Document {
	allowed := make([]Document, 0, len(docs))
	for _, doc := range docs {
		if !doc.AIDisabled {
			allowed = append(allowed, doc)
		}
	}
	return allowed
}

// Sync indexes current canonical revisions. A worker may safely retry this call.
// It returns ErrAIDisabled while AI is switched off for the scope, and leaves out documents
// for which it is off.
func (s *Service) Sync(ctx context.Context, scope Scope) error {
	if s.index == nil {
		return errors.New("guideline index not configured")
	}
	if off, err := s.aiDisabled(ctx, scope); err != nil {
		return err
	} else if off {
		return ErrAIDisabled
	}
	docs, err := s.current(ctx, scope)
	if err != nil {
		return err
	}
	for _, doc := range forModels(docs) {
		if err := s.index.Upsert(ctx, doc); err != nil {
			return fmt.Errorf("index guideline: %w", err)
		}
	}
	return nil
}

// IndexDocument indexes one canonical revision loaded by the caller. Workers use
// it for documents scoped to a locale, which a scope-wide Sync does not load.
// It returns ErrAIDisabled while AI is switched off.
func (s *Service) IndexDocument(ctx context.Context, doc Document) error {
	if s.index == nil {
		return errors.New("guideline index not configured")
	}
	if err := ValidateDocument(doc); err != nil {
		return err
	}
	if off, err := s.aiDisabled(ctx, doc.Scope); err != nil {
		return err
	} else if off || doc.AIDisabled {
		return ErrAIDisabled
	}
	if err := s.index.Upsert(ctx, doc); err != nil {
		return fmt.Errorf("index guideline: %w", err)
	}
	return nil
}

// Delete removes indexed passages for documentID up to and including version.
func (s *Service) Delete(ctx context.Context, scope Scope, documentID string, version int64) error {
	if s.index == nil {
		return errors.New("guideline index not configured")
	}
	if strings.TrimSpace(scope.OrganizationID) == "" || strings.TrimSpace(documentID) == "" || version < 1 {
		return ErrInvalidInput
	}
	if err := s.index.DeleteThrough(ctx, scope, documentID, version); err != nil {
		return fmt.Errorf("delete guideline: %w", err)
	}
	return nil
}

// NormalizeLocale returns the canonical BCP 47 form so stored and requested
// locales compare equal. An empty locale stays empty.
func NormalizeLocale(locale string) (string, error) {
	trimmed := strings.TrimSpace(strings.ReplaceAll(locale, "_", "-"))
	if trimmed == "" {
		return "", nil
	}
	tag, err := language.Parse(trimmed)
	if err != nil || len(trimmed) > 35 {
		return "", ErrInvalidInput
	}
	return tag.String(), nil
}

// Retrieve rechecks revision/scope after search and returns canonical passages.
// An index outage preserves mandatory instructions and marks search unavailable.
func (s *Service) Retrieve(ctx context.Context, scope Scope, text string, limit int) (Result, error) {
	result := Result{Mandatory: []Document{}, Passages: []Chunk{}}
	if limit < 1 || limit > 32 || len(text) > 16000 {
		return result, ErrInvalidInput
	}
	docs, err := s.current(ctx, scope)
	if err != nil {
		return result, err
	}
	var hits []Chunk
	candidates := limit
	if s.reranker != nil {
		candidates = max(limit, rerankCandidates)
	}
	off, err := s.aiDisabled(ctx, scope)
	if err != nil {
		return result, err
	}
	if !off && s.index != nil && strings.TrimSpace(text) != "" && len(forModels(docs)) > 0 {
		hits, err = s.index.Search(ctx, Query{Scope: scope, Text: text, Documents: forModels(docs), Limit: candidates})
		if ctx.Err() != nil {
			return result, ctx.Err()
		}
		result.SearchAvailable = err == nil
		// Re-read after remote I/O so an edit/revocation during search cannot
		// cause the old indexed revision to be included.
		docs, err = s.current(ctx, scope)
		if err != nil {
			return result, err
		}
	}
	canonical := make(map[string]Chunk)
	for _, doc := range docs {
		// Workspace-wide reads are for agents and checks, so they leave these documents out whole.
		if doc.AIDisabled && scope.ProjectID == "" {
			continue
		}
		if doc.Mandatory {
			result.Mandatory = append(result.Mandatory, doc)
		}
		if doc.AIDisabled {
			continue
		}
		for _, chunk := range Chunks(doc) {
			canonical[chunk.ID] = chunk
		}
	}
	if !result.SearchAvailable {
		return result, nil
	}
	for _, hit := range hits {
		chunk, ok := canonical[hit.ID]
		if !ok || hit.DocumentID != chunk.DocumentID || hit.RevisionID != chunk.RevisionID {
			continue
		}
		result.Passages = append(result.Passages, chunk)
		delete(canonical, hit.ID)
		if len(result.Passages) == candidates {
			break
		}
	}
	passages, relevance, err := s.rerank(ctx, text, result.Passages, limit)
	if err != nil {
		return result, err
	}
	result.Passages, result.Relevance = passages, relevance
	return result, nil
}

// rerank only returns an error when ctx ends; provider failures keep index order and give no scores.
func (s *Service) rerank(ctx context.Context, text string, passages []Chunk, limit int) ([]Chunk, map[string]float64, error) {
	indexOrder := passages[:min(len(passages), limit)]
	if s.reranker == nil || len(passages) == 0 {
		return indexOrder, nil, nil
	}
	texts := make([]string, len(passages))
	for i, passage := range passages {
		texts[i] = passage.Text
	}
	order, err := s.reranker.Rerank(ctx, text, texts, limit)
	if ctx.Err() != nil {
		return nil, nil, ctx.Err()
	}
	if err != nil || len(order) == 0 {
		return indexOrder, nil, nil //nolint:nilerr // without the reranker the index order is good enough
	}
	ranked := make([]Chunk, 0, min(len(order), limit))
	relevance := make(map[string]float64, len(order))
	seen := make(map[int]bool, len(order))
	for _, item := range order {
		if item.Index < 0 || item.Index >= len(passages) || seen[item.Index] {
			return indexOrder, nil, nil
		}
		seen[item.Index] = true
		passage := passages[item.Index]
		ranked = append(ranked, passage)
		relevance[passage.ID] = item.Score
		if len(ranked) == limit {
			break
		}
	}
	return ranked, relevance, nil
}
