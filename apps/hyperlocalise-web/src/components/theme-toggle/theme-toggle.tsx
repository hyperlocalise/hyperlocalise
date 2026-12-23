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
import { flushSync } from "react-dom";
import { DesktopIcon, MoonIcon, SunIcon } from "@phosphor-icons/react";
import { useTheme } from "next-themes";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { useOptionalUserPreferences } from "@/components/user-preferences/user-preferences-provider";
import type { UserAppearanceTheme } from "@/lib/database/schema/user-preferences";

import { themeToggleMessages } from "./theme-toggle.messages";

type ThemeOption = "light" | "dark" | "system";

function ThemeToggleIcon({ theme }: { theme: ThemeOption }) {
  if (theme === "dark") {
    return <MoonIcon className="size-4" />;
  }

  if (theme === "system") {
    return <DesktopIcon className="size-4" />;
  }

  return <SunIcon className="size-4" />;
}

/** The chosen theme and a way to change it, for any control that offers themes. */
export function useThemeChoice() {
  const { resolvedTheme, setTheme, theme } = useTheme();
  const preferences = useOptionalUserPreferences();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const activeTheme: ThemeOption = mounted
    ? ((theme as ThemeOption | undefined) ?? "system")
    : "system";
  const triggerTheme: ThemeOption = mounted
    ? activeTheme === "system"
      ? ((resolvedTheme as "light" | "dark" | undefined) ?? "light")
      : activeTheme
    : "system";

  const changeTheme = React.useCallback(
    (nextTheme: ThemeOption) => {
      const applyTheme = () => {
        setTheme(nextTheme);
        void preferences?.update({ theme: nextTheme as UserAppearanceTheme });
      };

      if (typeof document.startViewTransition !== "function") {
        applyTheme();
        return;
      }

      // Crossfade one snapshot of the page so every surface changes together,
      // instead of only the elements that happen to have color transitions.
      const root = document.documentElement;
      root.dataset.themeTransition = "";
      const transition = document.startViewTransition(() => {
        flushSync(applyTheme);
      });
      void transition.finished.finally(() => {
        delete root.dataset.themeTransition;
      });
    },
    [preferences, setTheme],
  );

  return { activeTheme, mounted, changeTheme, triggerTheme };
}

export const THEME_OPTIONS = [
  { value: "light", icon: SunIcon, label: themeToggleMessages.light },
  { value: "dark", icon: MoonIcon, label: themeToggleMessages.dark },
  { value: "system", icon: DesktopIcon, label: themeToggleMessages.system },
] as const;

/** Icon-only segmented control. Must be rendered inside a `DropdownMenuContent`. */
function ThemeMenuSegmentedControl() {
  const intl = useIntl();
  const { activeTheme, changeTheme } = useThemeChoice();

  return (
    <DropdownMenuRadioGroup
      aria-label={intl.formatMessage(themeToggleMessages.colorThemeAria)}
      value={activeTheme}
      onValueChange={(value) => changeTheme(value as ThemeOption)}
      className="mx-1 my-1 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
    >
      {THEME_OPTIONS.map(({ value, icon: Icon, label }) => (
        <DropdownMenuRadioItem
          key={value}
          value={value}
          indicator="none"
          aria-label={intl.formatMessage(label)}
          title={intl.formatMessage(label)}
          className="h-8 justify-center rounded-lg p-0 text-muted-foreground data-checked:bg-background data-checked:text-foreground data-checked:shadow-resting data-highlighted:bg-transparent data-highlighted:text-foreground data-highlighted:ring-2 data-highlighted:ring-ring/40 data-highlighted:data-checked:bg-background data-checked:dark:bg-accent"
        >
          <Icon className="size-4" />
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

type ThemeToggleProps = {
  variant?: "dropdown" | "segmented";
};

export function ThemeToggle({ variant = "dropdown" }: ThemeToggleProps) {
  const intl = useIntl();
  const { activeTheme, changeTheme, triggerTheme } = useThemeChoice();

  if (variant === "segmented") {
    return <ThemeMenuSegmentedControl />;
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button variant="outline" size="icon-sm" shape="pill">
                  <ThemeToggleIcon theme={triggerTheme} />
                  <VisuallyHidden>
                    <FormattedMessage {...themeToggleMessages.changeTheme} />
                  </VisuallyHidden>
                </Button>
              }
            />
          }
        />
        <TooltipContent side="bottom" align="center">
          <FormattedMessage {...themeToggleMessages.changeTheme} />
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          aria-label={intl.formatMessage(themeToggleMessages.colorThemeAria)}
          value={activeTheme}
          onValueChange={(value) => changeTheme(value as ThemeOption)}
        >
          <DropdownMenuRadioItem value="light">
            <SunIcon className="size-4" />
            <FormattedMessage {...themeToggleMessages.light} />
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <MoonIcon className="size-4" />
            <FormattedMessage {...themeToggleMessages.dark} />
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <DesktopIcon className="size-4" />
            <FormattedMessage {...themeToggleMessages.system} />
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default ThemeToggle;
