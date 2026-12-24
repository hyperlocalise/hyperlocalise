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
import * as SDK from "@ui-sdk/react/toggle";
import type { VariantProps } from "class-variance-authority";

import { buttonVariants } from "@/components/ui/button";
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

type ToggleGroupStyle = {
  size: NonNullable<VariantProps<typeof buttonVariants>["size"]>;
  font: "sans" | "mono";
  variant: "joined" | "separate";
};

const ToggleGroupStyleContext = React.createContext<ToggleGroupStyle>({
  size: "default",
  font: "sans",
  variant: "joined",
});

type ToggleGroupProps<Value extends string> = WithoutStyling<
  React.ComponentProps<typeof SDK.ToggleGroup<Value>>
> & {
  size?: ToggleGroupStyle["size"];
  /** `mono` for sizes, locales and other codes. */
  font?: ToggleGroupStyle["font"];
  /** `separate` puts a gap between the buttons. For a list that can grow long and wrap. */
  variant?: ToggleGroupStyle["variant"];
};

/**
 * A row of toggle buttons, joined by default, that wraps when it runs out of space. Single-select by default; pass `multiple`
 * to let several items stay pressed.
 */
function ToggleGroup<Value extends string>({
  size = "default",
  font = "sans",
  variant = "joined",
  ...props
}: ToggleGroupProps<Value>) {
  const style = React.useMemo(() => ({ size, font, variant }), [size, font, variant]);

  return (
    <ToggleGroupStyleContext.Provider value={style}>
      <SDK.ToggleGroup<Value>
        {...withoutLayoutOverrides(props)}
        className={cn(
          "flex w-fit flex-wrap items-stretch *:focus-visible:relative *:focus-visible:z-10",
          variant === "joined" ? "gap-y-1" : "gap-1",
        )}
      />
    </ToggleGroupStyleContext.Provider>
  );
}

/**
 * One option in a `ToggleGroup`. The pressed item is filled so it stays
 * distinguishable from a hovered one.
 */
function ToggleGroupItem<Value extends string>(
  props: WithoutStyling<Omit<React.ComponentProps<typeof SDK.Toggle>, "value">> & {
    value: Value;
  },
) {
  const { size, font, variant } = React.useContext(ToggleGroupStyleContext);

  return (
    <SDK.Toggle
      {...withoutLayoutOverrides(props)}
      className={cn(
        buttonVariants({ variant: "outline", size }),
        font === "mono" && "font-mono",
        // Shrinking one of several joined buttons would open a gap beside it.
        variant === "joined" &&
          "rounded-none not-first:border-s-0 first:rounded-s-lg last:rounded-e-lg active:scale-none!",
        "data-pressed:border-foreground data-pressed:bg-foreground data-pressed:text-background data-pressed:hover:bg-foreground/90 data-pressed:hover:text-background",
      )}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
