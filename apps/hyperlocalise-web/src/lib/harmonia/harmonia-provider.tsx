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
import { create } from "@bufbuild/protobuf";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useAccessToken } from "@workos-inc/authkit-nextjs/components";

import { env } from "@/lib/env";
import { DEFAULT_GO_SVC_BASE_URL } from "@/lib/go-svc/go-svc-request";

import { ScopeSchema } from "./gen/harmonia/v1/subscribe_pb";
import { HarmoniaClient, type ScopePeer, type ScopeView } from "./harmonia-client";
import { IndexedDbReplica } from "./indexed-db-replica";
import type { Owner } from "./replica";
import { tokenSubject } from "./token-subject";

/** Sent to the gateway, which can refuse versions it no longer supports. */
const WEB_CLIENT_VERSION = "0.1.0";

export type HarmoniaScopeInput = {
  projectId: string;
  branch: string;
  fileId: string;
  locale: string;
};

export type HarmoniaFocusInput = { scope: HarmoniaScopeInput; keyId: string; editing: boolean };

export type HarmoniaReads = {
  owner: Owner;
  /** Follows one file in one locale. The connection opens with the first one. */
  subscribe: (
    scope: HarmoniaScopeInput,
    listener: (view: ScopeView) => void,
    /** Called with the other people in the scope whenever they move. */
    onPeers?: (peers: readonly ScopePeer[]) => void,
  ) => () => void;
  /** Tells the others which string this person is on, or that they left it. */
  setFocus: (focus: HarmoniaFocusInput | null) => void;
};

const HarmoniaContext = createContext<HarmoniaReads | null>(null);

/** Live reads for the signed-in person, or null when the workspace does not have them. */
export const useHarmoniaReads = () => useContext(HarmoniaContext);

/** Owns the page's one Harmonia client: opened on first use, closed with the workspace. */
export function HarmoniaProvider({
  enabled,
  userId,
  sessionUserId,
  organizationId,
  children,
}: {
  enabled: boolean;
  /** go-svc's ids for the person and the workspace. */
  userId: string;
  organizationId: string;
  /** The person's id in the access token. */
  sessionUserId: string;
  children: ReactNode;
}) {
  const { getAccessToken, refresh } = useAccessToken();
  const tokens = useRef({ getAccessToken, refresh });
  useEffect(() => {
    tokens.current = { getAccessToken, refresh };
  }, [getAccessToken, refresh]);

  const [reads, setReads] = useState<HarmoniaReads | null>(null);
  useEffect(() => {
    if (!enabled) {
      setReads(null);
      return;
    }
    const owner = { userId, organizationId };
    let client: HarmoniaClient | undefined;
    const connected = () => {
      if (client) return client;
      client = new HarmoniaClient({
        owner,
        version: WEB_CLIENT_VERSION,
        baseUrl: env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_GO_SVC_BASE_URL,
        replica: new IndexedDbReplica(),
        session: async (renew) => {
          const token = await (renew ? tokens.current.refresh() : tokens.current.getAccessToken());
          // Another tab can sign in as someone else, which changes this tab's token too.
          const signedIn = token ? tokenSubject(token) === sessionUserId : true;
          return { token: token ?? "", organizationId, userId: signedIn ? userId : "" };
        },
        // Reads fall back to REST through each scope's status, and nothing is saved here yet.
        onError: () => {},
        onRejected: () => {},
      });
      void client.start().catch(() => {});
      return client;
    };
    const toScope = (scope: HarmoniaScopeInput) =>
      create(ScopeSchema, { organizationId, ...scope });
    setReads({
      owner,
      subscribe: (scope, listener, onPeers) =>
        connected().subscribe(toScope(scope), listener, onPeers),
      setFocus: (focus) => client?.setFocus(focus && { ...focus, scope: toScope(focus.scope) }),
    });
    return () => {
      client?.close();
      setReads(null);
    };
  }, [enabled, organizationId, sessionUserId, userId]);

  return <HarmoniaContext.Provider value={reads}>{children}</HarmoniaContext.Provider>;
}
