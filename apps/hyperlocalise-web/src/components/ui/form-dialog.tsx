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
  useCallback,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { isComposing } from "@ui-sdk/core";
import {
  ArrowsInSimpleIcon,
  CheckCircleIcon,
  WarningCircleIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import {
  aiCreditWayOut,
  AiCostLine,
  AiCostWarning,
  isOutOfCredit,
  isShortOfCredit,
  StartAnyway,
  type AiCost,
} from "@/components/ui/ai-cost";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type DialogSize,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { formDialogMessages as messages } from "@/components/ui/form-dialog.messages";
import {
  ClosePlanAsk,
  isPlanAsked,
  isPlanLimitReached,
  PlanLimitLine,
  PlanWayOutButton,
  type PlanLimitProps,
} from "@/components/ui/plan-limit";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  FormMistakesContext,
  useFormMistakes,
  useRequired,
} from "@/components/ui/use-form-mistakes";
import { useTypedText } from "@/components/ui/use-typed-text";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";

/**
 * A dialog that asks for something and does one thing with it, such as Create glossary or Export.
 * The title is small, so the first field reads as the heading. The title, the properties and the
 * buttons stay in place while the middle scrolls. ⌘Enter submits from anywhere in it.
 *
 * Its button can always be pressed, and then every field that is wrong says so with a `FieldError`:
 * the dialog counts them beside the button and moves people to the first one. `required` on a field
 * and `missing` do that for what is empty. When people typed something, closing asks first.
 *
 * Something new starts with `FormDialogName` and puts the rest in `properties`. Options are
 * `OptionRow`s.
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  showDescription = false,
  size = "xl",
  top,
  tabs,
  properties,
  errors = [],
  missing = [],
  failure,
  warning,
  progress,
  note,
  aiCost,
  planLimit,
  otherAction,
  expanded,
  submitLabel,
  submitIcon,
  submitDisabled = false,
  hasChanges,
  pending = false,
  cancelWhilePending = false,
  closeOnly,
  onSubmit,
  children,
}: {
  open: boolean;
  /** `details.reason` says how it was closed, except by its own buttons. */
  onOpenChange: (
    open: boolean,
    details?: Parameters<NonNullable<ComponentProps<typeof Dialog>["onOpenChange"]>>[1],
  ) => void;
  title: ReactNode;
  /** Read out, not shown. What people have to know goes in a field's help text or in `note`. */
  description: ReactNode;
  /** For one line that people need before they choose, such as "Nothing is published". */
  showDescription?: boolean;
  size?: DialogSize;
  /** Stays in place above the part that scrolls, such as the search field of a list. */
  top?: ReactNode;
  /**
   * For settings that don't fit on one page. `children` are then one `TabsContent` for each, and all
   * tabs are saved together.
   */
  tabs?: {
    value: string;
    onValueChange: (value: string) => void;
    items: readonly { value: string; label: ReactNode }[];
  };
  /** One line of `PropertyMenu`s above the buttons, up to about five. Use `OptionRow`s for more. */
  properties?: ReactNode;
  /** What is wrong with `properties`. The name shows its own error. */
  errors?: readonly (string | undefined)[];
  /**
   * What people still have to choose, such as `!locale && "Choose a language."`. It shows once they
   * press the button, and nothing is sent until it is chosen. Text has `required` on its field.
   */
  missing?: readonly (string | false)[];
  /** Why it didn't work, as the `notice` of `useFailureNotice`. What people typed stays. */
  failure?: ReactNode;
  /** What to know before going on, such as text that will be missing. Not for a field's error. */
  warning?: ReactNode;
  /** An `OperationProgress`, for work that takes several steps. */
  progress?: ReactNode;
  /** What will happen, or what is still missing, beside the buttons: "About 1,284 entries". */
  note?: ReactNode;
  /**
   * For a dialog that starts AI work: what it costs and what is left, beside the buttons. It warns
   * when the AI credit is too low, and offers to change the plan when there is none.
   */
  aiCost?: AiCost | null;
  /**
   * For a dialog that uses one of what the plan counts, such as a seat: how many are left, beside
   * the buttons. Once none is, the way out takes the place of the button that sends.
   */
  planLimit?: PlanLimitProps | null;
  /** A second thing to do, as a `Button` at the start of the footer, such as Print or Delete. */
  otherAction?: ReactNode;
  /**
   * Set while one long text has the dialog to itself. The dialog is larger, and its other fields,
   * which are `children`, have to be hidden. Escape and the button go back, and nothing is lost.
   */
  expanded?: { title: ReactNode; backLabel: ReactNode; onBack: () => void };
  /** Left out with `closeOnly`. */
  submitLabel?: ReactNode;
  submitIcon?: ReactNode;
  /**
   * Only while something loads, or while there is nothing to send, such as no rows chosen. Not for a
   * field that is empty or wrong: let people press the button, and say what to enter.
   */
  submitDisabled?: boolean;
  /**
   * Whether closing loses something, for a dialog where people choose more than they type. The
   * dialog notices typed text by itself.
   */
  hasChanges?: boolean;
  /** Shows that it is on its way, and stops a second submit. */
  pending?: boolean;
  /** Cancel stops what is on its way. */
  cancelWhilePending?: boolean;
  /**
   * The words of the only button, which closes the dialog: "Done" once it shows how the work went,
   * or "Close" when nothing can be sent.
   */
  closeOnly?: ReactNode;
  onSubmit?: () => void;
  children?: ReactNode;
}) {
  const warningId = useId();
  const outOfCredit = isOutOfCredit(aiCost);
  const shortOfCredit = isShortOfCredit(aiCost);
  const planReached = isPlanLimitReached(planLimit?.limit);
  const blocked = outOfCredit || planReached;
  const wayOut = planReached ? planLimit?.wayOut : aiCreditWayOut(aiCost);

  const formRef = useRef<HTMLFormElement>(null);
  const missingChoices = missing.filter((message) => message !== false);
  const mistakes = useFormMistakes(formRef, {
    others: errors.filter((error) => error !== undefined).length + missingChoices.length,
    isOver: !pending,
  });
  const { startAgain } = mistakes;
  const shownErrors = [...errors, ...(mistakes.hasTried ? missingChoices : [])].filter(
    (error) => error !== undefined,
  );
  const { ref: typedTextRef, hasTypedText } = useTypedText();
  const setForm = useCallback(
    (form: HTMLFormElement | null) => {
      formRef.current = form;
      if (form) startAgain();
      return typedTextRef(form);
    },
    [startAgain, typedTextRef],
  );

  const [isAsking, setIsAsking] = useState(false);
  const close: typeof onOpenChange = (nextOpen, details) => {
    if (!nextOpen && !pending && !closeOnly && (hasChanges ?? hasTypedText())) setIsAsking(true);
    else if (details) onOpenChange(nextOpen, details);
    else onOpenChange(nextOpen);
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A dialog opened from another one must not send that one too.
    event.stopPropagation();
    if (submitDisabled || blocked || pending || expanded || closeOnly) return;
    if (mistakes.submit() && missingChoices.length === 0) onSubmit?.();
  }

  function submitFromKeyboard(event: KeyboardEvent<HTMLFormElement>) {
    // A list opened from the form is outside of it on the page, and its keys are its own.
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || isComposing(event)) return;
    event.preventDefault();
    event.currentTarget.requestSubmit();
  }

  const body = (
    <ScrollArea overscroll="contain" height="fill">
      <div className="flex flex-col gap-2 px-5 pt-1 pb-4">{children}</div>
    </ScrollArea>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen, details) => {
        if (!nextOpen && expanded) expanded.onBack();
        else close(nextOpen, details);
      }}
    >
      <DialogContent
        size={expanded ? "3xl" : size}
        height={expanded ? "tall" : "auto"}
        scroll="body"
        padding="0"
        spacing="0"
        closeCorner="snug"
      >
        <FormMistakesContext value={mistakes.context}>
          <form
            ref={setForm}
            noValidate
            onInput={mistakes.onEdit}
            onSubmit={submit}
            onKeyDown={submitFromKeyboard}
            className="flex min-h-0 flex-1 flex-col"
          >
            <DialogHeader inset="compact">
              <DialogTitle variant="label">{expanded?.title ?? title}</DialogTitle>
              <DialogDescription visuallyHidden={!showDescription}>{description}</DialogDescription>
            </DialogHeader>
            {top && !expanded ? (
              <div className="flex shrink-0 flex-col gap-2 px-5 pt-1 pb-2">{top}</div>
            ) : null}
            {tabs ? (
              <Tabs
                value={tabs.value}
                onValueChange={tabs.onValueChange}
                height="fill"
                spacing="1.5u"
              >
                <div className="shrink-0 px-5">
                  <TabsList variant="line">
                    {tabs.items.map(({ value, label }) => (
                      <TabsTrigger key={value} value={value}>
                        {label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </div>
                {body}
              </Tabs>
            ) : (
              body
            )}
            {shownErrors.length > 0 ? (
              <div className="shrink-0 px-5 pb-3">
                <Alert intent="destructive" size="compact" announce="urgent">
                  <WarningCircleIcon weight="fill" />
                  <AlertDescription>
                    {shownErrors.map((error) => (
                      <div key={error}>{error}</div>
                    ))}
                  </AlertDescription>
                </Alert>
              </div>
            ) : null}
            {failure ? <div className="shrink-0 px-5 pb-3">{failure}</div> : null}
            {(warning || shortOfCredit) && !expanded ? (
              <div id={warningId} className="flex shrink-0 flex-col gap-2 px-5 pb-3">
                {warning ? <DialogWarning>{warning}</DialogWarning> : null}
                {aiCost && shortOfCredit ? (
                  <DialogWarning>
                    <AiCostWarning cost={aiCost} />
                  </DialogWarning>
                ) : null}
              </div>
            ) : null}
            {properties && !expanded ? (
              // A pill has 8px of its own, so its icon lines up with the text above.
              <div className="flex shrink-0 flex-wrap items-center gap-1 px-3 pb-3">
                {properties}
              </div>
            ) : null}
            {progress ? <div className="shrink-0 px-5 pb-3">{progress}</div> : null}
            <DialogFooter inset="compact" divider layout="row" wrap>
              {otherAction && !expanded ? <div className="me-auto">{otherAction}</div> : null}
              <div
                role="status"
                // On phones it goes above the buttons instead of into a narrow column beside them.
                className="me-auto min-w-0 text-sm text-foreground tabular-nums empty:hidden max-sm:basis-full sm:flex-1"
              >
                {mistakes.count > 0 && !expanded ? (
                  <span className="flex items-center gap-1.5 text-destructive">
                    <WarningCircleIcon aria-hidden weight="fill" className="size-4 shrink-0" />
                    <FormattedMessage
                      {...messages.fieldsToFix}
                      values={{ count: mistakes.count }}
                    />
                  </span>
                ) : expanded || planReached ? null : (
                  note
                )}
                {planLimit && !expanded ? <PlanLimitLine {...planLimit} /> : null}
                {aiCost && !expanded ? <AiCostLine cost={aiCost} /> : null}
              </div>
              {expanded ? (
                <Button variant="outline" onClick={expanded.onBack}>
                  <ArrowsInSimpleIcon data-icon="inline-start" />
                  {expanded.backLabel}
                </Button>
              ) : closeOnly ? (
                // It takes the place of the button that was just pressed, so it takes the focus too.
                // With a search or a choice in `top`, that comes first.
                <Button autoFocus={!top} variant="outline" onClick={() => onOpenChange(false)}>
                  {closeOnly}
                </Button>
              ) : blocked && !pending && isPlanAsked(wayOut) ? (
                <Button autoFocus={!top} variant="outline" onClick={() => onOpenChange(false)}>
                  <ClosePlanAsk />
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    disabled={pending && !cancelWhilePending}
                    onClick={() => close(false)}
                  >
                    <FormattedMessage {...messages.cancel} />
                  </Button>
                  {blocked && !pending ? (
                    <PlanWayOutButton wayOut={wayOut} />
                  ) : (
                    <Button
                      type="submit"
                      aria-describedby={warning || shortOfCredit ? warningId : undefined}
                      disabled={submitDisabled}
                      pending={pending}
                    >
                      {submitIcon}
                      {shortOfCredit ? <StartAnyway /> : submitLabel}
                    </Button>
                  )}
                </>
              )}
            </DialogFooter>
          </form>
        </FormMistakesContext>
        <ConfirmDialog
          open={isAsking}
          onOpenChange={setIsAsking}
          title={<FormattedMessage {...messages.discardTitle} />}
          description={<FormattedMessage {...messages.discardDescription} />}
          cancelLabel={<FormattedMessage {...messages.keepEditing} />}
          confirmLabel={<FormattedMessage {...messages.discard} />}
          destructive
          onConfirm={() => {
            setIsAsking(false);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function DialogWarning({ children }: { children: ReactNode }) {
  return (
    <Alert intent="warning" size="compact" announce="polite">
      <WarningIcon weight="fill" />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

/**
 * Where people are in a `FormDialog` that takes a few steps. Goes in `top`, with a Back button as
 * `otherAction`.
 */
export function FormDialogSteps({
  label,
  steps,
  current,
}: {
  label: string;
  steps: readonly { id: string; label: string }[];
  /** The ID of the step that is shown. */
  current: string;
}) {
  const currentIndex = steps.findIndex(({ id }) => id === current);
  return (
    <ol aria-label={label} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {steps.map((step, index) => (
        <li
          key={step.id}
          aria-current={index === currentIndex ? "step" : undefined}
          className={cn(
            "flex items-center gap-1.5",
            index === currentIndex ? "font-medium text-foreground" : "text-muted-foreground",
          )}
        >
          {index < currentIndex ? (
            <CheckCircleIcon aria-hidden weight="fill" className="size-3.5 text-success" />
          ) : (
            <span
              aria-hidden
              className={cn(
                "flex size-4 items-center justify-center rounded-full text-2xs tabular-nums",
                index === currentIndex
                  ? "bg-primary-solid text-primary-foreground"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {index + 1}
            </span>
          )}
          {step.label}
          {index < currentIndex ? (
            <VisuallyHidden>
              <FormattedMessage {...messages.stepDone} />
            </VisuallyHidden>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

type FormDialogTextProps = {
  /** Names the field. It is read out, and `placeholder` says it on screen. */
  label: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Shown in red below the field. */
  error?: string;
  /** What to enter, such as "Enter a name." Nothing is sent, and it shows, while this is empty. */
  required?: string;
  disabled?: boolean;
  maxLength?: number;
};

/**
 * The name of what is being made, as the heading of a `FormDialog`. A long name wraps, and Enter
 * submits.
 */
export function FormDialogName({
  label,
  error,
  required,
  value,
  onValueChange,
  selectText = false,
  ...props
}: FormDialogTextProps & {
  /** Selects the name on focus, so that typing replaces it. Use it to rename something. */
  selectText?: boolean;
  /** The locale of a name in another language, so that it reads in its direction. */
  lang?: string;
  dir?: "ltr" | "rtl";
}) {
  const shownError = useRequired(value, required) ?? error;
  return (
    <Field density="compact">
      <FieldLabel visuallyHidden>{label}</FieldLabel>
      <Textarea
        {...props}
        variant="title"
        rows={1}
        autoFocus
        onFocus={selectText ? (event) => event.currentTarget.select() : undefined}
        value={value}
        // A name is one line, also when it is pasted from a document.
        onChange={(event) => onValueChange(event.target.value.replace(/\s*[\r\n]+\s*/g, " "))}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || isComposing(event)) return;
          event.preventDefault();
          if (!event.metaKey && !event.ctrlKey) event.currentTarget.form?.requestSubmit();
        }}
      />
      <FieldError errors={shownError ? [{ message: shownError }] : undefined} />
    </Field>
  );
}

/** Longer text under the name, such as a description. It has no border and grows as people type. */
export function FormDialogText({
  label,
  error,
  required,
  value,
  onValueChange,
  ...props
}: FormDialogTextProps) {
  const shownError = useRequired(value, required) ?? error;
  return (
    <Field density="compact">
      <FieldLabel visuallyHidden>{label}</FieldLabel>
      {/* The field has 12px of its own, which this takes back so that its text lines up with the name. */}
      <div>
        <div className="-mx-3">
          <Textarea
            {...props}
            variant="bare"
            value={value}
            onChange={(event) => onValueChange(event.target.value)}
          />
        </div>
      </div>
      <FieldError errors={shownError ? [{ message: shownError }] : undefined} />
    </Field>
  );
}

/**
 * One side of a pair of texts in a `FormDialog`, such as a source and its translation: what it is
 * in `heading`, most often a `LocaleMenu`, over its text. Put two in a `Grid`.
 */
export function FormDialogTextFrame({
  heading,
  label,
  error,
  required,
  help,
  value,
  ref,
  onValueChange,
  ...props
}: FormDialogTextProps & {
  heading: ReactNode;
  help?: ReactNode;
  /** The locale of the text, so that it reads in its direction and is spelled right. */
  lang?: string;
  dir?: "ltr" | "rtl";
  autoFocus?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}) {
  const shownError = useRequired(value, required) ?? error;
  return (
    <div className="flex h-full min-w-0 flex-col rounded-lg border border-border transition-colors focus-within:border-ring">
      {/* A value has 8px of its own, so its icon lines up with the text below. */}
      <div className="flex min-h-8.5 min-w-0 items-center px-1 pt-1.5">{heading}</div>
      {help ? <p className="px-3 text-xs text-pretty text-muted-foreground">{help}</p> : null}
      <Field density="compact">
        <FieldLabel visuallyHidden>{label}</FieldLabel>
        <Textarea
          {...props}
          ref={ref}
          variant="bare"
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
        />
        {shownError ? (
          <div className="px-3 pb-2">
            <FieldError errors={[{ message: shownError }]} />
          </div>
        ) : null}
      </Field>
    </div>
  );
}
