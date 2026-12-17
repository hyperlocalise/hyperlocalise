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
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { formatInternalMarkupForDisplay } from "@/components/content-editor/message-format/content-editor-internal-markup";
import type { ContentEditorSegmentEditInput } from "@/components/content-editor/project-file/use-content-editor-mutations";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import {
  catSegmentEditDiscards,
  type CatSegmentEditDiscards,
  type CatSegmentEditResponse,
} from "@/lib/go-svc/go-svc-cat-segment-edit.types";
import { cn } from "@/lib/primitives/cn";

import { contentEditorSegmentEditsMessages as messages } from "./content-editor-segment-edits.messages";
import {
  isJoinedSegmentSource,
  segmentEditSupportedPath,
  segmentSourcePieces,
  segmentSplitPoints,
} from "./content-editor-segment-split-points";

type SegmentEditTarget = Pick<
  ContentEditorSegment,
  "id" | "sourceText" | "sourcePath" | "isHidden" | "isLocked" | "contentKind"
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
type PendingDiscard = {
  input: ContentEditorSegmentEditInput;
  discards: CatSegmentEditDiscards;
  onEdited: EditedCallback;
};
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
 * Offers split and join for the open file's segments, with the dialogs they need: where to
 * split, and whether to discard the work on the segments an edit replaces.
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
  const [pendingDiscard, setPendingDiscard] = useState<PendingDiscard | null>(null);
  const running = useRef(false);

  const run = useCallback(
    async (input: ContentEditorSegmentEditInput, onEdited: EditedCallback) => {
      if (running.current) {
        return;
      }
      running.current = true;
      try {
        const response = await onEdit(input);
        setSplitTarget(null);
        setPendingDiscard(null);
        toast.success(
          intl.formatMessage(input.kind === "split" ? messages.splitDone : messages.joinDone),
        );
        const first = response.segments[0]?.externalStringId;
        if (first) {
          onEdited?.(first);
        }
      } catch (error) {
        const discards =
          error instanceof Error ? catSegmentEditDiscards(error.cause ?? error) : null;
        if (discards && !input.confirmDiscard) {
          setPendingDiscard({ input, discards, onEdited });
          return;
        }
        toast.error(error instanceof Error ? error.message : String(error));
      } finally {
        running.current = false;
      }
    },
    [intl, onEdit],
  );

  const canEdit = useCallback(
    (segment: SegmentEditTarget) =>
      enabled &&
      !segment.isHidden &&
      !segment.isLocked &&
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
                setSplitTarget({ segment, onEdited });
              }
            },
            requestJoinNext: (segment, onEdited) => {
              if (canEdit(segment)) {
                void run(
                  { kind: "join", externalStringId: segment.id, confirmDiscard: false },
                  onEdited,
                );
              }
            },
          }
        : null,
    [canEdit, enabled, isPending, run],
  );

  return (
    <ContentEditorSegmentEditingContext.Provider value={value}>
      {children}
      {splitTarget ? (
        <ContentEditorSegmentSplitDialog
          key={splitTarget.segment.id}
          sourceText={splitTarget.segment.sourceText}
          isPending={isPending}
          onCancel={() => setSplitTarget(null)}
          onSplit={(offset) =>
            void run(
              {
                kind: "split",
                externalStringId: splitTarget.segment.id,
                offset,
                confirmDiscard: false,
              },
              splitTarget.onEdited,
            )
          }
        />
      ) : null}
      <ContentEditorSegmentDiscardDialog
        discards={pendingDiscard?.discards ?? null}
        isPending={isPending}
        onCancel={() => setPendingDiscard(null)}
        onConfirm={() => {
          if (pendingDiscard) {
            void run({ ...pendingDiscard.input, confirmDiscard: true }, pendingDiscard.onEdited);
          }
        }}
      />
    </ContentEditorSegmentEditingContext.Provider>
  );
}

/** Lets the translator pick where the second segment starts, as a word of the source. */
export function ContentEditorSegmentSplitDialog({
  sourceText,
  isPending,
  onCancel,
  onSplit,
}: {
  sourceText: string;
  isPending: boolean;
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

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      setChoice((current) => Math.max(0, current - 1));
    } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      setChoice((current) => Math.min(points.length - 1, current + 1));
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
      <DialogContent className="sm:max-w-xl">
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
          <p className="text-sm text-muted-foreground">
            <FormattedMessage {...messages.noSplitPoints} />
          </p>
        ) : (
          <div
            role="listbox"
            tabIndex={0}
            autoFocus
            aria-label={intl.formatMessage(messages.splitPointsLabel)}
            aria-activedescendant={`segment-split-piece-${choice + 1}`}
            onKeyDown={onKeyDown}
            className="max-h-72 overflow-y-auto rounded-md border border-border p-3 text-sm leading-7 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {pieces.map((piece, index) => {
              const second = index > choice;
              return (
                <span key={`${index}-${points[index - 1] ?? 0}`}>
                  {index === choice + 1 ? (
                    <span
                      aria-hidden
                      className="mx-0.5 inline-block h-5 w-0.5 translate-y-1 rounded-full bg-primary"
                    />
                  ) : null}
                  <span
                    id={`segment-split-piece-${index}`}
                    role={index > 0 ? "option" : undefined}
                    aria-selected={index > 0 ? index === choice + 1 : undefined}
                    onClick={index > 0 ? () => setChoice(index - 1) : undefined}
                    className={cn(
                      "rounded-sm whitespace-pre-wrap",
                      index > 0 && "cursor-pointer hover:bg-muted",
                      second ? "text-foreground" : "text-muted-foreground",
                      joined && index > 0 && "block",
                    )}
                  >
                    {formatInternalMarkupForDisplay(piece)}
                  </span>
                </span>
              );
            })}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={isPending}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            onClick={() => offset !== undefined && onSplit(offset)}
            disabled={offset === undefined || isPending}
          >
            {isPending ? <Spinner className="size-3.5" /> : null}
            <FormattedMessage {...messages.splitConfirm} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function discardDescription(discards: CatSegmentEditDiscards | null) {
  const translated = (discards?.translatedLocales.length ?? 0) > 0;
  const commented = (discards?.commentCount ?? 0) > 0;
  if (translated && commented) {
    return messages.discardBothDescription;
  }
  return commented ? messages.discardCommentsDescription : messages.discardDescription;
}

/** Asks before a split or join deletes the replaced segments' translations and comments. */
export function ContentEditorSegmentDiscardDialog({
  discards,
  isPending,
  onCancel,
  onConfirm,
}: {
  discards: CatSegmentEditDiscards | null;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog
      open={discards !== null}
      onOpenChange={(open) => {
        if (!open && !isPending) {
          onCancel();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <FormattedMessage {...messages.discardTitle} />
          </AlertDialogTitle>
          <AlertDialogDescription>
            <FormattedMessage
              {...discardDescription(discards)}
              values={{
                localeCount: discards?.translatedLocales.length ?? 0,
                commentCount: discards?.commentCount ?? 0,
              }}
            />
          </AlertDialogDescription>
        </AlertDialogHeader>
        {discards && discards.translatedLocales.length > 0 ? (
          <p className="text-sm text-muted-foreground">
            <FormattedMessage
              {...messages.discardLocales}
              values={{ locales: discards.translatedLocales.join(", ") }}
            />
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>
            <FormattedMessage {...messages.cancel} />
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm} disabled={isPending}>
            {isPending ? (
              <Spinner className="size-3.5" />
            ) : (
              <WarningIcon data-icon="inline-start" />
            )}
            <FormattedMessage {...messages.discardConfirm} />
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
