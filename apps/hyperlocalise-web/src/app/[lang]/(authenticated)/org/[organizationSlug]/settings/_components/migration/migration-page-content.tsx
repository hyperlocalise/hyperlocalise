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
import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Switch } from "@/components/ui/switch";
import { TypographyP } from "@/components/ui/typography";

import { SettingsPageBody, SettingsPageHeader } from "../settings-page-chrome";
import {
  errorCodeOf,
  migrationApi,
  MigrationRequestError,
  migrationsQueryKey,
} from "./migration-api";
import { MigrationHistorySection, MigrationStatusBadge } from "./migration-history-section";
import { MigrationLibrarySection } from "./migration-library-section";
import { migrationPageMessages as messages } from "./migration-page.messages";
import {
  isMigrationActive,
  latestMigrationByExternalId,
  type MigrationView,
} from "./migration-status";

type MigratableProject = {
  externalProjectId: string;
  name: string;
  sourceLocale: string | null;
  targetLocales: string[];
};

type ProjectsResponse = {
  connection: { providerKind: string; displayName: string };
  projects: MigratableProject[];
};

type ProjectPreview = {
  externalProjectId: string;
  fileCount: number;
  unsupportedFileCount: number;
  targetLocales: string[];
  branches: string[];
};

/** Projects listed by name in the review dialog; the rest are counted. */
const REVIEW_PREVIEW_LIMIT = 8;
const ACTIVE_POLL_MS = 5000;

export function MigrationPageContent({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const api = migrationApi();
  const param = { organizationSlug };

  const historyQuery = useQuery({
    queryKey: migrationsQueryKey(organizationSlug),
    queryFn: async () => {
      const response = await api.$get({ param });
      if (!response.ok) throw new MigrationRequestError(await errorCodeOf(response));
      const body = (await response.json()) as { migrations: MigrationView[] };
      return body.migrations;
    },
    refetchInterval: (query) =>
      query.state.data?.some(isMigrationActive) ? ACTIVE_POLL_MS : false,
  });

  const projectsQuery = useQuery({
    queryKey: [...migrationsQueryKey(organizationSlug), "projects"],
    queryFn: async () => {
      const response = await api.projects.$get({ param });
      if (!response.ok) throw new MigrationRequestError(await errorCodeOf(response));
      return (await response.json()) as ProjectsResponse;
    },
    retry: false,
  });

  const migrations = historyQuery.data ?? [];
  const latestByProject = useMemo(
    () => latestMigrationByExternalId(migrations, "project"),
    [migrations],
  );
  const errorCode =
    projectsQuery.error instanceof MigrationRequestError
      ? projectsQuery.error.code
      : projectsQuery.isError
        ? "migration_connection_failed"
        : null;

  return (
    <SettingsPageBody width="wide">
      <Rows spacing="6u">
        <div>
          <SettingsPageHeader title={intl.formatMessage(messages.pageTitle)} />
          <TypographyP className="mt-1 max-w-2xl" size="small" tone="subtle">
            <FormattedMessage {...messages.pageDescription} />
          </TypographyP>
          {projectsQuery.data ? (
            <TypographyP className="mt-2" size="small" weight="medium">
              <FormattedMessage
                {...messages.movingFrom}
                values={{ name: projectsQuery.data.connection.displayName }}
              />
            </TypographyP>
          ) : null}
        </div>

        {projectsQuery.isLoading ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.loading} />
          </TypographyP>
        ) : errorCode === "migration_not_connected" ? (
          <ConnectionEmptyState
            organizationSlug={organizationSlug}
            title={messages.notConnectedTitle}
            description={messages.notConnectedDescription}
          />
        ) : errorCode === "migration_connection_required" ? (
          <ConnectionEmptyState
            organizationSlug={organizationSlug}
            title={messages.connectionRequiredTitle}
            description={messages.connectionRequiredDescription}
          />
        ) : (
          <>
            {errorCode === "migration_unsupported" ? (
              <Rows spacing="1u">
                <TypographyP size="small" weight="medium">
                  <FormattedMessage {...messages.unsupportedTitle} />
                </TypographyP>
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...messages.unsupportedDescription} />
                </TypographyP>
              </Rows>
            ) : errorCode ? (
              <Row spacing="2u" alignY="center">
                <TypographyP size="small" weight="medium" tone="critical">
                  <FormattedMessage {...messages.connectionFailed} />
                </TypographyP>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void projectsQuery.refetch()}
                >
                  <FormattedMessage {...messages.retry} />
                </Button>
              </Row>
            ) : projectsQuery.data ? (
              <MigrationProjectsSection
                organizationSlug={organizationSlug}
                projects={projectsQuery.data.projects}
                latestByProject={latestByProject}
                onStarted={() =>
                  queryClient.invalidateQueries({ queryKey: migrationsQueryKey(organizationSlug) })
                }
              />
            ) : null}
            <MigrationLibrarySection
              organizationSlug={organizationSlug}
              migrations={migrations}
              fallbackSourceLocale={projectsQuery.data?.projects[0]?.sourceLocale ?? null}
            />
          </>
        )}

        <MigrationHistorySection organizationSlug={organizationSlug} migrations={migrations} />
      </Rows>
    </SettingsPageBody>
  );
}

function ConnectionEmptyState({
  organizationSlug,
  title,
  description,
}: {
  organizationSlug: string;
  title: (typeof messages)[keyof typeof messages];
  description: (typeof messages)[keyof typeof messages];
}) {
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyTitle>
          <FormattedMessage {...title} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...description} />
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          nativeButton={false}
          render={<Link href={`/org/${organizationSlug}/settings/integrations`} />}
        >
          <FormattedMessage {...messages.openIntegrations} />
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function MigrationProjectsSection({
  organizationSlug,
  projects,
  latestByProject,
  onStarted,
}: {
  organizationSlug: string;
  projects: MigratableProject[];
  latestByProject: Map<string, MigrationView>;
  onStarted: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [includeUnapproved, setIncludeUnapproved] = useState(false);
  const [includeBranches, setIncludeBranches] = useState(true);
  const [isReviewOpen, setIsReviewOpen] = useState(false);

  // A project already moving cannot be picked again until that move ends.
  const selectable = projects.filter((project) => {
    const latest = latestByProject.get(project.externalProjectId);
    return !latest || !isMigrationActive(latest);
  });
  const allSelected =
    selectable.length > 0 && selectable.every((p) => selected.has(p.externalProjectId));

  const toggle = (externalProjectId: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(externalProjectId);
      else next.delete(externalProjectId);
      return next;
    });
  };

  const start = useMutation({
    mutationFn: async () => {
      const response = await migrationApi().projects.$post({
        param: { organizationSlug },
        json: {
          externalProjectIds: [...selected],
          translations: includeUnapproved ? "all" : "approved",
          includeBranches,
        },
      });
      if (!response.ok) throw new MigrationRequestError(await errorCodeOf(response));
      return (await response.json()) as {
        migrations: MigrationView[];
        skippedExternalIds: string[];
      };
    },
    onSuccess: async (result) => {
      setIsReviewOpen(false);
      setSelected(new Set());
      if (result.migrations.length > 0) {
        toast.success(
          intl.formatMessage(messages.moveStarted, { count: result.migrations.length }),
        );
      }
      if (result.skippedExternalIds.length > 0) {
        toast.message(
          intl.formatMessage(messages.moveSkipped, { count: result.skippedExternalIds.length }),
        );
      }
      await onStarted();
    },
    onError: () => toast.error(intl.formatMessage(messages.actionFailed)),
  });

  return (
    <section aria-labelledby="migration-projects-heading">
      <Rows spacing="3u">
        <div>
          <h2 id="migration-projects-heading" className="text-base font-semibold">
            <FormattedMessage {...messages.projectsTitle} />
          </h2>
          <TypographyP className="mt-1" size="small" tone="subtle">
            <FormattedMessage {...messages.projectsDescription} />
          </TypographyP>
        </div>

        {projects.length === 0 ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.projectsEmpty} />
          </TypographyP>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <label className="flex items-center gap-3 border-b border-border bg-muted/40 px-4 py-2">
              <Checkbox
                checked={allSelected}
                disabled={selectable.length === 0}
                aria-label={intl.formatMessage(messages.selectAllProjects)}
                onCheckedChange={(checked) =>
                  setSelected(
                    checked === true
                      ? new Set(selectable.map((project) => project.externalProjectId))
                      : new Set(),
                  )
                }
              />
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.selectAllProjects} />
              </TypographyP>
            </label>
            <ul className="divide-y divide-border">
              {projects.map((project) => {
                const latest = latestByProject.get(project.externalProjectId);
                const disabled = Boolean(latest && isMigrationActive(latest));
                return (
                  <li key={project.externalProjectId}>
                    <label className="flex items-center gap-3 px-4 py-3">
                      <Checkbox
                        checked={selected.has(project.externalProjectId)}
                        disabled={disabled}
                        aria-label={intl.formatMessage(messages.selectProject, {
                          name: project.name,
                        })}
                        onCheckedChange={(checked) =>
                          toggle(project.externalProjectId, checked === true)
                        }
                      />
                      <div className="min-w-0 flex-1">
                        <TypographyP size="small" weight="medium" className="truncate">
                          {project.name}
                        </TypographyP>
                        <TypographyP size="small" tone="subtle">
                          <FormattedMessage
                            {...messages.projectLanguages}
                            values={{
                              source: project.sourceLocale ?? "—",
                              count: project.targetLocales.length,
                            }}
                          />
                        </TypographyP>
                      </div>
                      {latest ? <MigrationStatusBadge migration={latest} /> : null}
                      {latest?.targetId && !isMigrationActive(latest) ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          nativeButton={false}
                          render={
                            <Link href={`/org/${organizationSlug}/projects/${latest.targetId}`} />
                          }
                        >
                          <FormattedMessage {...messages.openTarget} />
                        </Button>
                      ) : null}
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2">
            <Switch
              checked={includeUnapproved}
              onCheckedChange={(checked) => setIncludeUnapproved(checked)}
            />
            <TypographyP size="small">
              <FormattedMessage {...messages.includeUnapprovedLabel} />
            </TypographyP>
          </label>
          <label className="flex items-center gap-2">
            <Switch
              checked={includeBranches}
              onCheckedChange={(checked) => setIncludeBranches(checked)}
            />
            <TypographyP size="small">
              <FormattedMessage {...messages.includeBranchesLabel} />
            </TypographyP>
          </label>
          <div className="ms-auto">
            <Button
              type="button"
              disabled={selected.size === 0}
              onClick={() => setIsReviewOpen(true)}
            >
              <FormattedMessage {...messages.moveProjects} values={{ count: selected.size }} />
            </Button>
          </div>
        </div>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.translationsHint} />
        </TypographyP>
      </Rows>

      <MigrationReviewDialog
        organizationSlug={organizationSlug}
        open={isReviewOpen}
        onOpenChange={setIsReviewOpen}
        projects={projects.filter((project) => selected.has(project.externalProjectId))}
        includeBranches={includeBranches}
        isStarting={start.isPending}
        onConfirm={() => start.mutate()}
      />
    </section>
  );
}

function MigrationReviewDialog({
  organizationSlug,
  open,
  onOpenChange,
  projects,
  includeBranches,
  isStarting,
  onConfirm,
}: {
  organizationSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: MigratableProject[];
  includeBranches: boolean;
  isStarting: boolean;
  onConfirm: () => void;
}) {
  const listed = projects.slice(0, REVIEW_PREVIEW_LIMIT);
  const previews = useQueries({
    queries: listed.map((project) => ({
      queryKey: [...migrationsQueryKey(organizationSlug), "preview", project.externalProjectId],
      enabled: open,
      retry: false,
      staleTime: 60_000,
      queryFn: async () => {
        const response = await migrationApi().projects[":externalProjectId"].preview.$get({
          param: { organizationSlug, externalProjectId: project.externalProjectId },
        });
        if (!response.ok) throw new MigrationRequestError(await errorCodeOf(response));
        const body = (await response.json()) as { preview: ProjectPreview };
        return body.preview;
      },
    })),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.reviewTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.reviewDescription} />
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-md border border-border">
          {listed.map((project, index) => {
            const preview = previews[index];
            return (
              <li key={project.externalProjectId} className="px-3 py-2">
                <TypographyP size="small" weight="medium" className="truncate">
                  {project.name}
                </TypographyP>
                {preview?.isLoading ? (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.reviewLoading} />
                  </TypographyP>
                ) : preview?.data ? (
                  <>
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.fileCount}
                        values={{ count: preview.data.fileCount }}
                      />
                      {" · "}
                      <FormattedMessage
                        {...messages.languageCount}
                        values={{ count: preview.data.targetLocales.length }}
                      />
                      {" · "}
                      <FormattedMessage
                        {...messages.versionCount}
                        values={{ count: includeBranches ? preview.data.branches.length : 0 }}
                      />
                    </TypographyP>
                    {preview.data.unsupportedFileCount > 0 ? (
                      <TypographyP size="small" className="text-warning-foreground">
                        <FormattedMessage
                          {...messages.reviewUnsupported}
                          values={{ count: preview.data.unsupportedFileCount }}
                        />
                      </TypographyP>
                    ) : null}
                  </>
                ) : (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.reviewPreviewFailed} />
                  </TypographyP>
                )}
              </li>
            );
          })}
        </ul>
        {projects.length > listed.length ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...messages.reviewMore}
              values={{ count: projects.length - listed.length }}
            />
          </TypographyP>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button type="button" disabled={isStarting || projects.length === 0} onClick={onConfirm}>
            <FormattedMessage {...messages.startMove} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
