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
import { type Query, type QueryClient, useQueryClient } from "@tanstack/react-query";
// The contexts that `usePathname` and `useSearchParams` read. Next.js does not export them, and
// `page-ahead.test.tsx` fails if they move.
import {
  PathnameContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { usePathname, useRouter } from "next/navigation";
import { Activity, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useAppShellRole } from "@/components/app-shell/store/app-shell-role-context";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { isProviderQuery } from "@/lib/harmonia/saved-answers";
import { addPageLoader } from "@/lib/navigation/page-ahead";

import { pageAheadOf, useWorkspaceOf } from "./early-page";
import { loadPageCodeWhileIdle } from "./page-code";

/**
 * How often a page is looked at. Some data can only be asked for once other data is here, such as
 * the words of a dictionary once its languages are known.
 */
const MAX_LOOKS = 3;

type Ahead = { href: string; look: number };

/**
 * Loads the page that someone is about to open, so that it is there, or on its way, when they click.
 * `next/link` alone loads only up to the page's `loading.tsx`.
 */
export function PageAhead() {
  const router = useRouter();
  const role = useAppShellRole();
  useEffect(() => addPageLoader((href) => router.prefetch(href, { kind: "full" })), [router]);
  useEffect(() => (role && !isSavingData() ? loadPageCodeWhileIdle() : undefined), [role]);
  return role ? <PageDataAhead role={role} /> : null;
}

/**
 * Asks for the data of the page ahead.
 *
 * It finds out what a page asks for by rendering the page itself, so there is no second list of
 * queries to keep in step. The page renders hidden and outside the document: React then runs none
 * of its effects, so it subscribes to nothing, writes no address and shows no message. Each query
 * that it brings is fetched here instead. An error of the page, or of loading its code, also stops
 * at the hidden `Activity`, so it never reaches the page on screen.
 *
 * It never asks again for what the browser has, however old. That shows at once anyway, and the page
 * reads it anew when it opens.
 */
function PageDataAhead({ role }: { role: OrganizationMembershipRole }) {
  const queryClient = useQueryClient();
  const workspace = useWorkspaceOf(role);
  const pathname = usePathname();
  const [ahead, setAhead] = useState<Ahead | null>(null);
  const [shownPathname, setShownPathname] = useState(pathname);

  // Someone moved, so the page is there itself now, or nobody wants it any more.
  if (pathname !== shownPathname) {
    setShownPathname(pathname);
    setAhead(null);
  }

  useEffect(
    () =>
      addPageLoader((href) => {
        if (isSavingData()) return;
        setAhead((current) => (current?.href === href ? current : { href, look: 1 }));
      }),
    [],
  );

  useEffect(() => {
    if (!ahead) return;
    return fetchNewQueries(queryClient, () =>
      setAhead((current) =>
        current === ahead && ahead.look < MAX_LOOKS ? { ...ahead, look: ahead.look + 1 } : current,
      ),
    );
  }, [ahead, queryClient]);

  if (!ahead) return null;
  const url = new URL(ahead.href, window.location.origin);
  const page = url.pathname === pathname ? null : pageAheadOf(url.pathname, workspace);
  if (!page) return null;
  return (
    <HiddenPage key={`${ahead.look} ${ahead.href}`} url={url}>
      {page}
    </HiddenPage>
  );
}

function HiddenPage({ url, children }: { url: URL; children: ReactNode }) {
  const [element] = useState(() => document.createElement("div"));
  const searchParams = useMemo(() => new URLSearchParams(url.search), [url.search]);
  return createPortal(
    <PathnameContext value={url.pathname}>
      <SearchParamsContext value={searchParams}>
        <Activity mode="hidden">
          <Suspense>{children}</Suspense>
        </Activity>
      </SearchParamsContext>
    </PathnameContext>,
    element,
  );
}

/** Whether the person asked the browser to load no more than it must, or the connection is slow. */
function isSavingData() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  return connection?.saveData === true || /2g/.test(connection?.effectiveType ?? "");
}

function isWanted(query: Query) {
  const { enabled } = query.options as { enabled?: boolean | ((query: Query) => boolean) };
  return (
    (typeof enabled === "function" ? enabled(query) : enabled) !== false &&
    typeof query.options.queryFn === "function" &&
    !isProviderQuery(query.queryKey)
  );
}

const isUnused = (query: Query) =>
  query.getObserversCount() === 0 &&
  query.state.data === undefined &&
  query.state.fetchStatus === "idle";

/**
 * Fetches each query that is new from now on and that nothing on screen reads. Calls `onArrived`
 * when all that were asked for so far have an answer. Returns a function that stops it.
 */
function fetchNewQueries(queryClient: QueryClient, onArrived: () => void) {
  const cache = queryClient.getQueryCache();
  let added: Query[] = [];
  let waiting: Query[] = [];
  let isStopped = false;
  let open = 0;

  const fetchAhead = async () => {
    const unused = added.filter(isUnused);
    added = [];
    if (isStopped) return;
    const wanted = unused.filter(isWanted);
    waiting.push(...unused.filter((query) => !isWanted(query)));
    if (wanted.length === 0) return;
    open += 1;
    // The page asks again, and shows what went wrong.
    await Promise.allSettled(wanted.map((query) => query.fetch()));
    open -= 1;
    if (open > 0 || isStopped) return;
    // Those that waited count as new when the page brings them again.
    for (const query of waiting.filter(isUnused)) cache.remove(query);
    waiting = [];
    onArrived();
  };

  const stop = cache.subscribe(({ type, query }) => {
    if (type !== "added") return;
    // The page is still rendering. What is on screen has subscribed to its own by then.
    if (added.length === 0) setTimeout(() => void fetchAhead());
    added.push(query);
  });
  return () => {
    isStopped = true;
    stop();
  };
}
