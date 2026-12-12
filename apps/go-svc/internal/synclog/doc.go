// Package synclog documents and tests the Harmonia change log, sync_changes (HL-1098).
//
// Database triggers write the log, so every writer feeds it: go-svc, the web app's Drizzle code
// and the public API. The triggers, the reset-marker rules and the reader contract are in the
// web app's migration apps/hyperlocalise-web/drizzle/0241_sync_changes_triggers.sql. The tests
// here run against a migrated database (DATABASE_URL and VALKEY_URL, as for other go-svc
// integration tests) and read the log the way the Harmonia feed reader will: with a
// pg_snapshot cursor.
package synclog
