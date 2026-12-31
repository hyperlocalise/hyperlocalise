package main

import (
	"context"
	"regexp"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/text/unicode/norm"
)

// editorCatInlineTagToken is how a stored text holds an inline tag. People see a tag in its place,
// so the letters and digits of its name are not text to find.
var editorCatInlineTagToken = regexp.MustCompile("\x1eHL[A-Z]{2}PH_[A-Za-z0-9_]*_[0-9]+\x1f")

// editorCatInlineTagStandIn takes a tag's place in a text that a pattern is matched with: one
// character that is no letter, digit or space.
const editorCatInlineTagStandIn = "\ufffc"

// editorCatPatternSearchTimeout is how long a search by pattern may read strings. It holds one of
// the few database connections meanwhile. A usual pattern takes well under a second for 100,000
// strings.
const editorCatPatternSearchTimeout = 5 * time.Second

// searchEditorCatKeysByPattern returns the keys whose key, source text, context or translation in
// the queue's language has a match of the query's pattern. Each of the four is matched on its own,
// so ^ and $ are the start and the end of a text.
//
// It reads every string of the queue's file or branch, and matches them here. PostgreSQL has
// regular expressions too, but of another kind: \b means something else in them, and a pattern can
// take it very long. Go's take a time that grows with the text only, and Find and replace has the
// same ones. A search that is not done after timeout is refused.
func searchEditorCatKeysByPattern(ctx context.Context, tx pgx.Tx, organizationID, projectID string, query editorCatQueueQuery, sourceFileID *string, timeout time.Duration) ([]pgtype.UUID, error) {
	scope, args := editorCatSearchedStringsSQL(query, sourceFileID, []any{organizationID, projectID, query.targetLocale})
	searchCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	tooSlow := func(err error) error {
		// Not when the request itself has ended, as when the person types on.
		if err != nil && searchCtx.Err() != nil && ctx.Err() == nil {
			return editorCatFailure(400, "search_pattern_too_slow", "This regular expression takes too long to search here. Make it simpler, or search in one file.")
		}
		return err
	}
	rows, err := tx.Query(searchCtx, `
        select s.id, s.key, s.source_text, coalesce(s.context, ''), coalesce(t.text, '')
        from project_translation_keys s
        left join project_translations t on t.translation_key_id=s.id and t.project_id=$2 and t.organization_id=$1
          and t.target_locale=$3
        where s.project_id=$2 and s.organization_id=$1 and `+scope, args...)
	if err != nil {
		return nil, tooSlow(err)
	}
	matches := []pgtype.UUID{}
	var id pgtype.UUID
	var texts [4]string
	_, err = pgx.ForEachRow(rows, []any{&id, &texts[0], &texts[1], &texts[2], &texts[3]}, func() error {
		for _, text := range texts {
			if editorCatMatchesPattern(text, query.pattern, query.wholeWord) {
				matches = append(matches, id)
				break
			}
		}
		// The rows can all be here already when the person types on and the request ends.
		return searchCtx.Err()
	})
	return matches, tooSlow(err)
}

// editorCatMatchesPattern reports whether text has a match of pattern, by the rules of Find and
// replace: an empty match is no match, and with wholeWord it is not part of a longer word.
func editorCatMatchesPattern(text string, pattern *regexp.Regexp, wholeWord bool) bool {
	text = norm.NFC.String(editorCatInlineTagToken.ReplaceAllString(text, editorCatInlineTagStandIn))
	if !pattern.MatchString(text) {
		return false
	}
	for _, match := range pattern.FindAllStringIndex(text, -1) {
		if match[0] < match[1] && (!wholeWord || editorCatIsWholeWord(text, match[0], match[1])) {
			return true
		}
	}
	return false
}
