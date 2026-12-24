import { useEffect, useState } from "preact/hooks";

import { clearHistory, loadHistory, type HistoryEntry } from "../settings";

export function HistoryList() {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  useEffect(() => {
    void loadHistory().then(setHistory);
  }, []);

  return (
    <section class="group" aria-label="Sent captures">
      <h2>Sent captures</h2>
      {history.length === 0 ? (
        <p class="supporting">Captures you send are listed here, on this computer only.</p>
      ) : (
        <>
          <ul class="strings">
            {history.map((entry) => (
              <li key={entry.at}>
                <span>{entry.name}</span>
                <span class="hint">
                  {entry.mode === "preview" ? "Preview" : "Screenshot"}
                  {entry.updated ? ", updated" : ""} · {entry.strings}{" "}
                  {entry.strings === 1 ? "string" : "strings"} · {entry.project} ·{" "}
                  {new Date(entry.at).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
          <div>
            <button
              onClick={() => {
                void clearHistory();
                setHistory([]);
              }}
            >
              Clear list
            </button>
          </div>
        </>
      )}
    </section>
  );
}
