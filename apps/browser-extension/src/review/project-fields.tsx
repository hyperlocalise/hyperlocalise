import { useState } from "preact/hooks";

import type { ProjectState } from "./use-project";

/** Connects a workspace and picks where captures go. */
export function ProjectFields({ project: state }: { project: ProjectState }) {
  const { settings, change, projects, project, branches, index, loading, error, cutShort } = state;
  const [key, setKey] = useState("");

  if (!settings.apiKey) {
    return (
      <form
        class="group"
        aria-label="Connect Hyperlocalise"
        onSubmit={(event) => {
          event.preventDefault();
          if (key.trim()) change({ apiKey: key.trim() });
        }}
      >
        <h2>Connect Hyperlocalise</h2>
        <p class="supporting">
          An API key finds your strings on the page and sends the capture. Without one you can still
          save the capture as a file.
        </p>
        <label>
          API key
          <input
            type="password"
            autocomplete="off"
            value={key}
            onInput={(event) => setKey(event.currentTarget.value)}
          />
        </label>
        <div>
          <button type="submit" disabled={!key.trim()}>
            Connect
          </button>
        </div>
      </form>
    );
  }

  return (
    <section class="group" aria-label="Project">
      <h2>Project</h2>
      {error && <p role="alert">{error}</p>}
      <label>
        Project
        <select
          value={project?.id ?? ""}
          disabled={!projects}
          onChange={(event) =>
            change({ projectId: event.currentTarget.value, branch: "", filePath: "", tag: "" })
          }
        >
          <option value="">{projects ? "Choose a project" : "Loading…"}</option>
          {projects?.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {project && branches.length > 1 && (
        <label>
          Branch
          <select
            value={settings.branch}
            onChange={(event) => change({ branch: event.currentTarget.value })}
          >
            {branches.map(({ name, isDefault }) => (
              <option key={name} value={isDefault ? "" : name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {project && (
        <details open={Boolean(settings.filePath || settings.tag)}>
          <summary>Match only some strings</summary>
          <div class="group">
            <label>
              File path
              <input
                placeholder="locales/en.json"
                value={settings.filePath}
                onChange={(event) => change({ filePath: event.currentTarget.value.trim() })}
              />
            </label>
            <label>
              Label
              <input
                value={settings.tag}
                onChange={(event) => change({ tag: event.currentTarget.value.trim() })}
              />
            </label>
          </div>
        </details>
      )}
      {project && !error && (
        <p class="hint" role="status">
          {loading
            ? "Loading strings…"
            : `${index.strings.length.toLocaleString()} strings to match. The page's text stays on this computer.`}
          {cutShort > 0 &&
            ` The project has ${cutShort.toLocaleString()}. Choose a file or label to match the others.`}
        </p>
      )}
      <div>
        <button class="link" onClick={() => change({ apiKey: "", projectId: "" })}>
          Remove API key
        </button>
      </div>
    </section>
  );
}
