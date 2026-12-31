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

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { InboxIcon } from "@/components/ui/app-icons";
import { useEffect, useId, useState, type MouseEvent as ReactMouseEvent } from "react";
import { CheckIcon, GearIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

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
import { Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  notificationsQueryKey,
  notificationsUnreadCountQueryKey,
} from "@/lib/notifications/inbox-query-keys";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { UserNotificationPreferences } from "@/lib/notifications/user-notification-preferences";

import type { InboxAudience } from "@/packages/inbox/following-updates/inbox-update-row";
import {
  arrangeInboxUpdates,
  type InboxNotification,
  type InboxUpdateSection,
} from "@/packages/inbox/following-updates/inbox-updates";
import { inboxBellMessages as messages } from "@/packages/inbox/following-updates/inbox-bell.messages";
import {
  InboxViewSwitch,
  type InboxView,
} from "@/packages/inbox/following-updates/inbox-view-switch";

import { WorkspaceInboxUpdateRow } from "./workspace-inbox-update-row";

const REFRESH_MS = 60_000;
const LIMIT = 50;

const OTHER_SECTIONS: readonly {
  section: Exclude<InboxUpdateSection, "needsYou">;
  title: Record<InboxAudience, MessageDescriptor>;
}[] = [
  { section: "replies", title: { member: messages.replies, vendor: messages.answers } },
  { section: "news", title: { member: messages.news, vendor: messages.tasks } },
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
  const failure = useFailureNotice();
  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: async (next: UserNotificationPreferences) =>
      (await goSvcClient.inbox.updatePreferences(organizationSlug, next)).preferences,
    onSuccess: (saved) => queryClient.setQueryData(queryKey, saved),
    onError: (error) => {
      const title = intl.formatMessage(messages.emailSaveError);
      failure.show(title, goSvcErrorMessage(error, title));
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
    <Rows spacing="1u">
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
      {failure.notice}
    </Rows>
  );
}

/** Whether the pointer did it. A key press on a button or link is a click with no count. */
function isPointerPress(event: Event | undefined) {
  return event instanceof MouseEvent && (event.type !== "click" || event.detail > 0);
}

function NothingHere({ message }: { message: MessageDescriptor }) {
  return (
    <Empty size="compact">
      <EmptyHeader>
        <EmptyDescription>
          <FormattedMessage {...message} />
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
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

/** The bell's updates, and how many are unread. What is marked read here is read on the Inbox page too. */
function useInboxUpdates(organizationSlug: string, audience: InboxAudience) {
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const allKey = notificationsQueryKey(organizationSlug);
  const queryKey = [...allKey, "bell"] as const;
  const countKey = notificationsUnreadCountQueryKey(organizationSlug);

  const query = useQuery({
    queryKey,
    refetchInterval: REFRESH_MS,
    retry: false,
    queryFn: async () => {
      const body = await goSvcClient.inbox.listNotifications<InboxNotification>(organizationSlug, {
        limit: LIMIT,
      });
      return body.notifications;
    },
  });
  // The same number as on the rail. A member can have more unread than the bell loads.
  const count = useQuery({
    queryKey: countKey,
    enabled: audience === "member",
    refetchInterval: REFRESH_MS,
    queryFn: async () => (await goSvcClient.inbox.unreadCount(organizationSlug)).unreadCount,
  });

  /** Shows updates as read at once. The refetch that follows puts back what was not saved. */
  const showAsRead = async (isRead: (id: string) => boolean, nextCount: (n: number) => number) => {
    await Promise.all([
      queryClient.cancelQueries({ queryKey }),
      queryClient.cancelQueries({ queryKey: countKey }),
    ]);
    const readAt = new Date().toISOString();
    queryClient.setQueryData<InboxNotification[]>(queryKey, (current) =>
      current?.map((item) => (!item.readAt && isRead(item.id) ? { ...item, readAt } : item)),
    );
    queryClient.setQueryData<number>(countKey, (current) =>
      current === undefined ? current : Math.max(0, nextCount(current)),
    );
  };
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: allKey }),
      queryClient.invalidateQueries({ queryKey: countKey }),
    ]);
  const markRead = useMutation({
    mutationFn: (ids: readonly string[]) =>
      Promise.all(ids.map((id) => goSvcClient.inbox.markNotificationRead(organizationSlug, id))),
    onMutate: (ids) => {
      const unread = query.data?.filter((item) => !item.readAt && ids.includes(item.id)).length;
      return showAsRead(
        (id) => ids.includes(id),
        (current) => current - (unread ?? 0),
      );
    },
    onSettled: refresh,
  });
  const markAllRead = useMutation({
    mutationFn: () => goSvcClient.inbox.markAllNotificationsRead(organizationSlug),
    onMutate: () =>
      showAsRead(
        () => true,
        () => 0,
      ),
    onSettled: refresh,
  });

  return { query, unreadCount: count.data, markRead, markAllRead };
}

/**
 * The Inbox in a panel under the bell, on every page. Work that waits for the reader has a view of
 * its own, which opens first: late tasks, strings sent back, declined tasks, mentions. A member's
 * updates open on the Inbox page. That page is closed to vendors, so theirs open the task or the
 * string, and the switch for their emails is here.
 */
export function InboxBell({
  organizationSlug,
  audience,
}: {
  organizationSlug: string;
  audience: InboxAudience;
}) {
  const intl = useIntl();
  const { query, unreadCount, markRead, markAllRead } = useInboxUpdates(organizationSlug, audience);
  const notifications =
    audience === "vendor" ? query.data?.filter(({ jobId }) => jobId) : query.data;

  // What is read while the panel is open stays where it is until it closes.
  const [justRead, setJustRead] = useState<ReadonlySet<string>>(new Set());
  // Until a pill is pressed, the view with something in it.
  const [chosenView, setChosenView] = useState<InboxView | null>(null);
  // Due dates count from the last refresh, at most a minute ago.
  const now = query.dataUpdatedAt;
  const updates = arrangeInboxUpdates(notifications ?? [], now, justRead);
  const other = [...updates.replies, ...updates.news];
  const all = [...updates.needsYou, ...other];
  const view = chosenView ?? (updates.needsYou.length > 0 ? "needsYou" : "other");
  const unread = unreadCount ?? all.filter((update) => update.unread).length;

  const [open, setOpen] = useState(false);
  // Opened or closed from the keyboard, or by the link, it doesn't animate.
  const [byPointer, setByPointer] = useState(false);
  const show = (nextOpen: boolean) => {
    if (nextOpen) {
      setJustRead(new Set());
      setChosenView(null);
    }
    setOpen(nextOpen);
  };
  /** For the links in the panel, which open a page and close it. */
  const closeBehindLink = ({ nativeEvent }: ReactMouseEvent) => {
    setByPointer(isPointerPress(nativeEvent));
    setOpen(false);
  };
  // The "Unsubscribe" link of a vendor's emails.
  useEffect(() => {
    if (audience === "vendor" && window.location.hash === VENDOR_TASK_UPDATES_HASH) {
      setOpen(true);
    }
  }, [audience]);

  const rows = (section: InboxUpdateSection, labelledBy?: string) => (
    <List
      variant="rows"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : intl.formatMessage(messages.needsYou)}
    >
      {updates[section].map((update) => {
        const read = () => {
          if (!update.unread) return;
          setJustRead((current) => new Set([...current, ...update.notificationIds]));
          markRead.mutate(update.notificationIds);
        };
        return (
          <WorkspaceInboxUpdateRow
            key={update.id}
            update={update}
            organizationSlug={organizationSlug}
            audience={audience}
            now={now}
            onRead={read}
            onOpen={(event) => {
              read();
              closeBehindLink(event);
            }}
          />
        );
      })}
    </List>
  );

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen, { event }) => {
        setByPointer(isPointerPress(event));
        show(nextOpen);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={intl.formatMessage(messages.open, { count: unread })}
          >
            <InboxIcon />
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
            onClick={() => {
              setJustRead(new Set(all.flatMap((update) => update.notificationIds)));
              markAllRead.mutate();
            }}
          >
            <CheckIcon data-icon="inline-start" />
            <FormattedMessage {...messages.markAllRead} />
          </Button>
        </Box>
        {all.length > 0 ? (
          <Box flexSize="fixed" paddingX="2u" paddingBottom="1u">
            <InboxViewSwitch
              view={view}
              needsYouCount={updates.needsYou.length}
              otherUnread={other.some((update) => update.unread)}
              onViewChange={setChosenView}
            />
          </Box>
        ) : null}
        <Separator />
        {query.isPending ? (
          <LoadingRows />
        ) : query.isLoadingError ? (
          <Box paddingX="2u" paddingY="1u">
            <LoadError
              size="compact"
              frame="none"
              title={<FormattedMessage {...messages.loadError} />}
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          </Box>
        ) : all.length === 0 ? (
          <NothingHere message={audience === "vendor" ? messages.empty : messages.emptyMember} />
        ) : view === "needsYou" && updates.needsYou.length === 0 ? (
          <NothingHere message={messages.nothingNeedsYou} />
        ) : view === "other" && other.length === 0 ? (
          <NothingHere message={messages.nothingOther} />
        ) : (
          <ScrollArea overscroll="contain" tabStop={false}>
            <Box display="flex" flexDirection="column" spacing="1.5u" padding="0.5u">
              {view === "needsYou"
                ? rows("needsYou")
                : OTHER_SECTIONS.map(({ section, title }) =>
                    updates[section].length > 0 ? (
                      <Box
                        key={section}
                        tagName="section"
                        aria-labelledby={`inbox-bell-${section}`}
                      >
                        <Box paddingX="1.5u" paddingTop="1u" paddingBottom="0.5u">
                          <Title
                            id={`inbox-bell-${section}`}
                            tagName="h3"
                            typographyRole="row-title"
                          >
                            <FormattedMessage {...title[audience]} />
                          </Title>
                        </Box>
                        {rows(section, `inbox-bell-${section}`)}
                      </Box>
                    ) : null,
                  )}
            </Box>
          </ScrollArea>
        )}
        <Separator />
        {audience === "vendor" ? (
          <Box flexSize="fixed" paddingX="2u" paddingY="1.5u">
            <VendorTaskEmailField organizationSlug={organizationSlug} />
          </Box>
        ) : (
          <Box
            display="flex"
            flexSize="fixed"
            alignX="spaceBetween"
            alignY="center"
            spacing="1u"
            padding="1u"
          >
            <Button
              variant="quiet"
              size="compact"
              render={
                <OrgNavLink href={`/org/${organizationSlug}/settings/account#notifications`} />
              }
              onClick={closeBehindLink}
            >
              <GearIcon data-icon="inline-start" />
              <FormattedMessage {...messages.settings} />
            </Button>
            <Button
              variant="outline"
              size="compact"
              render={<OrgNavLink href={`/org/${organizationSlug}/inbox`} />}
              onClick={closeBehindLink}
            >
              <FormattedMessage {...messages.openInbox} />
            </Button>
          </Box>
        )}
      </PopoverContent>
    </Popover>
  );
}
