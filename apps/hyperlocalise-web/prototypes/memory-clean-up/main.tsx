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
import "@/app/globals.css";
import "./picker.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createNavigation } from "@storybook/nextjs-vite/navigation.mock";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { Google_Sans, Google_Sans_Code, Google_Sans_Flex } from "next/font/google";

import { QueryProvider } from "@/components/query-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DirectionProvider } from "@/components/ui/direction";
import { I18nProvider } from "@/components/i18n/i18n-provider";

import { Frame } from "./frame";
import { Ledger } from "./variant-ledger";
import { Queue } from "./variant-queue";
import { Swap } from "./variant-swap";

const flex = Google_Sans_Flex({ subsets: ["latin", "latin-ext"], variable: "--font-google-sans-flex", adjustFontFallback: false });
const sans = Google_Sans({ subsets: ["cyrillic"], variable: "--font-google-sans", preload: false });
const code = Google_Sans_Code({ variable: "--font-google-sans-code", subsets: ["latin"] });
document.documentElement.classList.add("font-sans", "antialiased", flex.variable, sans.variable, code.variable);

const VARIANTS = [
  { name: "Ledger", View: Ledger },
  { name: "Queue", View: Queue },
  { name: "Swap", View: Swap },
];

function initialVariant() {
  const asked = new URLSearchParams(location.search).get("v") ?? /^#v(\d)$/.exec(location.hash)?.[1];
  const index = Number(asked) - 1;
  return VARIANTS[index] ? index : 0;
}

function Picker({ current, onPick, onReplay }: { current: number; onPick: (index: number) => void; onReplay: () => void }) {
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const [box, setBox] = useState({ width: 0, x: 0 });
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const measure = () => {
      const item = items.current[current];
      if (item) setBox({ width: item.offsetWidth, x: item.offsetLeft });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [current]);
  useEffect(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)));
  }, []);
  return (
    <nav className="proto-picker" aria-label="Prototype variants" data-position="top" data-ready={ready ? "" : undefined}>
      <span className="proto-picker-highlight" aria-hidden="true" style={{ width: box.width, transform: `translateX(${box.x}px)` }} />
      {VARIANTS.map(({ name }, index) => (
        <button
          key={name}
          type="button"
          ref={(element) => { items.current[index] = element; }}
          className="proto-picker-item"
          data-active={index === current ? "" : undefined}
          aria-current={index === current ? "true" : undefined}
          onClick={() => onPick(index)}
        >
          {name}
        </button>
      ))}
      <span className="proto-picker-divider" aria-hidden="true" />
      <button type="button" className="proto-picker-item proto-picker-replay" aria-label="Replay animation (R)" onClick={onReplay}>↻</button>
    </nav>
  );
}

function App() {
  const [current, setCurrent] = useState(initialVariant);
  const [run, setRun] = useState(0);
  const pick = (index: number) => {
    setCurrent(index);
    setRun((value) => value + 1);
    try {
      const url = new URL(location.href);
      url.searchParams.set("v", String(index + 1));
      history.replaceState(null, "", url);
    } catch {
      // A sandboxed page may not change its address.
    }
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // The design takes the arrows of its own radio buttons.
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const number = Number.parseInt(event.key, 10);
      if (number >= 1 && number <= VARIANTS.length) pick(number - 1);
      else if (event.key === "ArrowRight") pick((current + 1) % VARIANTS.length);
      else if (event.key === "ArrowLeft") pick((current - 1 + VARIANTS.length) % VARIANTS.length);
      else if (event.key === "r" || event.key === "R") setRun((value) => value + 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  const { View } = VARIANTS[current]!;
  return (
    <>
      <Frame><View key={run} /></Frame>
      <Picker current={current} onPick={pick} onReplay={() => setRun((value) => value + 1)} />
    </>
  );
}

const router = createNavigation({});
// The rail around the page is only context: its links go nowhere.
document.addEventListener("click", (event) => {
  if ((event.target as Element).closest?.("a[href]")) event.preventDefault();
}, true);

createRoot(document.getElementById("root")!).render(
  <AppRouterContext.Provider value={router as never}>
    <PathnameContext.Provider value="/org/acme/translation-memories/product-ui">
      <SearchParamsContext.Provider value={new URLSearchParams() as never}>
        <PathParamsContext.Provider value={{ organizationSlug: "acme" }}>
          <QueryProvider retry={false}>
            <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
              <I18nProvider locale="en"><DirectionProvider direction="ltr">
                <TooltipProvider><App /></TooltipProvider>
              </DirectionProvider></I18nProvider>
            </ThemeProvider>
          </QueryProvider>
        </PathParamsContext.Provider>
      </SearchParamsContext.Provider>
    </PathnameContext.Provider>
  </AppRouterContext.Provider>,
);
