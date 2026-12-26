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
import type { IssueSheetImportColumnMapping } from "@/packages/queries/creating-queries/issue-sheet-csv-import";

import type {
  GoSvcAssignableIssueMember,
  GoSvcIssueListSummary,
  GoSvcIssueSearchResult,
  GoSvcIssueSheetColumn,
  GoSvcIssueSheetIssue,
  GoSvcIssueSheetTemplateConfig,
  GoSvcOrganizationIssue,
  GoSvcRecord,
  GoSvcRequestOptions,
  IssueBulkActionBody,
  IssueBulkActionResponse,
  IssueSheetListQuery,
  OrganizationIssueSearchQuery,
  OrganizationIssuesListQuery,
} from "./go-svc-client.types";
import { issueSheetPath, orgIssueSheetPath, orgPath, type GoSvcRequest } from "./go-svc-request";

export type GoSvcIssueSheetImportBody = {
  content: string;
  dryRun: boolean;
  mapping: { csvHeader: string; target: IssueSheetImportColumnMapping }[];
  /** Skips rows that cannot be imported; on when left out. Off, the first one stops the import. */
  options?: { skipInvalidRows?: boolean };
};

export type GoSvcIssueSheetImportResult = {
  dryRun: boolean;
  totalRows: number;
  created: number;
  skippedDuplicates: number;
  skippedInvalid: number;
  warnings: { row: number; message: string }[];
  errors: { row: number; message: string }[];
  columnsCreated: { key: string; label: string }[];
};

export class GoSvcIssueSheetApi {
  readonly columns: GoSvcIssueSheetColumnsApi;
  readonly templateConfig: GoSvcIssueSheetTemplateConfigApi;
  readonly comments: GoSvcIssueSheetCommentsApi;
  readonly relationships: GoSvcIssueSheetRelationshipsApi;

  constructor(private readonly request: GoSvcRequest) {
    this.columns = new GoSvcIssueSheetColumnsApi(request);
    this.templateConfig = new GoSvcIssueSheetTemplateConfigApi(request);
    this.comments = new GoSvcIssueSheetCommentsApi(request);
    this.relationships = new GoSvcIssueSheetRelationshipsApi(request);
  }

  list(
    organizationSlug: string,
    projectId: string,
    query: IssueSheetListQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      issues: GoSvcIssueSheetIssue[];
      columns: GoSvcIssueSheetColumn[];
      total: number;
      summary: GoSvcIssueListSummary;
    }>(issueSheetPath(organizationSlug, projectId), { query, ...options });
  }

  create(
    organizationSlug: string,
    projectId: string,
    body: GoSvcRecord & { title: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ issue: GoSvcIssueSheetIssue }>(
      issueSheetPath(organizationSlug, projectId),
      {
        method: "POST",
        body,
        ...options,
      },
    );
  }

  /** Creates queries from a CSV file; with `dryRun`, only says what it would create. */
  importCsv(
    organizationSlug: string,
    projectId: string,
    body: GoSvcIssueSheetImportBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ import: GoSvcIssueSheetImportResult }>(
      `${issueSheetPath(organizationSlug, projectId)}/import`,
      { method: "POST", body, ...options },
    );
  }

  get(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ issue: GoSvcIssueSheetIssue }>(
      issueSheetPath(organizationSlug, projectId, issueId),
      options,
    );
  }

  update(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ issue: GoSvcIssueSheetIssue }>(
      issueSheetPath(organizationSlug, projectId, issueId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(issueSheetPath(organizationSlug, projectId, issueId), {
      method: "DELETE",
      ...options,
    });
  }

  setValue(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    body: { columnKey: string; value: unknown },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ value: { columnKey: string; value: unknown } }>(
      issueSheetPath(organizationSlug, projectId, issueId, "values"),
      { method: "PATCH", body, ...options },
    );
  }

  assignableMembers(
    organizationSlug: string,
    projectId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ members: GoSvcAssignableIssueMember[] }>(
      issueSheetPath(organizationSlug, projectId, "assignable-members"),
      options,
    );
  }

  feed(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    query: { limit?: number; cursor?: string; mode?: "comments" } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      issueSheetPath(organizationSlug, projectId, issueId, "feed"),
      { query, ...options },
    );
  }

  subscriptions(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      issueSheetPath(organizationSlug, projectId, issueId, "subscriptions"),
      options,
    );
  }

  watch(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      issueSheetPath(organizationSlug, projectId, issueId, "subscription"),
      { method: "POST", ...options },
    );
  }

  unwatch(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      issueSheetPath(organizationSlug, projectId, issueId, "subscription"),
      {
        method: "DELETE",
        ...options,
      },
    );
  }

  listOrg(
    organizationSlug: string,
    query: OrganizationIssuesListQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      issues: GoSvcOrganizationIssue[];
      total: number;
      summary: GoSvcIssueListSummary;
    }>(orgPath(organizationSlug, "issues"), { query, ...options });
  }

  bulkActions(
    organizationSlug: string,
    body: IssueBulkActionBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<IssueBulkActionResponse>(
      orgPath(organizationSlug, "issues", "bulk-actions"),
      { method: "POST", body, ...options },
    );
  }

  searchOrg(
    organizationSlug: string,
    query: OrganizationIssueSearchQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ issues: GoSvcIssueSearchResult[] }>(
      orgIssueSheetPath(organizationSlug, "search"),
      { query, ...options },
    );
  }

  getOrg(organizationSlug: string, issueId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ issue: GoSvcOrganizationIssue }>(
      orgIssueSheetPath(organizationSlug, issueId),
      options,
    );
  }
}

export class GoSvcIssueSheetColumnsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ columns: GoSvcIssueSheetColumn[] }>(
      issueSheetPath(organizationSlug, projectId, "columns"),
      options,
    );
  }

  create(
    organizationSlug: string,
    projectId: string,
    body: GoSvcRecord & { key: string; label: string; type: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ column: GoSvcIssueSheetColumn }>(
      issueSheetPath(organizationSlug, projectId, "columns"),
      { method: "POST", body, ...options },
    );
  }

  update(
    organizationSlug: string,
    projectId: string,
    columnId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ column: GoSvcIssueSheetColumn }>(
      issueSheetPath(organizationSlug, projectId, "columns", columnId),
      { method: "PATCH", body, ...options },
    );
  }

  reorder(
    organizationSlug: string,
    projectId: string,
    columnIds: string[],
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ columns: GoSvcIssueSheetColumn[] }>(
      issueSheetPath(organizationSlug, projectId, "columns", "order"),
      { method: "PUT", body: { columnIds }, ...options },
    );
  }

  delete(
    organizationSlug: string,
    projectId: string,
    columnId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(issueSheetPath(organizationSlug, projectId, "columns", columnId), {
      method: "DELETE",
      ...options,
    });
  }
}

export class GoSvcIssueSheetTemplateConfigApi {
  constructor(private readonly request: GoSvcRequest) {}

  get(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ templateConfig: GoSvcIssueSheetTemplateConfig }>(
      issueSheetPath(organizationSlug, projectId, "template-config"),
      options,
    );
  }

  update(
    organizationSlug: string,
    projectId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ templateConfig: GoSvcIssueSheetTemplateConfig }>(
      issueSheetPath(organizationSlug, projectId, "template-config"),
      { method: "PUT", body, ...options },
    );
  }
}

export class GoSvcIssueSheetCommentsApi {
  constructor(private readonly request: GoSvcRequest) {}

  create(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      issueSheetPath(organizationSlug, projectId, issueId, "comments"),
      { method: "POST", body, ...options },
    );
  }

  update(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    commentId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      issueSheetPath(organizationSlug, projectId, issueId, "comments", commentId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    commentId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      issueSheetPath(organizationSlug, projectId, issueId, "comments", commentId),
      { method: "DELETE", ...options },
    );
  }

  retryAgentReply(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    commentId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      issueSheetPath(
        organizationSlug,
        projectId,
        issueId,
        "comments",
        commentId,
        "agent-reply",
        "retry",
      ),
      { method: "POST", ...options },
    );
  }
}

export class GoSvcIssueSheetRelationshipsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      issueSheetPath(organizationSlug, projectId, issueId, "relationships"),
      options,
    );
  }

  create(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      issueSheetPath(organizationSlug, projectId, issueId, "relationships"),
      { method: "POST", body, ...options },
    );
  }

  delete(
    organizationSlug: string,
    projectId: string,
    issueId: string,
    relationshipId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      issueSheetPath(organizationSlug, projectId, issueId, "relationships", relationshipId),
      { method: "DELETE", ...options },
    );
  }
}
