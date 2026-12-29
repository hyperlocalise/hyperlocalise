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
/* oxlint-disable hyperlocalise/no-raw-html -- the list turns with the width of the studio, which layout components do not */
import { FilmSlateIcon, ImageIcon } from "@phosphor-icons/react";
import { useInView } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { LoadingValue } from "@/components/ui/loading-shapes";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { savedStatusMessages } from "@/packages/strings/describing-strings/saved-status.messages";
import { pictureLanguagesMessages as messages } from "./picture-languages.messages";

const STATES = {
  loading: { status: "queued", message: messages.loading },
  making: { status: "running", message: messages.making },
  missing: { status: "queued", message: messages.missing },
  failed: { status: "failed", message: messages.failed },
  outdated: { status: "problem", message: messages.outdated },
  draft: { status: "queued", message: savedStatusMessages.statusDraft },
  needsReview: { status: "waiting", message: savedStatusMessages.statusNeedsReview },
  rejected: { status: "failed", message: savedStatusMessages.statusRejected },
  approved: { status: "done", message: savedStatusMessages.approved },
} as const satisfies Record<string, { status: StatusKind; message: { id: string } }>;

/** Where one language's version of the picture stands. */
export type PictureLanguageState = keyof typeof STATES;

/** What is saved for one language, as the app loads it. */
export type SavedPicture = {
  src: string | null;
  status?: "draft" | "needs_review" | "approved" | "rejected";
  isApproved?: boolean;
  sourceOutdated?: boolean;
};

export function pictureLanguageState(
  saved: SavedPicture | null | undefined,
  { isMaking = false, hasFailed = false }: { isMaking?: boolean; hasFailed?: boolean } = {},
): PictureLanguageState {
  if (isMaking) return "making";
  if (saved === undefined) return hasFailed ? "failed" : "loading";
  if (!saved?.src) return "missing";
  if (saved.sourceOutdated) return "outdated";
  if (saved.isApproved || saved.status === "approved") return "approved";
  if (saved.status === "rejected") return "rejected";
  return saved.status === "draft" ? "draft" : "needsReview";
}

/**
 * The picture in every language, for `languages` of `PictureStudio`: a column on the left, or a strip
 * across the top where the studio is narrow. Fill it with the two rows below.
 */
export function PictureLanguages({ count, children }: { count: number; children: ReactNode }) {
  const intl = useIntl();
  const listRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef<Element | null>(null);

  // Brings the open language into the list, and moves nothing else on the page.
  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector("[aria-current]") ?? null;
    if (!list || !current || current === shownRef.current) return;
    shownRef.current = current;
    const row = current.getBoundingClientRect();
    const box = list.getBoundingClientRect();
    list.scrollBy({
      left: Math.min(0, row.left - box.left) || Math.max(0, row.right - box.right),
      top: Math.min(0, row.top - box.top) || Math.max(0, row.bottom - box.bottom),
    });
  });

  return (
    <>
      <div className="hidden min-h-12 shrink-0 items-center border-b border-border-faint px-4 @5xl/studio:flex">
        <Title tagName="h2" typographyRole="group-title">
          <FormattedMessage {...messages.title} />
          <Box tagName="span" paddingStart="1u" textTone="subtle" textNumeric="tabular">
            {intl.formatNumber(count)}
          </Box>
        </Title>
      </div>
      <div ref={listRef} className="min-h-0 min-w-0 overflow-auto p-2 @5xl/studio:flex-1">
        <ul
          aria-label={intl.formatMessage(messages.title)}
          className="flex w-max gap-1 @5xl/studio:w-auto @5xl/studio:flex-col"
        >
          {children}
        </ul>
      </div>
    </>
  );
}

type RowProps = {
  locale: string;
  kind: "image" | "video";
  src: string | null;
  /** The one on the stage. */
  isCurrent: boolean;
  onOpen: () => void;
};

/** One language, with a small picture of its version and where it stands. */
export function PictureLanguageRow({ state, ...row }: RowProps & { state: PictureLanguageState }) {
  const { status, message } = STATES[state];
  return (
    <LanguageRow {...row}>
      {state === "loading" ? (
        <LoadingValue label={<FormattedMessage {...message} />} />
      ) : (
        <StatusBadge status={status} maxWidth="full">
          <FormattedMessage {...message} />
        </StatusBadge>
      )}
    </LanguageRow>
  );
}

/** The language that the picture was made in. */
export function PictureOriginalRow(row: RowProps) {
  return (
    <LanguageRow {...row}>
      <Text tagName="span" size="xsmall">
        <FormattedMessage {...messages.original} />
      </Text>
    </LanguageRow>
  );
}

function LanguageRow({
  locale,
  kind,
  src,
  isCurrent,
  onOpen,
  children,
}: RowProps & { children: ReactNode }) {
  return (
    <li className="max-w-64 shrink-0 @5xl/studio:max-w-none">
      <button
        type="button"
        aria-current={isCurrent || undefined}
        onClick={onOpen}
        className={cn(
          "flex h-full w-full min-w-0 items-center gap-3 rounded-lg p-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          isCurrent ? "bg-primary-muted" : "hover:bg-muted",
        )}
      >
        <SmallPicture kind={kind} src={src} isCurrent={isCurrent} />
        <Box display="flex" flexDirection="column" minWidth="0" spacing="0.5u">
          <Text tagName="span" size="small" weight="medium">
            <Language locale={locale} show="name" wraps />
          </Text>
          {children}
        </Box>
      </button>
    </li>
  );
}

function SmallPicture({ kind, src, isCurrent }: Pick<RowProps, "kind" | "src" | "isCurrent">) {
  const ref = useRef<HTMLSpanElement>(null);
  // A project can have many languages, and even a small picture of a video loads a part of it.
  const isInView = useInView(ref, { once: true });
  const Icon = kind === "video" ? FilmSlateIcon : ImageIcon;
  return (
    <span
      ref={ref}
      aria-hidden
      className={cn(
        "flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted-opaque text-muted-foreground",
        isCurrent ? "border-primary-solid" : "border-border-faint",
      )}
    >
      {!src || !isInView ? (
        <Icon className="size-5" />
      ) : kind === "video" ? (
        // The fragment shows a moment after the start, which is often black.
        <video
          src={`${src}#t=1`}
          preload="metadata"
          muted
          playsInline
          tabIndex={-1}
          className="size-full object-cover"
        />
      ) : (
        // Authenticated project asset.
        <img src={src} alt="" className="size-full object-cover" />
      )}
    </span>
  );
}
