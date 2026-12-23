package tmscatalog

import (
	"context"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
)

const (
	// sourceFileTextMax is the largest file shown as text.
	sourceFileTextMax = 512 << 10
	// sourceFileReadMax is where reading a file only to learn its size stops.
	sourceFileReadMax         = 100 << 20
	sourceFilePreviewStrings  = 1000
	sourceFilePreviewMaxPages = 5
)

// SourceFile is the content of a file in the TMS. Text is nil when the file is
// too large to show. Strings stand in for a file the TMS doesn't let us download.
type SourceFile struct {
	Size      *int64       `json:"byteSize"`
	Text      *string      `json:"text"`
	Strings   []LiveString `json:"strings,omitempty"`
	Truncated bool         `json:"truncated,omitempty"`
}

// SourceFileReader is a TMS whose source files can be read back. Phrase and
// Lokalise only have the keys of a file.
type SourceFileReader interface {
	SourceFile(ctx context.Context, projectID, fileID string) (*SourceFile, error)
}

func readSourceFile(body io.Reader) (*SourceFile, error) {
	content, err := io.ReadAll(io.LimitReader(body, sourceFileTextMax+1))
	if err != nil {
		return nil, err
	}
	rest, err := io.Copy(io.Discard, io.LimitReader(body, sourceFileReadMax))
	if err != nil {
		return nil, err
	}
	size := int64(len(content)) + rest
	file := &SourceFile{}
	if size <= sourceFileReadMax {
		file.Size = &size
	}
	if size <= sourceFileTextMax {
		text := strings.TrimPrefix(strings.ToValidUTF8(string(content), "\ufffd"), "\ufeff")
		file.Text = &text
	}
	return file, nil
}

func (s *smartling) SourceFile(ctx context.Context, projectID, fileID string) (*SourceFile, error) {
	query := url.Values{"fileUri": {fileID}}
	res, err := s.do(ctx, http.MethodGet, smartlingFilesAPI+"/projects/"+url.PathEscape(projectID)+"/file?"+query.Encode(), nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = res.Body.Close() }()
	return readSourceFile(res.Body)
}

func (c *crowdin) SourceFile(ctx context.Context, projectID, fileID string) (*SourceFile, error) {
	project, projectErr := crowdinIntID(projectID, "project id")
	id, fileErr := crowdinIntID(fileID, "file id")
	if projectErr != nil || fileErr != nil {
		return nil, stringInputError("invalid_crowdin_project_or_file_id", "Crowdin project or file identifier is invalid.")
	}
	file, err := c.downloadSourceFile(ctx, project, id)
	if err == nil || ctx.Err() != nil || providerStatus(err, http.StatusUnauthorized) {
		return file, err
	}
	// Crowdin has no download for some files, such as those a CMS app added.
	preview, previewErr := c.sourceFilePreview(ctx, project, id)
	if previewErr != nil {
		return nil, previewErr
	}
	if len(preview.Strings) == 0 {
		return nil, err
	}
	return preview, nil
}

func (c *crowdin) downloadSourceFile(ctx context.Context, projectID, fileID int) (*SourceFile, error) {
	var link struct {
		Data struct {
			URL string `json:"url"`
		} `json:"data"`
	}
	if err := c.doJSON(ctx, http.MethodGet, "/projects/"+strconv.Itoa(projectID)+"/files/"+strconv.Itoa(fileID)+"/download", nil, &link); err != nil {
		return nil, err
	}
	if !safeDownloadURL(link.Data.URL, c.credentials.BaseURL) {
		return nil, &ProviderError{Status: http.StatusBadGateway, Message: "Crowdin returned a download link that can't be used"}
	}
	// The link carries its own signature, so the credentials stay out of the request.
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, link.Data.URL, nil)
	if err != nil {
		return nil, err
	}
	res, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		// Not the storage's own status: a 401 there says nothing about the connection.
		return nil, &ProviderError{Status: http.StatusBadGateway, Message: "Could not download the Crowdin file"}
	}
	return readSourceFile(res.Body)
}

func (c *crowdin) sourceFilePreview(ctx context.Context, projectID, fileID int) (*SourceFile, error) {
	preview := &SourceFile{}
	size := 0
	for range sourceFilePreviewMaxPages {
		params := url.Values{"fileId": {strconv.Itoa(fileID)}}
		items, more, err := c.stringsPage(ctx, projectID, params, len(preview.Strings), sourceFilePreviewStrings-len(preview.Strings))
		if err != nil {
			return nil, err
		}
		for _, item := range items {
			str := item.live()
			size += len(str.Key) + len(str.SourceText) + len(deref(str.Context))
			if size > sourceFileTextMax {
				preview.Truncated = true
				return preview, nil
			}
			preview.Strings = append(preview.Strings, str)
		}
		preview.Truncated = more
		if !more || len(items) == 0 || len(preview.Strings) >= sourceFilePreviewStrings {
			break
		}
	}
	return preview, nil
}

// safeDownloadURL reports whether a link from the TMS may be fetched: on the
// TMS's own host, or a public https host.
func safeDownloadURL(raw, baseURL string) bool {
	link, err := url.Parse(raw)
	if err != nil || link.Host == "" || link.User != nil {
		return false
	}
	if base, err := url.Parse(baseURL); err == nil && link.Scheme == base.Scheme && link.Host == base.Host {
		return true
	}
	host := strings.ToLower(strings.TrimSuffix(link.Hostname(), "."))
	if link.Scheme != "https" || strings.HasSuffix(host, ".localhost") || strings.HasSuffix(host, ".internal") {
		return false
	}
	if address, err := netip.ParseAddr(host); err == nil {
		address = address.Unmap()
		return address.IsGlobalUnicast() && !address.IsPrivate()
	}
	return strings.Contains(host, ".")
}
