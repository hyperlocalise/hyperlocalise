package smartling

import (
	"context"
	"fmt"
	"net/url"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

var sourceStringsPageLimit = 500

// SourceStringListInput lists the source strings of one file. Smartling returns nothing without
// a file URI.
type SourceStringListInput struct {
	ProjectID string
	FileURI   string
}

// SourceString is one source string in a Smartling file.
type SourceString struct {
	Hashcode     string   `json:"hashcode"`
	Key          string   `json:"key,omitempty"`
	Variant      string   `json:"variant,omitempty"`
	Text         string   `json:"text"`
	Instructions []string `json:"instructions,omitempty"`
}

// ListSourceStrings returns every source string in the file.
func (c *HTTPClient) ListSourceStrings(ctx context.Context, in SourceStringListInput) ([]SourceString, error) {
	const action = "smartling strings list"
	projectID, fileURI := strings.TrimSpace(in.ProjectID), strings.TrimSpace(in.FileURI)
	if projectID == "" {
		return nil, fmt.Errorf("%s: project id is required", action)
	}
	if fileURI == "" {
		return nil, fmt.Errorf("%s: file uri is required", action)
	}
	type sourceString struct {
		Hashcode         string `json:"hashcode"`
		ParsedStringText string `json:"parsedStringText"`
		StringText       string `json:"stringText"`
		StringVariant    string `json:"stringVariant"`
		Keys             []struct {
			FileURI string `json:"fileUri"`
			Key     string `json:"key"`
		} `json:"keys"`
		StringInstructions []string `json:"stringInstructions"`
	}
	items, err := listItems[sourceString](ctx, c, action, tmsapi.SmartlingStrings.Project(projectID, "source-strings"),
		tmsapi.List{Query: url.Values{"fileUri": {fileURI}}, Limit: sourceStringsPageLimit})
	if err != nil {
		return nil, err
	}
	out := make([]SourceString, 0, len(items))
	for _, item := range items {
		row := SourceString{
			Hashcode: item.Hashcode, Variant: item.StringVariant,
			Text: item.ParsedStringText, Instructions: item.StringInstructions,
		}
		if row.Text == "" {
			row.Text = item.StringText
		}
		// A string shared between files has one key per file.
		for _, key := range item.Keys {
			if key.FileURI == fileURI {
				row.Key = key.Key
				break
			}
		}
		out = append(out, row)
	}
	return out, nil
}
