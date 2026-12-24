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
import { useFailureNotice } from "@/components/ui/failure-notice";
import {
  failureReason,
  useContentEditorFailures,
} from "@/components/content-editor/failures/content-editor-failures";
import { isContentEditorSegmentReadOnly } from "@/components/content-editor/shared/content-editor-segment-read-only";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { formatInternalMarkupForDisplay } from "@/components/content-editor/message-format/content-editor-internal-markup";
import type { ContentEditorSegmentEditInput } from "@/components/content-editor/project-file/use-content-editor-mutations";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CatSegmentEditResponse } from "@/lib/go-svc/go-svc-cat-segment-edit.types";
import { cn } from "@/lib/primitives/cn";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";

import { contentEditorSegmentEditsMessages as messages } from "./content-editor-segment-edits.messages";
import {
  isJoinedSegmentSource,
  segmentEditSupportedPath,
  segmentSourcePieces,
  segmentSplitPoints,
} from "./content-editor-segment-split-points";

type SegmentEditTarget = Pick<
  ContentEditorSegment,
  "id" | "sourceText" | "sourcePath" | "isHidden" | "isLocked" | "outsideTask" | "contentKind"
>;

export type ContentEditorSegmentEditing = {
  /** The string can be split and joined here: a document file, shown, unlocked text. */
  canEdit: (segment: SegmentEditTarget) => boolean;
  /** `onEdited` runs once the lists hold the new segments, with the first of them. */
  requestSplit: (segment: SegmentEditTarget, onEdited?: (segmentId: string) => void) => void;
  requestJoinNext: (segment: SegmentEditTarget, onEdited?: (segmentId: string) => void) => void;
  isPending: boolean;
};

const ContentEditorSegmentEditingContext = createContext<ContentEditorSegmentEditing | null>(null);

/** Split and join, where the workspace offers them; null elsewhere. */
export function useContentEditorSegmentEditing() {
  return useContext(ContentEditorSegmentEditingContext);
}

type EditedCallback = ((segmentId: string) => void) | undefined;
type SplitTarget = { segment: SegmentEditTarget; onEdited: EditedCallback };

/** Selects the first new segment from inside the workspace, where its selection lives. */
export function useContentEditorSegmentEditSelection() {
  const workspace = useOptionalCatWorkspace();
  return useCallback(
    (segmentId: string) => workspace?.setSelectedSegmentId(segmentId),
    [workspace],
  );
}

/**
 * Offers split and join for the open file's segments, with the dialog for choosing where to split.
 */
export function ContentEditorSegmentEditsProvider({
  enabled,
  fileSourcePath,
  isPending,
  onEdit,
  children,
}: {
  /** This person may edit every language of a native project, in an ungrouped list. */
  enabled: boolean;
  /** The open file, for strings that do not carry their own path. */
  fileSourcePath: string;
  isPending: boolean;
  /** Resolves once the file's lists have read the new segments. */
  onEdit: (input: ContentEditorSegmentEditInput) => Promise<CatSegmentEditResponse>;
  children: ReactNode;
}) {
  const intl = useIntl();
  const [splitTarget, setSplitTarget] = useState<SplitTarget | null>(null);
  const failures = useContentEditorFailures();
  const {
    show: showSplitFailure,
    clear: clearSplitFailure,
    notice: splitFailure,
  } = useFailureNotice();
  const running = useRef(false);

  const run = useCallback(
    async (input: ContentEditorSegmentEditInput, onEdited: EditedCallback) => {
      if (running.current) {
        return;
      }
      running.current = true;
      failures.clearString(input.externalStringId);
      clearSplitFailure();
      try {
        const response = await onEdit(input);
        setSplitTarget(null);
        toast.success(
          intl.formatMessage(input.kind === "split" ? messages.splitDone : messages.joinDone),
        );
        const first = response.segments[0]?.externalStringId;
        if (first) {
          onEdited?.(first);
        }
      } catch (error) {
        if (input.kind === "split") {
          showSplitFailure(intl.formatMessage(messages.splitFailed), error);
        } else {
          failures.showOnString(input.externalStringId, {
            title: intl.formatMessage(messages.joinFailed),
            reason: failureReason(error),
          });
        }
      } finally {
        running.current = false;
      }
    },
    [clearSplitFailure, failures, intl, onEdit, showSplitFailure],
  );

  const canEdit = useCallback(
    (segment: SegmentEditTarget) =>
      enabled &&
      !segment.isHidden &&
      !isContentEditorSegmentReadOnly(segment) &&
      (segment.contentKind === undefined || segment.contentKind === "text") &&
      segmentEditSupportedPath(segment.sourcePath?.trim() || fileSourcePath),
    [enabled, fileSourcePath],
  );

  const value = useMemo<ContentEditorSegmentEditing | null>(
    () =>
      enabled
        ? {
            canEdit,
            isPending,
            requestSplit: (segment, onEdited) => {
              if (canEdit(segment)) {
                clearSplitFailure();
                setSplitTarget({ segment, onEdited });
              }
            },
            requestJoinNext: (segment, onEdited) => {
              if (canEdit(segment)) {
                void run({ kind: "join", externalStringId: segment.id }, onEdited);
              }
            },
          }
        : null,
    [canEdit, clearSplitFailure, enabled, isPending, run],
  );

  return (
    <ContentEditorSegmentEditingContext.Provider value={value}>
      {children}
      {splitTarget ? (
        <ContentEditorSegmentSplitDialog
          key={splitTarget.segment.id}
          sourceText={splitTarget.segment.sourceText}
          isPending={isPending}
          failure={splitFailure}
          onCancel={() => setSplitTarget(null)}
          onSplit={(offset) =>
            void run(
              {
                kind: "split",
                externalStringId: splitTarget.segment.id,
                offset,
              },
              splitTarget.onEdited,
            )
          }
        />
      ) : null}
    </ContentEditorSegmentEditingContext.Provider>
  );
}

/** Lets the translator pick where the second segment starts, as a word of the source. */
export function ContentEditorSegmentSplitDialog({
  sourceText,
  isPending,
  failure,
  onCancel,
  onSplit,
}: {
  sourceText: string;
  isPending: boolean;
  /** The `notice` of `useFailureNotice`. */
  failure?: ReactNode;
  onCancel: () => void;
  onSplit: (offset: number) => void;
}) {
  const intl = useIntl();
  const points = useMemo(() => segmentSplitPoints(sourceText), [sourceText]);
  const pieces = useMemo(() => segmentSourcePieces(sourceText, points), [points, sourceText]);
  const joined = isJoinedSegmentSource(sourceText);
  // The chosen point, as an index into points: the second segment starts with piece choice + 1.
  const [choice, setChoice] = useState(() => Math.max(0, Math.floor((points.length - 1) / 2)));
  const offset = points[choice];

  const choose = (event: KeyboardEvent<HTMLDivElement>, next: number) => {
    event.preventDefault();
    setChoice(next);
    // Focus stays on the list, so the browser does not follow the choice for us.
    event.currentTarget
      .querySelectorAll('[role="option"]')
      [next]?.scrollIntoView?.({ block: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      choose(event, Math.max(0, choice - 1));
    } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      choose(event, Math.min(points.length - 1, choice + 1));
    } else if (event.key === "Enter" && offset !== undefined && !isPending) {
      event.preventDefault();
      onSplit(offset);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) {
          onCancel();
        }
      }}
    >
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.splitTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage
              {...(joined ? messages.splitJoinedDescription : messages.splitDescription)}
            />
          </DialogDescription>
        </DialogHeader>
        {points.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.noSplitPoints} />
          </Text>
        ) : (
          <ScrollArea
            frame="outline"
            maxHeight="medium"
            overscroll="contain"
            list={
              <div
                role="listbox"
                tabIndex={0}
                autoFocus
                aria-label={intl.formatMessage(messages.splitPointsLabel)}
                aria-activedescendant={`segment-split-piece-${choice + 1}`}
                onKeyDown={onKeyDown}
                className="p-3 text-sm leading-7"
              >
                {pieces.map((piece, index) => {
                  const second = index > choice;
                  return (
                    <Text tagName="span" size="inherit" key={`${index}-${points[index - 1] ?? 0}`}>
                      {index === choice + 1 ? (
                        <span
                          aria-hidden
                          className="mx-0.5 inline-block h-5 w-0.5 translate-y-1 rounded-full bg-primary"
                        />
                      ) : null}
                      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- The listbox around it handles the keys. */}
                      <span
                        id={`segment-split-piece-${index}`}
                        role={index > 0 ? "option" : undefined}
                        aria-selected={index > 0 ? index === choice + 1 : undefined}
                        onClick={index > 0 ? () => setChoice(index - 1) : undefined}
                        className={cn(
                          "rounded-sm whitespace-pre-wrap",
                          index > 0 && "cursor-pointer hover:bg-accent-muted",
                          second ? "text-foreground" : "text-muted-foreground",
                          joined && index > 0 && "block",
                        )}
                      >
                        {formatInternalMarkupForDisplay(piece)}
                      </span>
                    </Text>
                  );
                })}
              </div>
            }
          />
        )}
        {failure}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={isPending}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            onClick={() => offset !== undefined && onSplit(offset)}
            pending={isPending}
            disabled={offset === undefined}
          >
            <FormattedMessage {...messages.splitConfirm} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
