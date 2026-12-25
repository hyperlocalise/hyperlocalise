package transifex

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/remote"
)

// stringCatalog works with a resource without a file, whose strings the API can read, add and change.
type stringCatalog struct{ client *client }

type sourceString struct {
	Key        string            `json:"key"`
	Strings    map[string]string `json:"strings"`
	Pluralized bool              `json:"pluralized"`
}

const pluralWarning = "left out, because Transifex has a text for each plural form and sync has one for each key"

// eachString reads the source strings of the resource.
func (c *client) eachString(ctx context.Context, add func(id, key string, item sourceString)) error {
	query := url.Values{"filter[resource]": {c.resourceID()}, "limit": {"1000"}}
	err := c.list(ctx, "/resource_strings?"+query.Encode(), func(item object, _ map[string]object) error {
		var source sourceString
		if err := json.Unmarshal(item.Attributes, &source); err != nil {
			return fmt.Errorf("decode %s: %w", item.ID, err)
		}
		add(item.ID, source.Key, source)
		return nil
	})
	if err != nil {
		return fmt.Errorf("read source strings: %w", err)
	}
	return nil
}

func (s *stringCatalog) read(ctx context.Context, language string, warnings *remote.Warnings) (map[string]string, error) {
	query := url.Values{
		"filter[resource]": {s.client.resourceID()},
		"filter[language]": {languageID(language)},
		"include":          {"resource_string"},
		"limit":            {"1000"},
	}
	texts := map[string]string{}
	err := s.client.list(ctx, "/resource_translations?"+query.Encode(), func(item object, included map[string]object) error {
		var translation struct {
			Strings map[string]string `json:"strings"`
		}
		if err := json.Unmarshal(item.Attributes, &translation); err != nil {
			return fmt.Errorf("decode %s: %w", item.ID, err)
		}
		text := translation.Strings["other"]
		if text == "" {
			return nil
		}
		var source sourceString
		if err := json.Unmarshal(included[item.related("resource_string")].Attributes, &source); err != nil {
			return fmt.Errorf("decode the source of %s: %w", item.ID, err)
		}
		if source.Pluralized {
			warnings.Add("transifex_plural", pluralWarning)
			return nil
		}
		texts[source.Key] = text
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("read translations: %w", err)
	}
	return texts, nil
}

func (s *stringCatalog) write(ctx context.Context, language string, entries []storage.Entry, warnings *remote.Warnings) (map[string]bool, error) {
	ids := map[string]string{}
	sources := map[string]sourceString{}
	err := s.client.eachString(ctx, func(id, key string, item sourceString) {
		ids[key] = id
		sources[key] = item
	})
	if err != nil {
		return nil, err
	}

	var missing []storage.Entry
	for _, entry := range entries {
		if _, exists := ids[entry.Key]; exists {
			continue
		}
		if strings.TrimSpace(entry.Source) == "" {
			warnings.Add("transifex_missing_source_text", "not added to Transifex, because the source locale file does not have them")
			continue
		}
		missing = append(missing, entry)
	}
	for batch := range slices.Chunk(missing, maxBulkItems) {
		if err := s.add(ctx, batch, ids); err != nil {
			return nil, fmt.Errorf("add strings: %w", err)
		}
	}

	saved := map[string]bool{}
	var changes []object
	var keys []string
	for _, entry := range entries {
		id, exists := ids[entry.Key]
		if !exists {
			continue
		}
		source := sources[entry.Key]
		if source.Pluralized {
			warnings.Add("transifex_plural", pluralWarning)
			continue
		}
		if current := source.Strings["other"]; current != "" && entry.Source != "" && current != entry.Source {
			warnings.Add("transifex_source_differs", "the source text in Transifex is not the one in your source file. Sync only sends translations, so change it in Transifex")
		}
		attributes, err := json.Marshal(map[string]any{"strings": map[string]string{"other": entry.Value}})
		if err != nil {
			return nil, fmt.Errorf("encode %q: %w", entry.Key, err)
		}
		changes = append(changes, object{Type: "resource_translations", ID: id + ":" + languageID(language), Attributes: attributes})
		keys = append(keys, entry.Key)
	}
	for batch := range slices.Chunk(changes, maxBulkItems) {
		if _, err := s.client.call(ctx, http.MethodPatch, "/resource_translations", bulkContentType, batch, nil); err != nil {
			return saved, fmt.Errorf("save translations: %w", err)
		}
		for range batch {
			saved[keys[len(saved)]] = true
		}
	}
	return saved, nil
}

// add makes source strings, and notes their IDs.
func (s *stringCatalog) add(ctx context.Context, entries []storage.Entry, ids map[string]string) error {
	batch := make([]object, 0, len(entries))
	for _, entry := range entries {
		attributes, err := json.Marshal(map[string]any{
			"key": entry.Key, "context": "", "strings": map[string]string{"other": entry.Source}, "pluralized": false,
		})
		if err != nil {
			return fmt.Errorf("encode %q: %w", entry.Key, err)
		}
		batch = append(batch, object{Type: "resource_strings", Attributes: attributes, Relationships: map[string]relation{
			"resource": {Data: &reference{Type: "resources", ID: s.client.resourceID()}},
		}})
	}
	var made struct {
		Data []object `json:"data"`
	}
	if _, err := s.client.call(ctx, http.MethodPost, "/resource_strings", bulkContentType, batch, &made); err != nil {
		return err
	}
	for _, item := range made.Data {
		var source sourceString
		if err := json.Unmarshal(item.Attributes, &source); err != nil {
			return fmt.Errorf("decode %s: %w", item.ID, err)
		}
		ids[source.Key] = item.ID
	}
	return nil
}
