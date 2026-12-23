package lokalise

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const (
	maxLokaliseUploadFileBytes    = 20 << 20
	maxLokaliseUploadResponseBody = 1 << 20
)

// SourceUploadInput describes one Lokalise source file import.
type SourceUploadInput struct {
	ProjectID           string
	SourceLocale        string
	FilePath            string
	FileFormat          string
	Branch              string
	Tags                []string
	ConvertPlaceholders bool
	ReplaceModified     bool
	DistinguishByFile   bool
	ApplyTM             bool
	SkipDetectLangISO   bool
}

// TranslationUploadInput describes one Lokalise translation file import.
type TranslationUploadInput struct {
	ProjectID           string
	TargetLocale        string
	FilePath            string
	FileFormat          string
	Branch              string
	Tags                []string
	ConvertPlaceholders bool
	ReplaceModified     bool
	DistinguishByFile   bool
	ApplyTM             bool
}

// SourceUploadResult is the normalized subset of Lokalise's queued import response.
type SourceUploadResult struct {
	ProcessID string
	Type      string
	Status    string
	Message   string
}

// TranslationUploadResult is the queued import process for a translation file.
type TranslationUploadResult = SourceUploadResult

type lokaliseFileUploadRequest struct {
	Data     string   `json:"data"`
	Filename string   `json:"filename"`
	LangISO  string   `json:"lang_iso"`
	Format   string   `json:"format,omitempty"`
	Tags     []string `json:"tags,omitempty"`
	// Translation uploads always send this so Lokalise cannot default it to true.
	// Source uploads omit false so existing --convert-placeholders-off behavior stays Lokalise's default.
	ConvertPlaceholders *bool `json:"convert_placeholders,omitempty"`
	ReplaceModified     bool  `json:"replace_modified,omitempty"`
	DistinguishByFile   bool  `json:"distinguish_by_file,omitempty"`
	ApplyTM             bool  `json:"apply_tm,omitempty"`
	SkipDetectLangISO   bool  `json:"skip_detect_lang_iso,omitempty"`
	Queue               bool  `json:"queue"`
}

type lokaliseFileUploadResponse struct {
	Process struct {
		ID      string `json:"process_id"`
		Type    string `json:"type"`
		Status  string `json:"status"`
		Message string `json:"message"`
	} `json:"process"`
}

type lokaliseFileUploadInput struct {
	ProjectID           string
	Locale              string
	FilePath            string
	FileFormat          string
	Branch              string
	Tags                []string
	ConvertPlaceholders bool
	ReplaceModified     bool
	DistinguishByFile   bool
	ApplyTM             bool
	SkipDetectLangISO   bool
}

// UploadSourceFile imports a source file into Lokalise and returns the queued import process.
func (c *HTTPClient) UploadSourceFile(ctx context.Context, in SourceUploadInput) (SourceUploadResult, error) {
	return c.uploadLocalizationFile(ctx, lokaliseFileUploadInput{
		ProjectID:           in.ProjectID,
		Locale:              in.SourceLocale,
		FilePath:            in.FilePath,
		FileFormat:          in.FileFormat,
		Branch:              in.Branch,
		Tags:                in.Tags,
		ConvertPlaceholders: in.ConvertPlaceholders,
		ReplaceModified:     in.ReplaceModified,
		DistinguishByFile:   in.DistinguishByFile,
		ApplyTM:             in.ApplyTM,
		SkipDetectLangISO:   in.SkipDetectLangISO,
	}, "source")
}

// UploadTranslationFile imports a translation file into Lokalise and returns the queued import process.
// It always skips filename language detection so --target-locale wins over names like en.json.
func (c *HTTPClient) UploadTranslationFile(ctx context.Context, in TranslationUploadInput) (TranslationUploadResult, error) {
	return c.uploadLocalizationFile(ctx, lokaliseFileUploadInput{
		ProjectID:           in.ProjectID,
		Locale:              in.TargetLocale,
		FilePath:            in.FilePath,
		FileFormat:          in.FileFormat,
		Branch:              in.Branch,
		Tags:                in.Tags,
		ConvertPlaceholders: in.ConvertPlaceholders,
		ReplaceModified:     in.ReplaceModified,
		DistinguishByFile:   in.DistinguishByFile,
		ApplyTM:             in.ApplyTM,
		SkipDetectLangISO:   true,
	}, "translation")
}

func (c *HTTPClient) uploadLocalizationFile(ctx context.Context, in lokaliseFileUploadInput, kind string) (SourceUploadResult, error) {
	op := "lokalise " + kind + " upload"
	if c == nil || c.httpClient == nil {
		return SourceUploadResult{}, fmt.Errorf("%s: client is nil", op)
	}
	if strings.TrimSpace(in.ProjectID) == "" {
		return SourceUploadResult{}, fmt.Errorf("%s: project id is required", op)
	}
	if strings.TrimSpace(in.Locale) == "" {
		if kind == "translation" {
			return SourceUploadResult{}, fmt.Errorf("%s: target locale is required", op)
		}
		return SourceUploadResult{}, fmt.Errorf("%s: source locale is required", op)
	}
	if strings.TrimSpace(in.FilePath) == "" {
		return SourceUploadResult{}, fmt.Errorf("%s: file path is required", op)
	}
	format, err := resolveLokaliseUploadFormat(in.FilePath, in.FileFormat, op)
	if err != nil {
		return SourceUploadResult{}, err
	}

	file, statErr := os.Open(in.FilePath)
	if statErr != nil {
		return SourceUploadResult{}, fmt.Errorf("%s: open file %q: %w", op, in.FilePath, statErr)
	}
	defer func() {
		_ = file.Close()
	}()
	info, statErr := file.Stat()
	if statErr != nil {
		return SourceUploadResult{}, fmt.Errorf("%s: stat file %q: %w", op, in.FilePath, statErr)
	}
	if info.Size() > maxLokaliseUploadFileBytes {
		return SourceUploadResult{}, fmt.Errorf("%s: file %q exceeds maximum upload size (%d bytes)", op, in.FilePath, maxLokaliseUploadFileBytes)
	}
	content, err := io.ReadAll(io.LimitReader(file, maxLokaliseUploadFileBytes+1))
	if err != nil {
		return SourceUploadResult{}, fmt.Errorf("%s: read file %q: %w", op, in.FilePath, err)
	}
	if len(content) > maxLokaliseUploadFileBytes {
		return SourceUploadResult{}, fmt.Errorf("%s: file %q exceeds maximum upload size (%d bytes)", op, in.FilePath, maxLokaliseUploadFileBytes)
	}
	req := lokaliseFileUploadRequest{
		Data:                base64.StdEncoding.EncodeToString(content),
		Filename:            filepath.Base(in.FilePath),
		LangISO:             strings.TrimSpace(in.Locale),
		Format:              format,
		Tags:                normalizeLokaliseUploadTags(in.Tags),
		ConvertPlaceholders: lokaliseConvertPlaceholdersValue(kind, in.ConvertPlaceholders),
		ReplaceModified:     in.ReplaceModified,
		DistinguishByFile:   in.DistinguishByFile,
		ApplyTM:             in.ApplyTM,
		SkipDetectLangISO:   in.SkipDetectLangISO,
		Queue:               true,
	}

	var out lokaliseFileUploadResponse
	redirect, err := c.queueUpload(ctx, tmsapi.LokaliseProject(in.ProjectID, in.Branch, "files", "upload"), req, &out)
	if err != nil {
		return SourceUploadResult{}, fmt.Errorf("%s %q: %w", op, in.FilePath, err)
	}
	if strings.TrimSpace(out.Process.ID) == "" {
		if redirect != "" {
			return SourceUploadResult{}, fmt.Errorf("%s %q: 302 queued response missing process id location=%s", op, in.FilePath, redirect)
		}
		return SourceUploadResult{}, fmt.Errorf("%s %q: response missing process id", op, in.FilePath)
	}
	return SourceUploadResult{
		ProcessID: strings.TrimSpace(out.Process.ID),
		Type:      strings.TrimSpace(out.Process.Type),
		Status:    strings.TrimSpace(out.Process.Status),
		Message:   strings.TrimSpace(out.Process.Message),
	}, nil
}

// queueUpload starts an upload. Lokalise can answer 302 with the queued process in
// the body, and then queueUpload returns where the redirect points.
func (c *HTTPClient) queueUpload(ctx context.Context, path string, payload, out any) (redirect string, err error) {
	resp, err := c.tms.Do(ctx, tmsapi.Request{
		Method:  http.MethodPost,
		Path:    path,
		JSON:    payload,
		Header:  http.Header{"Accept": {"application/json"}},
		HTTP:    withoutRedirects(c.httpClient),
		Accepts: func(status int) bool { return status == http.StatusFound },
	})
	if err != nil {
		return "", err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusFound {
		redirect = strings.TrimSpace(resp.Header.Get("Location"))
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxLokaliseUploadResponseBody)).Decode(out); err != nil {
		return redirect, fmt.Errorf("decode queued process, status=%d location=%s: %w", resp.StatusCode, redirect, err)
	}
	return redirect, nil
}

func withoutRedirects(client *http.Client) *http.Client {
	cloned := *client
	cloned.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return &cloned
}

func resolveLokaliseUploadFormat(path, override, op string) (string, error) {
	if trimmed := strings.TrimSpace(override); trimmed != "" {
		return strings.TrimPrefix(strings.ToLower(trimmed), "."), nil
	}
	ext := strings.TrimPrefix(strings.ToLower(filepath.Ext(path)), ".")
	if ext == "" {
		return "", fmt.Errorf("%s: could not determine file format for %q: no file extension and no format override provided", op, path)
	}
	return ext, nil
}

func lokaliseConvertPlaceholdersValue(kind string, convert bool) *bool {
	if kind != "translation" && !convert {
		return nil
	}
	value := convert
	return &value
}

func normalizeLokaliseUploadTags(tags []string) []string {
	out := make([]string, 0, len(tags))
	seen := make(map[string]struct{}, len(tags))
	for _, tag := range tags {
		for _, part := range strings.Split(tag, ",") {
			trimmed := strings.TrimSpace(part)
			if trimmed == "" {
				continue
			}
			if _, ok := seen[trimmed]; ok {
				continue
			}
			seen[trimmed] = struct{}{}
			out = append(out, trimmed)
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}
