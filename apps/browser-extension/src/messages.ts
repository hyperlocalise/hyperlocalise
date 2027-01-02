import type { Capture, CaptureMode } from "./capture/types";

export type BackgroundRequest =
  | { type: "capture"; mode: CaptureMode }
  | { type: "capture-again"; tabId: number }
  /** Hands a capture to its review page, once. */
  | { type: "take"; id: string };

export type BackgroundResponse = { ok: true; capture?: Capture } | { ok: false; message: string };

export function askBackground(request: BackgroundRequest): Promise<BackgroundResponse> {
  return chrome.runtime.sendMessage<BackgroundRequest, BackgroundResponse>(request);
}
