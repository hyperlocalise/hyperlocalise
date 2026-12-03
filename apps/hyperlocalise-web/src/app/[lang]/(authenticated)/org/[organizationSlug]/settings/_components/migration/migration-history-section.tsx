"use client";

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
import Link from "next/link";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";

import { migrationPageMessages as messages } from "./migration-page.messages";
import {
  isMigrationActive,
  migrationBadge,
  migrationProgressPercent,
  type MigrationBadge,
  type MigrationView,
} from "./migration-status";

const badgeVariant = {
  moving: "secondary",
  moved: "success",
  movedWithIssues: "warning",
  failed: "destructive",
} as const satisfies Record<MigrationBadge, string>;

const badgeLabel = {
  moving: messages.badgeMoving,
  moved: messages.badgeMoved,
  movedWithIssues: messages.badgeMovedWithIssues,
  failed: messages.badgeFailed,
} as const satisfies Record<MigrationBadge, MessageDescriptor>;

/** Shown failures per move; the rest are counted in the toggle. */
const FAILURE_LIST_LIMIT = 50;

export function MigrationStatusBadge({ migration }: { migration: Pick<MigrationView, "status"> }) {
  const badge = migrationBadge(migration);
  return (
    <Badge variant={badgeVariant[badge]}>
      <FormattedMessage {...badgeLabel[badge]} />
    </Badge>
  );
}

function failureReason(code: string): MessageDescriptor {
  switch (code) {
    case "unsupported_file_format":
      return messages.reasonUnsupported;
    case "source_ingest_failed":
      return messages.reasonIngestFailed;
    case "source_ingest_timeout":
      return messages.reasonIngestTimeout;
    default:
      return messages.reasonOther;
  }
}

function errorMessage(code: string | null): MessageDescriptor {
  switch (code) {
    case "migration_not_connected":
      return messages.errorNotConnected;
    case "migration_connection_changed":
      return messages.errorConnectionChanged;
    case "workspace_project_limit":
      return messages.errorProjectLimit;
    case "migration_project_not_found":
      return messages.errorProjectNotFound;
    case "migration_project_deleted":
      return messages.errorProjectDeleted;
    case "workspace_limit_check_failed":
      return messages.errorLimitCheckFailed;
    default:
      return messages.errorGeneric;
  }
}

function targetHref(organizationSlug: string, migration: MigrationView) {
  if (!migration.targetId) return null;
  switch (migration.resourceKind) {
    case "project":
      return `/org/${organizationSlug}/projects/${migration.targetId}`;
    case "glossary":
      return `/org/${organizationSlug}/glossaries/${migration.targetId}`;
    case "translation_memory":
      return `/org/${organizationSlug}/translation-memories/${migration.targetId}`;
  }
}

export function MigrationHistorySection({
  organizationSlug,
  migrations,
}: {
  organizationSlug: string;
  migrations: MigrationView[];
}) {
  return (
    <section aria-labelledby="migration-history-heading">
      <Rows spacing="3u">
        <h2 id="migration-history-heading" className="text-base font-semibold">
          <FormattedMessage {...messages.historyTitle} />
        </h2>
        {migrations.length === 0 ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.historyEmpty} />
          </TypographyP>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {migrations.map((migration) => (
              <MigrationHistoryRow
                key={migration.id}
                organizationSlug={organizationSlug}
                migration={migration}
              />
            ))}
          </ul>
        )}
      </Rows>
    </section>
  );
}

function MigrationHistoryRow({
  organizationSlug,
  migration,
}: {
  organizationSlug: string;
  migration: MigrationView;
}) {
  const intl = useIntl();
  const active = isMigrationActive(migration);
  const href = targetHref(organizationSlug, migration);
  const progress = migration.progress;

  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <TypographyP size="small" weight="medium" className="truncate">
            {migration.externalName}
          </TypographyP>
          <TypographyP size="small" tone="subtle">
            {migration.resourceKind === "glossary" ? (
              <FormattedMessage {...messages.glossaryKind} />
            ) : migration.resourceKind === "translation_memory" ? (
              <FormattedMessage {...messages.memoryKind} />
            ) : (
              <FormattedMessage {...messages.projectsTitle} />
            )}
            {" · "}
            {migration.status === "failed" ? (
              <FormattedMessage {...errorMessage(migration.errorCode)} />
            ) : migration.resourceKind !== "project" ? (
              <FormattedMessage {...messages.libraryDone} />
            ) : migration.stage === "files" && progress ? (
              <FormattedMessage
                {...messages.stageFiles}
                values={{ done: progress.filesImported, total: progress.filesTotal }}
              />
            ) : migration.stage === "translations" && progress ? (
              <FormattedMessage
                {...messages.stageTranslations}
                values={{ done: progress.translationsDone, total: progress.translationsTotal }}
              />
            ) : migration.stage === "done" && progress ? (
              <>
                <FormattedMessage
                  {...messages.fileCount}
                  values={{ count: progress.filesImported }}
                />
                {" · "}
                <FormattedMessage
                  {...messages.languageCount}
                  values={{ count: progress.locales.length }}
                />
              </>
            ) : (
              <FormattedMessage {...messages.stageQueued} />
            )}
          </TypographyP>
        </div>
        <MigrationStatusBadge migration={migration} />
        {href && !active ? (
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={href} />}>
            <FormattedMessage {...messages.openTarget} />
          </Button>
        ) : null}
      </div>
      {active && migration.resourceKind === "project" ? (
        <Progress
          className="mt-2"
          value={migrationProgressPercent(migration)}
          aria-label={migration.externalName}
        />
      ) : null}
      {migration.failures.length > 0 ? (
        <Collapsible className="mt-2">
          <CollapsibleTrigger render={<Button variant="link" size="xs" className="px-0" />}>
            <FormattedMessage
              {...messages.failuresSummary}
              values={{ count: migration.failures.length }}
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="mt-1 space-y-0.5">
              {migration.failures.slice(0, FAILURE_LIST_LIMIT).map((failure, index) => {
                const path = failure.branch
                  ? `${failure.branch}/${failure.sourcePath}`
                  : failure.sourcePath;
                const reason = intl.formatMessage(failureReason(failure.code));
                return (
                  <li key={`${path}-${failure.locale ?? ""}-${index}`}>
                    <TypographyP size="small" tone="subtle" className="break-all">
                      {failure.locale ? (
                        <FormattedMessage
                          {...messages.failureLocale}
                          values={{ path, locale: failure.locale, reason }}
                        />
                      ) : (
                        <FormattedMessage {...messages.failureFile} values={{ path, reason }} />
                      )}
                    </TypographyP>
                  </li>
                );
              })}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </li>
  );
}
