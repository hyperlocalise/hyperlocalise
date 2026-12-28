"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";

import { AppShellStoreProvider } from "../src/components/app-shell/store/app-shell-store-context";
import { I18nProvider } from "../src/components/i18n/i18n-provider";
import {
  DEFAULT_APP_LOCALE,
  isSupportedAppLocale,
  type AppLocale,
} from "../src/lib/app-i18n/locales";
import { DirectionProvider } from "../src/components/ui/direction";
import { localeDirection } from "../src/lib/i18n/locales";

export type StorybookTheme = "light" | "dark" | "system";

/** `auto` follows the locale, also for a locale the app has no messages for yet, such as `ar`. */
export type StorybookDirection = "auto" | "ltr" | "rtl";

type StorybookDecoratorProps = {
  locale: string;
  direction: StorybookDirection;
  theme: StorybookTheme;
  children: React.ReactNode;
};

function ThemeSync({ theme, children }: { theme: StorybookTheme; children: React.ReactNode }) {
  const { setTheme } = useTheme();

  useEffect(() => {
    setTheme(theme);
  }, [setTheme, theme]);

  return children;
}

function resolveLocale(locale: string): AppLocale {
  return isSupportedAppLocale(locale) ? locale : DEFAULT_APP_LOCALE;
}

export function StorybookDecorator({
  locale,
  direction,
  theme,
  children,
}: StorybookDecoratorProps) {
  const resolvedLocale = resolveLocale(locale);
  const resolvedDirection = direction === "auto" ? localeDirection(locale) : direction;

  useEffect(() => {
    document.documentElement.lang = resolvedLocale;
    document.documentElement.dir = resolvedDirection;
  }, [resolvedDirection, resolvedLocale]);

  return (
    <I18nProvider locale={resolvedLocale}>
      <DirectionProvider direction={resolvedDirection}>
        <ThemeSync theme={theme}>
          {/* Pages put their name in the path of the app shell, which isn't here. */}
          <AppShellStoreProvider defaultNavigationGroups={[]}>{children}</AppShellStoreProvider>
        </ThemeSync>
      </DirectionProvider>
    </I18nProvider>
  );
}
