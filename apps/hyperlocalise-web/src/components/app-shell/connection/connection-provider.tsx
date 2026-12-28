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
"use client";

import { useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { usePathname, useRouter } from "next/navigation";
import { useOffline } from "next/offline";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { keepScenesInMemory } from "@/components/ui/empty-scene";
import { Box } from "@/components/ui/layout/box";
import { onPageOpening, onRequestFailed } from "@/lib/connection/connection-events";
import { reachApp, reachInternet } from "@/lib/connection/reach";
import { statusUrl } from "@/lib/connection/status-page";
import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import { ConnectionController } from "@/packages/workspace/showing-connection/connection-controller";
import { ConnectionPage } from "@/packages/workspace/showing-connection/connection-page";
import { ConnectionSign } from "@/packages/workspace/showing-connection/connection-sign";
import { ConnectionStore } from "@/packages/workspace/showing-connection/connection-store";

import {
  parseProjectRoute,
  stripAppLocalePrefix,
  type NavigationGroup,
} from "../navigation-config";

type Connection = { store: ConnectionStore; check: () => void };

const ConnectionContext = createContext<Connection | null>(null);

/**
 * Finds out for the whole app whether our servers can be reached, and what waits to be sent. The
 * header shows it with `AppConnectionSign`, and `ConnectionGate` covers a page that can't open.
 */
export function ConnectionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const harmonia = useHarmoniaReads();
  const isNextOffline = useOffline();
  const pathname = usePathname();
  const [store] = useState(() => new ConnectionStore());
  const [controller, setController] = useState<ConnectionController | null>(null);

  useEffect(() => {
    const created = new ConnectionController(store, {
      isBrowserOnline: () => navigator.onLine,
      reachApp,
      reachInternet,
      onBack: () => {
        harmonia?.wake();
        // What failed meanwhile, on the open page. TanStack Query sends what waited by itself.
        void queryClient.refetchQueries({
          type: "active",
          predicate: (query) => query.state.status === "error",
        });
      },
    });
    setController(created);
    const changed = () => created.browserChanged();
    const stopRequests = onRequestFailed(() => void created.check());
    window.addEventListener("online", changed);
    window.addEventListener("offline", changed);
    if (!navigator.onLine) changed();
    return () => {
      stopRequests();
      window.removeEventListener("online", changed);
      window.removeEventListener("offline", changed);
      created.dispose();
    };
  }, [harmonia, queryClient, store]);

  useEffect(() => {
    if (!harmonia) return;
    const stop = harmonia.watchEdits(({ connection, pending, rejected }) =>
      store.setLive({ live: connection, kept: pending.length, refused: rejected.length }),
    );
    return () => {
      stop();
      store.setLive({ live: "none", kept: 0, refused: 0 });
    };
  }, [harmonia, store]);

  // Changes that TanStack Query holds back while the browser is offline. They are only in memory.
  // Settings that the app saves by itself, such as the tips someone has seen, are nobody's work.
  useEffect(() => {
    const mutations = queryClient.getMutationCache();
    const count = () =>
      store.setInTab(
        mutations
          .getAll()
          .filter(({ state, meta }) => state.isPaused && meta?.isPersonsWork !== false).length,
      );
    count();
    const stop = mutations.subscribe(count);
    const warn = (event: BeforeUnloadEvent) => {
      if (store.lost && store.inTab > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      stop();
      window.removeEventListener("beforeunload", warn);
    };
  }, [queryClient, store]);

  useEffect(() => {
    if (isNextOffline) void controller?.check();
  }, [controller, isNextOffline]);

  useEffect(() => {
    // The page that was opening is here.
    store.closePage();
    return onPageOpening((path) => {
      if (path !== pathname) store.openPage(path, Date.now());
    });
  }, [pathname, store]);

  // The card's pictures can't be loaded once they are needed.
  useEffect(() => {
    void keepScenesInMemory(["offline", "outage", "back"]).catch(() => undefined);
  }, []);

  const [connection, setConnection] = useState<Connection>(() => ({ store, check: () => {} }));
  useEffect(() => {
    if (controller) setConnection({ store, check: () => void controller.check() });
  }, [controller, store]);

  return <ConnectionContext.Provider value={connection}>{children}</ConnectionContext.Provider>;
}

/** Tells the sign that translations on this page stay in the browser until they are sent. */
export function useKeepsStrings(keepsStrings: boolean) {
  const store = useContext(ConnectionContext)?.store;
  useEffect(() => {
    if (!store || !keepsStrings) return;
    store.setCanKeepStrings(true);
    return () => store.setCanKeepStrings(false);
  }, [keepsStrings, store]);
}

/** The connection sign of the app's header. */
export const AppConnectionSign = observer(function AppConnectionSign() {
  // Calls a method of the live connection: the React Compiler would cache its answer.
  "use no memo";
  const connection = useContext(ConnectionContext);
  const harmonia = useHarmoniaReads();
  const projectId = parseProjectRoute(usePathname())?.projectId;
  if (!connection) return null;
  const { store, check } = connection;
  return (
    <ConnectionSign
      state={store.state}
      keeps={{
        strings: store.keepsStrings,
        queries: Boolean(store.state && projectId && harmonia?.canEditQueries(projectId)),
      }}
      statusPageUrl={statusUrl}
      onTryAgain={check}
    />
  );
});

/**
 * Covers the open page while another one can't open. The page stays as it was behind it, with what
 * the person typed, so they can go back to it.
 */
export const ConnectionGate = observer(function ConnectionGate({
  navigationGroups = [],
  children,
}: {
  /** Gives the page the name it has in the menu. */
  navigationGroups?: readonly NavigationGroup[];
  children: ReactNode;
}) {
  const connection = useContext(ConnectionContext);
  const router = useRouter();
  const store = connection?.store;
  const waitingPage = store?.waitingPage ?? null;
  // Next.js says that it can't get the page. A page it still has opens as usual.
  const isWaiting = useOffline() && waitingPage !== null;
  const path = stripAppLocalePrefix(waitingPage ?? "");
  const pageName = navigationGroups
    .flatMap(({ items }) => items)
    .find(({ href }) => stripAppLocalePrefix(href) === path)?.label;

  return (
    <>
      <Box display={isWaiting ? "none" : "contents"}>{children}</Box>
      {isWaiting && connection && store?.lost ? (
        <ConnectionPage
          reason={store.lost.reason}
          pageName={pageName}
          kept={store.kept}
          inTab={store.inTab}
          statusPageUrl={statusUrl}
          onTryAgain={connection.check}
          onGoBack={() => {
            // Opening the current page takes the place of the one that waits.
            router.replace(`${window.location.pathname}${window.location.search}`);
            store.closePage();
          }}
        />
      ) : null}
    </>
  );
});

/** Stands in for a page that failed to load, when the connection is the reason. */
export const ConnectionLostPage = observer(function ConnectionLostPage({
  onBack,
  otherwise,
}: {
  /** The connection is back, so the page can load. */
  onBack: () => void;
  /** Shown when the page failed for another reason. */
  otherwise: ReactNode;
}) {
  const connection = useContext(ConnectionContext);
  const store = connection?.store;
  const check = connection?.check;
  // A page can fail on our servers before this browser notices anything.
  useEffect(() => check?.(), [check]);
  const lost = store?.lost ?? null;
  const [wasLost, setWasLost] = useState(false);
  if (lost && !wasLost) setWasLost(true);
  useEffect(() => {
    if (wasLost && !lost) onBack();
    // Once, when the connection comes back.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [wasLost, lost]);
  if (!lost || !store || !check) return otherwise;
  return (
    <ConnectionPage
      reason={lost.reason}
      kept={store.kept}
      inTab={store.inTab}
      statusPageUrl={statusUrl}
      onTryAgain={check}
    />
  );
});
