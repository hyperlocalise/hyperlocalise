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
import { formatModelName } from "@/lib/models/format-model-name";
import { isMachineTranslationProvider } from "@/lib/providers/shared/model-preferences";

/**
 * A model or a provider as AI usage names it: Lara is a product, not a model id; LLMs keep the id
 * billing records.
 */
export function aiModelName(id: string) {
  return isMachineTranslationProvider(id.split("/")[0]!) ? formatModelName(id) : id;
}
