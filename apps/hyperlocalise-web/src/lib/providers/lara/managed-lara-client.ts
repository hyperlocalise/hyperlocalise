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
import { env } from "@/lib/env";

import { LaraClient } from "./lara-client";

let client: LaraClient | null = null;

/**
 * The client for our own Lara account, or null where its key is not set, as in local development.
 * One client per process, so calls share its token and language list.
 */
export function getManagedLaraClient(): LaraClient | null {
  const accessKeyId = env.LARA_ACCESS_KEY_ID;
  const accessKeySecret = env.LARA_ACCESS_KEY_SECRET;
  if (!accessKeyId || !accessKeySecret) return null;
  client ??= new LaraClient({ accessKeyId, accessKeySecret });
  return client;
}
