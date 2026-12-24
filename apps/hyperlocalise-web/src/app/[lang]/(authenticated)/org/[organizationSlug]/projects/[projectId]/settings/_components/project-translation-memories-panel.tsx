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
import { useRef, useState } from "react";
import { DatabaseIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { MemoryPenaltySelect } from "@/components/translation-memory/memory-penalty-select";
import { MemoryRoleSelect } from "@/components/translation-memory/memory-role-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import type {
  MemoryAttachmentRole,
  ProjectMemoryAttachment,
} from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { List, ListItem } from "@/components/ui/list";

import { projectTranslationMemoriesMessages as messages } from "./project-translation-memories-panel.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

/** Where a promotion shows its count, apart from "Saved" beside the memory's name. */
const promotedPlace = (memoryId: string) => `promoted:${memoryId}`;

export function projectTranslationMemoriesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-translation-memories", organizationSlug, projectId];
}

/**
 * The project's translation memories with how it uses each one: Working, Master or Reference. A
 * Master memory shows how many approved translations it does not hold yet and promotes them on
 * request, after a confirmation that says what will change.
 */
export function ProjectTranslationMemoriesPanel({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const queryKey = projectTranslationMemoriesQueryKey(organizationSlug, projectId);
  const [promoteTarget, setPromoteTarget] = useState<ProjectMemoryAttachment | null>(null);

  const attachmentsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      try {
        const body = await goSvcClient.memory.projects.listForProject(organizationSlug, projectId);
        return body.attachments;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadError)), {
          cause: error,
        });
      }
    },
  });

  const sharedProjectsQuery = useQuery({
    queryKey: ["translation-memory-projects", organizationSlug, promoteTarget?.memoryId],
    enabled: promoteTarget !== null,
    queryFn: async () => {
      const body = await goSvcClient.memory.projects.list(
        organizationSlug,
        promoteTarget?.memoryId ?? "",
      );
      return body.projects;
    },
  });

  const done = useDoneMark();
  const updateAttachment = useMutation({
    onMutate: failure.clear,
    mutationFn: async (input: {
      memoryId: string;
      role?: MemoryAttachmentRole;
      autoPromote?: boolean;
      matchPenalty?: number;
    }) => {
      const { memoryId, ...changes } = input;
      try {
        await goSvcClient.memory.projects.attach(organizationSlug, memoryId, {
          projectId,
          ...changes,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.updateFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (_data, { memoryId }) => {
      await queryClient.invalidateQueries({ queryKey });
      done.show(intl.formatMessage(doneMarkMessages.saved), memoryId);
    },
    onError: (error) => failure.show(intl.formatMessage(messages.updateFailed), error),
  });

  // `isPending` reaches the button a moment after the click, so a double click would send the
  // promotion, and record it in the activity log, twice.
  const isPromoting = useRef(false);
  const promoteFailure = useFailureNotice();
  const promote = useMutation({
    onMutate: promoteFailure.clear,
    mutationFn: async (memoryId: string) => {
      try {
        return await goSvcClient.memory.entries.promoteFromProject(organizationSlug, memoryId, {
          projectId,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.promoteFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (result, memoryId) => {
      setPromoteTarget(null);
      await queryClient.invalidateQueries({ queryKey });
      done.show(
        intl.formatMessage(messages.promoted, { count: result.promoted }),
        promotedPlace(memoryId),
      );
    },
    onError: (error) => promoteFailure.show(intl.formatMessage(messages.promoteFailed), error),
    onSettled: () => {
      isPromoting.current = false;
    },
  });

  const attachments = attachmentsQuery.data ?? [];
  const hasMaster = attachments.some((attachment) => attachment.role === "master");
  const hasWorking = attachments.some((attachment) => attachment.role === "working");
  const otherProjects = Math.max(
    0,
    (sharedProjectsQuery.data ?? []).filter((project) => project.projectId !== projectId).length,
  );

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <ProjectSettingsSectionHeading
        icon={DatabaseIcon}
        tone="beam"
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
      />
      {attachmentsQuery.isLoading ? <Spinner /> : null}
      {attachmentsQuery.isError ? (
        <LoadError
          size="compact"
          title={attachmentsQuery.error.message}
          onRetry={() => void attachmentsQuery.refetch()}
        />
      ) : null}
      {attachmentsQuery.isSuccess && attachments.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.empty} />
        </TypographyP>
      ) : null}
      {hasMaster && !hasWorking ? (
        <Alert intent="warning" announce="static">
          <AlertDescription>
            <FormattedMessage {...messages.noWorkingWarning} />
          </AlertDescription>
        </Alert>
      ) : null}
      {attachments.length > 0 ? (
        <List spacing="1u">
          {attachments.map((attachment) => {
            const pending = attachment.pendingPromotionCount;
            return (
              <ListItem key={attachment.memoryId}>
                <Box
                  display="grid"
                  spacing="1u"
                  borderRadius="medium"
                  border="standard"
                  background="surface"
                  paddingX="1.5u"
                  paddingY="1u"
                >
                  <Row
                    spacing="1.5u"
                    alignX="spaceBetween"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    <Row spacing="1u" alignY="center" width="auto" minWidth="0">
                      <OrgNavLink
                        href={`/org/${organizationSlug}/translation-memories/${attachment.memoryId}`}
                        className="truncate text-sm font-medium text-foreground hover:underline"
                      >
                        {attachment.memoryName}
                      </OrgNavLink>
                      {attachment.source === "external_tms" ? (
                        <Badge variant="outline">
                          <FormattedMessage {...messages.external} />
                        </Badge>
                      ) : null}
                      {done.markAt(attachment.memoryId)}
                    </Row>
                    <Row
                      spacing="1.5u"
                      alignX="end"
                      alignY="center"
                      wrap="wrap"
                      constrainChildren={false}
                      width="auto"
                    >
                      {/* Penalties work on the memories we store, not on a connected TMS's. */}
                      {attachment.source === "native" ? (
                        <MemoryPenaltySelect
                          id={`project-memory-penalty-${attachment.memoryId}`}
                          penalty={attachment.matchPenalty}
                          disabled={!canManage || updateAttachment.isPending}
                          onPenaltyChange={(matchPenalty) =>
                            updateAttachment.mutate({ memoryId: attachment.memoryId, matchPenalty })
                          }
                        />
                      ) : null}
                      <MemoryRoleSelect
                        id={`project-memory-role-${attachment.memoryId}`}
                        role={attachment.role}
                        autoPromote={attachment.autoPromote}
                        disabled={!canManage || updateAttachment.isPending}
                        masterDisabled={
                          attachment.source !== "native" || attachment.status !== "active"
                        }
                        onRoleChange={(role) =>
                          updateAttachment.mutate({ memoryId: attachment.memoryId, role })
                        }
                        onAutoPromoteChange={(autoPromote) =>
                          updateAttachment.mutate({ memoryId: attachment.memoryId, autoPromote })
                        }
                      />
                    </Row>
                  </Row>
                  {updateAttachment.variables?.memoryId === attachment.memoryId
                    ? failure.notice
                    : null}
                  {attachment.role === "master" && pending !== null ? (
                    <Row
                      spacing="1.5u"
                      alignX="spaceBetween"
                      alignY="center"
                      wrap="wrap"
                      constrainChildren={false}
                      width="auto"
                    >
                      <TypographyP size="small" tone="subtle" numeric="tabular">
                        <FormattedMessage {...messages.pendingCount} values={{ count: pending }} />
                      </TypographyP>
                      <Row
                        spacing="1.5u"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                      >
                        {done.markAt(promotedPlace(attachment.memoryId))}
                        {canManage ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={pending === 0 || promote.isPending}
                            onClick={() => setPromoteTarget(attachment)}
                          >
                            <FormattedMessage {...messages.promoteNow} />
                          </Button>
                        ) : null}
                      </Row>
                    </Row>
                  ) : null}
                </Box>
              </ListItem>
            );
          })}
        </List>
      ) : null}

      <AlertDialog
        open={promoteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !promote.isPending) {
            setPromoteTarget(null);
            promoteFailure.clear();
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage
                {...messages.promoteTitle}
                values={{ memoryName: promoteTarget?.memoryName ?? "" }}
              />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                {...messages.promoteDescription}
                values={{
                  count: promoteTarget?.pendingPromotionCount ?? 0,
                  memoryName: promoteTarget?.memoryName ?? "",
                }}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          {sharedProjectsQuery.isError ? (
            <LoadError
              size="compact"
              title={<FormattedMessage {...messages.sharedProjectsError} />}
              onRetry={() => void sharedProjectsQuery.refetch()}
              retrying={sharedProjectsQuery.isFetching}
            />
          ) : null}
          {otherProjects > 0 ? (
            <Alert intent="warning" announce="static">
              <AlertDescription>
                <FormattedMessage
                  {...messages.promoteSharedWarning}
                  values={{ count: otherProjects }}
                />
              </AlertDescription>
            </Alert>
          ) : null}
          {promoteFailure.notice}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={promote.isPending}>
              <FormattedMessage {...messages.cancel} />
            </AlertDialogCancel>
            <Button
              type="button"
              pending={promote.isPending || sharedProjectsQuery.isPending}
              // Wait for the shared-project check, so the warning is seen before confirming.
              disabled={promoteTarget === null || !sharedProjectsQuery.isSuccess}
              onClick={() => {
                if (!promoteTarget || isPromoting.current) return;
                isPromoting.current = true;
                promote.mutate(promoteTarget.memoryId);
              }}
            >
              <FormattedMessage {...messages.promoteNow} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Box>
  );
}
