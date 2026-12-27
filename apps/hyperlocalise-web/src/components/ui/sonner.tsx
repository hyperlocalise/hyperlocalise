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
import { bindPersistentLayer } from "@ui-sdk/core";
import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import {
  CheckCircleIcon,
  InfoIcon,
  WarningIcon,
  XCircleIcon,
  CircleNotchIcon,
} from "@phosphor-icons/react";

import { useDirection } from "@/components/ui/direction";

/**
 * Keeps toasts above every open dialog, and clickable: modals cover the rest of the page and make
 * it inert. The wrapper takes no space, so only the toasts themselves take presses.
 */
function keepAboveModals(element: HTMLDivElement | null) {
  // Browsers from before popovers, and the DOM in unit tests.
  if (!element || typeof element.showPopover !== "function") return;
  element.popover = "manual";
  element.showPopover();
  const release = bindPersistentLayer(element);
  return () => {
    release();
    if (element.isConnected) element.hidePopover();
  };
}

/**
 * Shows the messages of `toast`, for the result of something a person just did. The app mounts it
 * once. For a message that stays on the page, use `Alert`, and for work that takes a while,
 * `OperationProgress`.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  const direction = useDirection();

  return (
    <div
      ref={keepAboveModals}
      className="above-view-transitions inset-auto m-0 size-0 overflow-visible border-0 bg-transparent p-0"
    >
      <Sonner
        dir={direction}
        position={direction === "rtl" ? "bottom-left" : "bottom-right"}
        theme={theme as ToasterProps["theme"]}
        className="toaster group"
        closeButton
        gap={10}
        icons={{
          success: <CheckCircleIcon size={18} weight="regular" />,
          info: <InfoIcon size={18} weight="regular" />,
          warning: <WarningIcon size={18} weight="regular" />,
          error: <XCircleIcon size={18} weight="regular" />,
          loading: (
            <CircleNotchIcon
              size={18}
              weight="regular"
              className="animate-spin motion-reduce:animate-pulse"
            />
          ),
        }}
        style={
          {
            "--normal-bg": "var(--card)",
            "--normal-text": "var(--foreground)",
            "--normal-border": "var(--border)",
            "--border-radius": "var(--radius-xl)",
            "--width": "300px",
          } as React.CSSProperties
        }
        toastOptions={{
          classNames: {
            toast: "cn-toast",
          },
        }}
        {...props}
      />
    </div>
  );
};

export { Toaster };
