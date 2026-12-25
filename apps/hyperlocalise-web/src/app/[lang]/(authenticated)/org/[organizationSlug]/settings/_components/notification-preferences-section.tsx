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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Text } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { DAILY_DIGEST_HOUR } from "@/lib/notifications/daily-digest";
import {
  notificationsQueryKey,
  notificationsUnreadCountQueryKey,
} from "@/lib/notifications/inbox-query-keys";
import type { WorkspaceNotificationPreferences } from "@/lib/notifications/user-notification-preferences";
import { slackChannelMessages } from "@/packages/workspace/setting-preferences/slack-channel.messages";
import {
  NotificationPreferencesForm,
  type NotificationPreferencesFormValues,
  type ProjectLevel,
} from "@/packages/workspace/setting-preferences/notification-preferences-form";
import { notificationPreferencesFormMessages as messages } from "@/packages/workspace/setting-preferences/notification-preferences-form.messages";

import { useSlackDirectMessages } from "./use-slack-direct-messages";

function formValues(
  preferences: WorkspaceNotificationPreferences,
): NotificationPreferencesFormValues {
  const { emailEnabled, emailFormat, inboxOff = [], emailOff = [], slackOff = [] } = preferences;
  return { emailEnabled, emailFormat, inboxOff, emailOff, slackOff };
}

export function NotificationPreferencesSection({
  organizationSlug,
  userEmail,
}: {
  organizationSlug: string;
  userEmail: string;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { client: goSvcClient } = useGoSvcClient();
  const queryClient = useQueryClient();
  const slackMessages = useSlackDirectMessages({ organizationSlug, userEmail });
  const queryKey = ["notification-preferences", organizationSlug] as const;
  const preferences = useQuery({
    queryKey,
    queryFn: async (): Promise<WorkspaceNotificationPreferences> =>
      (await goSvcClient.inbox.getPreferences(organizationSlug)).preferences,
  });
  const projects = useQuery({
    queryKey: ["translation-projects", organizationSlug, "notification-preferences"],
    queryFn: async () => (await goSvcClient.project.list(organizationSlug)).projects,
  });

  /** Shows a change before it is saved. The saves go out one after another, so the last one stays. */
  async function showNow(
    change: (current: WorkspaceNotificationPreferences) => WorkspaceNotificationPreferences,
  ) {
    failure.clear();
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<WorkspaceNotificationPreferences>(
      queryKey,
      (current) => current && change(current),
    );
  }
  const saving = {
    scope: { id: `notification-preferences:${organizationSlug}` },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        // The Inbox and its count leave out what was just turned off.
        queryClient.invalidateQueries({ queryKey: notificationsQueryKey(organizationSlug) }),
        queryClient.invalidateQueries({
          queryKey: notificationsUnreadCountQueryKey(organizationSlug),
        }),
      ]),
  };

  const save = useMutation({
    ...saving,
    mutationFn: (next: NotificationPreferencesFormValues) =>
      goSvcClient.inbox.updatePreferences(organizationSlug, next),
    onMutate: (next) => showNow((current) => ({ ...current, ...next })),
    onError: (error) => failure.show(intl.formatMessage(messages.saveError), error),
  });
  const saveLevel = useMutation({
    ...saving,
    mutationFn: ({ projectId, level }: { projectId: string; level: ProjectLevel }) =>
      goSvcClient.inbox.updateProjectLevel(organizationSlug, projectId, level),
    onMutate: ({ projectId, level }) =>
      showNow((current) => {
        const { [projectId]: _previous, ...others } = current.projectLevels ?? {};
        return {
          ...current,
          projectLevels: level === "all" ? others : { ...others, [projectId]: level },
        };
      }),
    onError: (error, { projectId }) => {
      const project = projects.data?.find(({ id }) => id === projectId)?.name ?? "";
      failure.show(intl.formatMessage(messages.projectSaveError, { project }), error);
    },
  });

  if (preferences.isLoading) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.loading} />
      </Text>
    );
  }

  if (!preferences.data) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadError} />}
        onRetry={() => void preferences.refetch()}
        retrying={preferences.isFetching}
      />
    );
  }

  const values = formValues(preferences.data);
  const levels = preferences.data.projectLevels ?? {};
  return (
    <Rows spacing="2u">
      {failure.notice}
      <NotificationPreferencesForm
        values={values}
        dailyEmailHour={DAILY_DIGEST_HOUR}
        onChange={(change) => save.mutate({ ...values, ...change })}
        projects={projects.data?.map(({ id, name, icon }) => ({
          id,
          name,
          icon,
          level: levels[id] ?? "all",
        }))}
        onProjectLevelChange={(projectId, level) => saveLevel.mutate({ projectId, level })}
        slack={slackMessages.slack}
      />
      {slackMessages.loadFailed ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...slackChannelMessages.loadError} />}
          onRetry={slackMessages.retry}
          retrying={slackMessages.retrying}
        />
      ) : null}
      {projects.isLoadingError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.projectsLoadError} />}
          onRetry={() => void projects.refetch()}
          retrying={projects.isFetching}
        />
      ) : null}
    </Rows>
  );
}
