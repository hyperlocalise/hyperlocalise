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
import * as SDK from "@ui-sdk/react/radio";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/primitives/cn";

import { withoutLayoutOverrides, type WithoutStyling } from "./layout/tokens";

const radioGroupVariants = cva("flex min-w-0 text-sm", {
  variants: {
    variant: {
      /** Radios with text beside them. */
      plain: "flex-col gap-2",
      /** Each option in its own bordered card. */
      card: "flex-col gap-2",
      /** Options as rows of one bordered list. Suits long or scrolling lists. */
      list: "flex-col divide-y divide-border rounded-lg border border-border",
      /** Borderless rows that highlight on hover, for popovers. */
      menu: "flex-col gap-0.5",
      /** Custom options side by side, such as colour swatches. Fill it with `RadioGroupOption`. */
      inline: "flex-row flex-wrap items-center gap-2",
    },
    /** Scrolls the options once they pass a sensible height. */
    scroll: {
      true: "max-h-96 overflow-y-auto",
      false: "",
    },
  },
  defaultVariants: { variant: "plain", scroll: false },
});

const radioGroupItemVariants = cva(
  "flex min-w-0 cursor-pointer items-start gap-2.5 has-data-disabled:cursor-not-allowed has-data-disabled:opacity-50",
  {
    variants: {
      variant: {
        plain: "",
        card: "rounded-lg border border-border px-3 py-2.5 transition-colors duration-feedback has-data-checked:border-primary has-data-checked:bg-primary-muted",
        list: "px-3 py-2.5 transition-colors duration-feedback hover:bg-accent-muted has-data-checked:bg-primary-muted has-data-disabled:hover:bg-transparent",
        menu: "rounded-lg px-2 py-1.5 transition-colors duration-feedback hover:bg-accent-muted has-data-checked:bg-accent has-data-checked:hover:bg-accent has-data-disabled:hover:bg-transparent",
        inline: "",
      },
    },
  },
);

type RadioGroupVariant = NonNullable<VariantProps<typeof radioGroupVariants>["variant"]>;

const RadioGroupAnimatedContext = React.createContext(true);

const RadioGroupVariantContext = React.createContext<RadioGroupVariant>("plain");

type RadioGroupProps<Value extends string> = WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.RadioGroup<Value>>, "onValueChange">
> & {
  variant?: RadioGroupVariant;
  scroll?: boolean;
  /** Off where people choose from the keyboard again and again, which must not animate. */
  animated?: boolean;
  /** Visible name above the options. Without one, pass `aria-label` or `aria-labelledby`. */
  label?: React.ReactNode;
  onValueChange?: (value: Value) => void;
};

/**
 * One choice from a short list, with every option in view. For switching a view or a setting in a
 * tight space use `SegmentedControl`; for long lists use `Select`.
 */
function RadioGroup<Value extends string>({
  variant = "plain",
  scroll,
  animated = true,
  label,
  onValueChange,
  ...props
}: RadioGroupProps<Value>) {
  const labelId = React.useId();
  const group = (
    <RadioGroupVariantContext value={variant}>
      <RadioGroupAnimatedContext value={animated}>
        <SDK.RadioGroup<Value>
          data-slot="radio-group"
          aria-labelledby={label ? labelId : undefined}
          {...withoutLayoutOverrides(props)}
          onValueChange={(value) => {
            if (value !== null) onValueChange?.(value);
          }}
          className={radioGroupVariants({ variant, scroll })}
        />
      </RadioGroupAnimatedContext>
    </RadioGroupVariantContext>
  );
  if (!label) return group;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span id={labelId} className="text-sm font-medium text-foreground">
        {label}
      </span>
      {group}
    </div>
  );
}

type RadioGroupItemProps = WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.Radio>, "children" | "render">
> & {
  /** The option's name. */
  children: React.ReactNode;
  /** The picture to know it by, such as a logo. */
  icon?: React.ReactNode;
  /** A line under the name. Read out after it. */
  description?: React.ReactNode;
  /** A short detail at the end of the row, such as a count. */
  trailing?: React.ReactNode;
  tone?: "default" | "critical";
};

/** One option. The whole row is its click target. */
function RadioGroupItem({
  children,
  icon,
  description,
  trailing,
  tone = "default",
  ...props
}: RadioGroupItemProps) {
  const variant = React.useContext(RadioGroupVariantContext);
  const animated = React.useContext(RadioGroupAnimatedContext);
  const id = React.useId();
  const describedBy = [
    description ? `${id}-description` : null,
    trailing ? `${id}-trailing` : null,
  ].filter(Boolean);
  const critical = tone === "critical";

  return (
    <label
      data-slot="radio-group-item"
      className={cn(radioGroupItemVariants({ variant }), !animated && "transition-none")}
    >
      <SDK.Radio
        aria-labelledby={`${id}-label`}
        aria-describedby={describedBy.length ? describedBy.join(" ") : undefined}
        {...withoutLayoutOverrides(props)}
        data-slot="radio"
        className="mt-0.5 grid size-4 shrink-0 place-content-center rounded-full border border-input bg-background shadow-resting outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed data-checked:border-primary data-checked:bg-primary-solid dark:bg-input/30 dark:data-checked:bg-primary-solid"
      >
        <SDK.RadioIndicator className="size-1.5 rounded-full bg-primary-foreground" />
      </SDK.Radio>
      {icon ? <span className="flex h-lh shrink-0 items-center">{icon}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          id={`${id}-label`}
          className={cn(
            "wrap-anywhere text-foreground",
            (description || variant === "card") && "font-medium",
            critical && "text-destructive",
          )}
        >
          {children}
        </span>
        {description ? (
          <span
            id={`${id}-description`}
            className={cn(
              "text-xs text-pretty wrap-anywhere text-muted-foreground",
              critical && "text-destructive",
            )}
          >
            {description}
          </span>
        ) : null}
      </span>
      {trailing ? (
        <span id={`${id}-trailing`} className="shrink-0 text-xs leading-5 text-muted-foreground">
          {trailing}
        </span>
      ) : null}
    </label>
  );
}

/**
 * An option that draws itself, such as a colour swatch. Pass the look as a `button` through
 * `render`, and style the chosen one with `data-checked`.
 */
function RadioGroupOption(
  props: WithoutStyling<React.ComponentProps<typeof SDK.Radio>> &
    Required<Pick<React.ComponentProps<typeof SDK.Radio>, "render">>,
) {
  return <SDK.Radio data-slot="radio-group-option" {...withoutLayoutOverrides(props)} />;
}

export { RadioGroup, RadioGroupItem, RadioGroupOption };
