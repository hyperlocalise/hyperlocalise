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
import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";

import { updateAnnouncerMessages } from "./update-announcer.messages";
import {
  UPDATE_ANNOUNCEMENTS,
  getNextUpdateAnnouncementScheduleAt,
  getUpdateAnnouncementStorageKey,
  isExternalAnnouncementHref,
  selectUpdateAnnouncement,
  type UpdateAnnouncement,
} from "./update-announcements";

type UpdateAnnouncerProps = {
  organizationSlug: string;
  userId: string;
  announcements?: readonly UpdateAnnouncement[];
};

/** Node and browsers cap `setTimeout` near 2^31-1 ms; wake early and reschedule when later. */
const MAX_SCHEDULE_DELAY_MS = 2_147_483_647;

function isUpdateAnnouncementDismissed(userId: string, announcementId: string): boolean {
  return (
    readBrowserLocalStorageItem(getUpdateAnnouncementStorageKey(userId, announcementId)) !== null
  );
}

/** Product update card anchored under the account menu button in the app shell header. */
/** Longest the dismissed card waits for its exit transition (--duration-exit, 120ms) to end. */
const EXIT_FALLBACK_MS = 200;

export function UpdateAnnouncer({
  organizationSlug,
  userId,
  announcements = UPDATE_ANNOUNCEMENTS,
}: UpdateAnnouncerProps) {
  const intl = useIntl();
  const titleId = useId();
  const [announcement, setAnnouncement] = useState<UpdateAnnouncement | null>(null);
  // The dismissed card while it plays its exit. It unmounts when the exit transition ends.
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const exitFallbackRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(exitFallbackRef.current), []);

  const selectVisibleAnnouncement = () => {
    if (!organizationSlug || !userId) {
      return null;
    }

    return selectUpdateAnnouncement(announcements, {
      now: new Date(),
      isDismissed: (announcementId) => isUpdateAnnouncementDismissed(userId, announcementId),
    });
  };

  // Dismissals live in localStorage and the window depends on the client clock, so select after mount.
  useEffect(() => {
    if (!organizationSlug || !userId) {
      setAnnouncement(null);
      return;
    }

    let timeoutId: number | undefined;

    const refresh = () => {
      const now = new Date();
      setAnnouncement(
        selectUpdateAnnouncement(announcements, {
          now,
          isDismissed: (announcementId) => isUpdateAnnouncementDismissed(userId, announcementId),
        }),
      );

      const nextAt = getNextUpdateAnnouncementScheduleAt(announcements, now);
      if (nextAt) {
        const delay = Math.max(0, nextAt.getTime() - Date.now()) + 50;
        timeoutId = window.setTimeout(refresh, Math.min(delay, MAX_SCHEDULE_DELAY_MS));
      }
    };

    refresh();

    return () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [announcements, organizationSlug, userId]);

  if (!announcement) {
    return null;
  }

  const { Preview } = announcement;
  const finishExit = () => {
    window.clearTimeout(exitFallbackRef.current);
    setLeavingId(null);
    setAnnouncement(selectVisibleAnnouncement());
  };
  const dismiss = () => {
    writeBrowserLocalStorageItem(
      getUpdateAnnouncementStorageKey(userId, announcement.id),
      new Date().toISOString(),
    );
    setLeavingId(announcement.id);
    // Finishes even when no transition runs, such as in a background tab.
    window.clearTimeout(exitFallbackRef.current);
    exitFallbackRef.current = window.setTimeout(finishExit, EXIT_FALLBACK_MS);
  };
  const leaving = leavingId === announcement.id;

  return (
    <aside
      // A new key per announcement, so the next one enters fresh after this one leaves.
      key={announcement.id}
      aria-labelledby={titleId}
      data-leaving={leaving || undefined}
      inert={leaving}
      className={cn(
        "fixed end-4 top-[calc(var(--app-shell-header-height)+0.5rem)] z-notice w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-floating ring-1 ring-border sm:end-6 lg:end-8",
        // Enters from the top edge and leaves through it. Transitions, not keyframes, so a dismiss
        // during the entrance reverses from where the card is.
        "transition-[opacity,translate] duration-enter ease-out-quint starting:-translate-y-2 starting:opacity-0 motion-reduce:transition-opacity",
        "data-leaving:-translate-y-2 data-leaving:opacity-0 data-leaving:duration-exit",
      )}
      onTransitionEnd={(event) => {
        if (!leaving || event.target !== event.currentTarget || event.propertyName !== "opacity") {
          return;
        }
        finishExit();
      }}
    >
      <Box position="relative" padding="1u" paddingBottom="0">
        <div className="relative aspect-[16/9] overflow-hidden rounded-2xl bg-muted">
          <Image src={announcement.imageSrc} alt="" fill sizes="22rem" className="object-cover" />
          {Preview ? <Preview /> : null}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={dismiss}
          aria-label={intl.formatMessage(updateAnnouncerMessages.dismiss)}
          shape="pill"
          className="absolute top-4 end-4 bg-background/80 backdrop-blur hover:bg-background"
        >
          <XIcon />
        </Button>
      </Box>
      <Box
        display="flex"
        flexDirection="column"
        spacing="2.5u"
        paddingX="2.5u"
        paddingTop="2u"
        paddingBottom="2.5u"
      >
        <Rows spacing="0.75u">
          <Title
            tagName="h2"
            id={titleId}
            typographyRole="card-title"
            lineHeight="snug"
            wrapStyle="balance"
          >
            <FormattedMessage {...announcement.title} />
          </Title>
          <Text lineHeight="loose" size="small" wrapStyle="pretty" tone="subtle">
            <FormattedMessage {...announcement.description} />
          </Text>
        </Rows>
        <Row spacing="1u" alignX="end" alignY="center">
          <Button variant="ghost" onClick={dismiss}>
            <FormattedMessage {...updateAnnouncerMessages.notNow} />
          </Button>
          <AnnouncementCta
            href={announcement.buildHref(organizationSlug)}
            cta={announcement.cta ?? updateAnnouncerMessages.tryNow}
            onClick={dismiss}
          />
        </Row>
      </Box>
    </aside>
  );
}

function AnnouncementCta({
  href,
  cta,
  onClick,
}: {
  href: string;
  cta: MessageDescriptor;
  onClick: () => void;
}) {
  const className = buttonVariants();
  const label = <FormattedMessage {...cta} />;

  if (isExternalAnnouncementHref(href)) {
    return (
      <a
        className={className}
        href={href}
        onClick={onClick}
        rel="noopener noreferrer"
        target="_blank"
      >
        {label}
      </a>
    );
  }

  return (
    <Link className={className} href={href} onClick={onClick}>
      {label}
    </Link>
  );
}
