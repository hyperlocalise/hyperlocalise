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

import { useEffect, useState } from "react";
import {
  AlarmIcon,
  ArrowUUpLeftIcon,
  BellIcon,
  BriefcaseIcon,
  CalendarIcon,
  ChatTextIcon,
  EyeIcon,
  PlayIcon,
  UsersIcon,
  XCircleIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { VENDOR_TASK_UPDATES_HASH } from "@/api/auth/vendor-access";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconTile, type IconTileTone } from "@/components/ui/icon-tile";
import { LoadError } from "@/components/ui/load-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { UserNotificationPreferences } from "@/lib/notifications/user-notification-preferences";
import { taskNotificationPath } from "@/lib/projects/issue-sheet/task-notification-path";
import { cn } from "@/lib/primitives/cn";
import { RelativeTime } from "@/components/ui/relative-time";
import { StatusDot } from "@/components/ui/status-dot";
import { Text } from "@/components/ui/typography";

import { vendorTaskNotificationsMessages as messages } from "./vendor-task-notifications.messages";

/** The fields of an Inbox notification this menu reads. go-svc limits vendors to their tasks. */
type VendorTaskNotification = {
  id: string;
  projectId: string;
  jobId?: string | null;
  type: string;
  payload: {
    issueTitle: string;
    commentExcerpt?: string;
    translationKeyId?: string;
    targetLocale?: string | null;
  };
  readAt: string | null;
  createdAt: string;
};

const REFRESH_MS = 60_000;

type UpdateKind = { label: MessageDescriptor; icon: Icon; tone: IconTileTone };

/**
 * How each kind of update looks: the icons and colours of the workspace's Inbox. Red and amber are
 * for work that is late or waits for the vendor. A cancelled task asks nothing of them, so it is grey.
 */
const UPDATE_KINDS: Record<string, UpdateKind | undefined> = {
  job_assigned: { label: messages.assigned, icon: BriefcaseIcon, tone: "info" },
  job_ready_for_review: { label: messages.readyForReview, icon: EyeIcon, tone: "success" },
  job_opened: { label: messages.opened, icon: PlayIcon, tone: "info" },
  job_available: { label: messages.available, icon: UsersIcon, tone: "category-2" },
  sent_back: { label: messages.sentBack, icon: ArrowUUpLeftIcon, tone: "warning" },
  query_answered: { label: messages.queryAnswered, icon: ChatTextIcon, tone: "success" },
  job_due_soon: { label: messages.dueSoon, icon: CalendarIcon, tone: "warning" },
  job_overdue: { label: messages.overdue, icon: AlarmIcon, tone: "destructive" },
  job_cancelled: { label: messages.cancelled, icon: XCircleIcon, tone: "subtle" },
};

/** Turns emails about their tasks on or off. The account settings are closed to vendors. */
function VendorTaskEmailItem({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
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
      <Box paddingX="1u">
        <LoadError
          size="compact"
          frame="none"
          title={<FormattedMessage {...messages.emailLoadError} />}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </Box>
    );
  }

  const preferences = query.data;
  const shown = save.isPending ? save.variables : preferences;
  return (
    <DropdownMenuCheckboxItem
      checked={shown?.emailEnabled ?? false}
      disabled={!preferences || save.isPending}
      onCheckedChange={(emailEnabled) => {
        if (preferences) save.mutate({ ...preferences, emailEnabled });
      }}
    >
      <FormattedMessage {...messages.emailMe} />
    </DropdownMenuCheckboxItem>
  );
}

/**
 * A vendor's Inbox, a menu since the Inbox page is closed to them: tasks given to them, opened,
 * ready for review, due soon, overdue or cancelled, strings of their tasks sent back to them, and
 * answers to their queries. An answer opens its string in the editor; the rest open the task's page.
 */
export function VendorTaskNotificationsMenu({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const queryKey = ["vendor-task-notifications", organizationSlug] as const;

  const notifications = useQuery({
    queryKey,
    refetchInterval: REFRESH_MS,
    retry: false,
    queryFn: async () => {
      const body = await goSvcClient.inbox.listNotifications<VendorTaskNotification>(
        organizationSlug,
        { limit: 20 },
      );
      return body.notifications.filter((notification) => notification.jobId);
    },
  });

  const markRead = useMutation({
    mutationFn: (notificationId: string) =>
      goSvcClient.inbox.markNotificationRead(organizationSlug, notificationId),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const markAllRead = useMutation({
    mutationFn: () => goSvcClient.inbox.markAllNotificationsRead(organizationSlug),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  const items = notifications.data ?? [];
  const unread = items.filter((item) => !item.readAt).length;

  // The "Unsubscribe" link of their emails.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (window.location.hash === VENDOR_TASK_UPDATES_HASH) {
      setOpen(true);
    }
  }, []);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon-sm"

            aria-label={intl.formatMessage(messages.open, { count: unread })}
          >
            <BellIcon className="size-4" />
            {unread > 0 ? (
              <span className="absolute -top-1 -end-1 flex min-w-4 items-center justify-center rounded-full bg-primary-solid px-1 text-2xs leading-4 font-medium text-primary-foreground tabular-nums">
                {unread > 9 ? "9+" : unread}
              </span>
            ) : null}
          </Button>
        }
      />
      <DropdownMenuContent width="lg" side="bottom" align="end" sideOffset={4}>
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.title} />
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <Box tagName="p" paddingX="1u" paddingY="1.5u" textSize="small" textTone="subtle">
            <FormattedMessage {...messages.empty} />
          </Box>
        ) : (
          items.map((item) => {
            const kind = UPDATE_KINDS[item.type];
            const KindIcon = kind?.icon ?? BellIcon;
            return (
              <DropdownMenuItem
                key={item.id}
                onClick={() => {
                  if (!item.readAt) {
                    markRead.mutate(item.id);
                  }
                  router.push(
                    taskNotificationPath({
                      organizationSlug,
                      projectId: item.projectId,
                      jobId: item.jobId!,
                      type: item.type,
                      payload: item.payload,
                    }),
                  );
                }}
              >
                <Box
                  tagName="span"
                  display="flex"
                  minWidth="0"
                  flexSize="grow"
                  alignY="start"
                  spacing="1u"
                >
                  <IconTile tone={kind?.tone} shape="circle">
                    <KindIcon className="size-4" />
                  </IconTile>
                  <Box
                    tagName="span"
                    display="flex"
                    minWidth="0"
                    flexSize="grow"
                    flexDirection="column"
                    spacing="0.25u"
                  >
                    <Box tagName="span" display="flex" alignY="baseline" spacing="1u">
                      <span
                        className={cn(
                          "min-w-0 grow truncate text-sm",
                          !item.readAt && "font-medium",
                        )}
                      >
                        {item.payload.issueTitle}
                      </span>
                      <Box tagName="span" display="flex" alignY="center" spacing="0.5u">
                        <Text tagName="span" size="xsmall" tone="subtle">
                          <RelativeTime
                            value={item.createdAt}
                            format="compact"
                            showTooltip={false}
                          />
                        </Text>
                        {item.readAt ? null : (
                          <StatusDot
                            tone="primary"
                            size="small"
                            label={intl.formatMessage(messages.unread)}
                          />
                        )}
                      </Box>
                    </Box>
                    {kind ? (
                      <Text tagName="span" size="xsmall" tone={item.readAt ? "subtle" : "content"}>
                        <FormattedMessage {...kind.label} />
                      </Text>
                    ) : null}
                    {item.type === "query_answered" && item.payload.commentExcerpt ? (
                      <Text tagName="span" size="small" tone="content" lineClamp={2}>
                        {item.payload.commentExcerpt}
                      </Text>
                    ) : null}
                  </Box>
                </Box>
              </DropdownMenuItem>
            );
          })
        )}
        <DropdownMenuSeparator />
        {unread > 0 ? (
          <DropdownMenuItem
            closeOnSelect={false}
            disabled={markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            <FormattedMessage {...messages.markAllRead} />
          </DropdownMenuItem>
        ) : null}
        <VendorTaskEmailItem organizationSlug={organizationSlug} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
