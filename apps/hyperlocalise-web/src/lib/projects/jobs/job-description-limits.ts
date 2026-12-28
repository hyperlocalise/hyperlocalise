/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
// Read on the server and in the browser, so without "use client": a server would get a stand-in for
// each number, and refuse every description.

/** A job's context can be a whole brief, so it may be as long as the description of a query. */
export const JOB_DESCRIPTION_MAX_LENGTH = 20_000;

/** For a job in a connected TMS, such as Crowdin. go-svc has the same limit in project-tms-jobs.go. */
export const PROVIDER_JOB_DESCRIPTION_MAX_LENGTH = 2_048;
