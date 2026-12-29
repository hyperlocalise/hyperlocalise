// Command count-stray-text counts the saved translations that hold text a translation model left in
// by mistake (internal/i18n/answercheck), per workspace, project and language. It only reads, and it
// prints counts and IDs, never a translation. To see the strings, run a quality scan of the project:
// its "Stray text" check finds the same ones.
//
//	DATABASE_URL=postgresql://… go run ./tools/count-stray-text > counts.csv
package main

import (
	"cmp"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"os"
	"os/signal"
	"slices"
	"strconv"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const pageSize = 5000

type place struct {
	organizationID, projectID, locale string
}

type count struct {
	checked, wrongScript, modelNotes, straySymbols int
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	if err := run(ctx, os.Getenv("DATABASE_URL"), os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "count-stray-text:", err)
		stop()
		os.Exit(1)
	}
}

func run(ctx context.Context, databaseURL string, out io.Writer) error {
	if databaseURL == "" {
		return errors.New("DATABASE_URL is not set")
	}
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	counts := map[place]*count{}
	after := "00000000-0000-0000-0000-000000000000"
	for after != "" {
		if after, err = countPage(ctx, pool, after, counts); err != nil {
			return err
		}
	}
	return write(out, counts)
}

// countPage reads one page in its own short read-only transaction, so a long run does not hold old
// rows in the database, and returns the last ID it read, or "" when there is nothing left.
func countPage(ctx context.Context, pool *pgxpool.Pool, after string, counts map[place]*count) (string, error) {
	last := ""
	err := pgx.BeginTxFunc(ctx, pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			select t.id::text, t.organization_id::text, t.project_id, t.target_locale, k.source_text, t.text
			from project_translations t
			join project_translation_keys k on k.id = t.translation_key_id
			where t.id > $1::uuid
			order by t.id
			limit $2`, after, pageSize)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var at place
			var source, text string
			if err := rows.Scan(&last, &at.organizationID, &at.projectID, &at.locale, &source, &text); err != nil {
				return err
			}
			if text == "" {
				continue
			}
			found := counts[at]
			if found == nil {
				found = &count{}
				counts[at] = found
			}
			found.add(at.locale, source, text)
		}
		return rows.Err()
	})
	return last, err
}

func (c *count) add(locale, source, text string) {
	c.checked++
	problem := answercheck.Check(answercheck.Input{Locale: locale, Source: source, Text: text})
	if problem == nil {
		return
	}
	switch problem.Reason {
	case answercheck.ReasonWrongScript:
		c.wrongScript++
	case answercheck.ReasonModelNotes:
		c.modelNotes++
	case answercheck.ReasonStraySymbols:
		c.straySymbols++
	}
}

func write(out io.Writer, counts map[place]*count) error {
	places := make([]place, 0, len(counts))
	for at, found := range counts {
		if found.wrongScript+found.modelNotes+found.straySymbols > 0 {
			places = append(places, at)
		}
	}
	slices.SortFunc(places, func(a, b place) int {
		return cmp.Or(
			cmp.Compare(a.organizationID, b.organizationID),
			cmp.Compare(a.projectID, b.projectID),
			cmp.Compare(a.locale, b.locale),
		)
	})
	w := csv.NewWriter(out)
	if err := w.Write([]string{"organization_id", "project_id", "locale", "translations", "wrong_script", "model_notes", "stray_symbols"}); err != nil {
		return err
	}
	for _, at := range places {
		found := counts[at]
		if err := w.Write([]string{
			at.organizationID, at.projectID, at.locale,
			strconv.Itoa(found.checked), strconv.Itoa(found.wrongScript), strconv.Itoa(found.modelNotes), strconv.Itoa(found.straySymbols),
		}); err != nil {
			return err
		}
	}
	w.Flush()
	return w.Error()
}
