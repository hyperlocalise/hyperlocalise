// Package storybookcapture captures Storybook stories as HTML preview bundles.
//
// The browser work is done by runner.mjs, which this package starts with Node.js. It uses
// the Playwright of the project it runs in, so the CLI does not ship a browser. Every bundle
// the runner writes goes through the validator the server uses (internal/previewbundle), so
// a capture that would be refused is reported here, and only sanitized content is kept.
package storybookcapture

import (
	"archive/zip"
	"bufio"
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/gobwas/glob"
	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/previewcapture"
)

//go:embed runner.mjs
var runnerScript []byte

const (
	maxIndexBytes = 64 << 20
	maxEventBytes = 4 << 20
	// stopDelay is how long the runner has to close its browser once it is told to stop.
	stopDelay = 10 * time.Second
	// apiKeyEnv is not passed to the runner, which has no use for it.
	apiKeyEnv = "HYPERLOCALISE_API_KEY"
)

// Story is an entry of Storybook's index.
type Story struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Name  string `json:"name"`
}

// Problem is something about a capture its author should know. The capture is still usable.
type Problem struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// Capture is one story at one viewport, locale and variant.
type Capture struct {
	StoryID  string
	Manifest previewbundle.Manifest
	Digest   string
	// Archive is the sanitized bundle.
	Archive []byte
	// FitHeight is set when the story names no height, so its content decided it.
	FitHeight bool
	Problems  []Problem
}

// Failure is a story, or one of its captures, that could not be captured.
type Failure struct {
	StoryID string
	// Target names the capture that failed, such as "fr 375px dark". It is empty when the
	// whole story failed.
	Target  string
	Code    string
	Message string
}

// Handler receives results as they arrive, one at a time.
type Handler struct {
	Captured func(Capture) error
	// Skipped is called with the reason `disabled` or `no_strings`.
	Skipped func(storyID, reason string) error
	Failed  func(Failure) error
}

// Options configure a run.
type Options struct {
	// URL is where Storybook is served.
	URL string
	// ProjectDir is the folder whose Playwright is used.
	ProjectDir string
	// BrowserPath is a Chromium to use instead of Playwright's own.
	BrowserPath string
	Concurrency int
	// Timeout limits each wait for a story: until it has rendered, and until it is stable.
	Timeout    time.Duration
	CapturedAt time.Time
	// Stderr receives what the runner prints.
	Stderr io.Writer
}

// Filter picks stories by ID, title, or title and name, such as "checkout--*" or
// "Components/Button/*". Case does not matter.
type Filter struct {
	include, exclude []*glob.Pattern
}

// NewFilter compiles the patterns. No include pattern means every story.
func NewFilter(include, exclude []string) (Filter, error) {
	compile := func(patterns []string) ([]*glob.Pattern, error) {
		compiled := make([]*glob.Pattern, 0, len(patterns))
		for _, pattern := range patterns {
			g, err := glob.Compile(strings.ToLower(strings.TrimSpace(pattern)))
			if err != nil {
				return nil, fmt.Errorf("story pattern %q: %w", pattern, err)
			}
			compiled = append(compiled, g)
		}
		return compiled, nil
	}
	var filter Filter
	var err error
	if filter.include, err = compile(include); err != nil {
		return Filter{}, err
	}
	filter.exclude, err = compile(exclude)
	return filter, err
}

func (f Filter) matches(story Story) bool {
	names := []string{strings.ToLower(story.ID), strings.ToLower(story.Title), strings.ToLower(story.Title + "/" + story.Name)}
	any := func(patterns []*glob.Pattern) bool {
		return slices.ContainsFunc(patterns, func(g *glob.Pattern) bool { return slices.ContainsFunc(names, g.Match) })
	}
	return (len(f.include) == 0 || any(f.include)) && !any(f.exclude)
}

// Discover lists the stories of a running or static Storybook that the filter picks, sorted
// by ID. Docs pages and the tests inside stories are left out.
func Discover(ctx context.Context, client *http.Client, storybookURL string, filter Filter) ([]Story, error) {
	base, err := url.Parse(storybookURL)
	if err != nil || (base.Scheme != "http" && base.Scheme != "https") || base.Host == "" {
		return nil, fmt.Errorf("storybook URL %q must start with http:// or https://", storybookURL)
	}
	index := base.JoinPath("index.json").String()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, index, nil)
	if err != nil {
		return nil, err
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("open Storybook at %s: %w", base.Redacted(), err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("storybook has no index.json at %s: %s", base.Redacted(), resp.Status)
	}
	var body struct {
		Entries map[string]struct {
			Story
			Type    string `json:"type"`
			Subtype string `json:"subtype"`
		} `json:"entries"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxIndexBytes)).Decode(&body); err != nil {
		return nil, fmt.Errorf("read Storybook's index.json: %w", err)
	}
	stories := make([]Story, 0, len(body.Entries))
	for _, entry := range body.Entries {
		if entry.Type != "story" || entry.Subtype == "test" || !filter.matches(entry.Story) {
			continue
		}
		stories = append(stories, entry.Story)
	}
	slices.SortFunc(stories, func(a, b Story) int { return strings.Compare(a.ID, b.ID) })
	return stories, nil
}

type runnerConfig struct {
	URL         string  `json:"url"`
	ProjectDir  string  `json:"projectDir"`
	OutputDir   string  `json:"outputDir"`
	PageCapture string  `json:"pageCapture"`
	BrowserPath string  `json:"browserPath,omitempty"`
	Stories     []Story `json:"stories"`
	Concurrency int     `json:"concurrency"`
	TimeoutMs   int64   `json:"timeoutMs"`
	CapturedAt  string  `json:"capturedAt"`
}

type runnerEvent struct {
	Type      string    `json:"type"`
	StoryID   string    `json:"storyId"`
	Reason    string    `json:"reason"`
	Code      string    `json:"code"`
	Message   string    `json:"message"`
	Directory string    `json:"directory"`
	FitHeight bool      `json:"fitHeight"`
	Problems  []Problem `json:"problems"`
	Target    *struct {
		Locale  string `json:"locale"`
		Variant string `json:"variant"`
		Width   int    `json:"width"`
	} `json:"target"`
}

// Run captures the stories. It returns an error when the run itself cannot go on; a story
// that fails is reported to the handler and the others are still captured.
func Run(ctx context.Context, options Options, stories []Story, handler Handler) error {
	node, err := exec.LookPath("node")
	if err != nil {
		return errors.New("capturing Storybook needs Node.js: install it and make sure node is on PATH")
	}
	work, err := os.MkdirTemp("", "hyperlocalise-previews-")
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(work) }()
	config := runnerConfig{
		URL: options.URL, ProjectDir: options.ProjectDir, OutputDir: filepath.Join(work, "captures"),
		PageCapture: filepath.Join(work, "page-capture.mjs"), BrowserPath: options.BrowserPath,
		Stories: stories, Concurrency: max(options.Concurrency, 1), TimeoutMs: options.Timeout.Milliseconds(),
		CapturedAt: options.CapturedAt.UTC().Format(time.RFC3339Nano),
	}
	runner := filepath.Join(work, "runner.mjs")
	for path, content := range map[string][]byte{runner: runnerScript, config.PageCapture: previewcapture.PageCaptureScript} {
		if err := os.WriteFile(path, content, 0o600); err != nil {
			return err
		}
	}
	input, err := json.Marshal(config)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	cmd := exec.CommandContext(ctx, node, runner)
	cmd.Dir = options.ProjectDir
	cmd.Env = slices.DeleteFunc(os.Environ(), func(entry string) bool { return strings.HasPrefix(entry, apiKeyEnv+"=") })
	cmd.Stdin = bytes.NewReader(input)
	cmd.Stderr = options.Stderr
	cmd.WaitDelay = stopDelay
	if runtime.GOOS != "windows" {
		cmd.Cancel = func() error { return cmd.Process.Signal(os.Interrupt) }
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("start node: %w", err)
	}
	finished, readErr := readEvents(stdout, handler)
	if readErr != nil {
		cancel()
	}
	waitErr := cmd.Wait()
	switch {
	case readErr != nil:
		return readErr
	case waitErr != nil:
		return fmt.Errorf("storybook capture stopped: %w", waitErr)
	case !finished:
		return errors.New("storybook capture stopped before it was done")
	}
	return nil
}

// readEvents passes the runner's results on and reports whether it finished.
func readEvents(r io.Reader, handler Handler) (bool, error) {
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 0, 64<<10), maxEventBytes)
	for scanner.Scan() {
		var event runnerEvent
		if err := json.Unmarshal(scanner.Bytes(), &event); err != nil {
			return false, fmt.Errorf("read capture result: %w", err)
		}
		var err error
		switch event.Type {
		case "capture":
			err = handleCapture(event, handler)
		case "skipped":
			err = handler.Skipped(event.StoryID, event.Reason)
		case "failed":
			failure := Failure{StoryID: event.StoryID, Code: event.Code, Message: event.Message}
			if target := event.Target; target != nil {
				failure.Target = strings.TrimSpace(fmt.Sprintf("%s %dpx %s", target.Locale, target.Width, target.Variant))
			}
			err = handler.Failed(failure)
		case "fatal":
			return false, errors.New(event.Message)
		case "done":
			return true, nil
		}
		if err != nil {
			return false, err
		}
	}
	return false, scanner.Err()
}

func handleCapture(event runnerEvent, handler Handler) error {
	raw, err := zipDirectory(event.Directory)
	if err != nil {
		return err
	}
	// The files are in the archive now, and a large Storybook has thousands of captures.
	if err := os.RemoveAll(event.Directory); err != nil {
		return err
	}
	capture, err := newCapture(raw)
	var invalid *previewbundle.ValidationError
	if errors.As(err, &invalid) {
		messages := make([]string, len(invalid.Problems))
		for i, problem := range invalid.Problems {
			messages[i] = problem.Message
		}
		return handler.Failed(Failure{StoryID: event.StoryID, Code: invalid.Problems[0].Code, Message: strings.Join(messages, "; ")})
	}
	if err != nil {
		return err
	}
	capture.StoryID, capture.FitHeight, capture.Problems = event.StoryID, event.FitHeight, event.Problems
	return handler.Captured(capture)
}

// newCapture sanitizes a bundle and reads the sanitized copy back, so the digest is that of
// the bytes a person gets and the server receives.
func newCapture(raw []byte) (Capture, error) {
	limits := previewbundle.DefaultLimits()
	first, err := previewbundle.Validate(raw, limits)
	if err != nil {
		return Capture{}, err
	}
	archive, err := first.Archive()
	if err != nil {
		return Capture{}, err
	}
	result, err := previewbundle.Validate(archive, limits)
	if err != nil {
		return Capture{}, err
	}
	return Capture{Manifest: result.Manifest, Digest: result.Digest, Archive: archive}, nil
}

func zipDirectory(directory string) ([]byte, error) {
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	err := filepath.WalkDir(directory, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		name, err := filepath.Rel(directory, path)
		if err != nil {
			return err
		}
		content, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		// Stored, because this archive is only read back.
		file, err := writer.CreateHeader(&zip.FileHeader{Name: filepath.ToSlash(name), Method: zip.Store})
		if err != nil {
			return err
		}
		_, err = file.Write(content)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("package capture: %w", err)
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}
