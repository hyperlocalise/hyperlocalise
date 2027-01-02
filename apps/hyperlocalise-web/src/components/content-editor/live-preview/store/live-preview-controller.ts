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
import {
  LIVE_PREVIEW_CHANNEL,
  LIVE_PREVIEW_VERSION,
  parseLivePreviewHello,
  parseLivePreviewPageMessage,
  type LivePreviewConnectMessage,
  type LivePreviewEditorMessage,
} from "@/lib/visual-context/live-preview-protocol";
import {
  livePreviewNamesLocale,
  livePreviewUrl,
} from "@/packages/projects/setting-editor-behavior/live-preview-sites";

import type { LivePreviewStore } from "./live-preview-store";

export type LivePreviewSessionResult =
  | { ok: true; token: string; expiresInSeconds: number }
  | { ok: false; problem: "notAuthorized" | "unavailable" };

export type LivePreviewDraft = {
  locale: string;
  activeId: string | null;
  texts: { id: string; text: string }[];
};

const WINDOW_NAME = "hyperlocalise-live-preview";
// A window of its own, so the page can stand next to the editor while someone types.
const WINDOW_FEATURES = "popup,width=1200,height=800";
const WINDOW_CHECK_MS = 1_000;
const SLOW_AFTER_MS = 15_000;
const RENEW_RETRY_MS = 30_000;

/**
 * Opens a staging page in its own window and sends it drafts. The page must run the live preview
 * SDK, be on the origin that was opened, name this project, and accept a session the server
 * signed for that origin. Nothing is sent before all of that holds.
 */
export class LivePreviewController {
  private page: { window: Window; origin: string; site: string; locale: string } | null = null;
  private port: MessagePort | null = null;
  /** Counts the pages that greeted the editor, so a late answer to an earlier one is dropped. */
  private greeting = 0;
  private hasGreeted = false;
  private revision = 0;
  private sent = "";
  private windowTimer: ReturnType<typeof setInterval> | undefined;
  private slowTimer: ReturnType<typeof setTimeout> | undefined;
  private renewTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly store: LivePreviewStore,
    private readonly projectId: string,
    private readonly createSession: (origin: string) => Promise<LivePreviewSessionResult>,
  ) {}

  /** Call it from a click, or the browser blocks the window. */
  open(site: string, locale: string) {
    const url = livePreviewUrl(site, locale);
    if (!url) return;
    this.close();
    const opened = window.open(url, WINDOW_NAME, WINDOW_FEATURES);
    if (!opened) {
      this.store.end("popupBlocked");
      return;
    }
    opened.focus();
    this.page = { window: opened, origin: url.origin, site, locale };
    this.hasGreeted = false;
    window.addEventListener("message", this.onWindowMessage);
    window.addEventListener("pagehide", this.close);
    this.windowTimer = setInterval(() => {
      if (opened.closed) this.end(this.hasGreeted ? "windowClosed" : "windowLost");
    }, WINDOW_CHECK_MS);
    this.store.waitForPage();
    this.waitForAnswer();
  }

  /** Gives the page its own text back and ends the session. The window stays open. */
  close = () => {
    if (this.page) this.end(null);
  };

  focus = () => this.page?.window.focus();

  /** A page opened for one language is not a preview of another. */
  changeLocale(locale: string) {
    if (this.page && this.page.locale !== locale && livePreviewNamesLocale(this.page.site)) {
      this.close();
    }
  }

  show(draft: LivePreviewDraft) {
    if (!this.port || this.store.status !== "connected") return;
    const key = JSON.stringify(draft);
    if (key === this.sent) return;
    this.sent = key;
    this.revision += 1;
    this.store.sendDraft(draft.activeId);
    this.post({ type: "texts", revision: this.revision, ...draft });
  }

  private readonly onWindowMessage = (event: MessageEvent) => {
    const page = this.page;
    if (!page || event.source !== page.window || event.origin !== page.origin) return;
    const hello = parseLivePreviewHello(event.data);
    if (!hello) return;
    this.hasGreeted = true;
    this.dropPort();
    if (hello.version !== LIVE_PREVIEW_VERSION) {
      this.store.refusePage("otherVersion");
    } else if (hello.projectId !== this.projectId) {
      this.store.refusePage("otherProject");
    } else {
      void this.connect(page.window, page.origin);
    }
  };

  private async connect(target: Window, origin: string) {
    const greeting = this.greeting;
    clearTimeout(this.slowTimer);
    this.store.connect();
    const session = await this.createSession(origin);
    if (greeting !== this.greeting) return;
    if (!session.ok) {
      this.store.refusePage(session.problem);
      return;
    }
    const channel = new MessageChannel();
    this.port = channel.port1;
    this.revision = 0;
    this.sent = "";
    channel.port1.onmessage = (event) => this.onPortMessage(channel.port1, event.data);
    const message: LivePreviewConnectMessage = {
      channel: LIVE_PREVIEW_CHANNEL,
      version: LIVE_PREVIEW_VERSION,
      type: "connect",
      projectId: this.projectId,
      token: session.token,
    };
    // The browser delivers it only when the window still shows a page of this origin.
    target.postMessage(message, origin, [channel.port2]);
    this.renewIn((session.expiresInSeconds * 1_000) / 2, origin);
  }

  private onPortMessage(port: MessagePort, data: unknown) {
    if (port !== this.port) return;
    const message = parseLivePreviewPageMessage(data);
    switch (message?.type) {
      case "ready":
        this.store.finishConnecting();
        return;
      case "refused":
        this.dropPort();
        this.store.refusePage(message.reason === "unauthorized" ? "notAuthorized" : "unavailable");
        return;
      case "strings":
        if (this.store.status === "connected") this.store.showStrings(message.strings);
        return;
      case "layout":
        if (message.revision === this.revision) this.store.showLayout(message);
        return;
      case "bye":
        // The person followed a link or loaded the page again: its next page says hello.
        this.dropPort();
        this.store.waitForPage();
        this.waitForAnswer();
    }
  }

  private renewIn(delayMs: number, origin: string) {
    clearTimeout(this.renewTimer);
    this.renewTimer = setTimeout(() => void this.renew(origin), delayMs);
  }

  private async renew(origin: string) {
    const port = this.port;
    const session = await this.createSession(origin);
    if (!port || port !== this.port) return;
    if (session.ok) {
      this.post({ type: "renew", token: session.token });
      this.renewIn((session.expiresInSeconds * 1_000) / 2, origin);
    } else if (session.problem === "notAuthorized") {
      this.end("notAuthorized");
    } else {
      this.renewIn(RENEW_RETRY_MS, origin);
    }
  }

  private waitForAnswer() {
    clearTimeout(this.slowTimer);
    this.slowTimer = setTimeout(() => this.store.markSlow(), SLOW_AFTER_MS);
  }

  private end(problem: Parameters<LivePreviewStore["end"]>[0]) {
    this.post({ type: "disconnect" });
    this.dropPort();
    clearInterval(this.windowTimer);
    clearTimeout(this.slowTimer);
    window.removeEventListener("message", this.onWindowMessage);
    window.removeEventListener("pagehide", this.close);
    this.page = null;
    this.store.end(problem);
  }

  private dropPort() {
    this.greeting += 1;
    clearTimeout(this.renewTimer);
    if (!this.port) return;
    this.port.onmessage = null;
    this.port.close();
    this.port = null;
  }

  private post(message: LivePreviewEditorMessage) {
    this.port?.postMessage(message);
  }
}
