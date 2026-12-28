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
import { useState, type ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { JobsIcon, ProjectFilesIcon, ProjectsIcon } from "@/components/ui/app-icons";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { NameSummary } from "@/components/ui/name-summary";
import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { useAction } from "@/hooks/use-action";
import { CONTENT_CHANGE_EVENT_TYPES } from "@/lib/content-change-events/content-change-events-contract";
import { JOB_CHANGE_EVENT_TYPES } from "@/lib/job-change-events/job-change-events-contract";
import type { WebhookEventType } from "@/lib/outbound-webhooks/webhook-event-types";
import { resolveProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";

import { WEBHOOK_EVENTS } from "./webhook-events";
import { webhooksPageContentMessages as messages } from "./webhooks.messages";
import type { WebhookInput } from "./webhooks";

export type WebhookProjectOption = { id: string; name: string };

/** Some of the events of one kind, each with its icon. */
function EventMenu({
  name,
  icon,
  types,
  value,
  all,
  none,
  disabled,
  onValueChange,
}: {
  name: string;
  icon: ReactNode;
  types: readonly WebhookEventType[];
  value: readonly WebhookEventType[];
  all: string;
  none: string;
  disabled: boolean;
  onValueChange: (value: WebhookEventType[]) => void;
}) {
  const intl = useIntl();
  const chosen = types.filter((type) => value.includes(type));
  const label = (type: WebhookEventType) => intl.formatMessage(WEBHOOK_EVENTS[type].label);
  return (
    <PropertyMenu
      multiple
      showCaret
      name={name}
      icon={icon}
      empty={chosen.length === 0}
      value={
        chosen.length === 0 ? (
          none
        ) : chosen.length === types.length ? (
          all
        ) : (
          <NameSummary names={chosen.map(label)} />
        )
      }
      disabled={disabled}
      searchPlaceholder={intl.formatMessage(messages.searchEvents)}
      onSelectAll={chosen.length === types.length ? undefined : () => onValueChange([...types])}
      onClear={chosen.length > 0 ? () => onValueChange([]) : undefined}
      groups={[
        {
          id: "events",
          options: types.map((type) => {
            const { icon: Icon } = WEBHOOK_EVENTS[type];
            const checked = chosen.includes(type);
            return {
              value: type,
              label: label(type),
              icon: <Icon />,
              checked,
              onSelect: () =>
                onValueChange(
                  types.filter((entry) => (entry === type ? !checked : chosen.includes(entry))),
                ),
            };
          }),
        },
      ]}
    />
  );
}

/** Adds an address and says which changes it hears about. */
export function CreateWebhookDialog({
  projects,
  onClose,
  onCreate,
}: {
  projects: readonly WebhookProjectOption[];
  onClose: () => void;
  /** An error says the reason in its message. */
  onCreate: (input: WebhookInput) => Promise<void>;
}) {
  const intl = useIntl();
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [jobEvents, setJobEvents] = useState<WebhookEventType[]>([...JOB_CHANGE_EVENT_TYPES]);
  const [contentEvents, setContentEvents] = useState<WebhookEventType[]>([]);
  const [attempted, setAttempted] = useState(false);
  // An endpoint without a list gets all job changes, also ones that are added later.
  const eventTypes =
    jobEvents.length === JOB_CHANGE_EVENT_TYPES.length && contentEvents.length === 0
      ? []
      : [...jobEvents, ...contentEvents];
  const failure = useFailureNotice();
  const create = useAction({
    onStart: failure.clear,
    run: () =>
      onCreate({
        url: url.trim(),
        description: description.trim() || null,
        eventTypes,
        projectId,
      }),
    onFail: (_input: void, error) =>
      failure.show(
        intl.formatMessage(messages.createFailed),
        (error instanceof Error && error.message) || intl.formatMessage(messages.actionFailed),
      ),
  });
  const project = projects.find(({ id }) => id === projectId);
  const projectIcon = (id: string) => (
    <ProjectIconTile icon={resolveProjectIcon(null, id)} size="2xs" />
  );
  const urlError = url.trim() ? undefined : intl.formatMessage(messages.urlMissing);
  const eventsError =
    jobEvents.length + contentEvents.length > 0
      ? undefined
      : intl.formatMessage(messages.eventsMissing);
  const projectLabel = intl.formatMessage(messages.projectLabel);
  const jobLabel = intl.formatMessage(messages.eventsLabel);
  const contentLabel = intl.formatMessage(messages.contentEventsLabel);

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        // The endpoint may still be made, and this is the only time its secret can be shown.
        if (!open && !create.isPending) onClose();
      }}
      title={<FormattedMessage {...messages.createDialogTitle} />}
      description={<FormattedMessage {...messages.createDialogDescription} />}
      failure={failure.notice}
      note={<FormattedMessage {...messages.urlHint} />}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.create} />}
      pending={create.isPending}
      onSubmit={() => {
        setAttempted(true);
        if (!urlError && !eventsError) create.start();
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.urlLabel)}
        placeholder={intl.formatMessage(messages.urlPlaceholder)}
        value={url}
        disabled={create.isPending}
        error={attempted ? urlError : undefined}
        onValueChange={setUrl}
      />
      <FormDialogText
        label={intl.formatMessage(messages.descriptionLabel)}
        placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
        value={description}
        disabled={create.isPending}
        onValueChange={setDescription}
      />
      <OptionRow label={projectLabel}>
        <PropertyMenu
          showCaret
          name={projectLabel}
          icon={project ? projectIcon(project.id) : <ProjectsIcon />}
          value={project?.name ?? intl.formatMessage(messages.allProjects)}
          disabled={create.isPending}
          searchPlaceholder={intl.formatMessage(messages.searchProjects)}
          groups={[
            {
              id: "all",
              options: [
                {
                  value: "all",
                  label: intl.formatMessage(messages.allProjects),
                  icon: <ProjectsIcon />,
                  checked: projectId === null,
                  onSelect: () => setProjectId(null),
                },
              ],
            },
            {
              id: "projects",
              options: projects.map(({ id, name }) => ({
                value: id,
                label: name,
                icon: projectIcon(id),
                checked: id === projectId,
                onSelect: () => setProjectId(id),
              })),
            },
          ]}
        />
      </OptionRow>
      <OptionRow label={jobLabel}>
        <EventMenu
          name={jobLabel}
          icon={<JobsIcon />}
          types={JOB_CHANGE_EVENT_TYPES}
          value={jobEvents}
          all={intl.formatMessage(messages.allEvents)}
          none={intl.formatMessage(messages.noJobEvents)}
          disabled={create.isPending}
          onValueChange={setJobEvents}
        />
      </OptionRow>
      <OptionRow label={contentLabel} error={attempted ? eventsError : undefined}>
        <EventMenu
          name={contentLabel}
          icon={<ProjectFilesIcon />}
          types={CONTENT_CHANGE_EVENT_TYPES}
          value={contentEvents}
          all={intl.formatMessage(messages.allContentEvents)}
          none={intl.formatMessage(messages.noContentEvents)}
          disabled={create.isPending}
          onValueChange={setContentEvents}
        />
      </OptionRow>
    </FormDialog>
  );
}
