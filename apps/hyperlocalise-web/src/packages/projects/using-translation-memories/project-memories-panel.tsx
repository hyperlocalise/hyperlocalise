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
import { useRef, useState, type ReactElement, type ReactNode } from "react";
import { DatabaseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { LockedNote } from "@/components/ui/locked";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import { ProjectSettingsSectionHeading } from "@/packages/projects/editing-project-settings/project-settings-section-heading";

import { MemoryPenaltySelect } from "./memory-penalty-select";
import { MemoryRoleSelect } from "./memory-role-select";
import { projectTranslationMemoriesMessages as messages } from "./project-memories-panel.messages";
import type { ProjectMemory, ProjectMemoryChange } from "./project-memory";

/** Where a promotion shows its count, apart from "Saved" beside the memory's name. */
const promotedPlace = (memoryId: string) => `promoted:${memoryId}`;

/**
 * The project's translation memories with how it uses each one: Working, Master or Reference. A
 * Master memory shows how many approved translations it does not hold yet and promotes them on
 * request, after a confirmation that says what will change.
 */
export function ProjectMemoriesPanel({
  memories,
  isLoading,
  loadError,
  canManage,
  promoting,
  renderMemoryLink,
  onRetry,
  onReload,
  onChange,
  onPromoteTargetChange,
  onPromote,
}: {
  memories: ProjectMemory[] | undefined;
  isLoading: boolean;
  loadError: string | null;
  canManage: boolean;
  /** Which other projects use the memory that is about to get translations. */
  promoting: {
    /** Undefined until it is known. */
    otherProjects: number | undefined;
    isError: boolean;
    isRetrying: boolean;
    onRetry: () => void;
  };
  renderMemoryLink: (
    memoryId: string,
    props: { className: string; children: ReactNode },
  ) => ReactElement;
  onRetry: () => void;
  /** Loads the memories again after a change. */
  onReload: () => Promise<unknown>;
  onChange: (memoryId: string, change: ProjectMemoryChange) => Promise<unknown>;
  /** People are asked about promoting into this memory. Null once they answered. */
  onPromoteTargetChange: (memoryId: string | null) => void;
  onPromote: (memoryId: string) => Promise<{ promoted: number }>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const promoteFailure = useFailureNotice();
  const done = useDoneMark();
  const [failedMemoryId, setFailedMemoryId] = useState<string | null>(null);
  const [promoteTarget, setPromoteTarget] = useState<ProjectMemory | null>(null);
  const { otherProjects } = promoting;

  function choosePromoteTarget(memory: ProjectMemory | null) {
    setPromoteTarget(memory);
    onPromoteTargetChange(memory?.memoryId ?? null);
  }

  const update = useAction({
    onStart: failure.clear,
    run: ({ memoryId, ...change }: ProjectMemoryChange & { memoryId: string }) =>
      onChange(memoryId, change),
    onDone: async (_result, { memoryId }) => {
      await onReload();
      done.show(intl.formatMessage(doneMarkMessages.saved), memoryId);
    },
    onFail: ({ memoryId }, error) => {
      setFailedMemoryId(memoryId);
      failure.show(intl.formatMessage(messages.updateFailed), error);
    },
  });

  // `isPending` reaches the button a moment after the click, so a double click would send the
  // promotion, and record it in the activity log, twice.
  const isPromoting = useRef(false);
  const promote = useAction({
    onStart: promoteFailure.clear,
    run: onPromote,
    onDone: async (result, memoryId) => {
      isPromoting.current = false;
      choosePromoteTarget(null);
      await onReload();
      done.show(
        intl.formatMessage(messages.promoted, { count: result.promoted }),
        promotedPlace(memoryId),
      );
    },
    onFail: (_memoryId, error) => {
      isPromoting.current = false;
      promoteFailure.show(intl.formatMessage(messages.promoteFailed), error);
    },
  });

  const attachments = memories ?? [];
  const hasMaster = attachments.some((attachment) => attachment.role === "master");
  const hasWorking = attachments.some((attachment) => attachment.role === "working");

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
      {canManage || attachments.length === 0 ? null : (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...messages.viewOnly} />
        </LockedNote>
      )}
      {isLoading ? <Spinner /> : null}
      {loadError ? <LoadError size="compact" title={loadError} onRetry={onRetry} /> : null}
      {memories?.length === 0 && !loadError ? (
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
                      {renderMemoryLink(attachment.memoryId, {
                        className: "truncate text-sm font-medium text-foreground hover:underline",
                        children: attachment.memoryName,
                      })}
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
                      <ViewOnlyFields when={!canManage}>
                        {/* Penalties work on the memories we store, not on a connected TMS's. */}
                        {attachment.source === "native" ? (
                          <MemoryPenaltySelect
                            id={`project-memory-penalty-${attachment.memoryId}`}
                            penalty={attachment.matchPenalty}
                            disabled={update.isPending}
                            onPenaltyChange={(matchPenalty) =>
                              update.start({ memoryId: attachment.memoryId, matchPenalty })
                            }
                          />
                        ) : null}
                        <MemoryRoleSelect
                          id={`project-memory-role-${attachment.memoryId}`}
                          role={attachment.role}
                          autoPromote={attachment.autoPromote}
                          disabled={update.isPending}
                          masterDisabled={
                            attachment.source !== "native" || attachment.status !== "active"
                          }
                          onRoleChange={(role) =>
                            update.start({ memoryId: attachment.memoryId, role })
                          }
                          onAutoPromoteChange={(autoPromote) =>
                            update.start({ memoryId: attachment.memoryId, autoPromote })
                          }
                        />
                      </ViewOnlyFields>
                    </Row>
                  </Row>
                  {failedMemoryId === attachment.memoryId ? failure.notice : null}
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
                            onClick={() => choosePromoteTarget(attachment)}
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

      <ConfirmDialog
        open={promoteTarget !== null}
        onOpenChange={(open) => {
          if (open) return;
          choosePromoteTarget(null);
          promoteFailure.clear();
        }}
        title={
          <FormattedMessage
            {...messages.promoteTitle}
            values={{ memoryName: promoteTarget?.memoryName ?? "" }}
          />
        }
        description={
          <FormattedMessage
            {...messages.promoteDescription}
            values={{
              count: promoteTarget?.pendingPromotionCount ?? 0,
              memoryName: promoteTarget?.memoryName ?? "",
            }}
          />
        }
        warning={
          otherProjects ? (
            <FormattedMessage
              {...messages.promoteSharedWarning}
              values={{ count: otherProjects }}
            />
          ) : null
        }
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        confirmLabel={<FormattedMessage {...messages.promoteNow} />}
        // Wait for the shared-project check, so the warning is seen before confirming.
        confirmDisabled={promoteTarget === null || otherProjects === undefined}
        pending={promote.isPending}
        failure={promoteFailure.notice}
        onConfirm={() => {
          if (!promoteTarget || isPromoting.current) return;
          isPromoting.current = true;
          promote.start(promoteTarget.memoryId);
        }}
      >
        {promoting.isError ? (
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.sharedProjectsError} />}
            onRetry={promoting.onRetry}
            retrying={promoting.isRetrying}
          />
        ) : null}
      </ConfirmDialog>
    </Box>
  );
}
