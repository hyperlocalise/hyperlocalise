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
import { sql } from "drizzle-orm";

import { usageFeatureIds } from "@/lib/billing/autumn-ids";
import { db } from "@/lib/database/client";

const MAX_CHARGES = 20;
const MAX_AGE_DAYS = 90;

/** AI work that people start one at a time, by the sources its charges are recorded with. */
const SOURCES = {
  /** One string. */
  suggestion: ["content_editor_ai_suggestion"],
  /** A block or selected words of a document, which the same call answers. */
  passage: ["content_editor_ai_suggestion"],
  /** Where one string appears in the code. */
  context: ["project_file_string_context_lookup"],
  /** One recording, of a few seconds as a rule. */
  dictation: ["content_editor_dictation"],
  image: ["project_image_variant", "project_image_url_translation"],
  video: ["project_video_variant", "project_video_url_translation"],
  document: ["content_editor_document_regenerate"],
} as const satisfies Record<string, readonly string[]>;

export type AiAction = keyof typeof SOURCES;
export const AI_ACTIONS = Object.keys(SOURCES) as [AiAction, ...AiAction[]];

/**
 * What the action cost the workspace on average, over its last ones. Null when there are none,
 * because nobody knows what a model charges before it is done.
 */
export async function readPastActionCost(input: {
  organizationId: string;
  action: AiAction;
}): Promise<number | null> {
  const sources = sql.join(
    SOURCES[input.action].map((source) => sql`${source}`),
    sql`, `,
  );
  const { rows } = await db.execute<{ average: string | null }>(sql`
    select avg(amount_usd)::text as average
    from (
      select amount_usd
      from usage_events
      where organization_id = ${input.organizationId}::uuid
        and feature_id = ${usageFeatureIds.aiTokens}
        and source in (${sources})
        and status = 'tracking_succeeded'
        and credential_source = 'gateway'
        and amount_usd > 0
        and created_at > now() - make_interval(days => ${MAX_AGE_DAYS})
      order by created_at desc
      limit ${MAX_CHARGES}
    ) charges`);
  const average = rows[0]?.average;
  return average ? Number(average) : null;
}
