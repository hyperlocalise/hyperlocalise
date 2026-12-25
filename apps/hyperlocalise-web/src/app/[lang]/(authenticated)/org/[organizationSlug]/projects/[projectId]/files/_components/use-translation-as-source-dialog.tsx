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
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { useState, type ReactNode } from "react";
import { ClockIcon, PaperPlaneRightIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";
import { z } from "zod";

import { MessageText } from "@/components/content-editor/message-format/message-text";
import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";

import {
  fetchTranslationAsSourceSends,
  translationAsSourceSendsQueryKey,
} from "./translation-as-source-sent-mark";
import { useTranslationAsSourceDialogMessages as messages } from "./use-translation-as-source-dialog.messages";

type TranslationSourceDestination = {
  id: string;
  name: string;
  icon?: ProjectIcon | null;
  sourceLocale: string;
  keepsApprovedOnSourceChange: boolean;
};

const notApprovedBodySchema = z.object({
  error: z.literal("translations_not_approved"),
  details: z.object({
    missingCount: z.number(),
    totalCount: z.number(),
    missingStrings: z.array(z.object({ key: z.string(), sourceText: z.string() })),
  }),
});

type NotApprovedDetails = z.infer<typeof notApprovedBodySchema>["details"];

/** The send was refused because some strings have no approved translation yet. */
class TranslationsNotApprovedError extends Error {
  readonly details: NotApprovedDetails;
  readonly locale: string;

  constructor(details: NotApprovedDetails, locale: string) {
    super("translations_not_approved");
    this.name = "TranslationsNotApprovedError";
    this.details = details;
    this.locale = locale;
  }
}

/** Refusals a person can reach from the dialog, by the route's error code. */
const REFUSAL_MESSAGES: Partial<Record<string, MessageDescriptor>> = {
  file_reads_differently: messages.readsDifferently,
  file_check_unavailable: messages.checkUnavailable,
  file_cannot_be_written: messages.cannotBeWritten,
  source_file_not_ready: messages.notReady,
  source_file_read_failed: messages.readFailed,
  no_strings: messages.noStrings,
  forbidden: messages.roleCannotSend,
  destination_file_replaced: messages.destinationChanged,
  destination_branch_protected: messages.destinationBranchProtected,
};

/** What the chosen project has at the path a send writes to, as the route describes it. */
type DestinationFile = {
  state: "empty" | "sent_from_here" | "from_sync" | "other";
  path: string;
  addedAt: string | null;
  versionId?: string;
  addedBy?: string | null;
  sentFrom?: { thisProject: boolean; projectName: string | null; sourcePath: string } | null;
};

/** Where the chosen project's file came from, for a file a send would replace. */
function describeDestinationFile(intl: IntlShape, file: DestinationFile, project: string): string {
  const values = {
    project,
    file: file.path,
    date: intl.formatDate(file.addedAt ?? undefined, { dateStyle: "medium", timeStyle: "short" }),
  };
  if (file.state === "from_sync") {
    return intl.formatMessage(messages.destinationFromSync, values);
  }
  if (file.sentFrom?.thisProject) {
    return intl.formatMessage(messages.destinationSentFromFile, {
      ...values,
      sourceFile: file.sentFrom.sourcePath,
    });
  }
  if (file.sentFrom) {
    return file.sentFrom.projectName
      ? intl.formatMessage(messages.destinationSentFromProject, {
          ...values,
          fromProject: file.sentFrom.projectName,
        })
      : intl.formatMessage(messages.destinationSentFromAnotherProject, values);
  }
  return file.addedBy
    ? intl.formatMessage(messages.destinationUploadedBy, { ...values, person: file.addedBy })
    : intl.formatMessage(messages.destinationAdded, values);
}

function translationSourceApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files["translation-source"];
}

export function UseTranslationAsSourceDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePath,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  /** Called once the other project has the file. */
  onSent?: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const destinationsQuery = useQuery({
    queryKey: ["project-translation-source-destinations", organizationSlug, projectId],
    enabled: open,
    queryFn: async () => {
      const fallback = intl.formatMessage(messages.loadFailed);
      try {
        const response = await translationSourceApi().destinations.$get({
          param: { organizationSlug, projectId },
        });
        if (response.status !== 200) {
          throw await readApiResponseError(response, fallback);
        }
        const body = await response.json();
        return body.destinations;
      } catch (error) {
        if (error instanceof ApiResponseError) {
          throw error;
        }
        throw new Error(fallback, { cause: error instanceof Error ? error : undefined });
      }
    },
  });

  // The same list the Files page marks its rows with; without it the dialog just says nothing.
  const sendsQuery = useQuery({
    queryKey: translationAsSourceSendsQueryKey(organizationSlug, projectId),
    enabled: open,
    queryFn: () => fetchTranslationAsSourceSends(organizationSlug, projectId),
  });

  const destinations = destinationsQuery.data ?? [];
  const destination =
    destinations.find((entry) => entry.id === selectedId) ?? destinations[0] ?? null;

  // What the chosen project has at that path, shown before sending; the server checks it again.
  const destinationFileQueryKey = [
    "project-translation-source-destination-file",
    organizationSlug,
    projectId,
    sourcePath,
    destination?.id ?? null,
  ];
  const destinationFileQuery = useQuery({
    queryKey: destinationFileQueryKey,
    enabled: open && destination !== null,
    staleTime: 0,
    queryFn: async (): Promise<DestinationFile | null> => {
      if (!destination) {
        return null;
      }
      const response = await translationSourceApi()["destination-file"].$get({
        param: { organizationSlug, projectId },
        query: { sourcePath, destinationProjectId: destination.id },
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.sendFailed));
      }
      return (await response.json()).destinationFile;
    },
  });
  // A failed re-read keeps the earlier data; the notice is built only from a current read.
  const destinationFile = destinationFileQuery.isSuccess ? destinationFileQuery.data : null;
  // A file this file did not send is replaced only once the person has seen what it is.
  const replacing =
    destinationFile?.state === "other" || destinationFile?.state === "from_sync"
      ? destinationFile
      : null;
  const lastSend = destination
    ? sendsQuery.data?.get(sourcePath)?.find((send) => send.destinationProjectId === destination.id)
    : undefined;
  const loadErrorMessage =
    destinationsQuery.error instanceof Error
      ? destinationsQuery.error.message
      : intl.formatMessage(messages.loadFailed);

  const sendMutation = useMutation({
    mutationFn: async ({
      target,
      replaceVersionId,
    }: {
      target: TranslationSourceDestination;
      replaceVersionId?: string;
    }) => {
      const fallback = intl.formatMessage(messages.sendFailed);
      try {
        const response = await translationSourceApi().$post({
          param: { organizationSlug, projectId },
          json: { sourcePath, destinationProjectId: target.id, replaceVersionId },
        });
        if (response.status === 201) {
          return target;
        }
        if (response.status === 409) {
          const refusal = notApprovedBodySchema.safeParse(
            await response
              .clone()
              .json()
              .catch(() => null),
          );
          if (refusal.success) {
            throw new TranslationsNotApprovedError(refusal.data.details, target.sourceLocale);
          }
        }
        const failure = await readApiResponseError(response, fallback);
        const refusal = failure.code ? REFUSAL_MESSAGES[failure.code] : undefined;
        throw refusal ? new ApiResponseError(intl.formatMessage(refusal), failure) : failure;
      } catch (error) {
        if (error instanceof ApiResponseError || error instanceof TranslationsNotApprovedError) {
          throw error;
        }
        throw new Error(fallback, { cause: error instanceof Error ? error : undefined });
      }
    },
    // The chosen project's file is read again after any send, so the notice stays true.
    onSettled: () => queryClient.invalidateQueries({ queryKey: destinationFileQueryKey }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: translationAsSourceSendsQueryKey(organizationSlug, projectId),
      });
      onOpenChange(false);
      onSent?.();
    },
  });

  const checkFailed = destinationFileQuery.isError && !destinationFileQuery.isFetching;

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      closeOnly={
        destinationsQuery.isError || (destinationsQuery.data && destination === null) ? (
          <FormattedMessage {...messages.close} />
        ) : undefined
      }
      submitLabel={
        <FormattedMessage {...(destination && replacing ? messages.replace : messages.send)} />
      }
      submitIcon={<PaperPlaneRightIcon data-icon="inline-start" />}
      pending={sendMutation.isPending}
      // Sent only on what the person sees now of the chosen project's file.
      submitDisabled={
        destination === null || !destinationFileQuery.isSuccess || destinationFileQuery.isFetching
      }
      warning={
        destination && replacing ? (
          <>
            <Text size="inherit">{describeDestinationFile(intl, replacing, destination.name)}</Text>
            <Text size="inherit">
              <FormattedMessage {...messages.destinationReplaceConsequence} />
            </Text>
          </>
        ) : null
      }
      failure={
        destination && checkFailed ? (
          <FailureNotice
            title={intl.formatMessage(messages.destinationFileLoadFailed, {
              project: destination.name,
            })}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void destinationFileQuery.refetch()}
              >
                <FormattedMessage {...messages.tryAgain} />
              </Button>
            }
          />
        ) : sendMutation.error ? (
          <SendFailure error={sendMutation.error} />
        ) : null
      }
      onSubmit={() => {
        if (destination) {
          sendMutation.mutate({ target: destination, replaceVersionId: replacing?.versionId });
        }
      }}
    >
      {destinationsQuery.isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          description={loadErrorMessage}
          retrying={destinationsQuery.isFetching}
          onRetry={() => void destinationsQuery.refetch()}
        />
      ) : destinationsQuery.data == null ? (
        <Box display="flex" alignX="center" paddingY="4u">
          <Spinner />
        </Box>
      ) : destination === null ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.noDestinations} />
        </Text>
      ) : (
        <Box>
          <OptionRow label={<FormattedMessage {...messages.fileLabel} />}>
            <SetValue icon={<FileKindIcon path={sourcePath} size="small" />}>
              <MiddleCutText>{sourcePath}</MiddleCutText>
            </SetValue>
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.projectLabel} />}
            help={
              destination.keepsApprovedOnSourceChange ? (
                <FormattedMessage
                  {...messages.keepsApprovedNote}
                  values={{ project: destination.name }}
                />
              ) : null
            }
          >
            <PropertyMenu
              showCaret
              name={intl.formatMessage(messages.projectLabel)}
              value={destination.name}
              icon={projectIconTile(destination)}
              searchPlaceholder={intl.formatMessage(messages.searchProjects)}
              disabled={sendMutation.isPending}
              groups={[
                {
                  id: "projects",
                  options: destinations.map((entry) => ({
                    value: entry.id,
                    label: entry.name,
                    keywords: [entry.sourceLocale],
                    icon: projectIconTile(entry),
                    detail: <Language locale={entry.sourceLocale} show="code" />,
                    checked: entry.id === destination.id,
                    onSelect: () => {
                      setSelectedId(entry.id);
                      sendMutation.reset();
                    },
                  })),
                },
              ]}
            />
          </OptionRow>
          <OptionRow label={<FormattedMessage {...messages.translationLabel} />}>
            <SetValue>
              <Language locale={destination.sourceLocale} />
            </SetValue>
          </OptionRow>
          {lastSend ? (
            <OptionRow
              label={<FormattedMessage {...messages.lastSentLabel} />}
              help={
                lastSend.changedSinceSent ? (
                  <FormattedMessage
                    {...messages.lastSentChanged}
                    values={{ language: formatLocaleDisplayName(intl, lastSend.locale) }}
                  />
                ) : null
              }
            >
              <SetValue icon={<ClockIcon className="size-3.5" aria-hidden />}>
                {intl.formatDate(lastSend.sentAt, { dateStyle: "medium", timeStyle: "short" })}
              </SetValue>
            </OptionRow>
          ) : null}
        </Box>
      )}
    </FormDialog>
  );
}

const projectIconTile = ({ id, icon }: TranslationSourceDestination) => (
  <ProjectIconTile icon={resolveProjectIcon(icon, id)} size="2xs" />
);

/** A value that can't be changed here, in line with the ones that can. */
function SetValue({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <Box
      tagName="span"
      display="flex"
      minWidth="0"
      alignY="center"
      spacing="1u"
      paddingX="1u"
      textSize="small"
    >
      {icon}
      {children}
    </Box>
  );
}

/** Why the file was not sent, with the strings that still need an approved translation. */
function SendFailure({ error }: { error: Error }) {
  const intl = useIntl();
  const title = intl.formatMessage(messages.sendFailed);
  if (!(error instanceof TranslationsNotApprovedError)) {
    return <FailureNotice title={title} reason={error.message} />;
  }
  const { missingCount, totalCount, missingStrings } = error.details;
  const moreCount = missingCount - missingStrings.length;
  return (
    <FailureNotice
      title={title}
      reason={intl.formatMessage(messages.notApproved, {
        missingCount,
        totalCount,
        language: formatLocaleDisplayName(intl, error.locale),
      })}
      action={
        missingStrings.length > 0 ? (
          <List spacing="0.5u" size="small" maxHeight="small">
            {missingStrings.map((missing) => (
              <ListItem key={missing.key}>
                <Tooltip whenTruncated>
                  <TooltipTrigger
                    render={<Text tagName="div" lineClamp={1} size="inherit" tone="content" />}
                  >
                    <MessageText text={missing.sourceText} />
                  </TooltipTrigger>
                  <TooltipContent>{missing.sourceText}</TooltipContent>
                </Tooltip>
              </ListItem>
            ))}
            {moreCount > 0 ? (
              <ListItem>
                <Text tagName="div" tone="subtle" size="inherit">
                  <FormattedMessage {...messages.moreMissing} values={{ count: moreCount }} />
                </Text>
              </ListItem>
            ) : null}
          </List>
        ) : null
      }
    />
  );
}
