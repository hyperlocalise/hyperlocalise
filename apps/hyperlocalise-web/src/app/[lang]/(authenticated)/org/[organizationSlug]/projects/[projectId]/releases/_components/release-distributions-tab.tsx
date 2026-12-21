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
import { useState } from "react";
import {
  ArrowSquareOutIcon,
  BroadcastIcon,
  CopyIcon,
  PlusIcon,
  GearSixIcon,
  ProhibitIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TypographyP } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { apiClient } from "@/lib/api-client-instance";

import {
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "../../../../hyperlab/_components/hyperlab-ui";
import { DistributionSettingsDialog } from "./distribution-settings-dialog";
import { distributionSettingsDialogMessages as settingsMessages } from "./distribution-settings-dialog.messages";
import { releaseDistributionsTabMessages as messages } from "./release-distributions-tab.messages";
import { ReleaseReviewDialog } from "./release-review-dialog";
import { releaseReviewDialogMessages as reviewMessages } from "./release-review-dialog.messages";
import {
  EMPTY_REVIEW_FILTERS,
  readReviewState,
  writeReviewState,
  type ReviewFilters,
} from "./release-review-model";
import {
  EMPTY_DISTRIBUTION_FILTERS,
  distributionStatus,
  filterDistributions,
  paginate,
  truncateHash,
  type DistributionFilters,
  type DistributionStatus,
  type OtaDistributionFormat,
  type OtaDistributionView,
} from "./releases-overview-model";
import {
  ReleasesAccessDenied,
  ReleasesFirstUse,
  ReleasesLoadError,
  ReleasesLoadingRows,
  ReleasesNoMatches,
  ReleasesPagination,
} from "./releases-states";

const HOSTED_DESTINATION = "hosted";

type DistributionFilterField = "status" | "format";

type OtaFileOption = { id: string; sourcePath: string; branchName: string };
type OtaBranchOption = { name: string; title: string | null };
type OtaDestinationOption = { id: string; name: string };

export type OtaDistributionsData = {
  distributions: OtaDistributionView[];
  files: OtaFileOption[];
  branches: OtaBranchOption[];
  locales: string[];
  destinations: OtaDestinationOption[];
};

/** A load failure the page can tell apart: 403 shows access denied instead of a retry. */
export class ReleasesLoadFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ReleasesLoadFailure";
  }
}

export function isReleasesAccessDenied(error: unknown) {
  return error instanceof ReleasesLoadFailure && error.status === 403;
}

const FORMAT_MESSAGES = {
  json: messages.formatJson,
  android_xml: messages.formatAndroid,
  ios_strings: messages.formatIos,
} as const satisfies Record<OtaDistributionFormat, MessageDescriptor>;

const STATUS_MESSAGES = {
  live: messages.statusLive,
  failed: messages.statusFailed,
  draft: messages.statusDraft,
  revoked: messages.revoked,
} as const satisfies Record<DistributionStatus, MessageDescriptor>;

const STATUS_BADGE_VARIANT = {
  live: "default",
  failed: "destructive",
  draft: "outline",
  revoked: "secondary",
} as const satisfies Record<
  DistributionStatus,
  "default" | "destructive" | "outline" | "secondary"
>;

function distributionsApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["ota-distributions"];
}

export function otaDistributionsQueryKey(organizationSlug: string, projectId: string) {
  return ["ota-distributions", organizationSlug, projectId];
}

export function useOtaDistributionsQuery(organizationSlug: string, projectId: string) {
  const intl = useIntl();
  return useQuery({
    queryKey: otaDistributionsQueryKey(organizationSlug, projectId),
    retry: (failureCount, error) => !isReleasesAccessDenied(error) && failureCount < 2,
    queryFn: async (): Promise<OtaDistributionsData> => {
      const response = await distributionsApi().$get({
        param: { organizationSlug, projectId },
      });
      if (!response.ok) {
        throw new ReleasesLoadFailure(intl.formatMessage(messages.loadFailed), response.status);
      }
      const body = (await response.json()) as Partial<OtaDistributionsData>;
      return {
        distributions: body.distributions ?? [],
        files: body.files ?? [],
        branches: body.branches ?? [],
        locales: body.locales ?? [],
        destinations: body.destinations ?? [],
      };
    },
  });
}

async function readError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  if (body && typeof body === "object" && "message" in body && typeof body.message === "string") {
    return body.message;
  }
  return fallback;
}

/** How the action reached the CDN cache; see `OtaCachePurgeStatus` in `lib/ota/s3-store`. */
type CachePurge = "purged" | "failed" | "not_configured" | "customer_cdn" | null;

async function readCachePurge(response: Response): Promise<CachePurge> {
  const body = (await response.json().catch(() => null)) as { cachePurge?: unknown } | null;
  switch (body?.cachePurge) {
    case "purged":
    case "failed":
    case "not_configured":
    case "customer_cdn":
      return body.cachePurge;
    default:
      return null;
  }
}

/** The action's toast, warning when apps may keep getting the previous files from the cache. */
function toastCdnAction(intl: IntlShape, done: MessageDescriptor, cachePurge: CachePurge) {
  if (cachePurge === "failed" || cachePurge === "not_configured") {
    toast.warning(intl.formatMessage(done), {
      description: intl.formatMessage(messages.cachePurgeFailed),
    });
    return;
  }
  if (cachePurge === "customer_cdn") {
    toast.success(intl.formatMessage(done), {
      description: intl.formatMessage(messages.cachePurgeCustomerCdn),
    });
    return;
  }
  toast.success(intl.formatMessage(done));
}

function useDistributionAction(
  param: { organizationSlug: string; projectId: string },
  action: "rotate" | "revoke",
  done: MessageDescriptor,
) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (distributionId: string) => {
      const response = await distributionsApi()[":distributionId"][action].$post({
        param: { ...param, distributionId },
      });
      if (!response.ok) {
        throw new Error(await readError(response, intl.formatMessage(messages.actionFailed)));
      }
      return readCachePurge(response);
    },
    onSuccess: async (cachePurge) => {
      toastCdnAction(intl, done, cachePurge);
      await queryClient.invalidateQueries({
        queryKey: otaDistributionsQueryKey(param.organizationSlug, param.projectId),
      });
    },
    onError: (error) => toast.error(error.message),
  });
}

export function ReleaseDistributionsTab({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  // The open review and its filters live in the URL, so they survive a trip to the Content Editor.
  const [reviewState, setReviewState] = useState<{
    distributionId: string | null;
    filters: ReviewFilters;
  }>(() =>
    typeof window === "undefined"
      ? { distributionId: null, filters: EMPTY_REVIEW_FILTERS }
      : readReviewState(new URLSearchParams(window.location.search)),
  );
  const [filters, setFilters] = useState<DistributionFilters>(EMPTY_DISTRIBUTION_FILTERS);
  const [page, setPage] = useState(1);
  const api = distributionsApi();
  const param = { organizationSlug, projectId };
  const listQuery = useOtaDistributionsQuery(organizationSlug, projectId);

  const invalidate = () =>
    queryClient.invalidateQueries({
      queryKey: otaDistributionsQueryKey(organizationSlug, projectId),
    });

  function updateReview(distributionId: string | null, filters: ReviewFilters) {
    setReviewState({ distributionId, filters });
    const url = new URL(window.location.href);
    writeReviewState(url.searchParams, distributionId, filters);
    window.history.replaceState(window.history.state, "", url);
  }
  const rotate = useDistributionAction(param, "rotate", messages.rotatedToast);
  const revoke = useDistributionAction(param, "revoke", messages.revokedToast);

  async function copyText(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(intl.formatMessage(messages.copied));
    } catch {
      toast.error(intl.formatMessage(messages.actionFailed));
    }
  }

  function updateFilters(next: Partial<DistributionFilters>) {
    setFilters((current) => ({ ...current, ...next }));
    setPage(1);
  }

  function toggleFilter(field: DistributionFilterField, value: string) {
    if (field === "status") {
      updateFilters({
        status: filters.status === value ? "all" : (value as DistributionStatus),
      });
    } else {
      updateFilters({
        format: filters.format === value ? "all" : (value as OtaDistributionFormat),
      });
    }
  }

  const statusLabel = intl.formatMessage(messages.columnStatus);
  const formatLabel = intl.formatMessage(messages.columnFormat);
  const filterCategories: ViewToolbarFilterCategory<DistributionFilterField>[] = [
    {
      id: "status",
      label: statusLabel,
      options: (Object.keys(STATUS_MESSAGES) as DistributionStatus[]).map((status) => ({
        value: status,
        label: intl.formatMessage(STATUS_MESSAGES[status]),
      })),
    },
    {
      id: "format",
      label: formatLabel,
      options: (Object.keys(FORMAT_MESSAGES) as OtaDistributionFormat[]).map((format) => ({
        value: format,
        label: intl.formatMessage(FORMAT_MESSAGES[format]),
      })),
    },
  ];
  const activeFilters: ViewToolbarActiveFilter<DistributionFilterField | "query">[] = [
    ...(filters.query.trim() !== ""
      ? [
          {
            id: "query",
            field: "query" as const,
            fieldLabel: intl.formatMessage(messages.searchChipLabel),
            valueLabel: filters.query.trim(),
          },
        ]
      : []),
    ...(filters.status !== "all"
      ? [
          {
            id: "status",
            field: "status" as const,
            fieldLabel: statusLabel,
            valueLabel: intl.formatMessage(STATUS_MESSAGES[filters.status]),
          },
        ]
      : []),
    ...(filters.format !== "all"
      ? [
          {
            id: "format",
            field: "format" as const,
            fieldLabel: formatLabel,
            valueLabel: intl.formatMessage(FORMAT_MESSAGES[filters.format]),
          },
        ]
      : []),
  ];

  const distributions = listQuery.data?.distributions ?? [];
  const reviewDistribution =
    reviewState.distributionId === null
      ? undefined
      : distributions.find(
          (distribution) =>
            distribution.id === reviewState.distributionId && distribution.revokedAt === null,
        );
  const settingsDistribution =
    settingsId === null
      ? undefined
      : distributions.find((distribution) => distribution.id === settingsId);
  const filtered = filterDistributions(distributions, filters);
  const current = paginate(filtered, page);

  const createButton = canManage ? (
    <Button type="button" size="sm" onClick={() => setIsCreateOpen(true)}>
      <PlusIcon data-icon="inline-start" />
      <FormattedMessage {...messages.addButton} />
    </Button>
  ) : null;

  let body;
  if (listQuery.isPending) {
    body = <ReleasesLoadingRows />;
  } else if (listQuery.isError) {
    body = isReleasesAccessDenied(listQuery.error) ? (
      <ReleasesAccessDenied />
    ) : (
      <ReleasesLoadError onRetry={() => void listQuery.refetch()} />
    );
  } else if (distributions.length === 0) {
    body = (
      <ReleasesFirstUse
        icon={BroadcastIcon}
        title={<FormattedMessage {...messages.emptyTitle} />}
        description={
          canManage ? (
            <FormattedMessage {...messages.emptyDescription} />
          ) : (
            <FormattedMessage {...messages.emptyReadOnlyDescription} />
          )
        }
        action={createButton}
      />
    );
  } else {
    body = (
      <div className="flex flex-col gap-3">
        <div className="flex flex-col">
          <ViewToolbar className="bg-transparent px-0">
            <Input
              type="search"
              className="h-7 w-full rounded-full text-xs sm:w-64"
              value={filters.query}
              aria-label={intl.formatMessage(messages.searchLabel)}
              placeholder={intl.formatMessage(messages.searchPlaceholder)}
              onChange={(event) => updateFilters({ query: event.target.value })}
            />
            <ViewToolbarControls>
              <ViewToolbarFilterMenu
                categories={filterCategories}
                selectedValues={{
                  ...(filters.status !== "all" ? { status: [filters.status] } : {}),
                  ...(filters.format !== "all" ? { format: [filters.format] } : {}),
                }}
                onToggleValue={toggleFilter}
                activeCount={
                  (filters.status !== "all" ? 1 : 0) + (filters.format !== "all" ? 1 : 0)
                }
                ariaLabel={intl.formatMessage(messages.filterMenuLabel)}
              />
            </ViewToolbarControls>
          </ViewToolbar>
          <ViewToolbarActiveFilters
            className="px-0"
            filters={activeFilters}
            onRemove={(field) =>
              updateFilters(field === "query" ? { query: "" } : { [field]: "all" })
            }
            onClearAll={() => updateFilters(EMPTY_DISTRIBUTION_FILTERS)}
          />
        </div>

        {filtered.length === 0 ? (
          <ReleasesNoMatches onClear={() => updateFilters(EMPTY_DISTRIBUTION_FILTERS)} />
        ) : (
          <>
            <HyperlabTable
              headers={[
                <FormattedMessage key="name" {...messages.columnName} />,
                <FormattedMessage key="hash" {...messages.columnHash} />,
                <FormattedMessage key="format" {...messages.columnFormat} />,
                <FormattedMessage key="branch" {...messages.columnBranch} />,
                <FormattedMessage key="destination" {...messages.columnDestination} />,
                <FormattedMessage key="release" {...messages.columnLastRelease} />,
                <FormattedMessage key="status" {...messages.columnStatus} />,
                <span key="actions" className="sr-only">
                  <FormattedMessage {...messages.columnActions} />
                </span>,
              ]}
            >
              {current.items.map((distribution) => {
                const status = distributionStatus(distribution);
                return (
                  <HyperlabTableRow key={distribution.id}>
                    <HyperlabTableCell>
                      <span className="font-medium break-words">{distribution.name}</span>
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="font-mono text-xs"
                        title={distribution.publicHash}
                        aria-label={intl.formatMessage(messages.copyHash, {
                          name: distribution.name,
                        })}
                        onClick={() => void copyText(distribution.publicHash)}
                      >
                        {truncateHash(distribution.publicHash)}
                        <CopyIcon data-icon="inline-end" />
                      </Button>
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      <FormattedMessage {...FORMAT_MESSAGES[distribution.format]} />
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      <Badge variant="outline">{distribution.branchName}</Badge>
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      {distribution.destinationName ?? intl.formatMessage(messages.hostedCdn)}
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      {distribution.latestRelease ? (
                        <time dateTime={distribution.latestRelease.releasedAt}>
                          {intl.formatDate(distribution.latestRelease.releasedAt, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </time>
                      ) : (
                        intl.formatMessage(messages.neverReleased)
                      )}
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={STATUS_BADGE_VARIANT[status]}>
                          <FormattedMessage {...STATUS_MESSAGES[status]} />
                        </Badge>
                        {status !== "revoked" &&
                        (distribution.unreleasedChanges?.length ?? 0) > 0 ? (
                          <Badge variant="outline">
                            <FormattedMessage {...settingsMessages.unreleasedBadge} />
                          </Badge>
                        ) : null}
                      </div>
                    </HyperlabTableCell>
                    <HyperlabTableCell className="px-4 py-3 text-end align-middle">
                      <div className="flex flex-wrap justify-end gap-2">
                        {distribution.manifestUrl ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void copyText(distribution.manifestUrl!)}
                          >
                            <ArrowSquareOutIcon data-icon="inline-start" />
                            <FormattedMessage {...messages.copyUrl} />
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={intl.formatMessage(settingsMessages.openSettingsLabel, {
                            name: distribution.name,
                          })}
                          onClick={() => setSettingsId(distribution.id)}
                        >
                          <GearSixIcon data-icon="inline-start" />
                          <FormattedMessage {...settingsMessages.openSettings} />
                        </Button>
                        {status !== "revoked" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant={canManage ? "default" : "outline"}
                            onClick={() => updateReview(distribution.id, EMPTY_REVIEW_FILTERS)}
                          >
                            <FormattedMessage
                              {...(canManage
                                ? reviewMessages.openReview
                                : reviewMessages.openReviewReadOnly)}
                            />
                          </Button>
                        ) : null}
                        {canManage && status !== "revoked" ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={rotate.isPending}
                              onClick={() => rotate.mutate(distribution.id)}
                            >
                              <FormattedMessage {...messages.rotate} />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={revoke.isPending}
                              onClick={() => setRevokeId(distribution.id)}
                            >
                              <FormattedMessage {...messages.revoke} />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </HyperlabTableCell>
                  </HyperlabTableRow>
                );
              })}
            </HyperlabTable>
            <ReleasesPagination page={current} onPageChange={setPage} />
          </>
        )}
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="releases-distributions-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="releases-distributions-heading" className="text-sm font-medium">
            <FormattedMessage {...messages.title} />
          </h2>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.description} />
          </TypographyP>
        </div>
        {distributions.length > 0 ? createButton : null}
      </div>

      {body}

      <AlertDialog
        open={revokeId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRevokeId(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.revokeConfirmTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage {...messages.revokeConfirmDescription} />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage {...messages.cancel} />
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={revoke.isPending || revokeId === null}
              onClick={() => {
                if (!revokeId) {
                  return;
                }
                revoke.mutate(revokeId, {
                  onSettled: () => setRevokeId(null),
                });
              }}
            >
              <ProhibitIcon data-icon="inline-start" />
              <FormattedMessage {...messages.revokeConfirm} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {reviewDistribution ? (
        <ReleaseReviewDialog
          key={reviewDistribution.id}
          organizationSlug={organizationSlug}
          projectId={projectId}
          distribution={reviewDistribution}
          filters={reviewState.filters}
          canPublish={canManage}
          fallbackErrorMessage={intl.formatMessage(messages.actionFailed)}
          onFiltersChange={(next) => updateReview(reviewDistribution.id, next)}
          onClose={() => updateReview(null, EMPTY_REVIEW_FILTERS)}
          onPublished={async (response) => {
            toastCdnAction(intl, messages.releasedToast, await readCachePurge(response));
            updateReview(null, EMPTY_REVIEW_FILTERS);
            await invalidate();
          }}
        />
      ) : null}

      {settingsDistribution ? (
        <DistributionSettingsDialog
          key={settingsDistribution.id}
          open
          distribution={settingsDistribution}
          files={listQuery.data?.files ?? []}
          locales={listQuery.data?.locales ?? []}
          destinations={listQuery.data?.destinations ?? []}
          canManage={canManage}
          onOpenChange={(open) => {
            if (!open) {
              setSettingsId(null);
            }
          }}
          onCopy={(value) => void copyText(value)}
          onSave={async (patch) => {
            const response = await api[":distributionId"].$patch({
              param: { ...param, distributionId: settingsDistribution.id },
              json: patch,
            });
            if (!response.ok) {
              throw new Error(await readError(response, intl.formatMessage(messages.actionFailed)));
            }
            toast.success(
              intl.formatMessage(
                settingsDistribution.latestRelease?.status === "success"
                  ? settingsMessages.savedPendingToast
                  : settingsMessages.savedToast,
              ),
            );
            setSettingsId(null);
            await invalidate();
          }}
        />
      ) : null}

      {canManage ? (
        <CreateDistributionDialog
          open={isCreateOpen}
          files={listQuery.data?.files ?? []}
          branches={listQuery.data?.branches ?? []}
          locales={listQuery.data?.locales ?? []}
          destinations={listQuery.data?.destinations ?? []}
          onOpenChange={setIsCreateOpen}
          onSubmit={async (payload) => {
            const response = await api.$post({ param, json: payload });
            if (!response.ok) {
              throw new Error(await readError(response, intl.formatMessage(messages.actionFailed)));
            }
            toast.success(intl.formatMessage(messages.createdToast));
            setIsCreateOpen(false);
            await invalidate();
          }}
        />
      ) : null}
    </section>
  );
}

function CreateDistributionDialog({
  open,
  files,
  branches,
  locales,
  destinations,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  files: OtaFileOption[];
  branches: OtaBranchOption[];
  locales: string[];
  destinations: OtaDestinationOption[];
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: {
    name: string;
    format: "json" | "android_xml" | "ios_strings";
    branchName: string;
    fileIds: string[];
    locales: string[];
    destinationId: string | null;
  }) => Promise<void>;
}) {
  const intl = useIntl();
  const [name, setName] = useState("");
  const [format, setFormat] = useState<"json" | "android_xml" | "ios_strings">("json");
  const [branchName, setBranchName] = useState(branches[0]?.name ?? "main");
  const [fileIds, setFileIds] = useState<string[]>([]);
  const [selectedLocales, setSelectedLocales] = useState<string[]>([]);
  const [destinationId, setDestinationId] = useState(HOSTED_DESTINATION);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const branchFiles = files.filter((file) => file.branchName === branchName);

  function toggleValue(current: string[], value: string) {
    return current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
  }

  async function handleSubmit() {
    setIsSubmitting(true);
    try {
      await onSubmit({
        name,
        format,
        branchName,
        fileIds,
        locales: selectedLocales,
        destinationId: destinationId === HOSTED_DESTINATION ? null : destinationId,
      });
      setName("");
      setFormat("json");
      setBranchName(branches[0]?.name ?? "main");
      setFileIds([]);
      setSelectedLocales([]);
      setDestinationId(HOSTED_DESTINATION);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.actionFailed),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.dialogTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.dialogDescription} />
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field className="gap-1.5">
            <FieldLabel htmlFor="cdn-distribution-name">
              <FormattedMessage {...messages.nameLabel} />
            </FieldLabel>
            <Input
              id="cdn-distribution-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel>
              <FormattedMessage {...messages.formatLabel} />
            </FieldLabel>
            <Select
              value={format}
              onValueChange={(value) => setFormat(value as "json" | "android_xml" | "ios_strings")}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="json">
                  <FormattedMessage {...messages.formatJson} />
                </SelectItem>
                <SelectItem value="android_xml">
                  <FormattedMessage {...messages.formatAndroid} />
                </SelectItem>
                <SelectItem value="ios_strings">
                  <FormattedMessage {...messages.formatIos} />
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field className="gap-1.5">
            <FieldLabel>
              <FormattedMessage {...messages.branchLabel} />
            </FieldLabel>
            <Select
              value={branchName}
              onValueChange={(value) => {
                if (!value) {
                  return;
                }
                setBranchName(value);
                setFileIds([]);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(branches.length > 0 ? branches : [{ name: "main", title: null }]).map(
                  (branch) => (
                    <SelectItem key={branch.name} value={branch.name}>
                      {branch.title ? `${branch.title} (${branch.name})` : branch.name}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </Field>
          <Field className="gap-1.5">
            <FieldLabel>
              <FormattedMessage {...messages.filesLabel} />
            </FieldLabel>
            <div className="grid gap-2">
              {branchFiles.length === 0 ? (
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...messages.noFilesOnBranch} />
                </TypographyP>
              ) : (
                branchFiles.map((file) => (
                  <label key={file.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={fileIds.includes(file.id)}
                      onCheckedChange={() => setFileIds((current) => toggleValue(current, file.id))}
                    />
                    <span className="font-mono text-xs">{file.sourcePath}</span>
                  </label>
                ))
              )}
            </div>
          </Field>
          <Field className="gap-1.5">
            <FieldLabel>
              <FormattedMessage {...messages.localesLabel} />
            </FieldLabel>
            <div className="flex flex-wrap gap-2">
              {locales.map((locale) => (
                <label key={locale} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={selectedLocales.includes(locale)}
                    onCheckedChange={() =>
                      setSelectedLocales((current) => toggleValue(current, locale))
                    }
                  />
                  {locale}
                </label>
              ))}
            </div>
          </Field>
          <Field className="gap-1.5">
            <FieldLabel>
              <FormattedMessage {...messages.destinationLabel} />
            </FieldLabel>
            <Select
              value={destinationId}
              onValueChange={(value) => {
                if (value) {
                  setDestinationId(value);
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={HOSTED_DESTINATION}>
                  <FormattedMessage {...messages.hostedCdn} />
                </SelectItem>
                {destinations.map((destination) => (
                  <SelectItem key={destination.id} value={destination.id}>
                    {destination.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>
              <FormattedMessage {...messages.customDestinationsHint} />
            </FieldDescription>
          </Field>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            disabled={
              isSubmitting ||
              name.trim().length === 0 ||
              fileIds.length === 0 ||
              selectedLocales.length === 0
            }
            onClick={() => void handleSubmit()}
          >
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.create} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
