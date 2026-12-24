import { useCallback, useEffect, useRef, useState } from "preact/hooks";

import { PANEL_PORT, type FromPage, type LiveText, type ToPage } from "./protocol";

type Connection = "connecting" | "connected" | "lost";

/** The website's tab: the texts on it, and a way to talk to it. */
export function useLivePage(tabId: number, onPick: (id: number) => void) {
  const [texts, setTexts] = useState<LiveText[]>([]);
  const [connection, setConnection] = useState<Connection>("connecting");
  const port = useRef<chrome.runtime.Port | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    let closed = false;
    const connect = async () => {
      if (port.current || closed) return;
      try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ["capture-page.js"] });
      } catch {
        // Another website than the one the person opened the panel on.
        if (!closed) setConnection("lost");
        return;
      }
      if (port.current || closed) return;
      const opened = chrome.tabs.connect(tabId, { name: PANEL_PORT });
      port.current = opened;
      opened.onMessage.addListener((message: FromPage) => {
        if (message.type === "texts") setTexts(message.texts);
        else pick.current(message.id);
      });
      opened.onDisconnect.addListener(() => {
        if (port.current === opened) port.current = null;
        setTexts([]);
        setConnection("connecting");
      });
      setConnection("connected");
    };
    const onUpdated = (id: number, change: { status?: string }) => {
      if (id === tabId && change.status === "complete") void connect();
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    void connect();
    return () => {
      closed = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      port.current?.disconnect();
      port.current = null;
    };
  }, [tabId]);

  const tell = useCallback((message: ToPage) => port.current?.postMessage(message), []);
  return { texts, connection, tell };
}
