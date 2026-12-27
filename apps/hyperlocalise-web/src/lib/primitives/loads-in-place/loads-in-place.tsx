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
import { useEffect, useState, type ReactNode } from "react";
import { expect, waitFor } from "storybook/test";

const LOADING_EVENT = "story-loading";
/** Parts of a pixel come from rounding. */
const MAX_JUMP_PX = 2;

/** For a story: a page that loads until `expectToLoadInPlace` lets its data arrive. */
export function LoadsInPlace({ children }: { children: (isLoading: boolean) => ReactNode }) {
  const [isLoading, setIsLoading] = useState(true);
  useEffect(() => {
    const change = (event: Event) => setIsLoading((event as CustomEvent<boolean>).detail);
    window.addEventListener(LOADING_EVENT, change);
    return () => window.removeEventListener(LOADING_EVENT, change);
  }, []);
  return children(isLoading);
}

function setLoading(isLoading: boolean) {
  window.dispatchEvent(new CustomEvent(LOADING_EVENT, { detail: isLoading }));
}

/**
 * Fails when something on the page moves as its data arrives. Every selector must find an element
 * while the page loads and after it, such as its title, its search field and the first row of its
 * list. `loadedText` is a text that only the loaded page has.
 *
 * With `isSecondVisit` the page has loaded once before, for a page that leaves the room its parts
 * took on the last visit.
 */
export async function expectToLoadInPlace(
  root: HTMLElement,
  {
    selectors,
    loadedText,
    isSecondVisit = false,
  }: { selectors: string[]; loadedText: string; isSecondVisit?: boolean },
) {
  const readTops = () =>
    Object.fromEntries(
      selectors.map((selector) => [
        selector,
        root.querySelector(selector)?.getBoundingClientRect().top ?? null,
      ]),
    );

  await waitFor(() => expect(Object.values(readTops())).not.toContain(null));
  await document.fonts.ready;
  if (isSecondVisit) {
    setLoading(false);
    await waitFor(() => expect(root).toHaveTextContent(loadedText));
    // The heights are kept once the browser has measured them.
    await new Promise((resolve) => setTimeout(resolve, 100));
    setLoading(true);
  }
  await waitFor(() => expect(root).not.toHaveTextContent(loadedText));
  const loading = readTops();
  setLoading(false);
  await waitFor(() => expect(root).toHaveTextContent(loadedText));
  const loaded = readTops();

  const jumps = selectors.filter((selector) => {
    const [before, after] = [loading[selector], loaded[selector]];
    return before === null || after === null || Math.abs(after - before) > MAX_JUMP_PX;
  });
  await expect(
    jumps.map((selector) => `${selector}: ${loading[selector]} to ${loaded[selector]}`),
  ).toEqual([]);
}
