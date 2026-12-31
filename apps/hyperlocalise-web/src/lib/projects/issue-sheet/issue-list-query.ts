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
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import * as schema from "@/lib/database/schema";

import { queriesInLanguages } from "./query-languages";
import { QA_FINDING_ISSUE_METADATA_KEY } from "@/lib/qa/qa-finding-issue-bridge";
import type { TranslationQaCheckType } from "@/packages/qa/setting-checks/qa-check";

import type {
  IssueListSortDirection,
  IssueListSortField,
  IssueListView,
  IssuePriority,
} from "@/packages/queries/tracking-queries/issue-list-state";

export type {
  IssueListSortDirection,
  IssueListSortField,
  IssueListView,
  IssuePriority,
} from "@/packages/queries/tracking-queries/issue-list-state";
export {
  ISSUE_LIST_SORT_DIRECTIONS,
  ISSUE_LIST_SORT_FIELDS,
  ISSUE_LIST_VIEWS,
  ISSUE_PRIORITIES,
} from "@/packages/queries/tracking-queries/issue-list-state";

export type IssueListFilterQuery = {
  view?: IssueListView;
  status?: "open" | "in_progress" | "resolved" | "wont_fix" | "all";
  issueType?:
    | "general_question"
    | "translation_mistake"
    | "context_request"
    | "source_mistake"
    | "glossary_violation"
    | "qa_failure"
    | "all";
  priority?: IssuePriority;
  locale?: string;
  assignee?: string;
  projectId?: string;
  translationKeyId?: string;
  qaCheckType?: TranslationQaCheckType;
  search?: string;
  sort?: IssueListSortField;
  sortDir?: IssueListSortDirection;
};

const OPEN_STATUSES = ["open", "in_progress"] as const;
const SOURCE_CONTEXT_TYPES = ["source_mistake", "context_request", "general_question"] as const;

export const priorityColumns = alias(schema.issueSheetColumns, "issue_priority_columns");
export const priorityValues = alias(schema.issueSheetRowValues, "issue_priority_values");

export const priorityColumnJoin = and(
  eq(priorityColumns.organizationId, schema.issueSheetIssues.organizationId),
  eq(priorityColumns.projectId, schema.issueSheetIssues.projectId),
  eq(priorityColumns.key, "priority"),
);

export const priorityValueJoin = and(
  eq(priorityValues.issueId, schema.issueSheetIssues.id),
  eq(priorityValues.columnId, priorityColumns.id),
);

const priorityRankExpression = sql<number>`case
  when ${priorityValues.value} #>> '{}' = 'P0' then 0
  when ${priorityValues.value} #>> '{}' = 'P1' then 1
  when ${priorityValues.value} #>> '{}' = 'P2' then 2
  else 3
end`;

const statusRankExpression = sql<number>`case
  when ${schema.issueSheetIssues.status} = 'open' then 0
  when ${schema.issueSheetIssues.status} = 'in_progress' then 1
  when ${schema.issueSheetIssues.status} = 'resolved' then 2
  when ${schema.issueSheetIssues.status} = 'wont_fix' then 3
  else 4
end`;

export function buildIssueListFilterConditions(input: {
  actorUserId: string;
  query: IssueListFilterQuery;
  searchTargets?: SQL[];
}) {
  const conditions: SQL[] = [];
  const query = input.query;
  const view = query.view;
  const hasStatusFilter = Boolean(query.status && query.status !== "all");
  const hasTypeFilter = Boolean(query.issueType && query.issueType !== "all");
  const hasAssigneeFilter = Boolean(query.assignee);

  if (view === "my_work") {
    if (!hasAssigneeFilter) {
      conditions.push(eq(schema.issueSheetIssues.assigneeUserId, input.actorUserId));
    }
    if (!hasStatusFilter) {
      conditions.push(inArray(schema.issueSheetIssues.status, [...OPEN_STATUSES]));
    }
  } else if (view === "qa_triage") {
    if (!hasTypeFilter) {
      conditions.push(eq(schema.issueSheetIssues.issueType, "qa_failure"));
    }
    if (!hasAssigneeFilter) {
      conditions.push(isNull(schema.issueSheetIssues.assigneeUserId));
    }
    if (!hasStatusFilter) {
      conditions.push(inArray(schema.issueSheetIssues.status, [...OPEN_STATUSES]));
    }
  } else if (view === "source_context") {
    if (!hasTypeFilter) {
      conditions.push(inArray(schema.issueSheetIssues.issueType, [...SOURCE_CONTEXT_TYPES]));
    }
    if (!hasStatusFilter) {
      conditions.push(inArray(schema.issueSheetIssues.status, [...OPEN_STATUSES]));
    }
  } else if (view === "all_open") {
    if (!hasStatusFilter) {
      conditions.push(inArray(schema.issueSheetIssues.status, [...OPEN_STATUSES]));
    }
  }

  if (hasStatusFilter && query.status && query.status !== "all") {
    conditions.push(eq(schema.issueSheetIssues.status, query.status));
  }
  if (hasTypeFilter && query.issueType && query.issueType !== "all") {
    conditions.push(eq(schema.issueSheetIssues.issueType, query.issueType));
  }
  if (query.priority) {
    conditions.push(sql`${priorityValues.value} #>> '{}' = ${query.priority}`);
  }
  if (query.locale) {
    conditions.push(queriesInLanguages([query.locale]));
  }
  if (query.assignee === "me") {
    conditions.push(eq(schema.issueSheetIssues.assigneeUserId, input.actorUserId));
  } else if (query.assignee === "unassigned") {
    conditions.push(isNull(schema.issueSheetIssues.assigneeUserId));
  } else if (query.assignee) {
    conditions.push(eq(schema.issueSheetIssues.assigneeUserId, query.assignee));
  }
  if (query.projectId) {
    conditions.push(eq(schema.issueSheetIssues.projectId, query.projectId));
  }
  if (query.translationKeyId) {
    conditions.push(eq(schema.issueSheetIssues.translationKeyId, query.translationKeyId));
  }
  if (query.qaCheckType) {
    conditions.push(
      sql`${schema.issueSheetIssues.metadata} #>> ${`{${QA_FINDING_ISSUE_METADATA_KEY},checkType}`} = ${query.qaCheckType}`,
    );
  }
  if (query.search) {
    const search = `%${query.search}%`;
    const targets = input.searchTargets ?? [
      ilike(schema.issueSheetIssues.identifier, search),
      ilike(schema.issueSheetIssues.title, search),
      ilike(schema.issueSheetIssues.description, search),
      ilike(schema.issueSheetIssues.sourcePath, search),
    ];
    if (targets.length > 0) {
      const searchCondition = or(...targets);
      if (searchCondition) {
        conditions.push(searchCondition);
      }
    }
  }

  return conditions;
}

export function buildIssueListOrderBy(query: Pick<IssueListFilterQuery, "sort" | "sortDir">) {
  const sort = query.sort ?? "status";
  const direction = query.sortDir ?? (sort === "priority" || sort === "status" ? "asc" : "desc");
  const ordered = direction === "asc" ? asc : desc;
  const idTieBreaker = asc(schema.issueSheetIssues.id);
  const statusPrimary = asc(statusRankExpression);
  const withinGroupUpdated = desc(schema.issueSheetIssues.updatedAt);

  // Keep status groups contiguous for the grouped list UI. The selected sort
  // field applies within each status (except when sorting by status itself).
  if (sort === "status") {
    return [ordered(statusRankExpression), withinGroupUpdated, idTieBreaker];
  }
  if (sort === "created_at") {
    return [statusPrimary, ordered(schema.issueSheetIssues.createdAt), idTieBreaker];
  }
  if (sort === "priority") {
    return [statusPrimary, ordered(priorityRankExpression), idTieBreaker];
  }
  return [statusPrimary, ordered(schema.issueSheetIssues.updatedAt), idTieBreaker];
}

export function issueListNeedsPriorityJoin(query: Pick<IssueListFilterQuery, "priority" | "sort">) {
  return Boolean(query.priority) || query.sort === "priority";
}

/** True only when the priority JOIN is required for WHERE conditions (filtering). */
export function issueListNeedsCountPriorityJoin(query: Pick<IssueListFilterQuery, "priority">) {
  return Boolean(query.priority);
}
