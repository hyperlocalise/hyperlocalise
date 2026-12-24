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

import { useEffect, useId, useState } from "react";
import { BellIcon, CheckIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { VENDOR_TASK_UPDATES_HASH } from "@/api/auth/vendor-access";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Field, FieldContent, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { UserNotificationPreferences } from "@/lib/notifications/user-notification-preferences";

import { VendorInboxRow } from "./vendor-inbox-row";
import {
  arrangeVendorUpdates,
  type VendorNotification,
  type VendorUpdateSection,
} from "./vendor-inbox-updates";
import { vendorTaskNotificationsMessages as messages } from "./vendor-task-notifications.messages";

const REFRESH_MS = 60_000;
const LIMIT = 50;

const SECTIONS: readonly { section: VendorUpdateSection; title: MessageDescriptor }[] = [
  { section: "needsYou", title: messages.needsYou },
  { section: "answers", title: messages.answers },
  { section: "tasks", title: messages.tasks },
];

/** Turns emails about their tasks on or off. The account settings are closed to vendors. */
function VendorTaskEmailField({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const id = useId();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const queryKey = ["vendor-task-emails", organizationSlug] as const;
  const query = useQuery({
    queryKey,
    queryFn: async () => (await goSvcClient.inbox.getPreferences(organizationSlug)).preferences,
  });
  const save = useMutation({
    mutationFn: async (next: UserNotificationPreferences) =>
      (await goSvcClient.inbox.updatePreferences(organizationSlug, next)).preferences,
    onSuccess: (saved) => queryClient.setQueryData(queryKey, saved),
    onError: () => {
      toast.error(intl.formatMessage(messages.emailSaveError));
    },
  });

  if (query.isLoadingError) {
    return (
      <LoadError
        size="compact"
        frame="none"
        title={<FormattedMessage {...messages.emailLoadError} />}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }

  const preferences = query.data;
  const shown = save.isPending ? save.variables : preferences;
  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor={id}>
          <FormattedMessage {...messages.emailMe} />
        </FieldLabel>
      </FieldContent>
      <Switch
        id={id}
        checked={shown?.emailEnabled ?? false}
        disabled={!preferences}
        readOnly={save.isPending}
        onCheckedChange={(emailEnabled) => {
          if (preferences) save.mutate({ ...preferences, emailEnabled });
        }}
      />
    </Field>
  );
}

function LoadingRows() {
  return (
    <Box role="status" padding="2u">
      <VisuallyHidden>
        <FormattedMessage {...messages.loading} />
      </VisuallyHidden>
      <Rows spacing="3u">
        {[0, 1, 2].map((row) => (
          <Box key={row} display="flex" spacing="1.5u">
            <Skeleton shape="round" height={8} width={8} />
            <Box flexSize="fill">
              <Rows spacing="1u">
                <Skeleton height={4} width="60%" />
                <Skeleton height={3} width="40%" />
              </Rows>
            </Box>
          </Box>
        ))}
      </Rows>
    </Box>
  );
}

/**
 * A vendor's Inbox, a panel under the bell since the Inbox page is closed to them. It puts what
 * waits for them first: late tasks, strings sent back, tasks due soon. Then answers to their
 * queries, then other news about their tasks. An answer and a string sent back open the string in
 * the editor; the rest open the task's page.
 */
export function VendorTaskNotificationsMenu({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const queryKey = ["vendor-task-notifications", organizationSlug] as const;

  const notifications = useQuery({
    queryKey,
    refetchInterval: REFRESH_MS,
    retry: false,
    queryFn: async () => {
      const body = await goSvcClient.inbox.listNotifications<VendorNotification>(organizationSlug, {
        limit: LIMIT,
      });
      return body.notifications.filter((notification) => notification.jobId);
    },
  });

  /** Shows updates as read at once. The refetch that follows puts back what was not saved. */
  const showAsRead = async (isRead: (id: string) => boolean) => {
    await queryClient.cancelQueries({ queryKey });
    const readAt = new Date().toISOString();
    queryClient.setQueryData<VendorNotification[]>(queryKey, (current) =>
      current?.map((item) => (!item.readAt && isRead(item.id) ? { ...item, readAt } : item)),
    );
  };
  const markRead = useMutation({
    mutationFn: (ids: readonly string[]) =>
      Promise.all(ids.map((id) => goSvcClient.inbox.markNotificationRead(organizationSlug, id))),
    onMutate: (ids) => showAsRead((id) => ids.includes(id)),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const markAllRead = useMutation({
    mutationFn: () => goSvcClient.inbox.markAllNotificationsRead(organizationSlug),
    onMutate: () => showAsRead(() => true),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  // Due dates count from the last refresh, at most a minute ago.
  const now = notifications.dataUpdatedAt;
  const updates = arrangeVendorUpdates(notifications.data ?? [], now);
  const all = SECTIONS.flatMap(({ section }) => updates[section]);
  const unread = all.filter((update) => update.unread).length;

  // The "Unsubscribe" link of their emails.
  const [open, setOpen] = useState(false);
  // Opened or closed from the keyboard, or by the link, it doesn't animate.
  const [byPointer, setByPointer] = useState(false);
  useEffect(() => {
    if (window.location.hash === VENDOR_TASK_UPDATES_HASH) {
      setOpen(true);
    }
  }, []);

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen, { event }) => {
        // A press from the keyboard is a click with no count.
        setByPointer(event instanceof MouseEvent && event.detail > 0);
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={intl.formatMessage(messages.open, { count: unread })}
          >
            <BellIcon className="size-4" />
            {unread > 0 ? (
              <span className="absolute -top-1 -end-1 flex min-w-4 items-center justify-center rounded-full bg-primary-solid px-1 text-2xs leading-4 font-medium text-primary-foreground tabular-nums">
                {intl.formatNumber(unread)}
              </span>
            ) : null}
          </Button>
        }
      />
      <PopoverContent
        width="2xl"
        align="end"
        padding="0"
        spacing="0"
        overflow="hidden"
        animated={byPointer}
        // Not on "Mark all read", where Enter would clear every update unseen.
        initialFocus="content"
      >
        <Box
          display="flex"
          flexSize="fixed"
          alignX="spaceBetween"
          alignY="center"
          spacing="1u"
          paddingY="1u"
          paddingStart="2u"
          paddingEnd="1u"
        >
          <PopoverTitle>
            <FormattedMessage {...messages.title} />
          </PopoverTitle>
          <Button
            variant="quiet"
            size="compact"
            disabled={unread === 0}
            focusableWhenDisabled
            onClick={() => markAllRead.mutate()}
          >
            <CheckIcon data-icon="inline-start" />
            <FormattedMessage {...messages.markAllRead} />
          </Button>
        </Box>
        <Separator />
        {notifications.isPending ? (
          <LoadingRows />
        ) : notifications.isLoadingError ? (
          <Box paddingX="2u" paddingY="1u">
            <LoadError
              size="compact"
              frame="none"
              title={<FormattedMessage {...messages.loadError} />}
              onRetry={() => void notifications.refetch()}
              retrying={notifications.isFetching}
            />
          </Box>
        ) : all.length === 0 ? (
          <Empty size="compact">
            <EmptyHeader>
              <EmptyDescription>
                <FormattedMessage {...messages.empty} />
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ScrollArea overscroll="contain" tabStop={false}>
            <Box display="flex" flexDirection="column" spacing="1.5u" padding="0.5u">
              {SECTIONS.map(({ section, title }) =>
                updates[section].length > 0 ? (
                  <Box key={section} tagName="section" aria-labelledby={`vendor-inbox-${section}`}>
                    <Box
                      display="flex"
                      alignY="baseline"
                      spacing="0.5u"
                      paddingX="1.5u"
                      paddingTop="1u"
                      paddingBottom="0.5u"
                    >
                      <Title id={`vendor-inbox-${section}`} tagName="h3" typographyRole="row-title">
                        <FormattedMessage {...title} />
                      </Title>
                      <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
                        {intl.formatNumber(updates[section].length)}
                      </Text>
                    </Box>
                    <List variant="rows">
                      {updates[section].map((update) => {
                        const read = () => {
                          if (update.unread) markRead.mutate(update.notificationIds);
                        };
                        return (
                          <VendorInboxRow
                            key={update.id}
                            update={update}
                            organizationSlug={organizationSlug}
                            now={now}
                            onRead={read}
                            onOpen={() => {
                              read();
                              setOpen(false);
                            }}
                          />
                        );
                      })}
                    </List>
                  </Box>
                ) : null,
              )}
            </Box>
          </ScrollArea>
        )}
        <Separator />
        <Box flexSize="fixed" paddingX="2u" paddingY="1.5u">
          <VendorTaskEmailField organizationSlug={organizationSlug} />
        </Box>
      </PopoverContent>
    </Popover>
  );
}
