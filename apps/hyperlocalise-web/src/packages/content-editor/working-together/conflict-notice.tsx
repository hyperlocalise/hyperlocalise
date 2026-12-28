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
import {
  ArrowsClockwiseIcon,
  PencilSimpleIcon,
  UserCircleIcon,
  UsersIcon,
  WarningCircleIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { type ReactNode, useState } from "react";
import { type IntlShape, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ChangedText } from "@/components/ui/changed-text";
import { CopyButton } from "@/components/ui/copy-button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";
import { contentLang } from "@/lib/i18n/content-language";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";
import { useContentEditorResults } from "@/packages/content-editor/showing-results/use-results";

import { contentEditorConflictNoticeMessages as messages } from "./conflict-notice.messages";
import type { ContentEditorCellNotice, ContentEditorConflictsStore } from "./conflicts-store";
import { useContentEditorLiveEditing } from "./live-editing";
import { ContentEditorCommentAvatar } from "./person-avatar";
import { contentEditorPresenceMessages as presenceMessages } from "./presence.messages";
import { useContentEditorRefusedSaves } from "./refused-saves";
import type { ContentEditorSourceChange } from "./typed-over";
import { usePresenceNames } from "./use-presence-names";

type TextNotice = Extract<ContentEditorCellNotice, { theirs: string }>;

/** Whichever of the two shows refused saves in this editor. */
function useConflictActions() {
  const liveEditing = useContentEditorLiveEditing();
  const refusedSaves = useContentEditorRefusedSaves();
  return {
    actions: liveEditing ?? refusedSaves,
    conflicts: liveEditing ? liveEditing.edits.conflicts : refusedSaves?.conflicts,
  };
}

/**
 * What happened to a string while this person had unsaved text in it, and what to do about it:
 * someone else saved it, its source changed, or it was deleted. The person's own text stays in the
 * field until they choose. It stands under a field, or with `isFloating` over what comes after a
 * row, so that no row grows.
 */
export const ContentEditorConflictNotice = observer(function ContentEditorConflictNotice({
  segmentIds,
  targetLocale,
  isFloating = false,
}: {
  segmentIds: readonly string[];
  targetLocale: string;
  /** Put it in the row's own box then, which has to be `relative`. */
  isFloating?: boolean;
}) {
  // Reads the store through a method: the React Compiler would cache its answer.
  "use no memo";
  const { conflicts } = useConflictActions();
  const notice = conflicts?.noticeOn(segmentIds, targetLocale);
  const change = notice ? undefined : conflicts?.typedOver.changeOn(segmentIds, targetLocale);
  if (!conflicts || (!notice && !change)) return null;
  const content = change ? (
    <SourceNotice key={change.segmentId} change={change} />
  ) : notice?.kind === "deleted" ? (
    <DeletedNotice notice={notice} conflicts={conflicts} />
  ) : notice ? (
    <TextsNotice key={`${notice.segmentId}:${notice.kind}`} notice={notice} conflicts={conflicts} />
  ) : null;
  return isFloating ? (
    <FloatingNote>{content}</FloatingNote>
  ) : (
    <Box paddingTop="0.5u">{content}</Box>
  );
});

/**
 * Under an open row, over the rows after it: that someone else is writing in the same string, and
 * after that whatever `ContentEditorConflictNotice` has to say. Its fields have `notes="none"`.
 */
export const ContentEditorRowNotes = observer(function ContentEditorRowNotes({
  segmentIds,
  targetLocale,
}: {
  segmentIds: readonly string[];
  targetLocale: string;
}) {
  "use no memo";
  const intl = useIntl();
  const { namesOf } = usePresenceNames();
  const liveEditing = useContentEditorLiveEditing();
  const { conflicts } = useConflictActions();
  const hasNotice = Boolean(conflicts?.needsChoice(segmentIds, targetLocale));
  const writers = hasNotice
    ? []
    : (liveEditing?.presence.peopleOn(segmentIds, targetLocale) ?? []).filter(
        (person) => person.editing,
      );
  return (
    <>
      <ContentEditorConflictNotice segmentIds={segmentIds} targetLocale={targetLocale} isFloating />
      {/* Mounted before it has anything to say, so that it is read out. */}
      {/* Out of the grid, where even an empty box adds a gap and makes the open row grow. */}
      <div role="status" className="absolute inset-x-0 top-full">
        {writers.length > 0 ? (
          <FloatingNote>
            <Box border="standard" borderRadius="large" background="canvas">
              <Box paddingX="1.5u" paddingY="1u">
                <Row spacing="1u" alignY="center">
                  <PencilSimpleIcon
                    weight="fill"
                    className="size-3.5 shrink-0 text-warning-solid"
                    aria-hidden
                  />
                  <Text size="xsmall" wrapStyle="pretty">
                    {intl.formatMessage(presenceMessages.alsoEditing, {
                      names: namesOf(writers),
                      count: writers.length,
                    })}
                  </Text>
                </Row>
              </Box>
            </Box>
          </FloatingNote>
        ) : null}
      </div>
    </>
  );
});

/** The last row in sight has its note below the edge of the list. */
const scrollIntoSight = (element: HTMLElement | null) =>
  element?.scrollIntoView?.({ block: "nearest" });

function FloatingNote({ children }: { children: ReactNode }) {
  return (
    <div
      ref={scrollIntoSight}
      // The list lifts a row with this slot over the rows after it.
      data-slot="string-failure"
      className="absolute start-20 end-2 top-full z-30 mt-1 rounded-2xl shadow-floating"
    >
      {children}
    </div>
  );
}

function NoticeFrame({
  icon,
  title,
  detail,
  role,
  action,
  children,
}: {
  icon: ReactNode;
  title: string;
  detail?: string;
  role: "alert" | "status";
  /** One button that ends the matter, beside the text. */
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Box
      border="standard"
      borderRadius="large"
      background="canvas"
      data-testid="content-editor-conflict-notice"
    >
      <Box paddingX="1.5u" paddingY="1u">
        <Row spacing="1u" alignY="start">
          {icon}
          <Box flexSize="fill" role={role}>
            <Text size="small" weight="medium" wrapStyle="pretty">
              {title}
            </Text>
            {detail ? (
              <Text size="xsmall" tone="subtle" wrapStyle="pretty">
                {detail}
              </Text>
            ) : null}
          </Box>
          {action}
        </Row>
      </Box>
      {children}
    </Box>
  );
}

const failedIcon = (
  <WarningCircleIcon
    weight="fill"
    className="mt-0.5 size-4 shrink-0 text-destructive"
    aria-hidden
  />
);

const DeletedNotice = observer(function DeletedNotice({
  notice,
  conflicts,
}: {
  notice: ContentEditorCellNotice;
  conflicts: ContentEditorConflictsStore;
}) {
  "use no memo";
  const intl = useIntl();
  const text = conflicts.unsavedText(notice);
  return (
    <NoticeFrame
      icon={failedIcon}
      role="alert"
      title={intl.formatMessage(text ? messages.deletedWithText : messages.deleted)}
      action={
        text ? (
          <CopyButton value={text} size="xs">
            {intl.formatMessage(messages.copyMine)}
          </CopyButton>
        ) : null
      }
    />
  );
});

function SourceNotice({ change }: { change: ContentEditorSourceChange }) {
  const intl = useIntl();
  const { actions } = useConflictActions();
  const failures = useContentEditorFailures();
  const [isSaving, setIsSaving] = useState(false);

  const keep = async () => {
    setIsSaving(true);
    // The note is gone by the time the save fails, so the string says why. Its text is unsaved.
    await failures.attempt(change.segmentId, intl.formatMessage(messages.keepFailed), () =>
      actions?.keepOverSource(change),
    );
    setIsSaving(false);
  };

  return (
    <NoticeFrame
      icon={
        change.refused ? (
          failedIcon
        ) : (
          <WarningIcon
            weight="fill"
            className="mt-0.5 size-4 shrink-0 text-warning-solid"
            aria-hidden
          />
        )
      }
      role={change.refused ? "alert" : "status"}
      title={intl.formatMessage(change.refused ? messages.saveFailed : messages.sourceChanged)}
      detail={intl.formatMessage(
        change.refused ? messages.sourceRefusedDetail : messages.sourceChangedDetail,
      )}
      action={
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={isSaving}
          onClick={() => void keep()}
        >
          {intl.formatMessage(messages.stillFits)}
        </Button>
      }
    />
  );
}

function conflictMessage(
  intl: IntlShape,
  notice: Extract<ContentEditorCellNotice, { kind: "conflict" }>,
) {
  const { changedBy: name, copies } = notice;
  const values = { name, ...copies };
  if (copies) {
    return intl.formatMessage(name ? messages.copiesConflictBy : messages.copiesConflict, values);
  }
  return intl.formatMessage(name ? messages.conflictBy : messages.conflict, values);
}

const TextsNotice = observer(function TextsNotice({
  notice,
  conflicts,
}: {
  notice: TextNotice;
  conflicts: ContentEditorConflictsStore;
}) {
  "use no memo";
  const intl = useIntl();
  const results = useContentEditorResults();
  const { actions } = useConflictActions();
  const [isSaving, setIsSaving] = useState(false);
  const failure = useFailureNotice();
  const { theirs, targetLocale, segmentId } = notice;
  const mine = conflicts.unsavedText(notice);
  const conflict = notice.kind === "conflict" ? notice : undefined;
  const name = conflict?.changedBy;

  const keepMine = async () => {
    failure.clear();
    setIsSaving(true);
    const title = intl.formatMessage(messages.keepFailed);
    try {
      if (!(await actions?.keepMine(notice))) failure.show(title);
    } catch (error) {
      // The checks say why the text may not be saved.
      failure.show(title, error);
    }
    setIsSaving(false);
  };

  const takeTheirs = () => {
    actions?.takeTheirs(notice);
    if (!mine) return;
    results.showOnString(segmentId, {
      title: intl.formatMessage(messages.tookTheirs),
      action: {
        label: intl.formatMessage(messages.undo),
        onClick: () => {
          results.clear();
          conflicts.restoreText(notice, mine, theirs);
        },
      },
    });
  };

  return (
    <NoticeFrame
      icon={
        conflict ? (
          failedIcon
        ) : (
          <ArrowsClockwiseIcon
            weight="bold"
            className="mt-0.5 size-4 shrink-0 text-warning-solid"
            aria-hidden
          />
        )
      }
      role={conflict ? "alert" : "status"}
      title={intl.formatMessage(conflict ? messages.saveFailed : messages.changed)}
      detail={
        conflict ? conflictMessage(intl, conflict) : intl.formatMessage(messages.changedDetail)
      }
    >
      <TextLine
        avatar={
          name ? (
            <ContentEditorCommentAvatar author={name} />
          ) : (
            <UsersIcon className="size-6 shrink-0 text-muted-foreground" aria-hidden />
          )
        }
        label={name || intl.formatMessage(messages.someoneElse)}
        state={intl.formatMessage(
          conflict?.isApproved ? messages.theirsApproved : messages.theirsSaved,
        )}
        locale={targetLocale}
      >
        {theirs ? (
          <ChangedText before={mine ?? theirs} after={theirs} locale={targetLocale} show="after" />
        ) : (
          intl.formatMessage(messages.emptyText)
        )}
      </TextLine>
      {mine ? (
        <TextLine
          avatar={<UserCircleIcon className="size-6 shrink-0 text-muted-foreground" aria-hidden />}
          label={intl.formatMessage(messages.you)}
          state={intl.formatMessage(messages.notSaved)}
          locale={targetLocale}
        >
          <ChangedText before={mine} after={theirs} locale={targetLocale} show="before" />
        </TextLine>
      ) : null}
      <Box border="top" borderTone="faint" paddingX="1.5u" paddingY="1u">
        <Row spacing="0.5u" wrap="wrap" constrainChildren={false}>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={isSaving}
            onClick={() => void keepMine()}
          >
            {conflict?.copies
              ? intl.formatMessage(messages.keepMineForAll, { count: conflict.copies.total })
              : intl.formatMessage(messages.keepMine)}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={isSaving}
            onClick={takeTheirs}
          >
            {intl.formatMessage(messages.takeTheirs)}
          </Button>
        </Row>
        {failure.notice ? <Box paddingTop="1u">{failure.notice}</Box> : null}
      </Box>
    </NoticeFrame>
  );
});

/** One of the two texts, beside whose it is. */
function TextLine({
  avatar,
  label,
  state,
  locale,
  children,
}: {
  avatar: ReactNode;
  label: string;
  state: string;
  locale: string;
  children: ReactNode;
}) {
  return (
    <Box border="top" borderTone="faint" paddingX="1.5u" paddingY="1u">
      <Columns spacing="1.5u" alignY="start">
        <Column width="8.5rem">
          <Row spacing="1u" alignY="center">
            {avatar}
            <Rows spacing="0">
              <Text size="xsmall" weight="medium" lineClamp={1}>
                {label}
              </Text>
              <Text size="xsmall" tone="subtle" lineClamp={1}>
                {state}
              </Text>
            </Rows>
          </Row>
        </Column>
        <Column>
          <ScrollArea maxHeight="small">
            <Text
              dir="auto"
              lang={contentLang(locale)}
              size="small"
              breakBehavior="word"
              preserveWhitespace
            >
              {children}
            </Text>
          </ScrollArea>
        </Column>
      </Columns>
    </Box>
  );
}

/** On a closed row: its unsaved text waits for a choice, which the open row's note asks for. */
export const ContentEditorConflictMark = observer(function ContentEditorConflictMark({
  segmentIds,
  targetLocale,
}: {
  segmentIds: readonly string[];
  targetLocale: string;
}) {
  "use no memo";
  const intl = useIntl();
  const { conflicts } = useConflictActions();
  const choice = conflicts?.needsChoice(segmentIds, targetLocale);
  if (!choice) return null;
  return (
    <span
      data-slot="conflict-mark"
      className="absolute end-1 top-full flex items-center gap-1 text-xs whitespace-nowrap text-foreground"
    >
      {choice === "source" ? (
        <WarningIcon weight="fill" className="size-4 text-warning-solid" aria-hidden />
      ) : (
        <UsersIcon weight="fill" className="size-4 text-destructive" aria-hidden />
      )}
      {intl.formatMessage(choice === "source" ? messages.checkSource : messages.chooseText)}
    </span>
  );
});

/** A string's source text, with what changed in it marked while unsaved text goes by the old one. */
export const ContentEditorChangedSource = observer(function ContentEditorChangedSource({
  segmentId,
  sourceLocale,
  targetLocale,
  children,
}: {
  segmentId: string;
  sourceLocale?: string;
  targetLocale: string;
  /** The source as it looks without a change. */
  children: ReactNode;
}) {
  "use no memo";
  const { conflicts } = useConflictActions();
  const change = conflicts?.typedOver.changeOn([segmentId], targetLocale);
  return change ? (
    <ChangedText before={change.before} after={change.after} locale={sourceLocale} />
  ) : (
    children
  );
});
