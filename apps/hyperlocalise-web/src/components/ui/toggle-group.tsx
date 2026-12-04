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
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import type { VariantProps } from "class-variance-authority";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";

type ToggleGroupSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

const ToggleGroupSizeContext = React.createContext<ToggleGroupSize>("default");

/**
 * A row of joined toggle buttons. Single-select by default; pass `multiple`
 * to let several items stay pressed.
 */
function ToggleGroup<Value extends string>({
  className,
  size = "default",
  ...props
}: ToggleGroupPrimitive.Props<Value> & { size?: ToggleGroupSize }) {
  return (
    <ToggleGroupSizeContext.Provider value={size}>
      <ToggleGroupPrimitive<Value>
        data-slot="toggle-group"
        className={cn(
          "flex w-fit items-stretch *:focus-visible:relative *:focus-visible:z-10",
          className,
        )}
        {...props}
      />
    </ToggleGroupSizeContext.Provider>
  );
}

/**
 * One option in a `ToggleGroup`. The pressed item is filled so it stays
 * distinguishable from a hovered one.
 */
function ToggleGroupItem<Value extends string>({
  className,
  ...props
}: TogglePrimitive.Props<Value>) {
  const size = React.useContext(ToggleGroupSizeContext);

  return (
    <TogglePrimitive<Value>
      data-slot="toggle-group-item"
      className={cn(
        buttonVariants({ variant: "outline", size }),
        "rounded-none not-first:border-s-0 first:rounded-s-lg last:rounded-e-lg",
        "data-pressed:border-foreground data-pressed:bg-foreground data-pressed:text-background data-pressed:hover:bg-foreground/90 data-pressed:hover:text-background",
        className,
      )}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
