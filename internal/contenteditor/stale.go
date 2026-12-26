package contenteditor

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
)

// StaleKeyDetail names, in the details of a stale_base failure, the string whose text is in them.
const StaleKeyDetail = "externalStringId"

// staleCopies collects the translations that changed since the person was shown them: one for an
// ordinary save, and any number of the copies of a group save.
type staleCopies struct {
	count int
	keyID string
	first *TranslationSnapshot
}

func (s *staleCopies) add(keyID string, current *TranslationSnapshot) {
	if s.count == 0 {
		s.keyID, s.first = keyID, current
	}
	s.count++
}

// failure tells the person what they would have replaced, and who wrote it. copies is how many
// strings the save was for.
func (s *staleCopies) failure(ctx context.Context, db DB, locale string, copies int) error {
	name, err := TranslationAuthorName(ctx, db, s.keyID, locale)
	if err != nil {
		return err
	}
	return &Error{Status: 409, Code: "stale_base", Message: "Translation changed", Details: map[string]any{
		StaleKeyDetail:  s.keyID,
		"text":          s.first.Text,
		"status":        s.first.Status,
		"version":       s.first.version,
		"changedByName": name,
		"changedCopies": s.count,
		"copies":        copies,
	}}
}

// TranslationAuthorName names the person behind a translation's newest revision. It is empty when
// an agent, a job or an import wrote it, or the person has set no name.
func TranslationAuthorName(ctx context.Context, db DB, keyID, locale string) (string, error) {
	var first, last *string
	err := db.QueryRow(ctx, `
        select u.first_name, u.last_name
        from project_translations t
        join project_translation_revisions r on r.translation_id = t.id
        left join users u on u.id = r.actor_user_id
        where t.translation_key_id = $1 and t.target_locale = $2
        order by r.created_at desc, r.id desc
        limit 1`, keyID, locale).Scan(&first, &last)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	if name := FormatAuthor(first, last, nil); name != nil {
		return *name, nil
	}
	return "", nil
}

// rejectChangedSource refuses a translation of a source text that has changed since. The caller
// holds the key's row lock. Surrounding whitespace is not a source change, as on import.
func rejectChangedSource(ctx context.Context, db DB, keyID string, base *string) error {
	if base == nil {
		return nil
	}
	var current string
	if err := db.QueryRow(ctx, sourceTextSQL, keyID).Scan(&current); err != nil {
		return err
	}
	return sourceChange(current, base)
}

const sourceTextSQL = `select source_text from project_translation_keys where id=$1`

// sourceChange refuses an edit made on another source text than the current one. Without a base the
// client did not say which text it showed.
func sourceChange(current string, base *string) error {
	if base == nil {
		return nil
	}
	if strings.TrimSpace(current) == strings.TrimSpace(*base) {
		return nil
	}
	return &Error{Status: 409, Code: "source_changed", Message: "Source text changed", Details: map[string]any{"sourceText": current}}
}
