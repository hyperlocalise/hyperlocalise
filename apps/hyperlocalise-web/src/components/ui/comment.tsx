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
import { CaretDownIcon } from "@phosphor-icons/react";
import { useId, type KeyboardEventHandler, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { cn } from "@/lib/primitives/cn";

import { Button } from "./button";
import { commentMessages as messages } from "./comment.messages";
import { PersonAvatar, type Person } from "./person-avatar";
import { RelativeTime } from "./relative-time";
import { Shortcut } from "./shortcuts/shortcut";
import { StatusMark } from "./status-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/** Who wrote a comment. The agent has its own picture. */
export type CommentAuthor =
  | ({ kind: "person" } & Omit<Person, "name"> & { name?: string | null })
  | { kind: "agent"; name: string };

/** A picture on the line, and what stands beside it. */
const rowClassName = "relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2.5";

/** Joins the picture of a row with the one below it. */
function JoiningLine({ fromTop = false }: { fromTop?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "absolute start-[11.5px] -bottom-2 w-px bg-border group-last/comment:hidden",
        fromTop ? "-top-2" : "top-7",
      )}
    />
  );
}

function AuthorPicture({ author }: { author: CommentAuthor }) {
  const intl = useIntl();
  if (author.kind === "agent") return <AgentAvatar />;
  return (
    <PersonAvatar
      userId={author.userId}
      name={author.name || intl.formatMessage(messages.unknownAuthor)}
      avatarUrl={author.avatarUrl}
    />
  );
}

/** Threads one below the other. */
export function CommentList({
  busy,
  separator = "line",
  children,
}: {
  busy?: boolean;
  /** `space` for comments among events, or without replies, where a hairline would divide too much. */
  separator?: "line" | "space";
  children: ReactNode;
}) {
  return (
    <ul
      data-slot="comment-list"
      aria-busy={busy || undefined}
      className={cn(
        "flex min-w-0 list-none flex-col",
        separator === "line"
          ? "divide-y divide-border-faint *:py-4 *:first:pt-0 *:last:pb-0"
          : "gap-4",
      )}
    >
      {children}
    </ul>
  );
}

export type ResolvedThread = {
  /** The start of the first comment, as plain text. */
  excerpt: string;
  resolvedBy?: string | null;
  replyCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * One comment and the replies to it, joined by a line. A thread that is `resolved` folds to one row
 * and opens on a click. `children` are `Comment`, `MoreReplies` and `CommentReply`.
 */
export function CommentThread({
  resolved,
  notice,
  children,
}: {
  resolved?: ResolvedThread | null;
  /** Why an action on the thread failed. */
  notice?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const isOpen = resolved?.open ?? true;
  return (
    <li data-slot="comment-thread" className="min-w-0">
      {resolved ? (
        <button
          type="button"
          aria-expanded={resolved.open}
          aria-controls={resolved.open ? id : undefined}
          className={cn(
            "grid w-full grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-x-2.5 rounded-md text-start outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
            resolved.open && "mb-3",
          )}
          onClick={() => resolved.onOpenChange(!resolved.open)}
        >
          <span className="flex h-6 items-center justify-center">
            <StatusMark status="done" />
          </span>
          <span className="min-w-0">
            {/* Once open, the first comment says it. */}
            {resolved.open ? null : (
              <span dir="auto" lang="" className="block truncate text-sm leading-6 text-foreground">
                {resolved.excerpt}
              </span>
            )}
            <span
              className={cn(
                "block truncate text-xs text-muted-foreground",
                resolved.open && "leading-6",
              )}
            >
              {resolved.resolvedBy ? (
                <FormattedMessage {...messages.resolvedBy} values={{ name: resolved.resolvedBy }} />
              ) : (
                <FormattedMessage {...messages.resolved} />
              )}
              {resolved.replyCount > 0 ? (
                <>
                  {" · "}
                  <FormattedMessage
                    {...messages.replyCount}
                    values={{ count: resolved.replyCount }}
                  />
                </>
              ) : null}
            </span>
          </span>
          <span className="flex h-6 items-center text-muted-foreground">
            <CaretDownIcon aria-hidden className={cn("size-3.5", resolved.open && "rotate-180")} />
          </span>
        </button>
      ) : null}
      {isOpen ? (
        <ul id={id} className="flex min-w-0 list-none flex-col gap-3">
          {children}
        </ul>
      ) : null}
      {notice ? <div className="mt-3">{notice}</div> : null}
    </li>
  );
}

export type CommentProps = {
  author: CommentAuthor;
  at?: string | null;
  /** The author changed it later. */
  edited?: boolean;
  /** It mentions the person who reads it, so it has a pale blue ground. */
  mentionsReader?: boolean;
  /** After the time, such as the status of an issue or a `DoneMark`. */
  mark?: ReactNode;
  /** Buttons at the end of the first line: Resolve, then a menu with the rest. */
  actions?: ReactNode;
  /** The text. */
  children: ReactNode;
  /** Fixes the moment to count from. Without it the time follows the clock. */
  now?: number;
};

/** What one person, or the agent, wrote. Every comment of a thread starts at the same edge. */
export function Comment({
  author,
  at,
  edited = false,
  mentionsReader = false,
  mark,
  actions,
  children,
  now,
}: CommentProps) {
  const name = author.name || <FormattedMessage {...messages.unknownAuthor} />;
  return (
    <li
      data-slot="comment"
      data-mentions-reader={mentionsReader ? "" : undefined}
      className={cn(
        "group/comment",
        rowClassName,
        mentionsReader &&
          "isolate before:absolute before:-inset-x-2 before:-inset-y-1.5 before:-z-1 before:rounded-lg before:bg-primary-muted",
      )}
    >
      <JoiningLine />
      <AuthorPicture author={author} />
      <div className="min-w-0">
        <div className="flex min-h-6 items-start gap-2">
          {/* In a narrow panel the time goes below the name, so the name isn't cut off. */}
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 leading-6">
            <Tooltip whenTruncated>
              <TooltipTrigger
                render={
                  <bdi className="min-w-0 truncate text-sm leading-6 font-medium text-foreground">
                    {name}
                  </bdi>
                }
              />
              <TooltipContent>{name}</TooltipContent>
            </Tooltip>
            {at ? (
              <span className="shrink-0 text-xs text-muted-foreground">
                <RelativeTime value={at} format="compact" now={now} />
                {edited ? (
                  <>
                    {" · "}
                    <FormattedMessage {...messages.edited} />
                  </>
                ) : null}
              </span>
            ) : null}
            {mark}
          </div>
          {actions ? (
            <span className="ms-auto flex h-6 shrink-0 items-center gap-0.5">{actions}</span>
          ) : null}
        </div>
        {children}
      </div>
    </li>
  );
}

/** Something that happened between the comments, such as a new status. It stands in a `CommentList`. */
export function CommentEvent({
  author,
  icon,
  at,
  children,
  now,
}: {
  author: Omit<Person, "name"> & { name: string };
  /** Says what kind of event it is, in place of the author's picture. */
  icon?: ReactNode;
  at: string;
  /** What happened, with the name of who did it. */
  children: ReactNode;
  now?: number;
}) {
  return (
    <li
      data-slot="comment-event"
      className={cn(rowClassName, "[[data-slot=comment-event]+&]:-mt-2.5")}
    >
      <span aria-hidden className="flex h-5 items-center justify-center">
        {icon ?? <PersonAvatar {...author} size="2xs" />}
      </span>
      <span className="min-w-0 text-xs leading-5 wrap-anywhere text-muted-foreground">
        {children}
        {" · "}
        <RelativeTime value={at} format="compact" now={now} />
      </span>
    </li>
  );
}

/** Stands for the replies left out in the middle of a long thread. */
export function MoreReplies({
  count,
  authors,
  onShow,
}: {
  count: number;
  /** Who wrote them. The first three show. */
  authors: readonly CommentAuthor[];
  onShow: () => void;
}) {
  return (
    <li data-slot="more-replies" className={cn("group/comment", rowClassName)}>
      <JoiningLine fromTop />
      <span className="col-start-2 flex items-center gap-2">
        <span aria-hidden className="flex gap-0.5">
          {authors.slice(0, 3).map((author, index) => (
            <AuthorPicture key={index} author={author} />
          ))}
        </span>
        <Button type="button" variant="link" size="compact" onClick={onShow}>
          <FormattedMessage {...messages.moreReplies} values={{ count }} />
        </Button>
      </span>
    </li>
  );
}

/** The reader's own picture with the place to answer, last in a thread. */
export function CommentReply({
  author,
  children,
}: {
  author: CommentAuthor;
  /** `CommentReplyButton`, and once it is pressed the box to write in. */
  children: ReactNode;
}) {
  return (
    <li data-slot="comment-reply" className={rowClassName}>
      <span className="flex h-8 items-center">
        <AuthorPicture author={author} />
      </span>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

/** Looks like the field that it opens. */
export function CommentReplyButton({
  disabled,
  onClick,
  children,
}: {
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="field"
      size="sm"
      width="full"
      tone="muted"
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** The frame of a field to write a comment in, with the reason below it when it was not sent. */
export function CommentBox({
  failure,
  onKeyDownCapture,
  children,
}: {
  failure?: ReactNode;
  onKeyDownCapture?: KeyboardEventHandler<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <div className="@container/comment-box flex min-w-0 flex-col gap-1.5">
      <div
        data-slot="comment-box"
        className="group/comment-box rounded-lg border border-input bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/20"
        onKeyDownCapture={onKeyDownCapture}
      >
        {children}
      </div>
      {failure}
    </div>
  );
}

/**
 * The keys that send what is in a `CommentBox`, shown while someone writes there. In a narrow
 * panel the buttons need the room.
 */
export function CommentBoxKeys() {
  return (
    <span className="hidden group-focus-within/comment-box:inline-flex @max-xs/comment-box:hidden! pointer-coarse:hidden!">
      <Shortcut keys="mod+enter" />
    </span>
  );
}
