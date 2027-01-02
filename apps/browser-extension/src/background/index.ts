import type { Capture, CaptureMode } from "../capture/types";
import type { BackgroundRequest, BackgroundResponse } from "../messages";

import { CaptureError, captureTab } from "./capture-tab";

/**
 * Finished captures wait here until their review page asks for them. They are private pages, so
 * they are only ever in memory: closing the review page, or Chrome, forgets them.
 */
const waiting = new Map<string, Capture>();

function errorMessage(error: unknown): string {
  return error instanceof CaptureError
    ? error.message
    : "This page could not be captured. Reload it and try again.";
}

async function captureAndReview(mode: CaptureMode): Promise<BackgroundResponse> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab) return { ok: false, message: "Open the page you want to capture first." };
  await chrome.action.setBadgeText({ text: "…" });
  await chrome.action.setTitle({ title: "" });
  try {
    const capture = await captureTab(tab, mode);
    if (!capture) return { ok: true };
    waiting.set(capture.id, capture);
    await chrome.tabs.create({
      url: chrome.runtime.getURL(`review.html?capture=${capture.id}`),
      index: tab.index + 1,
      ...(tab.id === undefined ? {} : { openerTabId: tab.id }),
    });
    return { ok: true };
  } catch (error) {
    console.error("Capture failed", error);
    return { ok: false, message: errorMessage(error) };
  } finally {
    await chrome.action.setBadgeText({ text: "" });
  }
}

/** Captures the page again after the person allowed more of its files to be read. */
async function captureAgain(
  tabId: number,
  reviewTabId: number | undefined,
): Promise<BackgroundResponse> {
  try {
    const tab = await chrome.tabs.update(tabId, { active: true });
    if (!tab) throw new CaptureError("The page was closed. Open it and capture it again.");
    const capture = await captureTab(tab, "preview");
    return capture ? { ok: true, capture } : { ok: false, message: errorMessage(null) };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  } finally {
    if (reviewTabId !== undefined) await chrome.tabs.update(reviewTabId, { active: true });
  }
}

async function answer(
  request: BackgroundRequest,
  sender: chrome.runtime.MessageSender,
): Promise<BackgroundResponse> {
  switch (request.type) {
    case "capture":
      return captureAndReview(request.mode);
    case "capture-again":
      return captureAgain(request.tabId, sender.tab?.id);
    case "take": {
      const capture = waiting.get(request.id);
      waiting.delete(request.id);
      return capture ? { ok: true, capture } : { ok: false, message: "gone" };
    }
  }
}

chrome.runtime.onMessage.addListener((request: BackgroundRequest, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return false;
  void answer(request, sender).then(respond);
  return true;
});

chrome.commands.onCommand.addListener((command) => {
  void captureAndReview(command === "capture-screenshot" ? "visible" : "preview").then(
    async (response) => {
      if (response.ok) return;
      // No popup is open to say it, so the button does.
      await chrome.action.setBadgeText({ text: "!" });
      await chrome.action.setTitle({ title: response.message });
    },
  );
});

// The API key is in local storage; scripts injected into pages never need it.
void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
