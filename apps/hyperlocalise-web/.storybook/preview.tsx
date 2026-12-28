/// <reference types="vite-plus/client" />
import type { Preview } from "@storybook/nextjs-vite";
import { Google_Sans, Google_Sans_Code, Google_Sans_Flex } from "next/font/google";
import { setupWorker } from "msw/browser";
import { mswLoader } from "msw-storybook-addon/csf3";
import { configure } from "storybook/test";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { toast } from "sonner";
import "@pierre/trees/web-components";

import "../src/app/globals.css";
import "./docs.css";
import { QueryProvider } from "../src/components/query-provider";
import { ThemeProvider } from "../src/components/theme-provider";
import { DROPPED_STYLES_MESSAGE } from "../src/components/ui/layout/tokens";
import { Toaster } from "../src/components/ui/sonner";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { SUPPORTED_APP_LOCALES } from "../src/lib/app-i18n/locales";
import { cn } from "../src/lib/primitives/cn";
import { mswHandlers } from "./msw-handlers";
import { checkPageLayout } from "./page-layout";
import { checkPageText } from "./page-text";
import { checkPhonePage, countRequests, PHONE_VIEWPORT } from "./phone-page";
import {
  StorybookDecorator,
  type StorybookDirection,
  type StorybookTheme,
} from "./storybook-decorator";

// Feature stories load data and run beside each other, so a query can need more than one second.
configure({ asyncUtilTimeout: 4000 });

const googleSansFlex = Google_Sans_Flex({
  subsets: ["latin", "latin-ext", "vietnamese"],
  variable: "--font-google-sans-flex",
  // Its fallback, Arial, has Cyrillic, Greek, Arabic and Hebrew letters, and would come before
  // Google Sans. Google Sans brings the same fallback.
  adjustFontFallback: false,
});

const googleSansCode = Google_Sans_Code({
  variable: "--font-google-sans-code",
  subsets: ["latin"],
});

// Has the letters that Google Sans Flex lacks. globals.css puts it second, so browsers download
// only the scripts that a page shows.
const googleSans = Google_Sans({
  subsets: ["arabic", "cyrillic", "devanagari", "greek", "hebrew", "thai"],
  variable: "--font-google-sans",
  preload: false,
});

// Props that feature code shouldn't reach for, or that only help while debugging ui-sdk.
const HIDDEN_PROPS = ["className", "style", "data-slot", "debug", "controller"];

// Styles that closed components dropped while the current story was shown.
let droppedStyles: string[] = [];

if (import.meta.env.VITE_STORYBOOK_PHONE_TEST) countRequests();

const preview: Preview = {
  globalTypes: {
    locale: {
      description: "App locale for translated stories",
      toolbar: {
        title: "Locale",
        icon: "globe",
        items: SUPPORTED_APP_LOCALES.map((locale) => ({
          value: locale,
          title: locale.toUpperCase(),
        })),
        dynamicTitle: true,
      },
    },
    direction: {
      description: "Reading direction",
      toolbar: {
        title: "Direction",
        icon: "transfer",
        items: [
          { value: "auto", title: "Follow locale" },
          { value: "ltr", title: "Left to right" },
          { value: "rtl", title: "Right to left" },
        ],
        dynamicTitle: true,
      },
    },
    theme: {
      description: "Color theme for components",
      toolbar: {
        title: "Theme",
        icon: "circlehollow",
        items: [
          { value: "light", icon: "sun", title: "Light" },
          { value: "dark", icon: "moon", title: "Dark" },
          { value: "system", icon: "browser", title: "System" },
        ],
        dynamicTitle: true,
      },
    },
  },
  // The design system checks (vite.ui-stories.config.ts) set these to render every story in each mode.
  initialGlobals: {
    direction: import.meta.env.VITE_STORYBOOK_DIRECTION ?? "auto",
    locale: "en",
    theme: import.meta.env.VITE_STORYBOOK_THEME ?? "light",
  },
  decorators: [
    (Story, { globals }) => (
      <QueryProvider retry={false}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <StorybookDecorator
            locale={globals.locale ?? "en"}
            direction={(globals.direction as StorybookDirection | undefined) ?? "auto"}
            theme={(globals.theme as StorybookTheme | undefined) ?? "light"}
          >
            <TooltipProvider>
              <div
                className={cn(
                  "font-sans antialiased",
                  googleSansCode.variable,
                  googleSansFlex.variable,
                  googleSans.variable,
                )}
              >
                <Story />
              </div>
              <Toaster />
            </TooltipProvider>
          </StorybookDecorator>
        </ThemeProvider>
      </QueryProvider>
    ),
  ],
  loaders: [
    mswLoader(async () => {
      const worker = setupWorker();
      await worker.start({ onUnhandledFrame: "bypass", quiet: true });
      return worker;
    }),
  ],
  parameters: {
    viewport: { options: { ...MINIMAL_VIEWPORTS, phone: PHONE_VIEWPORT } },
    a11y: {
      // "todo" shows violations in Storybook without failing a test run.
      test: import.meta.env.VITE_STORYBOOK_A11Y_TEST ?? "todo",
      context: {
        exclude: [
          // Markup from the @pierre/trees package, which puts its search field inside the tree.
          "file-tree-container",
          // A customer's own page, shown in the visual editor. Its colors aren't ours to change.
          "[data-slot='visual-editor-preview']",
        ],
      },
    },
    docs: {
      controls: { exclude: HIDDEN_PROPS },
    },
    controls: {
      exclude: HIDDEN_PROPS,
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    msw: {
      handlers: mswHandlers,
    },
  },
  // Runs before the accessibility check. Mid-fade colors would fail its contrast rules.
  async afterEach(context) {
    const running = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.race([
      Promise.allSettled(running.map((animation) => animation.finished)),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
    // Scroll areas and tables take keyboard focus once they have measured that they overflow.
    const isUnmeasured = (area: Element) =>
      area.matches("[data-at-start][data-at-end], [data-slot='table-container']:not([tabindex])") &&
      (area.scrollHeight > area.clientHeight || area.scrollWidth > area.clientWidth);
    const areas = [
      ...document.querySelectorAll(
        "[data-slot='scroll-area-viewport'], [data-slot='table-container']",
      ),
    ];
    for (let tries = 0; tries < 40 && areas.some(isUnmeasured); tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (droppedStyles.length > 0) throw new Error(droppedStyles.join("\n\n"));
    // Only in test runs, so that a known problem doesn't show as an error in Storybook.
    if (import.meta.env.VITE_STORYBOOK_A11Y_TEST === "error") {
      await checkPageText(context);
      checkPageLayout(context);
    }
    if (import.meta.env.VITE_STORYBOOK_PHONE_TEST) await checkPhonePage(context);
  },
  async beforeEach() {
    // Every story of a test run shares one browser page. Without this, a panel that one story
    // closes stays closed in the next. Storybook itself keeps its own settings here, so not there.
    if (import.meta.env.VITE_STORYBOOK_A11Y_TEST) window.localStorage.clear();
    // Toasts outlive the story that showed them, so one could appear in this story.
    toast.dismiss();
    document.documentElement.classList.add(
      "font-sans",
      "antialiased",
      googleSansCode.variable,
      googleSansFlex.variable,
      googleSans.variable,
    );

    droppedStyles = [];
    const logError = console.error;
    console.error = (...args: unknown[]) => {
      if (String(args[0]).startsWith(DROPPED_STYLES_MESSAGE)) droppedStyles.push(args.join(" "));
      logError(...args);
    };
    return () => {
      console.error = logError;
    };
  },
};

export default preview;
