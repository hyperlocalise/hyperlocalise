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
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAccessToken } from "@workos-inc/authkit-nextjs/components";

import { env } from "@/lib/env";

import { ScopeKind, ScopeSchema } from "./gen/harmonia/v1/subscribe_pb";
import { HarmoniaClient, type EditsState, type ScopePeer, type ScopeView } from "./harmonia-client";
import { HARMONIA_DATABASE, IndexedDbReplica, MAX_WEB_ROWS_BYTES } from "./indexed-db-replica";
import type { EditContext, EditIntent, Outcome, Owner, Pending } from "./replica";
import { clearSavedEdits, clearSavedRows, hasSignedOut, onSignOut } from "./saved-rows";
import { tokenSubject } from "./token-subject";

/** The sync service, apps/harmonia. It is not go-svc. */
const DEFAULT_HARMONIA_BASE_URL = "https://harmonia.hyperlocalise.com";
/** Sent to the gateway, which can refuse versions it no longer supports. */
const WEB_CLIENT_VERSION = "0.1.0";

export type HarmoniaScopeInput = {
  projectId: string;
  branch: string;
  fileId: string;
  locale: string;
  /**
   * A part of the file, for one too large to follow whole: its activity, or up to
   * {@link MAX_SCOPE_STRINGS} of its strings. Edits and the focus go with the activity.
   */
  part?: "activity" | { keyIds: readonly string[] };
};

function partFields(part: HarmoniaScopeInput["part"]) {
  if (part === undefined) return {};
  if (part === "activity") return { kind: ScopeKind.FILE_ACTIVITY };
  // Everyone who follows the same strings has to name them in the same order.
  return { kind: ScopeKind.FILE_STRINGS, keyIds: [...new Set(part.keyIds)].sort() };
}

export type HarmoniaFocusInput = { scope: HarmoniaScopeInput; keyId: string; editing: boolean };

/** The lists that say when they changed, by the id that the service gives them. */
const LIST_SCOPES = {
  projects: ScopeKind.WORKSPACE_PROJECTS,
  /** Of one project. */
  files: ScopeKind.PROJECT_FILES,
  /** How much of one project's files is translated. */
  progress: ScopeKind.PROJECT_PROGRESS,
  /** All of the workspace's. Vendors may not follow it. */
  tasks: ScopeKind.WORKSPACE_TASKS,
  /** Those that this person has, can take, or manages for their vendor team. */
  "person-tasks": ScopeKind.PERSON_TASKS,
  guidelines: ScopeKind.WORKSPACE_GUIDELINES,
};
export type FollowedList =
  | { list: "files" | "progress"; projectId: string }
  | { list: Exclude<keyof typeof LIST_SCOPES, "files" | "progress"> };

/** A job or query that someone has open. */
export type OpenItem = { kind: "job" | "query"; projectId: string; id: string };

export type HarmoniaReads = {
  owner: Owner;
  /** The person's name as others see it, or "" when they have not set one. */
  userName: string;
  /** Follows one file in one locale, or a part of it. The connection opens with the first thing that is followed. */
  subscribe: (
    scope: HarmoniaScopeInput,
    listener: (view: ScopeView) => void,
    /** Called with the other people in the scope whenever they move. */
    onPeers?: (peers: readonly ScopePeer[]) => void,
  ) => () => void;
  /** Follows the status of a project's jobs, QA scans and source file imports. */
  subscribeToStatus: (projectId: string, listener: (view: ScopeView) => void) => () => void;
  /** Follows a project's queries, with their column values, and the replies to them. */
  subscribeToQueries: (projectId: string, listener: (view: ScopeView) => void) => () => void;
  /** Follows the approved terms and accepted words that apply to a project in one locale. */
  subscribeToLanguage: (
    projectId: string,
    locale: string,
    listener: (view: ScopeView) => void,
  ) => () => void;
  /** Follows whether a list that REST answers changed. */
  subscribeToList: (list: FollowedList, listener: (view: ScopeView) => void) => () => void;
  /** Whether {@link editQueries} can take an edit now. When it cannot, save over REST. */
  canEditQueries: (projectId: string) => boolean;
  /** Queues an edit to a project's queries, as {@link edit} does. */
  editQueries: (projectId: string, intent: EditIntent, context?: EditContext) => Promise<string>;
  /**
   * Tells the others that this person has a job or query open, and calls back with who else has it
   * open. It takes the focus, so an editor cannot be open at the same time.
   */
  openItem: (
    item: OpenItem,
    onPeers: (peers: readonly ScopePeer[]) => void,
  ) => { setEditing: (editing: boolean) => void; close: () => void };
  /** Tells the others which string this person is on, or that they left it. */
  setFocus: (focus: HarmoniaFocusInput | null) => void;
  /**
   * Queues an edit and shows it at once. Resolves with its id when the browser has stored it, and
   * rejects when the browser cannot store it.
   */
  edit: (scope: HarmoniaScopeInput, intent: EditIntent, context?: EditContext) => Promise<string>;
  /** Forgets refused edits the person has dealt with. */
  dismiss: (mutationIds: readonly string[]) => Promise<void>;
  /** The person's own edits in every file. Calls back at once when they are known. */
  watchEdits: (listener: (state: EditsState) => void) => () => void;
  /** Tries to connect now instead of after the usual wait. */
  wake: () => void;
  /** Calls back with the server's answer to an edit, before any scope shows it. */
  onSettled: (listener: SettledListener) => () => void;
};
type SettledListener = (edit: Pending, outcome: Outcome) => void;

const HarmoniaContext = createContext<HarmoniaReads | null>(null);

const HarmoniaOffContext = createContext<Owner | null>(null);

/** The signed-in person in a workspace without Harmonia, or null in one that has it. */
export const useHarmoniaOffOwner = () => useContext(HarmoniaOffContext);

/** Live reads for the signed-in person, or null when the workspace does not have them. */
export const useHarmoniaReads = () => useContext(HarmoniaContext);

type ConnectionProps = {
  /** Our own ids for the person and the workspace. */
  userId: string;
  organizationId: string;
  /** Shown on the person's own comments until the server has them. Never an email address. */
  userName?: string;
  /** The person's id in the access token. */
  sessionUserId: string;
};

/** Gives the page Harmonia when the workspace has it. Otherwise nothing connects or loads. */
export function HarmoniaProvider({
  enabled,
  children,
  ...connection
}: ConnectionProps & { enabled: boolean; children: ReactNode }) {
  const [reads, setReads] = useState<HarmoniaReads | null>(null);
  const { userId, organizationId } = connection;
  const offOwner = useMemo(
    () => (enabled ? null : { userId, organizationId }),
    [enabled, userId, organizationId],
  );
  // What an earlier person, or this one in another workspace, left in this browser.
  useEffect(() => {
    void clearSavedRows({ userId, organizationId }).catch(() => {});
    void clearSavedEdits({ userId }).catch(() => {});
  }, [userId, organizationId]);
  return (
    <HarmoniaOffContext.Provider value={offOwner}>
      <HarmoniaContext.Provider value={reads}>
        {enabled ? <HarmoniaConnection {...connection} onReads={setReads} /> : null}
        {children}
      </HarmoniaContext.Provider>
    </HarmoniaOffContext.Provider>
  );
}

/** Owns the page's one Harmonia client: opened on first use, closed with the workspace. */
function HarmoniaConnection({
  userId,
  userName = "",
  sessionUserId,
  organizationId,
  onReads: setReads,
}: ConnectionProps & { onReads: (reads: HarmoniaReads | null) => void }) {
  const { getAccessToken, refresh } = useAccessToken();
  const tokens = useRef({ getAccessToken, refresh });
  useEffect(() => {
    tokens.current = { getAccessToken, refresh };
  }, [getAccessToken, refresh]);

  useEffect(() => {
    const owner = { userId, organizationId };
    let client: HarmoniaClient | undefined;
    let signedOut = false;
    let edits: EditsState | undefined;
    const editsListeners = new Set<(state: EditsState) => void>();
    const settledListeners = new Set<SettledListener>();
    const settled: SettledListener = (edit, outcome) => {
      for (const listener of settledListeners) listener(edit, outcome);
    };
    const connected = () => {
      if (client) return client;
      client = new HarmoniaClient({
        owner,
        version: WEB_CLIENT_VERSION,
        baseUrl: env.NEXT_PUBLIC_HARMONIA_BASE_URL ?? DEFAULT_HARMONIA_BASE_URL,
        replica: new IndexedDbReplica(HARMONIA_DATABASE, {
          maxBytes: MAX_WEB_ROWS_BYTES,
          hasEnded: hasSignedOut,
        }),
        session: async (renew) => {
          const token = await (renew ? tokens.current.refresh() : tokens.current.getAccessToken());
          // Another tab can sign in as someone else, which changes this tab's token too.
          const signedIn = token ? tokenSubject(token) === sessionUserId : true;
          return { token: token ?? "", organizationId, userId: signedIn ? userId : "" };
        },
        // Reads fall back to REST through each scope's status, and `onEdits` says when edits wait.
        onError: () => {},
        onRejected: (edit, rejection) => settled(edit, { rejection }),
        onApplied: (edit, version) => settled(edit, { version }),
        onEdits: (state) => {
          edits = state;
          for (const listener of editsListeners) listener(state);
        },
      });
      if (signedOut) client.close();
      else void client.start().catch(() => {});
      return client;
    };
    const toScope = ({ part, ...scope }: HarmoniaScopeInput) =>
      create(ScopeSchema, { organizationId, ...scope, ...partFields(part) });
    const projectScope = (projectId: string, kind: ScopeKind) =>
      create(ScopeSchema, { organizationId, projectId, kind });
    const queriesScope = (projectId: string) =>
      create(ScopeSchema, {
        organizationId,
        projectId,
        kind: ScopeKind.PROJECT_QUERIES,
        recentQueries: true,
      });
    let openedItem: OpenItem | undefined;
    // Edits left from an earlier visit are sent without waiting for the editor to open.
    let disposed = false;
    if (typeof indexedDB !== "undefined") {
      void new IndexedDbReplica(HARMONIA_DATABASE, { hasEnded: hasSignedOut })
        .queue(owner)
        .then(({ edits: unsent }) => {
          if (!disposed && unsent.length > 0) connected();
        })
        .catch(() => {});
    }
    const wake = () => client?.wake();
    setReads({
      owner,
      userName,
      subscribe: (scope, listener, onPeers) =>
        connected().subscribe(toScope(scope), listener, onPeers),
      subscribeToStatus: (projectId, listener) =>
        connected().subscribe(projectScope(projectId, ScopeKind.PROJECT_STATUS), listener),
      subscribeToQueries: (projectId, listener) =>
        connected().subscribe(queriesScope(projectId), listener),
      subscribeToLanguage: (projectId, locale, listener) =>
        connected().subscribe(
          create(ScopeSchema, {
            organizationId,
            projectId,
            locale,
            kind: ScopeKind.LANGUAGE_RESOURCES,
          }),
          listener,
        ),
      subscribeToList: (followed, listener) =>
        connected().subscribe(
          create(ScopeSchema, {
            organizationId,
            kind: LIST_SCOPES[followed.list],
            ...("projectId" in followed ? { projectId: followed.projectId } : {}),
            ...(followed.list === "person-tasks" ? { userId } : {}),
          }),
          listener,
        ),
      canEditQueries: (projectId) => client?.canEdit(queriesScope(projectId)) ?? false,
      editQueries: (projectId, intent, context) =>
        connected().edit(queriesScope(projectId), intent, context),
      openItem: (item, onPeers) => {
        const scope =
          item.kind === "query"
            ? queriesScope(item.projectId)
            : projectScope(item.projectId, ScopeKind.PROJECT_STATUS);
        const unsubscribe = connected().subscribe(
          scope,
          () => {},
          (peers) => onPeers(peers.filter(({ keyId }) => keyId === item.id)),
        );
        const focus = (editing: boolean) => client?.setFocus({ scope, keyId: item.id, editing });
        openedItem = item;
        focus(false);
        return {
          setEditing: (editing) => {
            if (openedItem === item) focus(editing);
          },
          close: () => {
            // The next page may have opened its own item already.
            if (openedItem === item) {
              openedItem = undefined;
              client?.setFocus(null);
            }
            unsubscribe();
          },
        };
      },
      setFocus: (focus) => client?.setFocus(focus && { ...focus, scope: toScope(focus.scope) }),
      edit: (scope, intent, context) => connected().edit(toScope(scope), intent, context),
      dismiss: async (mutationIds) => client?.dismiss(mutationIds),
      watchEdits: (listener) => {
        editsListeners.add(listener);
        if (edits) listener(edits);
        return () => editsListeners.delete(listener);
      },
      wake,
      onSettled: (listener) => {
        settledListeners.add(listener);
        return () => settledListeners.delete(listener);
      },
    });
    window.addEventListener("online", wake);
    const stopSignOut = onSignOut(() => {
      signedOut = true;
      client?.close();
    });
    return () => {
      disposed = true;
      window.removeEventListener("online", wake);
      stopSignOut();
      client?.close();
      setReads(null);
    };
  }, [organizationId, sessionUserId, setReads, userId, userName]);

  return null;
}
