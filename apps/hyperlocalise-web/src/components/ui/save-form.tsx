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
"use client";

import { WarningCircleIcon } from "@phosphor-icons/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { Rows, type RowsProps } from "@/components/ui/layout/rows";
import { saveFormMessages as messages } from "@/components/ui/save-form.messages";
import { ShortcutHint } from "@/components/ui/shortcuts/shortcut";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { FormMistakesContext, useFormMistakes } from "@/components/ui/use-form-mistakes";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

export type SaveFormProps = {
  /** How many fields differ from what is saved: one for each `unsaved` mark on the page. */
  changes: number;
  /** Runs once nothing in the form is wrong. */
  onSave: () => void;
  /** Puts back what is saved. People were asked first. */
  onDiscard: () => void;
  pending?: boolean;
  /** From `labelAt` of `useDoneMark`: "Saved", on the button for a moment. */
  done?: string | null;
  /** Why it wasn't saved, as the `notice` of `useFailureNotice`. */
  failure?: ReactNode;
  /**
   * Whether a field can't be saved as it is, when that is not only an empty `useRequired`. The field
   * says what is wrong with it.
   */
  isWrong?: boolean;
  /** Runs instead of `onSave` when something is wrong, such as to show the tab it is on. */
  onWrong?: () => void;
  /** Mistakes that aren't on the page now, such as on another tab. */
  mistakesElsewhere?: number;
  /** While something else has to be answered first, such as whose version to keep. */
  saveDisabled?: boolean;
  /** What the changes keep people from doing until they are saved, beside their number. */
  note?: ReactNode;
  /** "Save changes" when left out. */
  saveLabel?: ReactNode;
  /**
   * For a page that has ⌘S among its own shortcuts: gets what a press on the button does, and the
   * form leaves the keys to the page.
   */
  saveRef?: RefObject<(() => void) | null>;
  spacing?: RowsProps["spacing"];
  children: ReactNode;
};

/**
 * A long form whose fields belong together, such as a sync or an experiment. Nothing is saved until
 * people press Save changes, in a bar that shows with the first change and stays in view. ⌘S does
 * the same.
 *
 * The button can always be pressed. When something is wrong the bar counts it, and people go to the
 * first mistake. Put the whole page in it, so that the bar stays in view everywhere. Pair it with a
 * question before people leave the page.
 */
export function SaveForm({
  changes,
  onSave,
  onDiscard,
  pending = false,
  done = null,
  failure,
  isWrong = false,
  onWrong,
  mistakesElsewhere = 0,
  saveDisabled = false,
  note,
  saveLabel,
  saveRef,
  spacing = "3u",
  children,
}: SaveFormProps) {
  const intl = useIntl();
  const rootRef = useRef<HTMLDivElement>(null);
  const [isAsking, setIsAsking] = useState(false);
  const mistakes = useFormMistakes(rootRef, { others: mistakesElsewhere, isOver: !pending });
  const { startAgain } = mistakes;
  const hasChanges = changes > 0;
  const isShown = hasChanges || pending || done !== null || Boolean(failure);
  const { cameFrom, focusProps } = useFocusBack(rootRef, isShown);

  // Saved, or typed back to what it was: an empty field is new again.
  useEffect(() => {
    if (!hasChanges) startAgain();
  }, [hasChanges, startAgain]);

  const save = () => {
    if (!hasChanges || pending || saveDisabled) return;
    if (mistakes.submit() && !isWrong) onSave();
    else onWrong?.();
  };

  useEffect(() => {
    if (saveRef) saveRef.current = save;
  });
  useShortcutGroup(
    saveRef
      ? null
      : {
          id: "save-form",
          label: intl.formatMessage(messages.shortcuts),
          priority: SHORTCUT_PRIORITY.page,
          shortcuts: [
            {
              id: "save",
              label: intl.formatMessage(messages.saveChanges),
              keys: "mod+s",
              run: save,
            },
          ],
        },
  );

  return (
    <FormMistakesContext value={mistakes.context}>
      <div ref={rootRef} data-slot="save-form" onInput={mistakes.onEdit} className="min-w-0">
        <Rows spacing={spacing}>{children}</Rows>
        {/* Always there, because screen readers skip a live region that arrives with its text. */}
        <VisuallyHidden aria-live="polite">
          {hasChanges ? <FormattedMessage {...messages.count} values={{ count: changes }} /> : null}
        </VisuallyHidden>
        {isShown ? (
          <div
            role="region"
            aria-label={intl.formatMessage(messages.bar)}
            aria-busy={pending || undefined}
            data-slot="save-bar"
            {...focusProps}
            className="sticky bottom-4 z-20 mt-6 flex animate-in flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-popover px-3 py-2 text-popover-foreground shadow-floating duration-150 ease-out fade-in-0 motion-safe:slide-in-from-bottom-2"
          >
            {failure ? <div className="min-w-0 basis-full">{failure}</div> : null}
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm font-medium tabular-nums">
              {hasChanges ? (
                <span aria-hidden>
                  <FormattedMessage {...messages.count} values={{ count: changes }} />
                </span>
              ) : null}
              <span role="status">
                {mistakes.count > 0 ? (
                  <span className="flex items-center gap-1.5 text-destructive">
                    <WarningCircleIcon aria-hidden weight="fill" className="size-4 shrink-0" />
                    <FormattedMessage
                      {...formDialogMessages.fieldsToFix}
                      values={{ count: mistakes.count }}
                    />
                  </span>
                ) : null}
              </span>
              {hasChanges && note ? <span className="font-normal">{note}</span> : null}
            </div>
            <div className="ms-auto flex items-center gap-2 max-sm:w-full max-sm:*:flex-1">
              {hasChanges ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setIsAsking(true)}
                >
                  <FormattedMessage {...messages.discard} />
                </Button>
              ) : null}
              {hasChanges || pending || done !== null ? (
                <span className="relative flex *:[button]:flex-1">
                  <Button
                    type="button"
                    pending={pending}
                    pendingLabel={<FormattedMessage {...messages.saving} />}
                    done={done}
                    disabled={saveDisabled}
                    onClick={save}
                  >
                    {saveLabel ?? <FormattedMessage {...messages.saveChanges} />}
                  </Button>
                  <ShortcutHint keys="mod+s" />
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        open={isAsking}
        onOpenChange={setIsAsking}
        title={<FormattedMessage {...messages.discardTitle} values={{ count: changes }} />}
        description={<FormattedMessage {...messages.discardDescription} />}
        cancelLabel={<FormattedMessage {...messages.keepEditing} />}
        confirmLabel={<FormattedMessage {...messages.discard} />}
        destructive
        onConfirm={() => {
          setIsAsking(false);
          startAgain();
          onDiscard();
          cameFrom.current?.focus({ preventScroll: true });
        }}
      />
    </FormMistakesContext>
  );
}

/** The bar goes away under the button that was pressed, so focus goes back to the field before it. */
function useFocusBack(rootRef: RefObject<HTMLElement | null>, isShown: boolean) {
  const cameFrom = useRef<HTMLElement | null>(null);
  const isInside = useRef(false);

  useLayoutEffect(() => {
    if (isShown || !isInside.current) return;
    isInside.current = false;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    if (cameFrom.current && rootRef.current?.contains(cameFrom.current)) {
      cameFrom.current.focus({ preventScroll: true });
    }
  }, [isShown, rootRef]);

  return {
    cameFrom,
    focusProps: {
      onFocus: ({ relatedTarget, currentTarget }: React.FocusEvent<HTMLElement>) => {
        isInside.current = true;
        if (relatedTarget instanceof HTMLElement && !currentTarget.contains(relatedTarget)) {
          cameFrom.current = relatedTarget;
        }
      },
      onBlur: ({ relatedTarget }: React.FocusEvent<HTMLElement>) => {
        if (relatedTarget) isInside.current = false;
      },
    },
  };
}
