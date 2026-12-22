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

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  const direction = useDirection();

  return (
    <Sonner
      dir={direction}
      position={direction === "rtl" ? "bottom-left" : "bottom-right"}
      theme={theme as ToasterProps["theme"]}
      className="toaster group z-toast!"
      closeButton
      gap={10}
      icons={{
        success: <CheckCircleIcon size={18} weight="regular" />,
        info: <InfoIcon size={18} weight="regular" />,
        warning: <WarningIcon size={18} weight="regular" />,
        error: <XCircleIcon size={18} weight="regular" />,
        loading: <CircleNotchIcon size={18} weight="regular" className="animate-spin" />,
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
  );
};

export { Toaster };
