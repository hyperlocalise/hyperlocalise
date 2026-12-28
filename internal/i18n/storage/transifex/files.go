package transifex

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/remote"
)

// fileCatalog works with a resource that comes from a JSON file. It moves whole files, because the
// documentation doesn't say how the API escapes the texts of such a resource.
type fileCatalog struct{ client *client }

func (f *fileCatalog) read(ctx context.Context, language string, _ *remote.Warnings) (map[string]string, error) {
	// The default mode puts the source text where a translation is missing.
	address, err := f.client.startJob(ctx, "resource_translations_async_downloads", language, map[string]any{
		"content_encoding": "text", "file_type": "default", "mode": "onlytranslated",
	})
	if err != nil {
		return nil, fmt.Errorf("download file: %w", err)
	}
	if address == "" {
		return nil, fmt.Errorf("download file: Transifex gave no address")
	}
	data, err := f.client.fetchFile(ctx, address)
	if err != nil {
		return nil, fmt.Errorf("download file: %w", err)
	}
	var texts map[string]string
	if err := json.Unmarshal(data, &texts); err != nil {
		return nil, fmt.Errorf("the resource is not a flat JSON file, with a text for each key: %w", err)
	}
	return texts, nil
}

func (f *fileCatalog) write(ctx context.Context, language string, entries []storage.Entry, warnings *remote.Warnings) (map[string]bool, error) {
	known := map[string]bool{}
	err := f.client.eachString(ctx, func(_, key string, _ sourceString) {
		known[unescapeKey(key)] = true
	})
	if err != nil {
		return nil, err
	}
	// The documentation doesn't say what happens to translations that a file leaves out, so the file
	// has them all.
	texts, err := f.read(ctx, language, warnings)
	if err != nil {
		return nil, err
	}
	content := map[string]string{}
	for key, text := range texts {
		if strings.TrimSpace(text) != "" {
			content[key] = text
		}
	}
	saved := map[string]bool{}
	for _, entry := range entries {
		if !known[entry.Key] {
			warnings.Add("transifex_missing_string", "not sent, because the resource's source file in Transifex does not have them. Upload the new source file there first")
			continue
		}
		content[entry.Key] = entry.Value
		saved[entry.Key] = true
	}
	if len(saved) == 0 {
		return nil, nil
	}
	encoded, err := json.Marshal(content)
	if err != nil {
		return nil, fmt.Errorf("encode file: %w", err)
	}
	_, err = f.client.startJob(ctx, "resource_translations_async_uploads", language, map[string]any{
		"content": string(encoded), "content_encoding": "text", "file_type": "default",
	})
	if err != nil {
		return nil, fmt.Errorf("upload file: %w", err)
	}
	return saved, nil
}

// unescapeKey turns the key of a string into the one in the JSON file: Transifex joins the keys of
// nested objects with dots, and escapes the dots and backslashes that a key has itself. See
// https://github.com/transifex/openformats, openformats/formats/json.py.
func unescapeKey(key string) string {
	return strings.NewReplacer(`\\`, `\`, `\.`, `.`).Replace(key)
}
