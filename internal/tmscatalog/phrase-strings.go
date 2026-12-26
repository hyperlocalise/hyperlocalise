package tmscatalog

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
)

type phraseTranslation struct {
	ID         string       `json:"id"`
	Content    *string      `json:"content"`
	State      string       `json:"state"`
	Unverified bool         `json:"unverified"`
	Excluded   bool         `json:"excluded"`
	Locale     phraseLocale `json:"locale"`
	// LocaleName stands in for Locale in some answers.
	LocaleName string `json:"locale_name"`
	Key        struct {
		ID string `json:"id"`
	} `json:"key"`
}

func (t phraseTranslation) in(locale phraseLocale) bool {
	if t.Locale.ID != "" {
		return t.Locale.ID == locale.ID
	}
	name := t.Locale.Name
	if name == "" {
		name = strings.TrimSpace(t.LocaleName)
	}
	return name == locale.Name
}

type phraseComment struct {
	ID        string  `json:"id"`
	Message   string  `json:"message"`
	CreatedAt *string `json:"created_at"`
	UpdatedAt *string `json:"updated_at"`
	User      *struct {
		ID       string  `json:"id"`
		Username *string `json:"username"`
		Name     *string `json:"name"`
	} `json:"user"`
	Locales    []phraseLocale `json:"locales"`
	HasReplies bool           `json:"has_replies"`
}

// phraseBranch is the branch a resource id (branch::id) or a branch path
// (branches/{branch}/…) names, empty for the main project.
func phraseBranch(ref StringRef) string {
	if branch, _, ok := strings.Cut(ref.ResourceID, "::"); ok {
		return strings.TrimSpace(branch)
	}
	rest, ok := strings.CutPrefix(ref.SourcePath, "branches/")
	if !ok {
		return ""
	}
	segment, _, _ := strings.Cut(rest, "/")
	if branch, err := url.PathUnescape(segment); err == nil {
		return branch
	}
	return ""
}

func phraseStringsPath(ref StringRef, path string) string {
	path = "/projects/" + url.PathEscape(strings.TrimSpace(ref.ProjectID)) + path
	if branch := phraseBranch(ref); branch != "" {
		path += "?branch=" + url.QueryEscape(branch)
	}
	return path
}

func phraseLocaleSuffix(value string) string {
	return strings.Join(strings.FieldsFunc(strings.ToLower(value), func(r rune) bool {
		return (r < 'a' || r > 'z') && (r < '0' || r > '9')
	}), "-")
}

func (p *phraseStrings) targetLocale(ctx context.Context, ref StringRef) (phraseLocale, error) {
	locales, err := phraseStringsList[phraseLocale](ctx, p.client, phraseStringsPath(ref, "/locales"))
	if err != nil {
		return phraseLocale{}, err
	}
	return matchPhraseLocale(locales, ref.Locale)
}

// matchPhraseLocale finds a locale by name or code, then ignoring separators
// (pt_BR for pt-BR).
func matchPhraseLocale(locales []phraseLocale, target string) (phraseLocale, error) {
	wanted := strings.TrimSpace(target)
	for _, locale := range locales {
		if strings.EqualFold(strings.TrimSpace(locale.Name), wanted) || strings.EqualFold(strings.TrimSpace(deref(locale.Code)), wanted) {
			return locale, nil
		}
	}
	for _, locale := range locales {
		if suffix := phraseLocaleSuffix(wanted); suffix != "" && phraseLocaleSuffix(phraseLocaleIdentifier(locale)) == suffix {
			return locale, nil
		}
	}
	return phraseLocale{}, stringInputError("phrase_target_locale_not_found", fmt.Sprintf("Target locale %q was not found in the Phrase project.", target))
}

// keyTranslation is the key's translation into locale, nil when it has none.
// A plural key has one per form; the last one listed is read.
func (p *phraseStrings) keyTranslation(ctx context.Context, ref StringRef, locale phraseLocale) (*phraseTranslation, error) {
	translations, err := phraseStringsList[phraseTranslation](ctx, p.client, phraseStringsPath(ref, "/keys/"+url.PathEscape(ref.StringID)+"/translations"))
	if err != nil {
		return nil, err
	}
	for i := range slices.Backward(translations) {
		if translations[i].in(locale) {
			return &translations[i], nil
		}
	}
	return nil, nil
}

func (t *phraseTranslation) mapped() *StringTranslation {
	if t == nil || blank(deref(t.Content)) {
		return nil
	}
	return &StringTranslation{
		Text:       *t.Content,
		ExternalID: trimmedPtr(&t.ID),
		Approved:   !t.Excluded && !t.Unverified && strings.EqualFold(strings.TrimSpace(t.State), "translated"),
	}
}

func (p *phraseStrings) StringTranslation(ctx context.Context, ref StringRef) (*StringTranslation, error) {
	locale, err := p.targetLocale(ctx, ref)
	if err != nil {
		return nil, err
	}
	translation, err := p.keyTranslation(ctx, ref, locale)
	if notFound(err) {
		return nil, ErrStringNotFound
	}
	return translation.mapped(), err
}

// SaveStringTranslation updates the key's translation, or adds the first one.
func (p *phraseStrings) SaveStringTranslation(ctx context.Context, ref StringRef, text string) (*StringTranslation, error) {
	locale, err := p.targetLocale(ctx, ref)
	if err != nil {
		return nil, err
	}
	return p.saveKeyTranslation(ctx, ref, locale, text)
}

func (p *phraseStrings) saveKeyTranslation(ctx context.Context, ref StringRef, locale phraseLocale, text string) (*StringTranslation, error) {
	existing, err := p.keyTranslation(ctx, ref, locale)
	if err != nil {
		return nil, err
	}
	payload := map[string]any{"content": text}
	method, path := http.MethodPost, "/translations"
	if existing == nil {
		payload["key_id"], payload["locale_id"] = ref.StringID, locale.ID
	} else {
		method, path = http.MethodPatch, "/translations/"+url.PathEscape(existing.ID)
		// Phrase refuses this field on plans without its verification system.
		if existing.Unverified {
			payload["unverified"] = false
		}
	}
	if branch := phraseBranch(ref); branch != "" {
		payload["branch"] = branch
	}
	var saved phraseTranslation
	if err := p.client.doJSON(ctx, method, phraseStringsPath(StringRef{ProjectID: ref.ProjectID}, path), payload, &saved); err != nil {
		return nil, err
	}
	if translation := saved.mapped(); translation != nil {
		return translation, nil
	}
	return &StringTranslation{Text: text, ExternalID: trimmedPtr(&saved.ID)}, nil
}

// keyComments lists a key's comments, or what is at suffix under them. A key that
// is gone has none.
func (p *phraseStrings) keyComments(ctx context.Context, ref StringRef, suffix, order string) ([]phraseComment, error) {
	path := phraseStringsPath(ref, "/keys/"+url.PathEscape(ref.StringID)+"/comments"+suffix)
	separator := "?"
	if strings.Contains(path, "?") {
		separator = "&"
	}
	comments, err := phraseStringsList[phraseComment](ctx, p.client, path+separator+"order="+order)
	if notFound(err) {
		return nil, nil
	}
	return comments, err
}

func (p *phraseStrings) StringComments(ctx context.Context, ref StringRef) ([]StringComment, error) {
	comments, err := p.keyComments(ctx, ref, "", "desc")
	if err != nil {
		return nil, err
	}
	mapped := make([]StringComment, len(comments))
	for i, comment := range comments {
		mapped[i] = mapPhraseComment(comment, ref.Locale)
	}
	return mapped, nil
}

func (p *phraseStrings) AddStringComment(ctx context.Context, ref StringRef, comment NewStringComment) (*StringComment, error) {
	if comment.Issue {
		return nil, ErrUnsupported
	}
	locale, err := p.targetLocale(ctx, ref)
	if err != nil {
		return nil, err
	}
	payload := map[string]any{"message": comment.Text, "locale_ids": []string{locale.ID}}
	if branch := phraseBranch(ref); branch != "" {
		payload["branch"] = branch
	}
	var created phraseComment
	path := phraseStringsPath(StringRef{ProjectID: ref.ProjectID}, "/keys/"+url.PathEscape(ref.StringID)+"/comments")
	if err := p.client.doJSON(ctx, http.MethodPost, path, payload, &created); err != nil {
		return nil, err
	}
	mapped := mapPhraseComment(created, ref.Locale)
	return &mapped, nil
}

func (p *phraseStrings) ResolveStringComment(context.Context, string, string) (*StringComment, error) {
	return nil, ErrUnsupported
}

func (p *phraseStrings) SetStringsHidden(context.Context, string, []string, bool) (int, error) {
	return 0, ErrUnsupported
}

func mapPhraseComment(comment phraseComment, locale string) StringComment {
	mapped := StringComment{
		ID:        comment.ID,
		Type:      "comment",
		Text:      strings.TrimSpace(comment.Message),
		CreatedAt: firstPtr(comment.CreatedAt, comment.UpdatedAt),
		Locale:    trimmedPtr(&locale),
	}
	if len(comment.Locales) > 0 {
		if identifier := phraseLocaleIdentifier(comment.Locales[0]); identifier != "" {
			mapped.Locale = &identifier
		}
	}
	if comment.User != nil {
		mapped.Author = firstPtr(comment.User.Name, comment.User.Username)
	}
	return mapped
}
