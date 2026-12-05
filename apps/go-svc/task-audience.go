package main

import "github.com/hyperlocalise/hyperlocalise/internal/taskaudience"

// Tasks for several people and teams (docs/adr/2026-12-05-task-audiences-design.md). The SQL is
// shared with the public API service in internal/taskaudience.

func eligibleTaskOwnerSQLFor(userExpr string) string {
	return taskaudience.EligibleOwnerSQLFor(userExpr)
}

func availableTaskSQL(organizationArg, userArg int) string {
	return taskaudience.AvailableTaskSQL(organizationArg, userArg)
}

const taskAudienceJSONSQL = taskaudience.JSONSQL
