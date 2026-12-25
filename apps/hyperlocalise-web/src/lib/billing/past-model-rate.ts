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
import type { LlmModelChoice } from "@/lib/providers/shared/model-preferences";
import { toVercelAiGatewayModelId } from "@/lib/providers/shared/vercel-ai-gateway-model-id";

/** Enough jobs to even out one with long instructions, few enough to follow a new price. */
const MAX_JOBS = 20;
const MAX_AGE_DAYS = 90;

/**
 * What the workspace's last translation jobs on a model were charged for each source character they
 * translated, or null when there are none. LLMs are billed by the tokens of an answer, which nobody
 * knows before it is there, so past work is the closest there is.
 *
 * A job on several models is left out, because its characters can't be told apart.
 */
export async function readPastModelRate(input: {
  organizationId: string;
  model: Pick<LlmModelChoice, "provider" | "id">;
}): Promise<number | null> {
  const modelId = toVercelAiGatewayModelId({
    provider: input.model.provider,
    model: input.model.id,
  });
  const { rows } = await db.execute<{ charged: string | null; characters: string | null }>(sql`
    with charges as (
      select job_id, sum(amount_usd) as charged, max(created_at) as charged_at
      from usage_events
      where organization_id = ${input.organizationId}::uuid
        and feature_id = ${usageFeatureIds.aiTokens}
        and source = 'translation_job_complete'
        and job_id is not null
        and created_at > now() - make_interval(days => ${MAX_AGE_DAYS})
      group by job_id
      -- A row that is not priced yet has nulls, which bool_and would skip.
      having bool_and(coalesce(
        model_id = ${modelId}
        and credential_source = 'gateway'
        and status = 'tracking_succeeded'
        and amount_usd > 0,
        false
      ))
      order by charged_at desc
      limit ${MAX_JOBS}
    ), sized as (
      select charges.charged, work.characters
      from charges
      cross join lateral (
        select sum(char_length(written.source_text)) as characters
        from (
          select distinct revision.translation_key_id, revision.target_locale, key.source_text
          from project_translation_revisions revision
          join project_translation_keys key on key.id = revision.translation_key_id
          where revision.source_job_id = charges.job_id
            and revision.organization_id = ${input.organizationId}::uuid
            and revision.origin = 'machine'
        ) written
      ) work
      where work.characters > 0
    )
    select sum(charged)::text as charged, sum(characters)::text as characters from sized`);
  const charged = Number(rows[0]?.charged ?? 0);
  const characters = Number(rows[0]?.characters ?? 0);
  return charged > 0 && characters > 0 ? charged / characters : null;
}
