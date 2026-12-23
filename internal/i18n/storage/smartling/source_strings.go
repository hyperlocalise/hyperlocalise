package smartling

import (
	"context"
	"fmt"
	"net/url"
	"strconv"
	"strings"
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
	token, err := c.accessToken(ctx)
	if err != nil {
		return nil, err
	}

	query := url.Values{"fileUri": {fileURI}, "limit": {strconv.Itoa(sourceStringsPageLimit)}}
	out := make([]SourceString, 0)
	for offset := 0; ; offset += sourceStringsPageLimit {
		query.Set("offset", strconv.Itoa(offset))
		endpoint := fmt.Sprintf("%s/projects/%s/source-strings?%s", c.stringsBaseURL, url.PathEscape(projectID), query.Encode())
		var envelope smartlingDataEnvelope
		if err := c.getJSON(ctx, endpoint, token, &envelope); err != nil {
			return nil, fmt.Errorf("%s: %w", action, err)
		}
		var payload struct {
			Items []struct {
				Hashcode         string `json:"hashcode"`
				ParsedStringText string `json:"parsedStringText"`
				StringText       string `json:"stringText"`
				StringVariant    string `json:"stringVariant"`
				Keys             []struct {
					FileURI string `json:"fileUri"`
					Key     string `json:"key"`
				} `json:"keys"`
				StringInstructions []string `json:"stringInstructions"`
			} `json:"items"`
		}
		if err := decodeSmartlingData(envelope, action, &payload); err != nil {
			return nil, err
		}
		for _, item := range payload.Items {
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
		if len(payload.Items) < sourceStringsPageLimit {
			return out, nil
		}
	}
}
