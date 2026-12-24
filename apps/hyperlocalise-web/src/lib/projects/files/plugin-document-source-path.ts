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
import { isSanityPluginSourcePath } from "@/lib/sanity/segment-file";

/** A post that our WordPress plugin sent, `wordpress/<site>/<post type>/<id>.json`. */
export function isWordPressPluginSourcePath(sourcePath: string): boolean {
  return sourcePath.startsWith("wordpress/") && sourcePath.endsWith(".json");
}

/**
 * A document sent by a plugin that writes the translations back by itself. Each time it is sent, a
 * job must translate the text it has now, so an outdated translation is made again unless it is
 * approved.
 */
export function isPluginDocumentSourcePath(sourcePath: string): boolean {
  return isWordPressPluginSourcePath(sourcePath) || isSanityPluginSourcePath(sourcePath);
}
