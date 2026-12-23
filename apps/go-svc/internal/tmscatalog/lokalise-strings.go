package tmscatalog

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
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
	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, method, l.credentials.BaseURL+path, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set(l.credentials.HeaderName, l.credentials.HeaderValue)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	res, err := l.http.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode < 200 || res.StatusCode > 299 {
		return lokaliseError(res)
	}
	return json.NewDecoder(res.Body).Decode(out)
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
	if _, err := l.get(ctx, "/projects/"+url.PathEscape(projectID)+"/keys?"+query.Encode(), &body); err != nil {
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
	payload := map[string]any{"keys": []map[string]any{{
		"key_id": keyID,
		"translations": []map[string]any{{
			"language_iso": languageISO, "translation": text, "is_unverified": false, "is_reviewed": true,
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

func lokaliseCommentsPath(projectID string, keyID int) string {
	return "/projects/" + url.PathEscape(projectID) + "/keys/" + strconv.Itoa(keyID) + "/comments"
}

func (l *lokalise) StringComments(ctx context.Context, ref StringRef) ([]StringComment, error) {
	comments := []StringComment{}
	keyID, err := lokaliseKeyID(ref)
	if err != nil {
		return comments, nil
	}
	for page := 1; ; page++ {
		var body struct {
			Comments []lokaliseComment `json:"comments"`
		}
		path := fmt.Sprintf("%s?page=%d&limit=%d", lokaliseCommentsPath(ref.ProjectID, keyID), page, lokalisePageLimit)
		if _, err := l.get(ctx, path, &body); err != nil {
			if notFound(err) {
				return comments, nil
			}
			return nil, err
		}
		for _, comment := range body.Comments {
			comments = append(comments, mapLokaliseComment(comment))
		}
		if len(body.Comments) < lokalisePageLimit {
			return comments, nil
		}
	}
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
	payload := map[string]any{"comments": []map[string]string{{"comment": comment.Text}}}
	if err := l.send(ctx, http.MethodPost, lokaliseCommentsPath(ref.ProjectID, keyID), payload, &body); err != nil {
		return nil, err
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
