// Command pgtest runs a throwaway PostgreSQL server for Bazel integration tests.
//
// rules_itest calls it three ways (see tools/itest/BUILD.bazel):
//
//	pgtest serve   --port N --postgres <rlocationpath>  initdb, then exec postgres
//	pgtest ready   --port N                             exit 0 once the server accepts queries
//	pgtest migrate --port N --journal <rlocationpath>   create the database and apply the Drizzle migrations
//
// Every test target gets its own server, so tests never share a database.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	// Matches the CI and docker-compose credentials, so DATABASE_URL looks the same everywhere.
	dbUser = "hyperlocalise"
	dbName = "hyperlocalise"

	// Drizzle splits statements in a migration file with this marker.
	statementBreakpoint = "--> statement-breakpoint"
)

func main() {
	if len(os.Args) < 2 {
		fail(errors.New("usage: pgtest serve|ready|migrate [flags]"))
	}
	var err error
	switch os.Args[1] {
	case "serve":
		err = serve(os.Args[2:])
	case "ready":
		err = ready(os.Args[2:])
	case "migrate":
		err = migrate(os.Args[2:])
	default:
		err = fmt.Errorf("unknown command %q", os.Args[1])
	}
	if err != nil {
		fail(err)
	}
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "pgtest:", err)
	os.Exit(1)
}

func serve(args []string) error {
	fs := flag.NewFlagSet("serve", flag.ExitOnError)
	port := fs.String("port", "", "TCP port to listen on")
	postgresPath := fs.String("postgres", "", "runfiles path of the postgres binary")
	_ = fs.Parse(args)
	if *port == "" || *postgresPath == "" {
		return errors.New("serve needs --port and --postgres")
	}
	if os.Geteuid() == 0 {
		return errors.New("PostgreSQL refuses to run as root; run Bazel as a regular user")
	}

	postgres, err := rlocation(*postgresPath)
	if err != nil {
		return err
	}
	initdb := filepath.Join(filepath.Dir(postgres), "initdb")

	tmp := os.Getenv("TEST_TMPDIR")
	if tmp == "" {
		tmp = os.TempDir()
	}
	dataDir, err := os.MkdirTemp(tmp, "pgdata-")
	if err != nil {
		return err
	}

	cmd := exec.Command(initdb,
		"--pgdata", dataDir,
		"--username", dbUser,
		"--auth", "trust",
		"--encoding", "UTF8",
		// CI and docker-compose run the postgres image's en_US.utf8. ICU's en-US
		// gives the same case folding (lower, ILIKE on accented letters) without
		// depending on the locales installed on the machine.
		"--locale-provider", "icu",
		"--icu-locale", "en-US",
		"--locale", "C",
		"--no-sync",
	)
	cmd.Stdout = os.Stderr
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("initdb: %w", err)
	}

	// Replace this process, so the service manager's signals reach postgres directly.
	return syscall.Exec(postgres, []string{
		postgres,
		"-D", dataDir,
		"-p", *port,
		"-c", "listen_addresses=127.0.0.1",
		// Bazel temp paths exceed the 107-byte Unix socket limit; tests use TCP.
		"-c", "unix_socket_directories=",
		// Throwaway data: skip durability work.
		"-c", "fsync=off",
		"-c", "synchronous_commit=off",
		"-c", "full_page_writes=off",
	}, os.Environ())
}

func ready(args []string) error {
	fs := flag.NewFlagSet("ready", flag.ExitOnError)
	port := fs.String("port", "", "TCP port of the server")
	_ = fs.Parse(args)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, url(*port, "postgres"))
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close(ctx) }()
	return conn.Ping(ctx)
}

type journal struct {
	Dialect string `json:"dialect"`
	Entries []struct {
		Tag  string `json:"tag"`
		When int64  `json:"when"`
	} `json:"entries"`
}

// migrate applies the Drizzle migrations the way drizzle-kit migrate does: every
// pending file in journal order, statements split at breakpoints, in one
// transaction, recorded in drizzle.__drizzle_migrations.
func migrate(args []string) error {
	fs := flag.NewFlagSet("migrate", flag.ExitOnError)
	port := fs.String("port", "", "TCP port of the server")
	journalPath := fs.String("journal", "", "runfiles path of drizzle/meta/_journal.json")
	_ = fs.Parse(args)
	if *port == "" || *journalPath == "" {
		return errors.New("migrate needs --port and --journal")
	}

	path, err := rlocation(*journalPath)
	if err != nil {
		return err
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var j journal
	if err := json.Unmarshal(raw, &j); err != nil {
		return fmt.Errorf("parse %s: %w", path, err)
	}
	if j.Dialect != "postgresql" {
		return fmt.Errorf("journal dialect %q, want postgresql", j.Dialect)
	}
	migrationsDir := filepath.Dir(filepath.Dir(path))

	ctx := context.Background()
	admin, err := pgx.Connect(ctx, url(*port, "postgres"))
	if err != nil {
		return err
	}
	_, err = admin.Exec(ctx, "create database "+dbName)
	_ = admin.Close(ctx)
	if err != nil {
		return err
	}

	conn, err := pgx.Connect(ctx, url(*port, dbName))
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close(ctx) }()

	tx, err := conn.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `
		create schema if not exists drizzle;
		create table if not exists drizzle.__drizzle_migrations (
			id serial primary key,
			hash text not null,
			created_at bigint
		)`); err != nil {
		return err
	}
	for _, entry := range j.Entries {
		file := filepath.Join(migrationsDir, entry.Tag+".sql")
		content, err := os.ReadFile(file)
		if err != nil {
			return err
		}
		for i, stmt := range strings.Split(string(content), statementBreakpoint) {
			if strings.TrimSpace(stmt) == "" {
				continue
			}
			if _, err := tx.Exec(ctx, stmt); err != nil {
				return fmt.Errorf("%s statement %d: %w", entry.Tag, i+1, err)
			}
		}
		sum := sha256.Sum256(content)
		if _, err := tx.Exec(ctx,
			`insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)`,
			hex.EncodeToString(sum[:]), entry.When,
		); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func url(port, database string) string {
	return fmt.Sprintf("postgres://%s@127.0.0.1:%s/%s?sslmode=disable", dbUser, port, database)
}

// rlocation resolves a $(rlocationpath) to a file in this binary's runfiles tree.
func rlocation(path string) (string, error) {
	if filepath.IsAbs(path) {
		return path, nil
	}
	var roots []string
	for _, env := range []string{"RUNFILES_DIR", "TEST_SRCDIR"} {
		if dir := os.Getenv(env); dir != "" {
			roots = append(roots, dir)
		}
	}
	if exe, err := os.Executable(); err == nil {
		roots = append(roots, exe+".runfiles")
	}
	for _, root := range roots {
		candidate := filepath.Join(root, path)
		if _, err := os.Stat(candidate); err == nil {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("%s not found in runfiles (looked in %v)", path, roots)
}
