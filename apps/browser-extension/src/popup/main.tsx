import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

import type { CaptureMode } from "../capture/types";
import { askBackground } from "../messages";
import "../ui.css";

const SCREENSHOTS: { mode: CaptureMode; label: string }[] = [
  { mode: "visible", label: "What you see" },
  { mode: "whole-page", label: "Whole page" },
  { mode: "area", label: "An area" },
  { mode: "element", label: "One element" },
];

function Popup() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shortcut, setShortcut] = useState("");

  useEffect(() => {
    void chrome.commands.getAll().then((commands) => {
      setShortcut(commands.find(({ name }) => name === "capture-preview")?.shortcut ?? "");
    });
  }, []);

  const capture = async (mode: CaptureMode) => {
    setError("");
    setBusy(true);
    const answer = askBackground({ type: "capture", mode });
    if (mode === "area" || mode === "element") {
      // The popup would cover the page and take its clicks.
      window.close();
      return;
    }
    const response = await answer;
    setBusy(false);
    if (response.ok) window.close();
    else setError(response.message);
  };

  return (
    <div class="stack">
      <div class="pair">
        <h1>Capture this page</h1>
        <p>You review it and hide private details before anything is sent.</p>
      </div>
      <button class="primary" disabled={busy} onClick={() => void capture("preview")}>
        {busy ? "Capturing…" : "Capture as a preview"}
      </button>
      {shortcut && <p class="hint">{shortcut} captures without closing open menus.</p>}
      <fieldset disabled={busy}>
        <legend>Or take a screenshot</legend>
        <div class="grid">
          {SCREENSHOTS.map(({ mode, label }) => (
            <button key={mode} onClick={() => void capture(mode)}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <a href="review.html" target="_blank" rel="noreferrer">
        Project and history
      </a>
    </div>
  );
}

render(<Popup />, document.getElementById("root")!);
