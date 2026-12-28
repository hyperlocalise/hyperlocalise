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
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import * as SDK from "@ui-sdk/react/field";
import { renderElement } from "@ui-sdk/react/primitive";
import { cva, type VariantProps } from "class-variance-authority";

import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { FormMistakesContext } from "@/components/ui/use-form-mistakes";
import { OptionalMark } from "@/components/ui/optional-mark";
import { UnsavedMark } from "@/components/ui/unsaved-mark";
import { cn } from "@/lib/primitives/cn";
import { Separator } from "@/components/ui/separator";

type PartProps<Part extends (props: never) => unknown> = Omit<
  WithoutStyling<Parameters<Part>[0]>,
  "debug"
>;

const TEXT_SIZE_CLASS_NAMES = { small: "text-sm", xsmall: "text-xs" } as const;

type Density = "default" | "compact";

function FieldSet({
  density = "default",
  ...props
}: PartProps<typeof SDK.FieldSet> & {
  /** `compact` is for a group of checkboxes or chips rather than a section of fields. */
  density?: Density;
}) {
  return (
    <SDK.FieldSet
      {...withoutLayoutOverrides(props)}
      data-density={density}
      className={cn(
        "group/field-set flex min-w-0 flex-col has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3",
        density === "compact" ? "gap-3" : "gap-6",
      )}
    />
  );
}

function FieldLegend({
  variant = "legend",
  ...props
}: PartProps<typeof SDK.FieldLegend> & { variant?: "legend" | "label" }) {
  return (
    <SDK.FieldLegend
      {...withoutLayoutOverrides(props)}
      data-variant={variant}
      className="mb-3 font-medium group-data-[density=compact]/field-set:mb-2 data-[variant=label]:text-sm data-[variant=legend]:text-base"
    />
  );
}

/** Stacks fields. For fields side by side, use `Row` or `Grid`. */
function FieldGroup({
  density = "default",
  ...props
}: PartProps<typeof SDK.FieldGroup> & { density?: Density }) {
  return (
    <SDK.FieldGroup
      {...withoutLayoutOverrides(props)}
      className={cn(
        "group/field-group @container/field-group flex w-full flex-col data-[slot=checkbox-group]:gap-3 *:data-[slot=field-group]:gap-4",
        density === "compact" ? "gap-4" : "gap-7",
      )}
    />
  );
}

const fieldVariants = cva("group/field flex", {
  variants: {
    orientation: {
      vertical: "flex-col *:w-full [&>.sr-only]:w-auto",
      horizontal:
        "flex-row items-center has-[>[data-slot=field-content]]:items-start *:data-[slot=field-label]:flex-auto has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
      responsive:
        "flex-col *:w-full @md/field-group:flex-row @md/field-group:items-center @md/field-group:*:w-auto @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:*:data-[slot=field-label]:flex-auto [&>.sr-only]:w-auto @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
    },
    /** `compact` keeps the label close to its control, in dialogs, sheets and filter bars. */
    density: {
      default: "gap-3",
      compact: "gap-1.5",
    },
    /** From `sm`, a set width in a filter bar or toolbar. On phones those fill the row. */
    width: {
      full: "w-full",
      auto: "w-auto",
      /** Takes the space left in a row, and moves to its own line when a wrapping row is tight. */
      fill: "min-w-48 flex-1",
      /** A short number beside its control. The same width on phones. */
      "2xs": "w-20 shrink-0",
      /** A short select beside its input. The same width on phones. */
      xs: "w-40 shrink-0",
      sm: "w-full sm:w-48",
      md: "w-full sm:w-64",
      lg: "w-full sm:w-72",
      xl: "w-full sm:w-80",
    },
  },
  defaultVariants: {
    orientation: "vertical",
    density: "default",
    width: "full",
  },
});

export type FieldWidth = NonNullable<VariantProps<typeof fieldVariants>["width"]>;

/** Lets a `FieldError` tell its `Field` that it is showing. Null outside a field. */
const ShownErrorContext = createContext<(() => () => void) | null>(null);

/**
 * One control with its label, help text and error. The label names the control, and the help text
 * and error describe it, so none of them needs an id. A `FieldError` with something to say also
 * marks the control as invalid.
 */
function Field({
  orientation = "vertical",
  density,
  width,
  invalid,
  ...props
}: PartProps<typeof SDK.Field> & VariantProps<typeof fieldVariants>) {
  const [shownErrors, setShownErrors] = useState(0);
  const showError = useCallback(() => {
    setShownErrors((count) => count + 1);
    return () => setShownErrors((count) => count - 1);
  }, []);

  return (
    <ShownErrorContext.Provider value={showError}>
      <SDK.Field
        {...withoutLayoutOverrides(props)}
        // Left undefined, the browser's own validation decides.
        invalid={shownErrors > 0 ? true : invalid}
        data-orientation={orientation}
        className={fieldVariants({ orientation, density, width })}
      />
    </ShownErrorContext.Provider>
  );
}

/**
 * Joins a control that doesn't join its field by itself, such as a button that opens a picker:
 * `<FieldControl render={<Button />} />`. Our inputs, selects and switches don't need it.
 */
function FieldControl(props: WithoutStyling<ComponentProps<typeof SDK.FieldControl>>) {
  return <SDK.FieldControl {...withoutLayoutOverrides(props)} />;
}

/** The label and help text beside a switch or checkbox in a horizontal field. */
function FieldContent(props: WithoutStyling<ComponentProps<"div">>) {
  return (
    <div
      data-slot="field-content"
      {...withoutLayoutOverrides(props)}
      className="group/field-content flex flex-1 flex-col gap-1 leading-snug"
    />
  );
}

function FieldLabel({
  size = "small",
  tone = "default",
  breakBehavior = "normal",
  visuallyHidden = false,
  optional = false,
  unsaved = false,
  children,
  ...props
}: Omit<PartProps<typeof SDK.FieldLabel>, "children"> & {
  children?: ReactNode;
  size?: keyof typeof TEXT_SIZE_CLASS_NAMES;
  tone?: "default" | "subtle";
  /** `anywhere` breaks a long key or identifier, so it stays inside a narrow field. */
  breakBehavior?: "normal" | "anywhere";
  /** Only screen readers get the label. For a field whose placeholder or column already names it. */
  visuallyHidden?: boolean;
  /** Says "Optional" after it, for a field that people can leave empty. */
  optional?: boolean;
  /** Says "Not saved" beside it, for a field that was changed in a `SaveForm`. */
  unsaved?: boolean;
}) {
  if (visuallyHidden) {
    return (
      <SDK.FieldLabel {...withoutLayoutOverrides(props)} className="sr-only">
        {children}
      </SDK.FieldLabel>
    );
  }
  const label = (
    <SDK.FieldLabel
      {...withoutLayoutOverrides(props)}
      className={cn(
        "group/field-label peer/field-label flex w-fit items-center gap-2 leading-snug font-medium select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50 group-data-disabled/field:opacity-50 group-data-invalid/field:text-destructive has-data-checked:border-primary/30 has-data-checked:bg-primary/5 has-[>[data-slot=field]]:rounded-xl has-[>[data-slot=field]]:border *:data-[slot=field]:p-4 dark:has-data-checked:border-primary/20 dark:has-data-checked:bg-primary/10",
        "has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col",
        TEXT_SIZE_CLASS_NAMES[size],
        tone === "subtle" && "text-muted-foreground",
        breakBehavior === "anywhere" && "wrap-anywhere",
      )}
    >
      {children}
      {optional ? (
        <>
          {" "}
          <OptionalMark />
        </>
      ) : null}
    </SDK.FieldLabel>
  );
  return unsaved ? (
    // Beside the label, so that it doesn't become part of the field's name.
    <div className="flex flex-wrap items-center gap-x-2">
      {label}
      <UnsavedMark />
    </div>
  ) : (
    label
  );
}

/** Looks like a `FieldLabel`, for a control that takes its name another way. */
function FieldTitle({
  size = "small",
  tone = "default",
  ...props
}: WithoutStyling<ComponentProps<"div">> & {
  size?: keyof typeof TEXT_SIZE_CLASS_NAMES;
  tone?: "default" | "subtle";
}) {
  return (
    <div
      data-slot="field-label"
      {...withoutLayoutOverrides(props)}
      className={cn(
        "flex w-fit items-center gap-2 leading-snug font-medium group-data-disabled/field:opacity-50 group-data-invalid/field:text-destructive",
        TEXT_SIZE_CLASS_NAMES[size],
        tone === "subtle" && "text-muted-foreground",
      )}
    />
  );
}

const DESCRIPTION_TONE_CLASS_NAMES = {
  subtle: "text-muted-foreground",
  warning: "text-warning",
  critical: "text-destructive",
} as const;

function FieldDescription({
  tone = "subtle",
  ...props
}: PartProps<typeof SDK.FieldDescription> & {
  /** `warning` and `critical` say what a choice will do. For a value that is wrong, use `FieldError`. */
  tone?: keyof typeof DESCRIPTION_TONE_CLASS_NAMES;
}) {
  return (
    <SDK.FieldDescription
      {...withoutLayoutOverrides(props)}
      className={cn(
        "text-start text-sm leading-normal font-normal group-has-data-horizontal/field:text-balance [[data-variant=legend]+&]:-mt-1.5",
        "last:mt-0 nth-last-2:-mt-1",
        "[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary",
        DESCRIPTION_TONE_CLASS_NAMES[tone],
      )}
    />
  );
}

function FieldSeparator({
  children,
  ...props
}: WithoutStyling<ComponentProps<"div">> & {
  children?: ReactNode;
}) {
  return (
    <div
      data-slot="field-separator"
      data-content={!!children}
      {...withoutLayoutOverrides(props)}
      className="relative -my-2 h-5 text-sm group-data-[variant=outline]/field-group:-mb-2"
    >
      <div className="absolute inset-x-0 top-1/2">
        <Separator />
      </div>
      {children && (
        <span
          className="relative mx-auto block w-fit bg-background px-2 text-muted-foreground"
          data-slot="field-separator-content"
        >
          {children}
        </span>
      )}
    </div>
  );
}

/** Shows an error from our own checks or the server. Renders nothing while there is none. */
function FieldError({
  size = "small",
  children,
  errors,
  ...props
}: Omit<PartProps<typeof SDK.FieldDescription>, "children" | "render"> & {
  children?: ReactNode;
  errors?: Array<{ message?: string } | undefined>;
  size?: keyof typeof TEXT_SIZE_CLASS_NAMES;
}) {
  const content = useMemo(() => {
    if (children) {
      return children;
    }

    if (!errors?.length) {
      return null;
    }

    const uniqueErrors = [...new Map(errors.map((error) => [error?.message, error])).values()];

    if (uniqueErrors?.length == 1) {
      return uniqueErrors[0]?.message;
    }

    return (
      <ul className="ms-4 flex list-disc flex-col gap-1">
        {uniqueErrors.map((error, index) => error?.message && <li key={index}>{error.message}</li>)}
      </ul>
    );
  }, [children, errors]);

  if (!content) {
    return null;
  }

  return (
    <ShownFieldError {...props} size={size}>
      {content}
    </ShownFieldError>
  );
}

function ShownFieldError({
  size,
  ...props
}: PartProps<typeof SDK.FieldDescription> & { size: keyof typeof TEXT_SIZE_CLASS_NAMES }) {
  const showError = useContext(ShownErrorContext);
  const countError = useContext(FormMistakesContext)?.countError;
  useLayoutEffect(() => showError?.(), [showError]);
  useLayoutEffect(() => countError?.(), [countError]);

  // ui-sdk's own error part shares one announcer, so of several errors shown at once only the last
  // is read out. A description links to the control the same way, and the alert role reads each one.
  return (
    <SDK.FieldDescription
      role="alert"
      render={(errorProps) => renderElement("div", { ...errorProps, "data-slot": "field-error" })}
      {...withoutLayoutOverrides(props)}
      className={cn("font-normal text-destructive", TEXT_SIZE_CLASS_NAMES[size])}
    />
  );
}

export {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldContent,
  FieldControl,
  FieldTitle,
};
