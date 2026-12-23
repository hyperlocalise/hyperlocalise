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

import { cn } from "@/lib/primitives/cn";
import { Separator } from "@/components/ui/separator";

/** The ui-sdk part's props, with a plain string for `className`. */
type PartProps<Part extends (props: never) => unknown> = Omit<
  Parameters<Part>[0],
  "className" | "debug"
> & { className?: string };

function FieldSet({ className, ...props }: PartProps<typeof SDK.FieldSet>) {
  return (
    <SDK.FieldSet
      className={cn(
        "flex min-w-0 flex-col gap-6 has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3",
        className,
      )}
      {...props}
    />
  );
}

function FieldLegend({
  className,
  variant = "legend",
  ...props
}: PartProps<typeof SDK.FieldLegend> & { variant?: "legend" | "label" }) {
  return (
    <SDK.FieldLegend
      data-variant={variant}
      className={cn(
        "mb-3 font-medium data-[variant=label]:text-sm data-[variant=legend]:text-base",
        className,
      )}
      {...props}
    />
  );
}

function FieldGroup({ className, ...props }: PartProps<typeof SDK.FieldGroup>) {
  return (
    <SDK.FieldGroup
      className={cn(
        "group/field-group @container/field-group flex w-full flex-col gap-7 data-[slot=checkbox-group]:gap-3 *:data-[slot=field-group]:gap-4",
        className,
      )}
      {...props}
    />
  );
}

const fieldVariants = cva("group/field flex w-full gap-3", {
  variants: {
    orientation: {
      vertical: "flex-col *:w-full [&>.sr-only]:w-auto",
      horizontal:
        "flex-row items-center has-[>[data-slot=field-content]]:items-start *:data-[slot=field-label]:flex-auto has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
      responsive:
        "flex-col *:w-full @md/field-group:flex-row @md/field-group:items-center @md/field-group:*:w-auto @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:*:data-[slot=field-label]:flex-auto [&>.sr-only]:w-auto @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
    },
  },
  defaultVariants: {
    orientation: "vertical",
  },
});

/** Lets a `FieldError` tell its `Field` that it is showing. Null outside a field. */
const ShownErrorContext = createContext<(() => () => void) | null>(null);

/**
 * One control with its label, help text and error. The label names the control, and the help text
 * and error describe it, so none of them needs an id. A `FieldError` with something to say also
 * marks the control as invalid.
 */
function Field({
  className,
  orientation = "vertical",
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
        // Left undefined, the browser's own validation decides.
        invalid={shownErrors > 0 ? true : invalid}
        data-orientation={orientation}
        className={cn(fieldVariants({ orientation }), className)}
        {...props}
      />
    </ShownErrorContext.Provider>
  );
}

/**
 * Joins a control that doesn't join its field by itself, such as a button that opens a picker:
 * `<FieldControl render={<Button />} />`. Our inputs, selects and switches don't need it.
 */
function FieldControl(props: ComponentProps<typeof SDK.FieldControl>) {
  return <SDK.FieldControl {...props} />;
}

function FieldContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="field-content"
      className={cn("group/field-content flex flex-1 flex-col gap-1 leading-snug", className)}
      {...props}
    />
  );
}

function FieldLabel({ className, ...props }: PartProps<typeof SDK.FieldLabel>) {
  return (
    <SDK.FieldLabel
      className={cn(
        "group/field-label peer/field-label flex w-fit items-center gap-2 text-sm leading-snug font-medium select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50 group-data-disabled/field:opacity-50 group-data-invalid/field:text-destructive has-data-checked:border-primary/30 has-data-checked:bg-primary/5 has-[>[data-slot=field]]:rounded-xl has-[>[data-slot=field]]:border *:data-[slot=field]:p-4 dark:has-data-checked:border-primary/20 dark:has-data-checked:bg-primary/10",
        "has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col",
        className,
      )}
      {...props}
    />
  );
}

function FieldTitle({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="field-label"
      className={cn(
        "flex w-fit items-center gap-2 text-sm leading-snug font-medium group-data-disabled/field:opacity-50 group-data-invalid/field:text-destructive",
        className,
      )}
      {...props}
    />
  );
}

function FieldDescription({ className, ...props }: PartProps<typeof SDK.FieldDescription>) {
  return (
    <SDK.FieldDescription
      className={cn(
        "text-start text-sm leading-normal font-normal text-muted-foreground group-has-data-horizontal/field:text-balance [[data-variant=legend]+&]:-mt-1.5",
        "last:mt-0 nth-last-2:-mt-1",
        "[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary",
        className,
      )}
      {...props}
    />
  );
}

function FieldSeparator({
  children,
  className,
  ...props
}: ComponentProps<"div"> & {
  children?: ReactNode;
}) {
  return (
    <div
      data-slot="field-separator"
      data-content={!!children}
      className={cn(
        "relative -my-2 h-5 text-sm group-data-[variant=outline]/field-group:-mb-2",
        className,
      )}
      {...props}
    >
      <Separator className="absolute inset-0 top-1/2" />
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
  className,
  children,
  errors,
  ...props
}: Omit<PartProps<typeof SDK.FieldDescription>, "children" | "render"> & {
  children?: ReactNode;
  errors?: Array<{ message?: string } | undefined>;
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
    <ShownFieldError className={cn("text-sm font-normal text-destructive", className)} {...props}>
      {content}
    </ShownFieldError>
  );
}

function ShownFieldError(props: PartProps<typeof SDK.FieldDescription>) {
  const showError = useContext(ShownErrorContext);
  useLayoutEffect(() => showError?.(), [showError]);

  // ui-sdk's own error part shares one announcer, so of several errors shown at once only the last
  // is read out. A description links to the control the same way, and the alert role reads each one.
  return (
    <SDK.FieldDescription
      role="alert"
      render={(errorProps) => renderElement("div", { ...errorProps, "data-slot": "field-error" })}
      {...props}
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
