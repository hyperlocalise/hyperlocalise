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
import * as SDK from "@ui-sdk/react/collapsible";

import { isKeyboardPress } from "@/components/ui/keyboard-press";
import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<
  React.ComponentProps<T>,
  "children" | "className"
> & {
  children?: React.ReactNode;
  className?: string;
};

const KeyboardContext = React.createContext(false);

/**
 * One part that people can open and close, such as details most of them skip. For several parts with
 * titles, use `Accordion`.
 */
function Collapsible({ onOpenChange, ...props }: SlotProps<typeof SDK.Collapsible>) {
  const [byKeyboard, setByKeyboard] = React.useState(false);

  return (
    <KeyboardContext.Provider value={byKeyboard}>
      <SDK.Collapsible
        {...props}
        onOpenChange={(open, details) => {
          setByKeyboard(isKeyboardPress(details.event));
          onOpenChange?.(open, details);
        }}
      />
    </KeyboardContext.Provider>
  );
}

function CollapsibleTrigger(props: SlotProps<typeof SDK.CollapsibleTrigger>) {
  return <SDK.CollapsibleTrigger {...props} />;
}

/**
 * Glides open and closed, except from the keyboard. `className` styles an element inside the panel,
 * because the panel's own padding would make it jump.
 */
function CollapsibleContent({
  className,
  children,
  ...props
}: SlotProps<typeof SDK.CollapsiblePanel>) {
  const byKeyboard = React.useContext(KeyboardContext);

  return (
    <SDK.CollapsiblePanel
      {...props}
      className={cn("collapsible-panel-motion", byKeyboard && "transition-none!")}
    >
      <div className={className}>{children}</div>
    </SDK.CollapsiblePanel>
  );
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
