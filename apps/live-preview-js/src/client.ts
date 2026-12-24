import {
  CHANNEL,
  MAX_STRINGS,
  parseConnectMessage,
  parseEditorMessage,
  PROTOCOL_VERSION,
  type HelloMessage,
  type PageMessage,
  type RefusedReason,
} from "./protocol";
import {
  ACTIVE_ATTRIBUTE,
  StringRegistry,
  WARNING_ATTRIBUTE,
  type FormatDraft,
  type StringReference,
} from "./registry";

export const DEFAULT_EDITOR_ORIGIN = "https://www.hyperlocalise.com";
export const DEFAULT_API_URL = "https://api.hyperlocalise.com";
export const DEFAULT_KEY_ATTRIBUTE = "data-i18n-key";
export const DEFAULT_SOURCE_PATH_ATTRIBUTE = "data-i18n-source-path";

const VERIFY_PATH = "/v1/live-preview/verify";
const VERIFY_TIMEOUT_MS = 10_000;
/** Wait for a pause in typing before laying the page out twice. */
const LAYOUT_DELAY_MS = 200;
/** How long a layout check waits for fonts before it measures anyway. */
const FONT_TIMEOUT_MS = 3_000;
const STRINGS_DELAY_MS = 50;
const EDITOR_CHECK_MS = 1_000;
/** A session is never trusted for longer than this, whatever the server says. */
const MAX_SESSION_MS = 60 * 60 * 1_000;

export type LivePreviewStatus = "idle" | "connecting" | "connected" | "stopped";

export interface LivePreviewOptions {
  /** The Hyperlocalise project whose drafts this page may show. */
  projectId: string;
  /** The attribute that names an element's string key. Defaults to `data-i18n-key`. */
  keyAttribute?: string;
  /** The attribute that names the file of the keys inside it. Defaults to `data-i18n-source-path`. */
  sourcePathAttribute?: string;
  /** Turns a draft into the text the page shows. Without it, drafts show as they are written. */
  format?: FormatDraft;
  onStatusChange?: (status: LivePreviewStatus) => void;
  /** Where the Hyperlocalise content editor runs. */
  editorOrigin?: string;
  /** Where sessions are checked. */
  apiUrl?: string;
}

export interface LivePreview {
  readonly status: LivePreviewStatus;
  /**
   * Names the string an element shows, for elements that cannot carry the key attribute.
   * Returns a function that forgets it.
   */
  register: (element: Element, reference: StringReference) => () => void;
  /** Gives the page its own text back and ends the preview for good. */
  stop: () => void;
}

interface Session {
  port: MessagePort;
  revision: number;
}

type Verification = { ok: true; lifetimeMs: number } | { ok: false; reason: RefusedReason };

const HIGHLIGHT_CSS =
  `[${ACTIVE_ATTRIBUTE}]{outline:2px solid rgb(22 163 74)!important;outline-offset:2px!important}` +
  `[${WARNING_ATTRIBUTE}]{outline:3px dashed rgb(217 119 6)!important}`;

/**
 * Lets the Hyperlocalise content editor show drafts on this page. Without an editor that opened
 * the page it does nothing: no request, no change and no listener on the page's content.
 *
 * The page accepts drafts only from the window that opened it, on the editor's own origin, with a
 * session that the server confirms for this project and this page's origin.
 */
export function startLivePreview(options: LivePreviewOptions): LivePreview {
  if (!options.projectId) throw new Error("startLivePreview needs a projectId");
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { status: "idle", register: () => () => {}, stop: () => {} };
  }
  const connection = new Connection(window, options);
  connection.start();
  return connection;
}

class Connection implements LivePreview {
  status: LivePreviewStatus = "idle";
  private readonly editorOrigin: string;
  private readonly apiUrl: string;
  private readonly registry: StringRegistry;
  private session: Session | null = null;
  /** Counts connection attempts, so a reply to an earlier one is dropped. */
  private attempt = 0;
  private sheet: CSSStyleSheet | null = null;
  private expiryTimer: ReturnType<typeof setTimeout> | undefined;
  private editorTimer: ReturnType<typeof setInterval> | undefined;
  private stringsTimer: ReturnType<typeof setTimeout> | undefined;
  private layoutTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly view: Window,
    private readonly options: LivePreviewOptions,
  ) {
    this.editorOrigin = new URL(options.editorOrigin ?? DEFAULT_EDITOR_ORIGIN).origin;
    this.apiUrl = (options.apiUrl ?? DEFAULT_API_URL).replace(/\/+$/, "");
    this.registry = new StringRegistry(view.document, {
      keyAttribute: options.keyAttribute ?? DEFAULT_KEY_ATTRIBUTE,
      sourcePathAttribute: options.sourcePathAttribute ?? DEFAULT_SOURCE_PATH_ATTRIBUTE,
      format: options.format,
      onStringsChange: () => this.sendStringsSoon(),
      onPageChange: () => this.checkLayoutSoon(),
    });
  }

  start() {
    if (!this.opener()) return;
    this.view.addEventListener("message", this.onWindowMessage);
    this.view.addEventListener("pagehide", this.onPageHide);
    this.view.addEventListener("pageshow", this.onPageShow);
    this.sayHello();
  }

  register = (element: Element, reference: StringReference) =>
    this.registry.register(element, reference);

  stop = () => {
    if (this.status === "stopped") return;
    this.view.removeEventListener("message", this.onWindowMessage);
    this.view.removeEventListener("pagehide", this.onPageHide);
    this.view.removeEventListener("pageshow", this.onPageShow);
    this.disconnect({ tellEditor: true });
    this.setStatus("stopped");
  };

  private opener(): Window | null {
    const opener = this.view.opener as Window | null;
    return opener && !opener.closed ? opener : null;
  }

  private sayHello() {
    const hello: HelloMessage = {
      channel: CHANNEL,
      version: PROTOCOL_VERSION,
      type: "hello",
      projectId: this.options.projectId,
    };
    // The browser delivers it only when the opener is on the editor's origin.
    this.opener()?.postMessage(hello, this.editorOrigin);
  }

  private readonly onWindowMessage = (event: MessageEvent) => {
    if (event.origin !== this.editorOrigin || event.source !== this.opener()) return;
    const message = parseConnectMessage(event.data);
    const port = event.ports[0];
    if (!message || !port || event.ports.length !== 1) return;
    if (message.projectId !== this.options.projectId) {
      port.close();
      return;
    }
    void this.connect(port, message.token);
  };

  private readonly onPageHide = () => this.disconnect({ tellEditor: true });

  private readonly onPageShow = (event: PageTransitionEvent) => {
    // Back from the back/forward cache: the page runs on, without a session.
    if (event.persisted) this.sayHello();
  };

  private async connect(port: MessagePort, token: string) {
    this.disconnect({ tellEditor: true });
    this.attempt += 1;
    const attempt = this.attempt;
    this.setStatus("connecting");
    const verification = await this.verify(token);
    if (attempt !== this.attempt) {
      port.close();
      return;
    }
    if (!verification.ok) {
      post(port, { type: "refused", reason: verification.reason });
      port.close();
      this.setStatus("idle");
      return;
    }
    this.session = { port, revision: 0 };
    port.onmessage = (event) => this.onPortMessage(port, event.data);
    this.expireIn(verification.lifetimeMs);
    this.editorTimer = setInterval(() => {
      if (!this.opener()) this.disconnect({ tellEditor: false });
    }, EDITOR_CHECK_MS);
    this.view.addEventListener("resize", this.onResize);
    this.addHighlight();
    this.setStatus("connected");
    post(port, { type: "ready" });
    this.registry.start();
    // Also when the page shows no strings, so the editor can say so.
    this.sendStringsSoon();
  }

  private onPortMessage(port: MessagePort, data: unknown) {
    const session = this.session;
    if (!session || session.port !== port) return;
    const message = parseEditorMessage(data);
    if (!message) return;
    switch (message.type) {
      case "disconnect":
        this.disconnect({ tellEditor: false });
        return;
      case "renew":
        void this.renew(session, message.token);
        return;
      case "texts":
        if (message.revision <= session.revision) return;
        session.revision = message.revision;
        this.registry.show({
          locale: message.locale,
          activeId: message.activeId,
          texts: new Map(message.texts.map(({ id, text }) => [id, text])),
        });
        this.checkLayoutSoon();
    }
  }

  private async renew(session: Session, token: string) {
    const verification = await this.verify(token);
    if (this.session !== session) return;
    if (verification.ok) {
      this.expireIn(verification.lifetimeMs);
    } else if (verification.reason === "unauthorized") {
      post(session.port, { type: "refused", reason: "unauthorized" });
      this.disconnect({ tellEditor: false });
    }
    // When the server can't be reached, the session runs until it expires.
  }

  /** Asks the server whether the token is for this project and this page's origin. */
  private async verify(token: string): Promise<Verification> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);
    try {
      const response = await fetch(`${this.apiUrl}${VERIFY_PATH}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.status === 401 || response.status === 403) {
        return { ok: false, reason: "unauthorized" };
      }
      if (!response.ok) return { ok: false, reason: "unavailable" };
      const session = ((await response.json()) as { livePreviewSession?: unknown } | null)
        ?.livePreviewSession as
        | { projectId?: unknown; origin?: unknown; expiresInSeconds?: unknown }
        | undefined;
      if (
        session?.projectId !== this.options.projectId ||
        session.origin !== this.view.location.origin ||
        typeof session.expiresInSeconds !== "number" ||
        !(session.expiresInSeconds > 0)
      ) {
        return { ok: false, reason: "unauthorized" };
      }
      return { ok: true, lifetimeMs: Math.min(session.expiresInSeconds * 1_000, MAX_SESSION_MS) };
    } catch {
      return { ok: false, reason: "unavailable" };
    } finally {
      clearTimeout(timer);
    }
  }

  private expireIn(lifetimeMs: number) {
    clearTimeout(this.expiryTimer);
    this.expiryTimer = setTimeout(() => this.disconnect({ tellEditor: true }), lifetimeMs);
  }

  /** Ends the session and gives the page its own text back. The page can be connected again. */
  private disconnect({ tellEditor }: { tellEditor: boolean }) {
    this.attempt += 1;
    clearTimeout(this.expiryTimer);
    clearInterval(this.editorTimer);
    clearTimeout(this.stringsTimer);
    clearTimeout(this.layoutTimer);
    this.stringsTimer = undefined;
    this.view.removeEventListener("resize", this.onResize);
    const session = this.session;
    this.session = null;
    if (session) {
      if (tellEditor) post(session.port, { type: "bye" });
      session.port.onmessage = null;
      session.port.close();
      this.registry.stop();
      this.removeHighlight();
    }
    if (this.status !== "stopped") this.setStatus("idle");
  }

  private sendStringsSoon() {
    if (!this.session || this.stringsTimer !== undefined) return;
    this.stringsTimer = setTimeout(() => {
      this.stringsTimer = undefined;
      if (!this.session) return;
      post(this.session.port, {
        type: "strings",
        strings: this.registry.list().slice(0, MAX_STRINGS),
      });
    }, STRINGS_DELAY_MS);
  }

  private readonly onResize = () => this.checkLayoutSoon();

  private checkLayoutSoon() {
    const session = this.session;
    if (!session) return;
    clearTimeout(this.layoutTimer);
    this.layoutTimer = setTimeout(() => void this.checkLayout(session), LAYOUT_DELAY_MS);
  }

  private async checkLayout(session: Session) {
    const { revision } = session;
    const { fonts } = this.view.document;
    if (fonts?.status === "loading") {
      await Promise.race([
        fonts.ready.catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, FONT_TIMEOUT_MS)),
      ]);
    }
    // A later draft gets its own check.
    if (this.session !== session || session.revision !== revision) return;
    const result = this.registry.checkLayout();
    if (!result) return;
    post(session.port, {
      type: "layout",
      revision,
      id: result.id,
      viewportWidth: this.view.innerWidth,
      counts: result.counts,
    });
  }

  // A constructed stylesheet also works on pages whose policy refuses inline styles.
  private addHighlight() {
    const { document: doc } = this.view;
    if (typeof CSSStyleSheet === "undefined" || !("adoptedStyleSheets" in doc)) return;
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(HIGHLIGHT_CSS);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
      this.sheet = sheet;
    } catch {
      // Older browsers show the drafts without the outline.
    }
  }

  private removeHighlight() {
    const { document: doc } = this.view;
    if (!this.sheet) return;
    doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((sheet) => sheet !== this.sheet);
    this.sheet = null;
  }

  private setStatus(status: LivePreviewStatus) {
    if (this.status === status) return;
    this.status = status;
    this.options.onStatusChange?.(status);
  }
}

function post(port: MessagePort, message: PageMessage) {
  port.postMessage(message);
}
