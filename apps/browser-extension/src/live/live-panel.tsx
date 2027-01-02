import { useEffect, useMemo, useState } from "preact/hooks";

import type { Translation } from "../api/client";
import { ProjectFields } from "../review/project-fields";
import { errorText, useProject } from "../review/use-project";

import { entriesFor, stringsOnPage } from "./strings-on-page";
import { useLivePage } from "./use-live-page";

const NO_TRANSLATIONS: ReadonlyMap<string, Translation> = new Map();
const NO_DRAFTS: ReadonlyMap<string, string> = new Map();
const STATUS_LABELS: Record<Translation["status"], string> = {
  draft: "Draft",
  needs_review: "Needs review",
  approved: "Approved",
  rejected: "Rejected",
};

function withEntry<Value>(map: ReadonlyMap<string, Value>, id: string, value: Value | null) {
  const next = new Map(map);
  if (value === null) next.delete(id);
  else next.set(id, value);
  return next;
}

/** The side panel: the project's strings on the page beside it, and a place to translate them. */
export function LivePanel({ tabId }: { tabId: number }) {
  const project = useProject();
  const { client, settings, change, index } = project;
  const projectId = project.project?.id;
  const locales = project.project?.targetLocales ?? [];
  const locale = locales.includes(settings.targetLocale)
    ? settings.targetLocale
    : (locales[0] ?? "");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [translations, setTranslations] = useState(NO_TRANSLATIONS);
  const [drafts, setDrafts] = useState(NO_DRAFTS);
  const [showTranslations, setShowTranslations] = useState(true);
  const [picking, setPicking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const { texts, connection, tell } = useLivePage(tabId, (id) => {
    const picked = strings.find(({ ids }) => ids.includes(id));
    if (picked) choose(picked.string.id);
  });
  const strings = useMemo(() => stringsOnPage(texts, index), [texts, index]);
  const selected = strings.find(({ string }) => string.id === selectedId) ?? null;

  function choose(id: string) {
    setSelectedId(id);
    setError("");
    setDone("");
  }

  useEffect(() => {
    setTranslations(NO_TRANSLATIONS);
    setDrafts(NO_DRAFTS);
    setError("");
    setDone("");
  }, [client, projectId, locale, index]);

  // Only strings that were not on the page before are asked for.
  const missing = strings
    .filter(({ string }) => !translations.has(string.id))
    .map(({ string }) => string.id)
    .join(" ");
  useEffect(() => {
    if (!client || !projectId || !locale || !missing) return undefined;
    let current = true;
    const wanted = new Set(missing.split(" "));
    const asked = strings.map(({ string }) => string).filter(({ id }) => wanted.has(id));
    client.translations(projectId, locale, asked).then(
      (found) => {
        if (current && found.size > 0) setTranslations((known) => new Map([...known, ...found]));
      },
      (cause: unknown) => current && setError(errorText(cause)),
    );
    return () => {
      current = false;
    };
  }, [client, projectId, locale, missing]);

  const entries = useMemo(
    () => entriesFor(strings, translations, drafts, showTranslations),
    [strings, translations, drafts, showTranslations],
  );
  useEffect(() => {
    if (connection === "connected") tell({ type: "show", entries });
  }, [connection, entries, tell]);
  useEffect(() => {
    if (connection === "connected") tell({ type: "picking", on: picking });
  }, [connection, picking, tell]);
  const selectedIds = selected?.ids.join(" ") ?? "";
  useEffect(() => {
    if (connection !== "connected") return;
    const ids = selectedIds ? selectedIds.split(" ").map(Number) : [];
    tell({ type: "select", ids, scroll: false });
  }, [connection, selectedIds, tell]);

  const saved = selected ? translations.get(selected.string.id) : undefined;
  const draft = (selected && drafts.get(selected.string.id)) ?? saved?.text ?? "";

  const save = async (status: "needs_review" | "approved") => {
    if (!client || !projectId || !selected) return;
    const { id } = selected.string;
    setBusy(true);
    setError("");
    setDone("");
    try {
      const latest = await client.translation(projectId, id, locale);
      if (latest && latest.updatedAt !== saved?.updatedAt && latest.text !== saved?.text) {
        setTranslations((known) => withEntry(known, id, latest));
        // The draft stays, also when it was the text that was loaded before.
        setDrafts((known) => withEntry(known, id, draft));
        throw new Error(
          `Someone else changed this translation to “${latest.text}”. Save again to replace it.`,
        );
      }
      const stored = await client.saveTranslation(projectId, id, locale, { text: draft, status });
      setTranslations((known) => withEntry(known, id, stored));
      setDrafts((known) => withEntry(known, id, null));
      setDone(status === "approved" ? "Saved and approved." : "Saved.");
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main class="panel groups">
      <div class="pair">
        <h1>Translate this page</h1>
        <p>Only you see the changes on the page. Saving stores them in Hyperlocalise.</p>
      </div>

      {connection === "lost" && (
        <p role="alert">
          The tab shows another website now. Choose the Hyperlocalise button in the toolbar there to
          go on.
        </p>
      )}

      {selected && (
        <section class="group" aria-label="Translation">
          <h2>{selected.string.text}</h2>
          <span class="hint">
            {selected.string.key}
            {saved ? ` · ${STATUS_LABELS[saved.status]}` : " · Not translated"}
          </span>
          <label>
            Translation
            <textarea
              lang={locale}
              dir="auto"
              value={draft}
              onInput={(event) => {
                const text = event.currentTarget.value;
                setDone("");
                setDrafts((known) => withEntry(known, selected.string.id, text));
              }}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          {done && (
            <p class="done" role="status">
              {done}
            </p>
          )}
          <div class="row">
            <button
              class="primary"
              disabled={busy || !draft.trim()}
              onClick={() => void save("needs_review")}
            >
              {busy ? "Saving…" : "Save"}
            </button>
            <button disabled={busy || !draft.trim()} onClick={() => void save("approved")}>
              Save and approve
            </button>
          </div>
        </section>
      )}
      {!selected && error && <p role="alert">{error}</p>}

      {projectId && (
        <section class="group" aria-label="Page">
          {locales.length > 0 ? (
            <label>
              Language
              <select
                value={locale}
                onChange={(event) => change({ targetLocale: event.currentTarget.value })}
              >
                {locales.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>This project has no languages to translate into yet.</p>
          )}
          <label class="check">
            <input
              type="checkbox"
              checked={showTranslations}
              onChange={(event) => setShowTranslations(event.currentTarget.checked)}
            />
            Show translations on the page
          </label>
          <label class="check">
            <input
              type="checkbox"
              checked={picking}
              onChange={(event) => setPicking(event.currentTarget.checked)}
            />
            Click a string on the page to translate it
          </label>
          {picking && <p class="hint">Turn this off to use the page's buttons and links.</p>}
        </section>
      )}

      {projectId && locale && !project.loading && (
        <section class="group" aria-label="Strings on this page">
          <h2>
            {strings.length === 0
              ? "No strings found yet"
              : `${strings.length.toLocaleString()} ${strings.length === 1 ? "string" : "strings"} on this page`}
          </h2>
          {strings.length === 0 && (
            <p class="supporting">
              Open the page in the project's source language, so its text matches.
            </p>
          )}
          <ul class="strings">
            {strings.map(({ string, ids }) => (
              <li key={string.id}>
                <button
                  class="string"
                  aria-current={string.id === selectedId}
                  onClick={() => {
                    choose(string.id);
                    tell({ type: "select", ids, scroll: true });
                  }}
                >
                  {string.text}
                  <span class="supporting">
                    {translations.get(string.id)?.text || "Not translated"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ProjectFields project={project} />
    </main>
  );
}
