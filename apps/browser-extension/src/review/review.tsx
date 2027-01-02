import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { ApiError, type BundleProblem } from "../api/client";
import type { Capture } from "../capture/types";
import { askBackground } from "../messages";
import { buildPage, ID_ATTRIBUTE, pageKeysOf } from "../page/build-page";
import { buildBundle, bundleFileName, screenIdOf } from "../page/bundle";
import { INITIAL_EDITS, type Edits } from "../page/edits";
import { bindStrings } from "../page/match-strings";
import { bundleFileOf, type BundleFile } from "../page/resources";
import { boxInPercent, coverScreenshot, type CoveredImage } from "../page/screenshot";
import { addToHistory } from "../settings";

import { PageView, type PickedElement } from "./page-view";
import { ProjectFields } from "./project-fields";
import { ScreenshotView } from "./screenshot-view";
import { StringsList } from "./strings-list";
import { suggestName, withTime } from "./suggest-name";
import { errorText, useProject } from "./use-project";

const MAX_MARKERS = 1_000;

function saveFile(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Picks an element as if it had been clicked on the page, so it is read the same way. */
function pickInPage(id: number) {
  document
    .querySelector("iframe")
    ?.contentDocument?.querySelector(`[${ID_ATTRIBUTE}="${id}"]`)
    ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

export function Review({
  capture,
  onCapture,
}: {
  capture: Capture;
  onCapture: (capture: Capture) => void;
}) {
  const project = useProject();
  const { settings, index } = project;
  const isPreview = capture.snapshot !== null;

  const [edits, setEdits] = useState<Edits>(INITIAL_EDITS);
  const [view, setView] = useState<"page" | "screenshot">(isPreview ? "page" : "screenshot");
  const [name, setName] = useState(() => suggestName(capture));
  const [locale, setLocale] = useState(capture.info.locale);
  const [picked, setPicked] = useState<PickedElement | null>(null);
  const [resources, setResources] = useState<BundleFile[] | null>(isPreview ? null : []);
  const [image, setImage] = useState<CoveredImage | null>(null);
  const keyInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [problems, setProblems] = useState<BundleProblem[]>([]);
  const [done, setDone] = useState("");

  const change = (next: Partial<Edits>) => {
    setDone("");
    setEdits((current) => ({ ...current, ...next }));
  };

  useEffect(() => {
    let current = true;
    void Promise.all((capture.snapshot?.resources ?? []).map(bundleFileOf)).then((files) => {
      if (current) setResources(files.filter((file) => file !== null));
    });
    return () => {
      current = false;
    };
  }, [capture]);

  const sourceLocale = project.project?.sourceLocale;
  useEffect(() => {
    if (!locale && sourceLocale) setLocale(sourceLocale);
  }, [locale, sourceLocale]);

  const texts = useMemo(() => {
    const { measure, screenshot } = capture;
    if (isPreview || !screenshot) return measure.texts;
    return measure.texts.filter(({ boxes }) => boxInPercent(boxes, screenshot.area) !== null);
  }, [capture, isPreview]);
  const pageKeys = useMemo(() => pageKeysOf(capture), [capture]);
  const bindings = useMemo(
    () => bindStrings({ texts, pageKeys, index, choices: edits.choices }),
    [texts, pageKeys, index, edits.choices],
  );
  // A picture that could not be read or drawn counts as missing.
  const readable = useMemo<Capture>(() => {
    if (!capture.snapshot || !resources) return capture;
    const usable = new Set(resources.map(({ token }) => token));
    return {
      ...capture,
      snapshot: {
        ...capture.snapshot,
        resources: capture.snapshot.resources.map((resource) =>
          usable.has(resource.token) ? resource : { ...resource, base64: null },
        ),
      },
    };
  }, [capture, resources]);
  const page = useMemo(
    () => buildPage(readable, edits, bindings, name),
    [readable, edits, bindings, name],
  );

  const covers = JSON.stringify(page.covers);
  useEffect(() => {
    let current = true;
    setImage(null);
    if (!capture.screenshot) return undefined;
    void coverScreenshot(capture.screenshot, page.covers).then((next) => current && setImage(next));
    return () => {
      current = false;
    };
    // The covers are new objects after each edit, but seldom different.
  }, [capture, covers]);

  const textOf = (id: number) => texts.find((text) => text.id === id)?.text?.trim() ?? "";
  const boxesOf = new Map(texts.map(({ id, boxes }) => [id, boxes]));
  const ready =
    name.trim() !== "" &&
    locale.trim() !== "" &&
    resources !== null &&
    (capture.screenshot === null || image !== null);

  const bundle = (title: string) =>
    buildBundle({
      capture: readable,
      page,
      resources: resources ?? [],
      screenshot: image,
      name: title,
      locale: locale.trim(),
    });

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setError("");
    setProblems([]);
    setDone("");
    try {
      setDone(await action());
    } catch (cause) {
      setError(errorText(cause));
      if (cause instanceof ApiError) setProblems(cause.problems);
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      if (isPreview) {
        saveFile(
          bundleFileName(name),
          new Blob([await bundle(name.trim())], { type: "application/zip" }),
        );
        return "Saved. Upload the file on your project's Screenshots page.";
      }
      saveFile(`${screenIdOf(name)}.${image!.extension}`, image!.blob);
      return "Saved.";
    });

  const send = () =>
    run(async () => {
      const { client, project: target } = project;
      if (!client || !target) throw new Error("Choose a project first.");
      const title = settings.updateExisting
        ? name.trim()
        : withTime(name.trim(), capture.capturedAt);
      let strings: number;
      let updated = false;
      if (isPreview) {
        const sent = await client.sendPreview(target.id, settings.branch, await bundle(title));
        strings = page.nodes.length - sent.unresolved.length;
      } else {
        const markers = new Map(
          bindings.flatMap(({ captureId, key, filePath }) => {
            const marker = boxInPercent(boxesOf.get(captureId) ?? [], capture.screenshot!.area);
            const string = { key, ...(filePath ? { filePath } : {}) };
            return marker ? [[JSON.stringify(string), { ...string, marker }] as const] : [];
          }),
        );
        const sent = await client.sendScreenshot({
          projectId: target.id,
          branch: settings.branch,
          name: title,
          fileName: `${screenIdOf(title).slice(0, 80)}.${image!.extension}`,
          image: image!,
          markers: [...markers.values()].slice(0, MAX_MARKERS),
          updateExisting: settings.updateExisting,
        });
        strings = Math.min(markers.size, MAX_MARKERS);
        updated = sent.updated;
      }
      await addToHistory({
        at: new Date().toISOString(),
        name: title,
        project: target.name,
        mode: capture.mode,
        strings,
        updated,
      });
      return `Sent to ${target.name}. ${strings} ${strings === 1 ? "string has" : "strings have"} this as context.`;
    });

  const allowFiles = () => {
    const origins = (capture.snapshot?.blockedOrigins ?? []).map((origin) => `${origin}/*`);
    void chrome.permissions.request({ origins }).then((granted) => {
      if (!granted) return;
      void run(async () => {
        const response = await askBackground({ type: "capture-again", tabId: capture.tabId });
        if (!response.ok) throw new Error(response.message);
        setPicked(null);
        // Element numbers are kept by the page, so the person's choices still fit.
        if (response.capture) onCapture(response.capture);
        return "Captured again with the missing files.";
      });
    });
  };

  const pickedBinding = picked && bindings.find(({ captureId }) => captureId === picked.id);
  const isHidden = picked !== null && edits.hidden.includes(picked.id);
  const pickedText = picked ? textOf(picked.id) : "";
  const notices = capture.snapshot?.problems ?? [];
  const blocked = capture.snapshot?.blockedOrigins ?? [];

  return (
    <div class="review">
      <section class="stage" aria-label="Capture">
        <div class="stage-bar">
          {isPreview && (
            <div class="row" role="tablist">
              <button role="tab" aria-selected={view === "page"} onClick={() => setView("page")}>
                Page
              </button>
              <button
                role="tab"
                aria-selected={view === "screenshot"}
                disabled={!capture.screenshot}
                onClick={() => setView("screenshot")}
              >
                Screenshot
              </button>
            </div>
          )}
          <span class="supporting">
            {view === "page"
              ? "Click anything on the page to hide it or choose its string."
              : "Drag over anything else you want to cover."}
          </span>
          {view === "screenshot" && edits.covers.length > 0 && (
            <button onClick={() => change({ covers: edits.covers.slice(0, -1) })}>
              Undo last cover
            </button>
          )}
        </div>
        {view === "page" && resources ? (
          <PageView
            capture={capture}
            page={page}
            resources={resources}
            selected={picked?.id ?? null}
            onPick={setPicked}
          />
        ) : (
          capture.screenshot && (
            <ScreenshotView
              screenshot={capture.screenshot}
              image={image}
              marks={bindings.map(({ captureId }) => ({
                id: captureId,
                boxes: boxesOf.get(captureId) ?? [],
              }))}
              onCover={(box) => change({ covers: [...edits.covers, box] })}
            />
          )
        )}
      </section>

      <main class="side groups">
        <div class="pair">
          <h1>Review before you send</h1>
          <p>What you see here is what leaves this computer.</p>
        </div>

        {picked && view === "page" && (
          <section class="group" aria-label="Selected part">
            <h2>Selected part</h2>
            {pickedText && <p>{pickedText}</p>}
            {pickedText && (
              <form
                class="group"
                onSubmit={(event) => {
                  event.preventDefault();
                  const key = keyInput.current?.value.trim();
                  if (!key) return;
                  const known = index.withKey(key);
                  change({
                    choices: {
                      ...edits.choices,
                      [picked.id]: {
                        key,
                        filePath: known.length === 1 ? known[0]!.filePath : null,
                      },
                    },
                  });
                }}
              >
                <label>
                  String key
                  <input
                    key={`${picked.id}-${pickedBinding?.key}`}
                    ref={keyInput}
                    defaultValue={pickedBinding?.key ?? ""}
                  />
                </label>
                <div>
                  <button type="submit">Use this string</button>
                </div>
              </form>
            )}
            <div class="row">
              <button
                aria-pressed={isHidden}
                onClick={() =>
                  change(
                    isHidden
                      ? {
                          hidden: edits.hidden.filter((id) => id !== picked.id),
                          hiddenTokens: edits.hiddenTokens.filter(
                            (token) => !picked.tokens.includes(token),
                          ),
                        }
                      : {
                          hidden: [...edits.hidden, picked.id],
                          hiddenTokens: [...edits.hiddenTokens, ...picked.tokens],
                        },
                  )
                }
              >
                Hide text and pictures
              </button>
              <button
                onClick={() => {
                  change({
                    removed: [...edits.removed, picked.id],
                    hiddenTokens: [...edits.hiddenTokens, ...picked.tokens],
                  });
                  setPicked(null);
                }}
              >
                Remove
              </button>
              {picked.parentId !== null && (
                <button onClick={() => pickInPage(picked.parentId!)}>
                  Select the part around it
                </button>
              )}
            </div>
          </section>
        )}

        <section class="group" aria-label="Privacy">
          <h2>Privacy</h2>
          <label class="check">
            <input
              type="checkbox"
              checked={edits.hideOtherText}
              onChange={(event) => change({ hideOtherText: event.currentTarget.checked })}
            />
            Hide text that isn't one of your strings
          </label>
          <label class="check">
            <input
              type="checkbox"
              checked={edits.hidePictures}
              onChange={(event) => change({ hidePictures: event.currentTarget.checked })}
            />
            Hide all pictures
          </label>
          {capture.measure.opaque.length > 0 && (
            <label class="check">
              <input
                type="checkbox"
                checked={edits.coverEmbeds}
                onChange={(event) => change({ coverEmbeds: event.currentTarget.checked })}
              />
              Cover frames, drawings and videos in the screenshot
            </label>
          )}
          <p class="hint">
            What people typed into fields, cookies and the page's address are never included.
          </p>
          {edits.removed.length > 0 && (
            <div>
              <button onClick={() => change({ removed: [] })}>Bring back removed parts</button>
            </div>
          )}
        </section>

        {(notices.length > 0 || blocked.length > 0) && (
          <section class="notice" aria-label="Not captured">
            <h2>Not everything could be captured</h2>
            <ul>
              {notices.map(({ code, message }, position) => (
                <li key={`${code}-${position}`}>{message}</li>
              ))}
            </ul>
            {blocked.length > 0 && (
              <>
                <p>Some styles, fonts or pictures come from {blocked.join(", ")}.</p>
                <div>
                  <button disabled={busy} onClick={allowFiles}>
                    Allow access and capture again
                  </button>
                </div>
              </>
            )}
            {capture.screenshot && isPreview && (
              <p>The screenshot is sent too, and shown where the page can't be.</p>
            )}
          </section>
        )}

        <ProjectFields project={project} />

        <section class="group" aria-label="Strings on this page">
          <h2>
            {bindings.length === 0
              ? "No strings found yet"
              : `${bindings.length.toLocaleString()} ${bindings.length === 1 ? "string" : "strings"} ${isPreview ? "on this page" : "in this picture"}`}
          </h2>
          {bindings.length === 0 && (
            <p class="supporting">
              {project.project
                ? "Capture the page in the project's source language, so its text matches."
                : "Choose a project to find its strings on this page."}
            </p>
          )}
          <StringsList
            bindings={bindings}
            choices={edits.choices}
            onlyInScreenshot={(id) => isPreview && !page.bound.has(id)}
            textOf={textOf}
            selected={picked?.id ?? null}
            onSelect={pickInPage}
            onChoose={(id, choice) => {
              const { [id]: _previous, ...others } = edits.choices;
              change({ choices: choice === undefined ? others : { ...others, [id]: choice } });
            }}
          />
        </section>

        <section class="group" aria-label="Send">
          <label>
            Name
            <input value={name} onInput={(event) => setName(event.currentTarget.value)} />
          </label>
          {isPreview && (
            <label>
              Language of the page
              <input
                value={locale}
                placeholder="en-US"
                onInput={(event) => setLocale(event.currentTarget.value)}
              />
            </label>
          )}
          <label class="check">
            <input
              type="checkbox"
              checked={settings.updateExisting}
              onChange={(event) => project.change({ updateExisting: event.currentTarget.checked })}
            />
            Update the earlier capture with this name
          </label>
          {error && (
            <div role="alert">
              <p>{error}</p>
              <ul>
                {problems.map(({ code, message }, position) => (
                  <li key={`${code}-${position}`}>{message}</li>
                ))}
              </ul>
            </div>
          )}
          {done && (
            <p class="done" role="status">
              {done}
            </p>
          )}
          <div class="row">
            <button
              class="primary"
              disabled={busy || !ready || !project.project || project.loading}
              onClick={() => void send()}
            >
              {busy ? "Sending…" : "Send to Hyperlocalise"}
            </button>
            <button disabled={busy || !ready} onClick={() => void save()}>
              Save as file
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
