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
import { and, eq, sql, type SQL } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { MAX_EARLIER_STEPS } from "@/lib/projects/jobs/different-reviewer";

/**
 * What a translation needs before it leaves the project, from `projects.delivery_requirement`:
 * - `any`: nothing beyond what each way out asks for itself.
 * - `approved`: an approval.
 * - `one_review`, `two_reviews`: an approval, and that many finished review tasks that cover the
 *   translation, each by another person.
 *
 * A review task is a proofread task a person finished, or a post-edit task that checks another
 * person's translation: one that comes after a translate task someone else finished, as in TEP. A
 * post-edit of AI text is not a review, because the editor is its first human author. A task
 * covers the strings it was given, or every string of its file, in its languages. Two rules keep
 * reviews honest:
 * - The newest review must be finished after the approval, so text changed after the last review
 *   waits for one more.
 * - Reviews finished before the translation existed read other text and do not count. Nor do
 *   those finished before the source changed, once the translation is approved for the new
 *   source. One that a source change left approved keeps its reviews, as the project chose.
 *
 * The rule is computed when something is delivered, so a review task that is reopened or deleted
 * stops counting at once. go-svc holds the same rule for files translated whole
 * (`delivery-requirement.go`); keep them in step.
 */
export type DeliveryRequirement = (typeof schema.projects.$inferSelect)["deliveryRequirement"];

export type DeliveryDatabase = Pick<typeof db, "select" | "execute">;

const DELIVERY_CHECK_BATCH_SIZE = 5_000;

function chunkIds(ids: readonly string[]): string[][] {
  const chunks: string[][] = [];
  for (let start = 0; start < ids.length; start += DELIVERY_CHECK_BATCH_SIZE) {
    chunks.push(ids.slice(start, start + DELIVERY_CHECK_BATCH_SIZE));
  }
  return chunks;
}

const REQUIRED_REVIEWS: Record<DeliveryRequirement, number> = {
  any: 0,
  approved: 0,
  one_review: 1,
  two_reviews: 2,
};

/** Whether the project holds back every translation that is not approved, whoever asks for it. */
export function requiresApproval(requirement: DeliveryRequirement): boolean {
  return requirement !== "any";
}

export async function loadProjectDeliveryRequirement(
  input: { organizationId: string; projectId: string },
  database: DeliveryDatabase = db,
): Promise<DeliveryRequirement> {
  const [project] = await database
    .select({ deliveryRequirement: schema.projects.deliveryRequirement })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  return project?.deliveryRequirement ?? "any";
}

const canonicalLocale = (locale: SQL) => sql`lower(replace(${locale}, '_', '-'))`;

/**
 * Whether the post-edit task `j` comes after a translate task that another person finished,
 * following `after_job_id` back.
 */
const editsAnotherPersonsTranslationSql = sql`exists (
  with recursive earlier(id, depth) as (
    select j.after_job_id, 1
    union all
    select ej.after_job_id, e.depth + 1 from jobs ej join earlier e on ej.id = e.id
    where ej.after_job_id is not null and e.depth < ${sql.raw(String(MAX_EARLIER_STEPS))}
  )
  select 1 from earlier e join jobs tj on tj.id = e.id
  where tj.kind = 'translation'
    and tj.status = 'succeeded'
    and tj.input_payload -> 'metadata' ->> 'workflowTaskStep' = 'translate'
    and tj.assignee_type is distinct from 'agent'
    and tj.owner_user_id <> j.owner_user_id
)`;

/** The project's finished review tasks, one row per language: who, when, and the file, if any. */
function finishedReviewsSql(input: { organizationId: string; projectId: string }): SQL {
  return sql`
    select j.id, j.owner_user_id, j.completed_at, ${canonicalLocale(sql`l.locale`)} as locale,
      v.repository_source_file_id as file_id
    from jobs j
    left join translation_job_details d on d.job_id = j.id
    left join repository_source_file_versions v
      on v.id = d.source_file_version_id
      and not exists (select 1 from translation_job_keys own where own.job_id = j.id)
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(j.input_payload -> 'targetLocales') = 'array'
        then j.input_payload -> 'targetLocales' else '[]'::jsonb end
    ) l(locale)
    where j.organization_id = ${input.organizationId}
      and j.project_id = ${input.projectId}
      and j.kind = 'proofread'
      and j.status = 'succeeded'
      and (
        coalesce(j.input_payload -> 'metadata' ->> 'workflowTaskStep', '') <> 'edit'
        or ${editsAnotherPersonsTranslationSql}
      )
      and j.owner_user_id is not null
      and j.completed_at is not null
      and j.assignee_type is distinct from 'agent'
      and not exists (select 1 from external_job_details x where x.job_id = j.id)`;
}

const idArray = (ids: readonly string[]) =>
  sql`array[${sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  )}]::uuid[]`;

/**
 * The ids among `translations` that the project may deliver. Only `status` is read when the
 * requirement names no reviews, so that costs no query.
 */
export async function findDeliverableTranslationIds(
  input: {
    organizationId: string;
    projectId: string;
    requirement: DeliveryRequirement;
    translations: ReadonlyArray<{ id: string; status: string }>;
  },
  database: DeliveryDatabase = db,
): Promise<Set<string>> {
  if (input.requirement === "any") {
    return new Set(input.translations.map(({ id }) => id));
  }
  const approvedIds = input.translations
    .filter(({ status }) => status === "approved")
    .map(({ id }) => id);
  const requiredReviews = REQUIRED_REVIEWS[input.requirement];
  if (requiredReviews === 0) {
    return new Set(approvedIds);
  }

  const deliverable = new Set<string>();
  for (const ids of chunkIds(approvedIds)) {
    const result = await database.execute<{ id: string }>(sql`
      with reviews as materialized (${finishedReviewsSql(input)}),
      wanted as materialized (
        select t.id, t.translation_key_id, k.repository_source_file_id as file_id,
          ${canonicalLocale(sql`t.target_locale`)} as locale,
          coalesce(t.reviewed_at, t.updated_at) as approved_at,
          case when k.source_text_changed_at <= coalesce(t.reviewed_at, t.updated_at)
            then greatest(t.created_at, k.source_text_changed_at) else t.created_at
          end as counted_from
        from project_translations t
        join project_translation_keys k on k.id = t.translation_key_id
        where t.id = any(${idArray(ids)})
          and t.organization_id = ${input.organizationId}
          and t.project_id = ${input.projectId}
          and t.status = 'approved'
      ),
      covering as (
        select w.id, w.approved_at, r.owner_user_id, r.completed_at
        from wanted w
        join reviews r on r.file_id = w.file_id and r.locale = w.locale
          and r.completed_at >= w.counted_from
        union all
        select w.id, w.approved_at, r.owner_user_id, r.completed_at
        from wanted w
        join translation_job_keys own on own.translation_key_id = w.translation_key_id
        join reviews r on r.id = own.job_id and r.locale = w.locale
          and r.completed_at >= w.counted_from
      )
      select id from covering
      group by id, approved_at
      having count(distinct owner_user_id) >= ${requiredReviews}
        and max(completed_at) >= approved_at`);
    for (const { id } of result.rows) {
      deliverable.add(id);
    }
  }
  return deliverable;
}

/**
 * The ids among the files saved whole for a language (images, videos, documents) that the
 * project may deliver. A new upload of the source file is their source change.
 */
export async function findDeliverableFileVariantIds(
  input: {
    organizationId: string;
    projectId: string;
    requirement: DeliveryRequirement;
    kind: "image" | "video";
    variants: ReadonlyArray<{ id: string; status: string }>;
  },
  database: DeliveryDatabase = db,
): Promise<Set<string>> {
  if (input.requirement === "any") {
    return new Set(input.variants.map(({ id }) => id));
  }
  const approvedIds = input.variants
    .filter(({ status }) => status === "approved")
    .map(({ id }) => id);
  const requiredReviews = REQUIRED_REVIEWS[input.requirement];
  if (requiredReviews === 0 || approvedIds.length === 0) {
    return new Set(approvedIds);
  }

  const table = input.kind === "video" ? schema.projectVideoVariants : schema.projectImageVariants;
  const deliverable = new Set<string>();
  for (const ids of chunkIds(approvedIds)) {
    const result = await database.execute<{ id: string }>(sql`
      with reviews as materialized (${finishedReviewsSql(input)})
      select w.id
      from ${table} w
      join reviews r on r.file_id = w.repository_source_file_id
        and r.locale = ${canonicalLocale(sql`w.target_locale`)}
        and r.completed_at >= w.created_at
        and not exists (
          select 1 from repository_source_file_versions newer
          where newer.repository_source_file_id = w.repository_source_file_id
            and newer.created_at > r.completed_at
            and newer.created_at <= coalesce(w.reviewed_at, w.updated_at)
        )
      where w.id = any(${idArray(ids)})
        and w.organization_id = ${input.organizationId}
        and w.project_id = ${input.projectId}
        and w.status = 'approved'
      group by w.id
      having count(distinct r.owner_user_id) >= ${requiredReviews}
        and max(r.completed_at) >= coalesce(w.reviewed_at, w.updated_at)`);
    for (const { id } of result.rows) {
      deliverable.add(id);
    }
  }
  return deliverable;
}

/**
 * The translations among `rows` that the project may deliver, for the ways out that hand over
 * unapproved text too (the Figma, Sanity and Canva plugins): all of them under `any`.
 */
export async function keepDeliverableTranslations<
  Row extends { id: string; status: string },
>(input: { organizationId: string; projectId: string; rows: Row[] }): Promise<Row[]> {
  const requirement = await loadProjectDeliveryRequirement(input);
  if (requirement === "any") {
    return input.rows;
  }
  const deliverable = await findDeliverableTranslationIds({
    ...input,
    requirement,
    translations: input.rows,
  });
  return input.rows.filter((row) => deliverable.has(row.id));
}
