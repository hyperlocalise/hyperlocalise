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
import type { ReactNode } from "react";
import { ClockIcon, PaperPlaneRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { MessageText } from "@/packages/strings/showing-messages/message-text";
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
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import type { TranslationAsSourceSend } from "../browsing-files/sent-files";
import { sendTranslationDialogMessages as messages } from "./send-translation-dialog.messages";
import { ExactTime } from "@/components/ui/relative-time";

/** A project that can take the translation as its source. */
export type TranslationDestination = {
  id: string;
  name: string;
  icon?: ProjectIcon | null;
  sourceLocale: string;
  keepsApprovedOnSourceChange: boolean;
};

/** Why a file wasn't sent. */
export type TranslationSendFailure =
  | { kind: "failed"; reason: string }
  /** Some strings have no approved translation yet. The first of them are listed. */
  | {
      kind: "not_approved";
      locale: string;
      missingCount: number;
      totalCount: number;
      missingStrings: readonly { key: string; sourceText: string }[];
    };

/** What the chosen project has at the path a send writes to, as the route describes it. */
export type DestinationFile = {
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
    date: formatTimestamp(file.addedAt ?? "", intl),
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

/** Sends the translation of a file to another project of the workspace, as its source file. */
export function SendTranslationDialog({
  open,
  onOpenChange,
  sourcePath,
  destinations,
  loadFailure = null,
  destination,
  onDestinationChange,
  destinationFile,
  lastSend = null,
  sending = false,
  failure = null,
  onSend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourcePath: string;
  /** Null until they are loaded. */
  destinations: readonly TranslationDestination[] | null;
  loadFailure?: { reason: string; retrying: boolean; onRetry: () => void } | null;
  /** The chosen project, or null when there is none to choose. */
  destination: TranslationDestination | null;
  onDestinationChange: (destination: TranslationDestination) => void;
  /** What the chosen project has at that path now, which people see before they send. */
  destinationFile:
    | { state: "checking"; file: DestinationFile | null }
    | { state: "failed"; onRetry: () => void }
    | { state: "ready"; file: DestinationFile | null };
  /** When the file was last sent to the chosen project. */
  lastSend?: Pick<TranslationAsSourceSend, "sentAt" | "changedSinceSent" | "locale"> | null;
  sending?: boolean;
  failure?: TranslationSendFailure | null;
  /** `replaceVersionId` is the version people saw before they chose to replace it. */
  onSend: (replaceVersionId?: string) => void;
}) {
  const intl = useIntl();
  const file = destinationFile.state === "failed" ? null : destinationFile.file;
  // A file this file did not send is replaced only once the person has seen what it is.
  const replacing = file?.state === "other" || file?.state === "from_sync" ? file : null;

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      closeOnly={
        loadFailure || (destinations && destination === null) ? (
          <FormattedMessage {...messages.close} />
        ) : undefined
      }
      submitLabel={
        <FormattedMessage {...(destination && replacing ? messages.replace : messages.send)} />
      }
      submitIcon={<PaperPlaneRightIcon data-icon="inline-start" />}
      pending={sending}
      // Sent only on what the person sees now of the chosen project's file.
      submitDisabled={destination === null || destinationFile.state !== "ready"}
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
        destination && destinationFile.state === "failed" ? (
          <FailureNotice
            title={intl.formatMessage(messages.destinationFileLoadFailed, {
              project: destination.name,
            })}
            action={
              <Button type="button" variant="outline" size="sm" onClick={destinationFile.onRetry}>
                <FormattedMessage {...messages.tryAgain} />
              </Button>
            }
          />
        ) : failure ? (
          <SendFailure failure={failure} />
        ) : null
      }
      onSubmit={() => onSend(replacing?.versionId)}
    >
      {loadFailure ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          description={loadFailure.reason}
          retrying={loadFailure.retrying}
          onRetry={loadFailure.onRetry}
        />
      ) : destinations === null ? (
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
              disabled={sending}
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
                    onSelect: () => onDestinationChange(entry),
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
                <ExactTime value={lastSend.sentAt} />
              </SetValue>
            </OptionRow>
          ) : null}
        </Box>
      )}
    </FormDialog>
  );
}

const projectIconTile = ({ id, icon }: TranslationDestination) => (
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
function SendFailure({ failure }: { failure: TranslationSendFailure }) {
  const intl = useIntl();
  const title = intl.formatMessage(messages.sendFailed);
  if (failure.kind === "failed") {
    return <FailureNotice title={title} reason={failure.reason} />;
  }
  const { missingCount, totalCount, missingStrings } = failure;
  const moreCount = missingCount - missingStrings.length;
  return (
    <FailureNotice
      title={title}
      reason={intl.formatMessage(messages.notApproved, {
        missingCount,
        totalCount,
        language: formatLocaleDisplayName(intl, failure.locale),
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
