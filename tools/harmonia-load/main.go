// Command harmonia-load holds many Harmonia connections open and edits through them, so a deploy
// can be tried under load. At the end it checks that every client holds what the server has, that
// no change arrived twice, and that every edit was answered. It writes real translations: point it
// at a test project. See docs/contributing/harmonia.mdx.
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"maps"
	"os"
	"os/signal"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaclient"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
)

const (
	rampInterval   = 5 * time.Millisecond
	reportInterval = 10 * time.Second
	settleTimeout  = time.Minute
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	if err := run(ctx); err != nil {
		fmt.Fprintln(os.Stderr, "harmonia-load: "+err.Error())
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	url := flag.String("url", "http://localhost:8082", "address of the service")
	tokens := flag.String("tokens", "", "file with one session access token per line; clients share them in turn")
	clients := flag.Int("clients", 20, "connections to hold (a person may have 32 on one task)")
	editEvery := flag.Duration("edit-every", 2*time.Second, "how often each client saves")
	duration := flag.Duration("duration", 3*time.Minute, "how long to edit; keep it inside the tokens' lifetime")
	scope := &harmoniav1.Scope{}
	flag.StringVar(&scope.OrganizationId, "organization", "", "organization id")
	flag.StringVar(&scope.ProjectId, "project", "", "project id")
	flag.StringVar(&scope.Branch, "branch", "main", "branch")
	flag.StringVar(&scope.FileId, "file", "", "source file id")
	flag.StringVar(&scope.Locale, "locale", "", "target locale")
	flag.Parse()
	if *clients < 1 || *editEvery <= 0 {
		return errors.New("-clients and -edit-every must be positive")
	}
	if scope.OrganizationId == "" || scope.ProjectId == "" || scope.FileId == "" || scope.Locale == "" {
		return errors.New("-organization, -project, -file and -locale are required")
	}
	accessTokens, err := readTokens(*tokens)
	if err != nil {
		return err
	}
	newClient := func(i int) *harmoniaclient.Client {
		return harmoniaclient.New(harmoniaclient.Options{
			URL: func() string { return *url }, Token: accessTokens[i%len(accessTokens)], Scope: scope,
		})
	}

	running, cancel := context.WithCancel(ctx)
	var group sync.WaitGroup
	defer group.Wait()
	defer cancel()
	editing, stopEditing := context.WithTimeout(running, *duration)
	defer stopEditing()
	fleet := make([]*harmoniaclient.Client, *clients)
	for i := range fleet {
		fleet[i] = newClient(i)
		group.Go(func() { fleet[i].Run(running) })
		group.Go(func() { edit(editing, fleet[i], i, *editEvery) })
		time.Sleep(rampInterval)
	}
	for editing.Err() == nil {
		select {
		case <-editing.Done():
		case <-time.After(reportInterval):
			fmt.Println(summary(fleet))
		}
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}

	// A client without history is what the server has.
	reference := newClient(0)
	group.Go(func() { reference.Run(running) })
	err = errors.Join(settle(ctx, fleet, reference), saved(fleet))
	fmt.Println(summary(fleet))
	if err == nil {
		fmt.Println("ok: every client has what the server has")
	}
	return err
}

// edit saves to one string per client, so clients conflict only when there are more of them than
// strings. A conflict is counted as rejected and is not a failure.
func edit(ctx context.Context, client *harmoniaclient.Client, i int, every time.Duration) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for n := 1; ; n++ {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		if keys := client.Keys(); client.Ready() && len(keys) > 0 && client.Pending() == 0 {
			client.Save(ctx, keys[i%len(keys)], fmt.Sprintf("load test %d.%d", i, n))
		}
	}
}

// settle waits until every edit is answered and every client agrees with reference.
func settle(ctx context.Context, fleet []*harmoniaclient.Client, reference *harmoniaclient.Client) error {
	deadline := time.Now().Add(settleTimeout)
	for {
		pending, behind, duplicates := 0, 0, 0
		want := reference.Rows()
		for _, client := range fleet {
			pending += client.Pending()
			duplicates += client.Stats().Duplicates
			if !client.Ready() || !maps.Equal(client.Rows(), want) {
				behind++
			}
		}
		if duplicates > 0 {
			return fmt.Errorf("%d changes arrived twice", duplicates)
		}
		if reference.Ready() && pending == 0 && behind == 0 {
			return nil
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("after %s, %d edits have no answer and %d clients differ from the server", settleTimeout, pending, behind)
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Second):
		}
	}
}

// saved fails a run in which no edit was applied: it says nothing about saving during a deploy.
func saved(fleet []*harmoniaclient.Client) error {
	rejected, reason := 0, ""
	for _, client := range fleet {
		stats := client.Stats()
		if stats.Applied > 0 {
			return nil
		}
		rejected += stats.Rejected
		if stats.LastRejection != "" {
			reason = stats.LastRejection
		}
	}
	if rejected == 0 {
		return errors.New("no edit was sent: check that the file has strings and that clients connect")
	}
	return fmt.Errorf("the server refused all %d edits, the last one with %s: use people who may translate this file, and at least as many strings as clients",
		rejected, reason)
}

func summary(fleet []*harmoniaclient.Client) string {
	var total harmoniaclient.Stats
	pending := 0
	for _, client := range fleet {
		stats := client.Stats()
		total.Connections += stats.Connections
		total.Applied += stats.Applied
		total.Rejected += stats.Rejected
		total.Resets += stats.Resets
		total.Duplicates += stats.Duplicates
		total.Restarting += stats.Restarting
		if stats.LastError != "" {
			total.LastError = stats.LastError
		}
		pending += client.Pending()
	}
	return fmt.Sprintf("clients=%d connections=%d moved_by_deploy=%d applied=%d rejected=%d pending=%d resets=%d duplicates=%d last_error=%q",
		len(fleet), total.Connections, total.Restarting, total.Applied, total.Rejected, pending, total.Resets, total.Duplicates, total.LastError)
}

func readTokens(path string) ([]string, error) {
	if path == "" {
		return nil, errors.New("-tokens is required")
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer func() { _ = file.Close() }()
	var tokens []string
	lines := bufio.NewScanner(file)
	lines.Buffer(nil, 1<<20)
	for lines.Scan() {
		if token := strings.TrimSpace(lines.Text()); token != "" {
			tokens = append(tokens, token)
		}
	}
	if len(tokens) == 0 && lines.Err() == nil {
		return nil, errors.New("the tokens file is empty")
	}
	return tokens, lines.Err()
}
