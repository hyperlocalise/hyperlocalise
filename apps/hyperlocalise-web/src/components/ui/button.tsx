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
import * as React from "react";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import * as SDK from "@ui-sdk/react/button";
import { renderElement } from "@ui-sdk/react/primitive";
import { cva, type VariantProps } from "class-variance-authority";

import { CONTROL_ICONS, CONTROL_SIZES } from "@/components/ui/control-size";
import { SpinnerIcon } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

function buttonSize(size: keyof typeof CONTROL_SIZES, classes: string) {
  const { height, gap, padding, icon } = CONTROL_SIZES[size];
  return cn(height, gap, padding, icon, classes);
}

const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,opacity,scale] duration-feedback ease-out-quint outline-none select-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-disabled:pointer-events-none data-disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 " +
    CONTROL_ICONS.default,
  {
    variants: {
      variant: {
        default: "bg-primary-solid text-primary-foreground hover:bg-primary-solid-hover",
        outline:
          "border-border bg-input/30 hover:bg-input/50 hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground data-active:border-primary-border data-active:bg-primary-muted data-active:text-primary",
        // Toolbar toggles and round icon buttons. Pressed (aria-pressed / data-pressed) or open
        // fills with accent; `data-active` marks a control whose filter is applied.
        pill: "rounded-full border-border bg-background text-muted-foreground hover:bg-accent-muted hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground aria-pressed:border-transparent aria-pressed:bg-accent aria-pressed:text-foreground data-pressed:border-transparent data-pressed:bg-accent data-pressed:text-foreground data-active:border-primary-border data-active:bg-primary-muted data-active:text-primary",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary-hover aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-accent-muted hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        // Ghost that rests muted: panel headers, row actions, dense editor chrome.
        quiet:
          "text-muted-foreground hover:bg-accent-muted hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground data-pressed:bg-accent data-pressed:text-foreground",
        destructive:
          "bg-destructive-muted text-destructive hover:border-destructive-border hover:bg-destructive-muted-hover focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: buttonSize(
          "default",
          "has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5",
        ),
        xs: buttonSize(
          "xs",
          "text-xs has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        ),
        compact: buttonSize(
          "compact",
          "text-xs has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        ),
        sm: buttonSize("sm", "has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2"),
        lg: buttonSize("lg", "has-data-[icon=inline-end]:pe-3 has-data-[icon=inline-start]:ps-3"),
        icon: CONTROL_SIZES.default.square,
        "icon-xs": cn(CONTROL_SIZES.xs.square, CONTROL_SIZES.xs.icon),
        "icon-compact": CONTROL_SIZES.compact.square,
        "icon-sm": CONTROL_SIZES.sm.square,
        "icon-lg": CONTROL_SIZES.lg.square,
      },
      width: {
        full: "w-full",
        /** Stays at its content width where a flex or grid parent would stretch it. */
        content: "w-fit",
        /** Fills the row on phones, content width from the `sm` breakpoint. */
        "full-on-mobile": "w-full sm:w-fit",
      },
      shape: {
        rounded: "",
        pill: "rounded-full",
      },
      align: {
        center: "",
        start: "justify-start text-start",
        between: "justify-between text-start",
      },
      /** Resting text color. `muted` turns to the normal text color on hover. */
      tone: {
        default: "",
        muted: "text-muted-foreground hover:text-foreground",
        critical: "text-destructive hover:text-destructive",
      },
      /** Where the button sits when its row, column or grid cell has free space. */
      selfAlign: {
        start: "me-auto",
        center: "mx-auto",
        end: "ms-auto",
      },
      /** `regular` is for a button that shows a value, such as the choice in a picker. */
      weight: {
        medium: "",
        regular: "font-normal",
      },
      /** `mono` is for code, keys, file paths and times. */
      font: {
        sans: "",
        mono: "font-mono",
      },
      underline: {
        hover: "",
        always: "underline",
      },
      /** Lines the label up with text above or below it. For `ghost` and `quiet`, whose edge is hidden. */
      flushStart: {
        true: "",
      },
    },
    compoundVariants: [
      // Each margin takes back the size's padding and its 1px border.
      {
        flushStart: true,
        size: ["xs", "compact"],
        class: "-ms-2.75 has-data-[icon=inline-start]:-ms-2.25",
      },
      {
        flushStart: true,
        size: "sm",
        class: "-ms-3.25 has-data-[icon=inline-start]:-ms-2.25",
      },
      {
        flushStart: true,
        size: "default",
        class: "-ms-3.25 has-data-[icon=inline-start]:-ms-2.75",
      },
      {
        flushStart: true,
        size: "lg",
        class: "-ms-4.25 has-data-[icon=inline-start]:-ms-3.25",
      },
      {
        // Shrinks while pressed. Not when it opens a popup, which is placed against it.
        variant: ["default", "outline", "pill", "secondary", "ghost", "quiet", "destructive"],
        class: "motion-safe:active:not-aria-[haspopup]:scale-[0.97]",
      },
      {
        // A link sits in running text, so it takes no button height or padding.
        variant: "link",
        class: "h-auto px-0 has-data-[icon=inline-end]:pe-0 has-data-[icon=inline-start]:ps-0",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/**
 * A trigger passes its press handlers to the button it renders. A disabled button drops them, so a
 * menu can't open from it.
 */
const NO_PRESS = {
  onPointerDown: undefined,
  onMouseDown: undefined,
  onKeyDown: undefined,
  onKeyUp: undefined,
};

/** Hover and press looks, which a disabled button that still takes the pointer must not show. */
const HOVER_OR_PRESS_CLASS = /(?:^|:)(?:hover|active):/;

/** Lets a disabled button take the pointer, so a tooltip can open on it. */
function hoverableWhenDisabled(classes: string) {
  return cn(
    classes
      .split(" ")
      .filter((name) => !HOVER_OR_PRESS_CLASS.test(name))
      .join(" "),
    "cursor-not-allowed data-disabled:pointer-events-auto",
  );
}

type ButtonProps = Omit<
  React.ComponentProps<typeof SDK.Button>,
  "children" | "className" | "onClick" | "pendingAnnouncement"
> &
  VariantProps<typeof buttonVariants> & {
    children?: React.ReactNode;
    className?: string;
    "data-slot"?: string;
    onClick?: React.MouseEventHandler<HTMLButtonElement>;
    /**
     * An action it started is running. A spinner takes the place of the leading icon, or covers the
     * label when there is no icon, so the width holds. Presses are ignored and it keeps focus, so
     * don't also hide or replace the button.
     */
    pending?: boolean;
    /**
     * Replaces the label while `pending`, such as "Saving". Work that can take longer than a second
     * also needs `OperationProgress` next to the button.
     */
    pendingLabel?: React.ReactNode;
    /**
     * Why the action isn't available, as a short sentence. While it has text, the button is disabled,
     * stays in the tab order and shows the text on hover, focus and press. Pass `undefined` once the
     * action works, rather than leaving the prop out, so the button keeps focus when that changes.
     *
     * Not for a button that has a `Tooltip` of its own, such as an icon button: say why in that
     * tooltip and set `focusableWhenDisabled`.
     */
    disabledReason?: React.ReactNode;
  };

/** Runs an action. Pass a link to `render` to make a link that looks like a button. */
function Button(props: ButtonProps) {
  // Looks for the prop, not its value: adding the tooltip later would remount the button.
  if (!("disabledReason" in props)) return <ButtonRoot {...props} />;

  const { disabledReason, ...rest } = props;
  const reason = rest.pending ? null : disabledReason;
  const explained = Boolean(reason);

  return (
    <Tooltip disabled={!explained} toggleable={explained}>
      <ButtonRoot
        {...rest}
        disabled={rest.disabled || Boolean(disabledReason)}
        focusableWhenDisabled={explained || rest.focusableWhenDisabled}
        hasTooltip
      />
      {explained ? <TooltipContent keepMounted>{reason}</TooltipContent> : null}
    </Tooltip>
  );
}

function ButtonRoot({
  className,
  variant = "default",
  size = "default",
  width,
  shape,
  align,
  tone,
  selfAlign,
  weight,
  font,
  underline,
  flushStart,
  "data-slot": slot = "button",
  onClick,
  pending = false,
  pendingLabel,
  disabled,
  focusableWhenDisabled,
  render,
  children,
  hasTooltip = false,
  ...props
}: Omit<ButtonProps, "disabledReason"> & { hasTooltip?: boolean }) {
  const inert = disabled || pending;
  const classes = buttonVariants({
    variant,
    size,
    width,
    shape,
    align,
    tone,
    selfAlign,
    weight,
    font,
    underline,
    flushStart,
    className,
  });

  return (
    <SDK.Button
      {...props}
      {...(inert && NO_PRESS)}
      {...(pending && { "aria-busy": true })}
      disabled={inert}
      focusableWhenDisabled={pending || focusableWhenDisabled}
      className={cn(
        disabled && !pending && focusableWhenDisabled ? hoverableWhenDisabled(classes) : classes,
        pending && "data-disabled:opacity-100",
      )}
      // ui-sdk blocks presses until a returned Promise settles. Callers show their own busy
      // state, and some buttons are meant to be pressed again meanwhile, so it isn't passed on.
      // It also keeps a thrown error to itself, which would hide it from error monitoring.
      onClick={(event) => {
        try {
          onClick?.(event as React.MouseEvent<HTMLButtonElement>);
        } catch (error) {
          reportError(error);
        }
      }}
      // ui-sdk names the slot itself, and only what it renders can rename it.
      render={(buttonProps, state) => {
        const named: React.ComponentProps<"button"> & { "data-slot": string } = {
          ...buttonProps,
          "data-slot": slot,
        };
        if (!hasTooltip) return renderElement("button", named, render, state);

        // The trigger drops any styles it is given, so they go on the button itself.
        const { onClick: press, className: classes, style, ...rest } = named;
        return (
          <TooltipTrigger
            {...rest}
            render={(triggerProps) =>
              renderElement(
                "button",
                {
                  ...triggerProps,
                  className: classes,
                  style,
                  "data-slot": slot,
                  // A tooltip trigger is always `type="button"`, which would stop a submit button.
                  type: rest.type,
                  // The tooltip goes first: a disabled button cancels the press, which would
                  // keep it from opening on touch screens.
                  onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
                    triggerProps.onClick?.(event);
                    press?.(event);
                  },
                },
                render,
                state,
              )
            }
          />
        );
      }}
    >
      {pending ? (
        <PendingContent size={size} label={pendingLabel}>
          {children}
        </PendingContent>
      ) : (
        children
      )}
    </SDK.Button>
  );
}

function isLeadingIcon(
  child: React.ReactNode,
): child is React.ReactElement<{ "data-icon"?: string; className?: string }> {
  return (
    React.isValidElement<{ "data-icon"?: string }>(child) &&
    child.props["data-icon"] === "inline-start"
  );
}

/** Same as the icons it replaces, see `CONTROL_SIZES`. */
const PENDING_SPINNER_SIZE: Partial<Record<NonNullable<ButtonProps["size"]>, string>> = {
  xs: "size-3",
  "icon-xs": "size-3",
  compact: "size-3.5",
  "icon-compact": "size-3.5",
};

function PendingContent({
  size,
  label,
  children,
}: {
  size: ButtonProps["size"];
  label: React.ReactNode;
  children: React.ReactNode;
}) {
  // The button is already marked busy, so the spinner stays silent.
  const parts = React.Children.toArray(children);
  const icon = parts.find(isLeadingIcon);
  const spinner = {
    "aria-hidden": true,
    "aria-label": undefined,
    role: undefined,
    // An icon with a size of its own passes it on, so the width holds.
    className: cn(size && PENDING_SPINNER_SIZE[size], icon?.props.className),
  };

  if (label) {
    return (
      <>
        <SpinnerIcon {...spinner} data-icon="inline-start" />
        {label}
      </>
    );
  }

  if (icon) {
    return parts.map((part) =>
      isLeadingIcon(part) ? (
        <SpinnerIcon key="spinner" {...spinner} data-icon="inline-start" />
      ) : (
        part
      ),
    );
  }

  // Hidden, not removed: it still sets the button's width and its name.
  return (
    <span className="grid min-w-0 place-items-center gap-[inherit] *:col-start-1 *:row-start-1">
      <span className="inline-flex min-w-0 items-center gap-[inherit] opacity-0">{children}</span>
      <SpinnerIcon {...spinner} />
    </span>
  );
}

/** Trailing caret for a button that opens a menu. Flips while the menu is open. */
function ButtonChevron({ className, ...props }: React.ComponentProps<typeof CaretDownIcon>) {
  return (
    <CaretDownIcon
      aria-hidden
      data-icon="inline-end"
      data-slot="button-chevron"
      className={cn(
        "opacity-60 transition-transform group-aria-expanded/button:rotate-180",
        className,
      )}
      {...props}
    />
  );
}

/** Dot in the top corner of an icon button, e.g. when filters are set. */
function ButtonIndicator({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      data-slot="button-indicator"
      className={cn(
        "absolute end-0.5 top-0.5 size-2 rounded-full bg-primary-solid ring-2 ring-background",
        className,
      )}
      {...props}
    />
  );
}

/** Count chip at the end of a pill toggle. */
function ButtonCount({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="button-count"
      className={cn(
        "-me-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-background px-1.5 font-mono text-2xs text-muted-foreground tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

export { Button, ButtonChevron, ButtonCount, ButtonIndicator, buttonVariants };
