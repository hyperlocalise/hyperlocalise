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
import type { OrganizationCapability } from "@/api/auth/policy";

/** Who can start evals and read their results: admins and localization managers, as in go-svc. */
export const evalsCapability = "provider_credentials:write" satisfies OrganizationCapability;
