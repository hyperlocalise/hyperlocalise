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
import type { ReactElement } from "react";
import { fn } from "storybook/test";

import type { Loaded } from "./loaded";

/** What a page gets once its data is there, while it loads, and when loading failed. */
export function loaded<T>(data: T): Loaded<T> {
  return { data, isPending: false, error: null, onRetry: fn() };
}

export function stillLoading<T>(): Loaded<T> {
  return { data: undefined, isPending: true, error: null, onRetry: fn() };
}

export function failedToLoad<T>(): Loaded<T> {
  return {
    data: undefined,
    isPending: false,
    error: new Error("The server didn't answer."),
    onRetry: fn(),
  };
}

/** Links for stories. The first has no content, because the button around it gives that. */
export const sampleLink: ReactElement = <a href="#sample" />;

export const renderNamedLink = ({ id, name }: { id: string; name: string }) => (
  <a href={`#${id}`} className="font-medium underline-offset-4 hover:underline">
    {name}
  </a>
);

export const renderSentenceLink = (id: string, name: string | undefined) => (
  <a href={`#${id}`} className="underline underline-offset-4">
    {name}
  </a>
);
