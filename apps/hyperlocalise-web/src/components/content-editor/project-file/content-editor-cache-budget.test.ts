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
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { expect, it } from "vite-plus/test";
import {
  CAT_TARGET_CACHE_BYTES,
  CAT_TARGET_CACHE_CELLS,
  enforceEditorCacheBudget,
  retainedBytes,
} from "./content-editor-cache-budget";

const targetPrefix = "project-file-content-editor-segment-target";

it("keeps visible translations and evicts inactive ones past the entry budget", () => {
  const client = new QueryClient();
  const key = [targetPrefix, "visible"];
  client.setQueryData(key, { text: "visible" });
  const observer = new QueryObserver(client, { queryKey: key, enabled: false });
  const unsubscribe = observer.subscribe(() => {});
  for (let i = 0; i < CAT_TARGET_CACHE_CELLS + 100; i++)
    client.setQueryData([targetPrefix, i], { text: "x" });
  enforceEditorCacheBudget(client);
  expect(client.getQueryData(key)).toEqual({ text: "visible" });
  expect(client.getQueryCache().getAll().length).toBe(CAT_TARGET_CACHE_CELLS);
  unsubscribe();
  client.clear();
});

it("evicts inactive translations past the byte budget", () => {
  const client = new QueryClient();
  const payload = { text: "x".repeat(200_000) };
  const entryBytes = retainedBytes(payload);
  const entries = Math.ceil(CAT_TARGET_CACHE_BYTES / entryBytes) + 20;
  for (let i = 0; i < entries; i++) client.setQueryData([targetPrefix, i], { ...payload });
  enforceEditorCacheBudget(client);
  expect(client.getQueryCache().getAll().length).toBeLessThanOrEqual(
    Math.floor(CAT_TARGET_CACHE_BYTES / entryBytes),
  );
  client.clear();
});

it("sizes an infinite query page by page, so loaded pages are measured once", () => {
  const first = { segments: ["a".repeat(100)] };
  const second = { segments: ["b".repeat(100)] };
  const onePage = retainedBytes({ pages: [first], pageParams: [{ offset: 0 }] });
  const twoPages = retainedBytes({ pages: [first, second], pageParams: [{ offset: 0 }, {}] });
  expect(onePage).toBe(retainedBytes(first));
  expect(twoPages).toBe(retainedBytes(first) + retainedBytes(second));
});
