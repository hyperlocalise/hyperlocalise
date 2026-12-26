package tmscatalog

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

type lokaliseStringTranslation struct {
	ID           int          `json:"translation_id"`
	LanguageISO  string       `json:"language_iso"`
	Translation  lokaliseText `json:"translation"`
	IsReviewed   bool         `json:"is_reviewed"`
	IsUnverified bool         `json:"is_unverified"`
}

// lokaliseText is a translation's text. A plural one can come as an object of
// its forms, which is kept as JSON.
type lokaliseText string

func (t *lokaliseText) UnmarshalJSON(raw []byte) error {
	var text string
	if json.Unmarshal(raw, &text) == nil {
		*t = lokaliseText(text)
		return nil
	}
	var forms bytes.Buffer
	if err := json.Compact(&forms, raw); err != nil {
		return err
	}
	*t = lokaliseText(forms.String())
	return nil
}

func (l *lokalise) send(ctx context.Context, method, path string, payload, out any) error {
	return refusedBy("Lokalise", l.api.Send(ctx, method, path, payload, out))
}

func lokaliseKeyID(ref StringRef) (int, error) {
	id, err := strconv.Atoi(strings.TrimSpace(ref.StringID))
	if err != nil || id <= 0 {
		return 0, stringInputError("invalid_lokalise_key_id", "Lokalise key identifier is invalid.")
	}
	return id, nil
}

// languageISO is the project's own spelling of locale.
func (l *lokalise) languageISO(ctx context.Context, ref StringRef) (string, error) {
	languages, err := l.languages(ctx, ref.ProjectID)
	if err != nil {
		return "", err
	}
	for _, language := range languages {
		if strings.EqualFold(strings.TrimSpace(language.LangISO), strings.TrimSpace(ref.Locale)) {
			return language.LangISO, nil
		}
	}
	return "", stringInputError("lokalise_target_locale_not_found", fmt.Sprintf("Target locale %q was not found in the Lokalise project.", ref.Locale))
}

func (l *lokalise) keyTranslation(ctx context.Context, projectID string, keyID int, languageISO string) (*lokaliseStringTranslation, error) {
	var body struct {
		Keys []struct {
			Translations []lokaliseStringTranslation `json:"translations"`
		} `json:"keys"`
	}
	query := url.Values{"filter_key_ids": {strconv.Itoa(keyID)}, "include_translations": {"1"}}
	if err := l.get(ctx, "/projects/"+url.PathEscape(projectID)+"/keys?"+query.Encode(), &body); err != nil {
		return nil, err
	}
	if len(body.Keys) == 0 {
		return nil, ErrStringNotFound
	}
	for i, translation := range body.Keys[0].Translations {
		if strings.EqualFold(strings.TrimSpace(translation.LanguageISO), languageISO) && !blank(string(translation.Translation)) {
			return &body.Keys[0].Translations[i], nil
		}
	}
	return nil, nil
}

func (t *lokaliseStringTranslation) mapped() *StringTranslation {
	if t == nil {
		return nil
	}
	return &StringTranslation{Text: string(t.Translation), ExternalID: optionalID(t.ID), Approved: t.IsReviewed && !t.IsUnverified}
}

func (l *lokalise) StringTranslation(ctx context.Context, ref StringRef) (*StringTranslation, error) {
	keyID, err := lokaliseKeyID(ref)
	if err != nil {
		return nil, ErrStringNotFound
	}
	languageISO, err := l.languageISO(ctx, ref)
	if err != nil {
		return nil, err
	}
	translation, err := l.keyTranslation(ctx, ref.ProjectID, keyID, languageISO)
	if notFound(err) {
		return nil, ErrStringNotFound
	}
	return translation.mapped(), err
}

// SaveStringTranslation saves the text as reviewed.
func (l *lokalise) SaveStringTranslation(ctx context.Context, ref StringRef, text string) (*StringTranslation, error) {
	keyID, err := lokaliseKeyID(ref)
	if err != nil {
		return nil, err
	}
	languageISO, err := l.languageISO(ctx, ref)
	if err != nil {
		return nil, err
	}
	plural, err := l.pluralKeys(ctx, ref.ProjectID, map[int][]string{keyID: {text}})
	if err != nil {
		return nil, err
	}
	payload := map[string]any{"keys": []map[string]any{{
		"key_id": keyID,
		"translations": []map[string]any{{
			"language_iso": languageISO, "translation": lokaliseTranslationValue(text, plural[keyID]), "is_unverified": false, "is_reviewed": true,
		}},
	}}}
	var body struct {
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
	}
	if err := l.send(ctx, http.MethodPut, "/projects/"+url.PathEscape(ref.ProjectID)+"/keys", payload, &body); err != nil {
		return nil, err
	}
	// Lokalise answers 200 with the keys it refused.
	if len(body.Errors) > 0 {
		return nil, stringInputError("lokalise_translation_not_saved", firstNonBlank(body.Errors[0].Message, "Lokalise did not save the translation."))
	}
	saved, err := l.keyTranslation(ctx, ref.ProjectID, keyID, languageISO)
	if err != nil {
		return nil, err
	}
	if saved == nil {
		return &StringTranslation{Text: text}, nil
	}
	return saved.mapped(), nil
}

// lokalisePluralForms reads text that holds the forms of a plural, such as
// {"one":"%d item","other":"%d items"}.
func lokalisePluralForms(text string) (map[string]string, bool) {
	var forms map[string]string
	if json.Unmarshal([]byte(text), &forms) != nil || len(forms) == 0 {
		return nil, false
	}
	for form := range forms {
		switch form {
		case "zero", "one", "two", "few", "many", "other":
		default:
			return nil, false
		}
	}
	return forms, true
}

// pluralKeys tells which keys are plural in Lokalise. It asks only about keys
// with a text that reads as plural forms: a key that is not plural can hold
// the same text as a plain string.
func (l *lokalise) pluralKeys(ctx context.Context, projectID string, texts map[int][]string) (map[int]bool, error) {
	ids := []string{}
	for keyID, keyTexts := range texts {
		if slices.ContainsFunc(keyTexts, func(text string) bool {
			_, ok := lokalisePluralForms(text)
			return ok
		}) {
			ids = append(ids, strconv.Itoa(keyID))
		}
	}
	plural := map[int]bool{}
	if len(ids) == 0 {
		return plural, nil
	}
	slices.Sort(ids)
	var body struct {
		Keys []struct {
			KeyID    int  `json:"key_id"`
			IsPlural bool `json:"is_plural"`
		} `json:"keys"`
	}
	query := url.Values{"filter_key_ids": {strings.Join(ids, ",")}, "limit": {strconv.Itoa(len(ids))}}
	if err := l.get(ctx, "/projects/"+url.PathEscape(projectID)+"/keys?"+query.Encode(), &body); err != nil {
		return nil, err
	}
	for _, key := range body.Keys {
		plural[key.KeyID] = key.IsPlural
	}
	return plural, nil
}

// lokaliseTranslationValue is text as Lokalise takes it: an object of forms for
// a plural key, a string for any other.
func lokaliseTranslationValue(text string, plural bool) any {
	if forms, ok := lokalisePluralForms(text); plural && ok {
		return forms
	}
	return text
}

func lokaliseCommentsPath(projectID string, keyID int) string {
	return "/projects/" + url.PathEscape(projectID) + "/keys/" + strconv.Itoa(keyID) + "/comments"
}

func (l *lokalise) StringComments(ctx context.Context, ref StringRef) ([]StringComment, error) {
	comments := []StringComment{}
	keyID, err := lokaliseKeyID(ref)
	if err != nil {
		return comments, nil //nolint:nilerr // an ID Lokalise never gives out is a string without comments
	}
	found, err := lokaliseList[lokaliseComment](ctx, l, lokaliseCommentsPath(ref.ProjectID, keyID), "comments", tmsapi.List{})
	if notFound(err) {
		return comments, nil
	}
	if err != nil {
		return nil, err
	}
	for _, comment := range found {
		comments = append(comments, mapLokaliseComment(comment))
	}
	return comments, nil
}

// AddStringComment comments on the key: Lokalise has no issues and no comment language.
func (l *lokalise) AddStringComment(ctx context.Context, ref StringRef, comment NewStringComment) (*StringComment, error) {
	if comment.Issue {
		return nil, ErrUnsupported
	}
	keyID, err := lokaliseKeyID(ref)
	if err != nil {
		return nil, err
	}
	var body struct {
		Comments []lokaliseComment `json:"comments"`
	}
	if err := l.api.AddComment(ctx, tmsapi.LokaliseProject(ref.ProjectID, ""), strconv.Itoa(keyID), comment.Text, &body); err != nil {
		return nil, refusedBy("Lokalise", err)
	}
	if len(body.Comments) == 0 {
		return nil, &ProviderError{Status: http.StatusBadGateway, Message: "Lokalise did not return the created comment."}
	}
	mapped := mapLokaliseComment(body.Comments[0])
	return &mapped, nil
}

func (l *lokalise) ResolveStringComment(context.Context, string, string) (*StringComment, error) {
	return nil, ErrUnsupported
}

func (l *lokalise) SetStringsHidden(context.Context, string, []string, bool) (int, error) {
	return 0, ErrUnsupported
}

func mapLokaliseComment(comment lokaliseComment) StringComment {
	return StringComment{
		ID:        strconv.FormatInt(comment.CommentID, 10),
		Type:      "comment",
		Text:      strings.TrimSpace(comment.Comment),
		CreatedAt: comment.AddedAt,
		Author:    trimmedPtr(&comment.AddedByEmail),
	}
}
