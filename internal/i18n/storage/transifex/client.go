package transifex

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/remote"
)

const (
	apiBaseURL = "https://rest.api.transifex.com"

	contentType     = "application/vnd.api+json"
	bulkContentType = `application/vnd.api+json;profile="bulk"`

	// maxBulkItems is Transifex's limit for one request.
	maxBulkItems = 150
)

type client struct {
	cfg  Config
	http *remote.Client
}

func newClient(cfg Config, baseURL string) *client {
	header := http.Header{"Authorization": {"Bearer " + cfg.APIToken}, "Accept": {contentType}}
	return &client{cfg: cfg, http: remote.NewClient(baseURL, header, time.Duration(cfg.TimeoutSeconds)*time.Second)}
}

func (c *client) projectID() string {
	return "o:" + c.cfg.Organization + ":p:" + c.cfg.Project
}

func (c *client) resourceID() string { return c.projectID() + ":r:" + c.cfg.Resource }

func languageID(code string) string { return "l:" + code }

// object is a resource of JSON:API, the shape of all of Transifex's data.
type object struct {
	Type          string              `json:"type"`
	ID            string              `json:"id,omitempty"`
	Attributes    json.RawMessage     `json:"attributes,omitempty"`
	Relationships map[string]relation `json:"relationships,omitempty"`
}

type relation struct {
	Data *reference `json:"data"`
}

type reference struct {
	Type string `json:"type"`
	ID   string `json:"id"`
}

func (o object) related(name string) string {
	if data := o.Relationships[name].Data; data != nil {
		return data.ID
	}
	return ""
}

func (c *client) call(ctx context.Context, method, path, contentType string, in, out any) (remote.Response, error) {
	var body []byte
	if in != nil {
		encoded, err := json.Marshal(map[string]any{"data": in})
		if err != nil {
			return remote.Response{}, fmt.Errorf("encode request: %w", err)
		}
		body = encoded
	}
	response, err := c.http.Do(ctx, method, path, contentType, body)
	if err != nil || out == nil || response.Location != "" {
		return response, err
	}
	if err := json.Unmarshal(response.Body, out); err != nil {
		return response, fmt.Errorf("decode response: %w", err)
	}
	return response, nil
}

// list calls add for each object of a collection, with the objects that the page includes.
func (c *client) list(ctx context.Context, path string, add func(item object, included map[string]object) error) error {
	seen := map[string]bool{}
	for path != "" {
		if seen[path] {
			return errors.New("the server repeats a page")
		}
		seen[path] = true
		var page struct {
			Data     []object `json:"data"`
			Included []object `json:"included"`
			Links    struct {
				Next string `json:"next"`
			} `json:"links"`
		}
		if _, err := c.call(ctx, http.MethodGet, path, contentType, nil, &page); err != nil {
			return err
		}
		included := make(map[string]object, len(page.Included))
		for _, item := range page.Included {
			included[item.ID] = item
		}
		for _, item := range page.Data {
			if err := add(item, included); err != nil {
				return err
			}
		}
		next, err := c.http.NextPath(page.Links.Next)
		if err != nil {
			return err
		}
		path = next
	}
	return nil
}

func (c *client) resourceFormat(ctx context.Context) (string, error) {
	var answer struct {
		Data object `json:"data"`
	}
	if _, err := c.call(ctx, http.MethodGet, "/resources/"+c.resourceID(), contentType, nil, &answer); err != nil {
		return "", fmt.Errorf("read resource %s: %w", c.resourceID(), err)
	}
	return answer.Data.related("i18n_format"), nil
}

// languages returns the codes of the project's target languages, such as pt_BR.
func (c *client) languages(ctx context.Context) ([]string, error) {
	var codes []string
	err := c.list(ctx, "/projects/"+c.projectID()+"/languages", func(item object, _ map[string]object) error {
		codes = append(codes, strings.TrimPrefix(item.ID, "l:"))
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("read languages: %w", err)
	}
	return codes, nil
}

type jobStatus struct {
	Status string `json:"status"`
	Errors []struct {
		Code   string `json:"code"`
		Detail string `json:"detail"`
	} `json:"errors"`
}

// startJob starts a file download or upload, and returns where it ended: the address of the file for
// a download, nothing for an upload.
func (c *client) startJob(ctx context.Context, kind, language string, attributes any) (string, error) {
	encoded, err := json.Marshal(attributes)
	if err != nil {
		return "", fmt.Errorf("encode request: %w", err)
	}
	job := object{Type: kind, Attributes: encoded, Relationships: map[string]relation{
		"resource": {Data: &reference{Type: "resources", ID: c.resourceID()}},
		"language": {Data: &reference{Type: "languages", ID: languageID(language)}},
	}}
	var started struct {
		Data object `json:"data"`
	}
	if _, err := c.call(ctx, http.MethodPost, "/"+kind, contentType, job, &started); err != nil {
		return "", err
	}
	if started.Data.ID == "" {
		return "", errors.New("the answer has no job ID")
	}

	for range c.cfg.MaxPolls {
		timer := time.NewTimer(time.Duration(c.cfg.PollIntervalMS) * time.Millisecond)
		select {
		case <-ctx.Done():
			timer.Stop()
			return "", ctx.Err()
		case <-timer.C:
		}
		var current struct {
			Data object `json:"data"`
		}
		response, err := c.call(ctx, http.MethodGet, "/"+kind+"/"+url.PathEscape(started.Data.ID), contentType, nil, &current)
		if err != nil {
			return "", err
		}
		if response.Location != "" {
			return response.Location, nil
		}
		var status jobStatus
		if err := json.Unmarshal(current.Data.Attributes, &status); err != nil {
			return "", fmt.Errorf("decode job: %w", err)
		}
		switch status.Status {
		case "succeeded":
			return "", nil
		case "failed":
			details := make([]string, 0, len(status.Errors))
			for _, item := range status.Errors {
				details = append(details, item.Code+": "+item.Detail)
			}
			return "", fmt.Errorf("transifex could not do it: %s", strings.Join(details, "; "))
		}
	}
	return "", fmt.Errorf("transifex is still working on a file after %d checks. Try again later, or raise maxPolls", c.cfg.MaxPolls)
}

// fetchFile gets a file from the storage that Transifex names. The token stays out of it.
func (c *client) fetchFile(ctx context.Context, address string) ([]byte, error) {
	files := remote.NewClient(address, nil, time.Duration(c.cfg.TimeoutSeconds)*time.Second)
	response, err := files.Do(ctx, http.MethodGet, "", "", nil)
	if err != nil {
		return nil, err
	}
	if response.Location != "" {
		return nil, errors.New("the file is not where Transifex said")
	}
	return response.Body, nil
}
