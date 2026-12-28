package smartling

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/locales"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

var (
	memoryExportPollInterval = time.Second
	// maxMemoryExportWait is how long to wait for Smartling to build a TMX file.
	maxMemoryExportWait = 30 * time.Minute
)

// memoryGraphQL sends one operation to the Translation Memory GraphQL API and
// decodes its result into out.
func (c *HTTPClient) memoryGraphQL(ctx context.Context, action, accountUID, operation, query string, variables map[string]any, out any) error {
	if err := c.api.MemoryQuery(ctx, accountUID, operation, query, variables, out); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	return nil
}

// exportTranslationMemory asks Smartling for a TMX file with the memory's strings
// and opens it. It returns nil when the memory has no such strings.
func (c *HTTPClient) exportTranslationMemory(ctx context.Context, req TranslationMemoryDownloadRequest) (io.ReadCloser, error) {
	response, err := c.api.ExportMemory(ctx, req.AccountUID, tmsapi.SmartlingMemoryStrings{
		MemoryUID:     req.TranslationMemoryUID,
		SourceLocale:  req.SourceLanguage,
		TargetLocales: locales.NormalizeList(req.TargetLanguages),
	}, tmsapi.SmartlingMemoryExport{
		PollInterval: memoryExportPollInterval, MaxWait: maxMemoryExportWait, HTTP: c.fileUploadHTTPClient(),
	})
	if err != nil {
		return nil, fmt.Errorf("smartling tm download: %w", err)
	}
	if response == nil {
		return nil, nil
	}
	return response.Body, nil
}

// tmxUnit is one <tu> of a TMX file.
type tmxUnit struct {
	ID       string       `xml:"tuid,attr"`
	Variants []tmxVariant `xml:"tuv"`
}

type tmxVariant struct {
	Language string  `xml:"http://www.w3.org/XML/1998/namespace lang,attr"`
	Segment  tmxText `xml:"seg"`
}

// tmxText is the text of a segment, without the inline tags in it.
type tmxText string

func (t *tmxText) UnmarshalXML(decoder *xml.Decoder, _ xml.StartElement) error {
	var text strings.Builder
	for depth := 1; depth > 0; {
		token, err := decoder.Token()
		if err != nil {
			return err
		}
		switch token := token.(type) {
		case xml.StartElement:
			depth++
		case xml.EndElement:
			depth--
		case xml.CharData:
			text.Write(token)
		}
	}
	*t = tmxText(text.String())
	return nil
}

// readTMX calls each for every unit of a TMX file, and reads it to its end.
func readTMX(r io.Reader, each func(tmxUnit)) error {
	decoder := xml.NewDecoder(r)
	for {
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("read smartling tmx file: %w", err)
		}
		start, ok := token.(xml.StartElement)
		if !ok || start.Name.Local != "tu" {
			continue
		}
		var unit tmxUnit
		if err := decoder.DecodeElement(&unit, &start); err != nil {
			return fmt.Errorf("read smartling tmx file: %w", err)
		}
		each(unit)
	}
}
