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
import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react/ssr";
import * as SDK from "@ui-sdk/react/button";
import { renderElement } from "@ui-sdk/react/primitive";
import { cva, type VariantProps } from "class-variance-authority";

import { CONTROL_ICONS, CONTROL_SIZES } from "@/components/ui/control-size";
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { SpinnerIcon } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

function buttonSize(size: keyof typeof CONTROL_SIZES, classes: string) {
  const { height, gap, padding, icon } = CONTROL_SIZES[size];
  return cn(height, gap, padding, icon, classes);
}

const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,opacity,scale] duration-feedback ease-out-quint outline-none select-none touch-manipulation touch-area focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-disabled:pointer-events-none data-disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&[draggable=true]]:cursor-grab [&[draggable=true]]:active:cursor-grabbing " +
    CONTROL_ICONS.default,
  {
    variants: {
      variant: {
        default: "bg-primary-solid text-primary-foreground hover:bg-primary-solid-hover",
        outline:
          "border-border bg-input/30 hover:bg-input/50 hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground data-active:border-primary-border data-active:bg-primary-muted data-active:text-primary",
        /**
         * Shows a chosen value and opens a picker, so it looks like a form field. `tone="muted"` is for
         * a placeholder. For a plain list of options use `Select`.
         */
        field:
          "justify-between border-input bg-input/30 text-start font-normal hover:bg-input/50 aria-expanded:bg-accent",
        /** Lies on top of a canvas or of text, so nothing shows through it. */
        floating:
          "border-border bg-background text-foreground shadow-resting hover:bg-muted hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground aria-pressed:bg-accent",
        // Toolbar toggles and round icon buttons. Pressed (aria-pressed / data-pressed) or open
        // fills with accent; `data-active` marks a control whose filter is applied.
        pill: "rounded-full border-border bg-background text-muted-foreground hover:bg-accent-muted hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground not-data-active:aria-pressed:border-transparent not-data-active:aria-pressed:bg-accent not-data-active:aria-pressed:text-foreground data-pressed:border-transparent data-pressed:bg-accent data-pressed:text-foreground data-active:border-primary-border data-active:bg-primary-muted data-active:text-primary",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary-hover aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-accent-muted hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground",
        // Ghost that rests muted: panel headers, row actions, dense editor chrome.
        quiet:
          "text-muted-foreground hover:bg-accent-muted hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground not-data-active:aria-pressed:bg-accent not-data-active:aria-pressed:text-foreground data-pressed:bg-accent data-pressed:text-foreground data-active:bg-primary-muted data-active:text-primary data-active:hover:bg-primary-muted-hover data-active:hover:text-primary",
        destructive:
          "bg-destructive-muted text-destructive hover:border-destructive-border hover:bg-destructive-muted-hover focus-visible:border-destructive/40 focus-visible:ring-destructive/20 aria-pressed:ring-1 aria-pressed:ring-current dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
        /** The one call to action on a marketing page with a dark blue background. */
        gold: "bg-[#ebc36a] text-[#172541] hover:bg-[#f2db9b]",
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
        /** Only inside a chip or a dense row, where `icon-xs` doesn't fit. */
        "icon-2xs": cn("size-5 rounded-md", CONTROL_SIZES.xs.icon),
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
        /** Shares the row on phones, and is easy to touch there. */
        "grow-on-mobile": "min-h-11 flex-1 sm:flex-none lg:min-h-0",
        /** Content width, and narrower than that where there is no room. Cut the text off inside. */
        shrink: "max-w-full min-w-0 shrink",
      },
      height: {
        /** Wraps long text and grows with it. */
        content: "h-auto whitespace-normal",
        /** Takes the height of a line of text, so a value people can change lines up with plain ones. */
        line: "-my-1 h-auto py-1",
        /** As high as the cell or row around it. */
        full: "h-full",
      },
      shape: {
        rounded: "",
        pill: "rounded-full",
        /** For a button that fills a row or a cell from edge to edge. */
        square: "rounded-none",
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
        /** For a delete button that repeats in every row, which would be too much red at rest. */
        "critical-on-hover": "text-muted-foreground hover:text-destructive",
        warning: "text-warning hover:text-warning",
        primary: "text-primary hover:text-primary",
        /** The normal text color, for a `link` or `quiet` button. */
        content: "text-foreground",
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
      /**
       * Lies in the top end corner of its parent, which must be positioned. The value is the distance
       * from the edges, and `outside` sticks out over them.
       */
      corner: {
        outside: "absolute -end-2 -top-2",
        flush: "absolute end-0 top-0",
        near: "absolute end-1.5 top-1.5",
        /** Level with the small title of a dialog with a compact header. */
        snug: "absolute end-2.5 top-2.5",
        inset: "absolute end-4 top-4",
      },
      /**
       * Hidden until the pointer or the keyboard is on it, or the pointer is on the nearest parent
       * with the class `group`. Always shown on touch screens. For an extra action that repeats.
       */
      revealOnHover: {
        true: "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100",
      },
      /**
       * What is behind it, when that isn't the page. `dark` is a picture or a color that stays dark in
       * both themes. `neutral` is a bar with `bg-neutral-solid`.
       */
      surface: {
        dark: "",
        neutral: "",
      },
      /** `plain` is for a value that can't be changed, which must stay easy to read. */
      disabledLook: {
        dimmed: "",
        plain: "disabled:opacity-100 data-disabled:opacity-100",
        /** Keeps its place, so nothing around it moves. */
        hidden: "disabled:opacity-0 data-disabled:opacity-0",
      },
      /** For an icon whose size doesn't follow the button's. */
      iconSize: {
        medium: "[&_svg:not([class*='size-'])]:size-4",
        large: "[&_svg:not([class*='size-'])]:size-4.5",
      },
    },
    compoundVariants: [
      { height: "content", size: ["xs", "compact"], class: "min-h-7 py-1" },
      { height: "content", size: "sm", class: "min-h-8 py-1.5" },
      { height: "content", size: "default", class: "min-h-9 py-1.5" },
      { height: "content", size: "lg", class: "min-h-10 py-3" },
      {
        variant: ["outline", "field"],
        tone: "warning",
        class:
          "border-warning-border bg-warning-muted hover:bg-warning-muted-hover aria-pressed:ring-1 aria-pressed:ring-current",
      },
      // An icon button in a line of text keeps its size, and the line keeps its height.
      { height: "line", size: "icon-compact", class: "h-7 py-0" },
      // Buttons that share a footer push apart only where they sit in one row.
      { width: "full-on-mobile", selfAlign: "start", class: "me-0 sm:me-auto" },
      { width: "full-on-mobile", selfAlign: "end", class: "ms-0 sm:ms-auto" },
      { surface: "dark", variant: "default", class: "bg-white text-ink hover:bg-white/90" },
      {
        surface: "dark",
        variant: "outline",
        class:
          "border-white/40 bg-white/10 text-white backdrop-blur-sm hover:bg-white/20 hover:text-white",
      },
      {
        surface: "dark",
        variant: "ghost",
        class: "text-white hover:bg-white/10 hover:text-white",
      },
      {
        surface: "neutral",
        variant: "ghost",
        class:
          "text-inherit hover:bg-neutral-solid-hover hover:text-inherit aria-expanded:bg-neutral-solid-hover aria-expanded:text-inherit",
      },
      {
        surface: "neutral",
        tone: "critical",
        class: "text-destructive-border hover:text-destructive-border",
      },
      { surface: "neutral", variant: "link", class: "text-inherit" },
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
        variant: [
          "default",
          "outline",
          "field",
          "floating",
          "pill",
          "secondary",
          "ghost",
          "quiet",
          "destructive",
          "gold",
        ],
        class: "motion-safe:active:not-aria-[haspopup]:scale-[0.97]",
      },
      {
        // A link sits in running text, so it takes no button height or padding.
        variant: "link",
        class:
          "h-auto min-h-0 px-0 py-0 has-data-[icon=inline-end]:pe-0 has-data-[icon=inline-start]:ps-0",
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

type ButtonProps = WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.Button>, "children" | "onClick" | "pendingAnnouncement">
> &
  VariantProps<typeof buttonVariants> & {
    children?: React.ReactNode;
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
     * What just worked, such as "Saved". Takes the place of the label with a tick and keeps the
     * width, also while disabled. Get it from `useDoneMark`, which takes it away again and tells
     * screen readers. The button keeps its name.
     */
    done?: React.ReactNode;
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
  variant = "default",
  size = "default",
  width,
  height,
  shape,
  align,
  tone,
  selfAlign,
  weight,
  font,
  underline,
  flushStart,
  corner,
  revealOnHover,
  surface,
  disabledLook,
  iconSize,
  "data-slot": slot = "button",
  onClick,
  pending = false,
  pendingLabel,
  done,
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
    height,
    shape,
    align,
    tone,
    selfAlign,
    weight,
    font,
    underline,
    flushStart,
    corner,
    revealOnHover,
    surface,
    disabledLook,
    iconSize,
  });

  return (
    <SDK.Button
      {...withoutLayoutOverrides(props)}
      {...(inert && NO_PRESS)}
      {...(pending && { "aria-busy": true })}
      disabled={inert}
      focusableWhenDisabled={pending || focusableWhenDisabled}
      className={cn(
        disabled && !pending && focusableWhenDisabled ? hoverableWhenDisabled(classes) : classes,
        (pending || done) && "disabled:opacity-100 data-disabled:opacity-100",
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
      ) : done !== undefined ? (
        <DoneContent label={done}>{children}</DoneContent>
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
  "icon-2xs": "size-3",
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

/** Same as `--duration-exit`. */
const DONE_LEAVE_MS = 120;

function DoneContent({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  // Kept a moment after `label` goes, so it can fade while the button's own label comes back.
  const [shown, setShown] = React.useState(label);
  if (label && label !== shown) setShown(label);
  const leaving = !label && Boolean(shown);

  React.useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setShown(null), DONE_LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  if (!label && !shown) return children;

  // The label is hidden, not removed: it still sets the button's width and its name.
  return (
    <span className="grid min-w-0 place-items-center gap-[inherit] *:col-start-1 *:row-start-1">
      <span
        className={cn(
          "inline-flex min-w-0 items-center gap-[inherit]",
          leaving ? "animate-in duration-exit ease-out-quint fade-in-0" : "opacity-0",
        )}
      >
        {children}
      </span>
      <span
        aria-hidden
        data-slot={leaving ? "button-done-leaving" : "button-done"}
        // "Saved" is a little longer than "Save", so it may use some of the padding.
        className={cn(
          "-mx-1.5 inline-flex items-center gap-[inherit] whitespace-nowrap ease-out-quint",
          leaving
            ? "animate-out fill-mode-forwards duration-exit fade-out-0"
            : "animate-in duration-enter fade-in-0 motion-safe:zoom-in-95",
        )}
      >
        <CheckIcon weight="bold" />
        {shown}
      </span>
    </span>
  );
}

/** Trailing caret for a button that opens a menu. Flips while the menu is open. */
function ButtonChevron(props: WithoutStyling<React.ComponentProps<typeof CaretDownIcon>>) {
  return (
    <CaretDownIcon
      aria-hidden
      data-icon="inline-end"
      data-slot="button-chevron"
      {...withoutLayoutOverrides(props)}
      className="opacity-60 transition-transform group-aria-expanded/button:rotate-180"
    />
  );
}

/** Dot in the top corner of an icon button, e.g. when filters are set. */
function ButtonIndicator(props: WithoutStyling<React.ComponentProps<"span">>) {
  return (
    <span
      aria-hidden
      data-slot="button-indicator"
      {...withoutLayoutOverrides(props)}
      className="absolute end-0.5 top-0.5 size-2 rounded-full bg-primary-solid ring-2 ring-background"
    />
  );
}

/** Count chip at the end of a pill toggle. */
function ButtonCount(props: WithoutStyling<React.ComponentProps<"span">>) {
  return (
    <span
      data-slot="button-count"
      {...withoutLayoutOverrides(props)}
      className="-me-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-background px-1.5 font-mono text-2xs text-muted-foreground tabular-nums"
    />
  );
}

export { Button, ButtonChevron, ButtonCount, ButtonIndicator, buttonVariants };
