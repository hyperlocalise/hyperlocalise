/** A string of the project, as far as matching needs it. */
export type ProjectString = { id: string; key: string; text: string; filePath: string | null };

/** The string an element of the page shows. */
export type Binding = {
  captureId: number;
  text: string;
  key: string;
  filePath: string | null;
  /** Every string with this text, when there are several to choose from. */
  candidates: ProjectString[];
};

/** Same text, whatever the spaces: a browser shows line breaks in the source as one space. */
export function comparableText(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

export class StringIndex {
  private readonly byText = new Map<string, ProjectString[]>();
  private readonly byKey = new Map<string, ProjectString[]>();

  constructor(readonly strings: readonly ProjectString[]) {
    const seen = new Set<string>();
    for (const string of strings) {
      // Version branches hold their own copy of a string.
      const identity = JSON.stringify([string.key, string.filePath, comparableText(string.text)]);
      if (seen.has(identity)) continue;
      seen.add(identity);
      add(this.byText, comparableText(string.text), string);
      add(this.byKey, string.key, string);
    }
  }

  withText(text: string): ProjectString[] {
    return this.byText.get(comparableText(text)) ?? [];
  }

  withKey(key: string): ProjectString[] {
    return this.byKey.get(key) ?? [];
  }
}

function add(map: Map<string, ProjectString[]>, name: string, string: ProjectString) {
  if (!name) return;
  const list = map.get(name);
  if (list) list.push(string);
  else map.set(name, [string]);
}

/** What the person chose for an element: a string, or null for none. */
export type BindingChoices = Readonly<
  Record<number, { key: string; filePath: string | null } | null>
>;

/**
 * Finds the string each element shows: the person's choice, then the key the page names, then
 * the string with the same text. Matching happens here, so the page's text is never sent.
 */
export function bindStrings(input: {
  texts: readonly { id: number; text: string | null }[];
  pageKeys: ReadonlyMap<number, { key: string; sourcePath?: string }>;
  index: StringIndex;
  choices: BindingChoices;
}): Binding[] {
  const bindings: Binding[] = [];
  // Texts found in several files are most likely from the file most of the page comes from.
  const perFile = new Map<string | null, number>();
  for (const { text } of input.texts) {
    const found = text ? input.index.withText(text) : [];
    if (found.length === 1) {
      const file = found[0]!.filePath;
      perFile.set(file, (perFile.get(file) ?? 0) + 1);
    }
  }
  const likeliest = (candidates: ProjectString[]) =>
    candidates.reduce<ProjectString | undefined>(
      (best, next) =>
        best && (perFile.get(best.filePath) ?? 0) >= (perFile.get(next.filePath) ?? 0)
          ? best
          : next,
      undefined,
    );

  for (const { id, text } of input.texts) {
    // A draft can only replace text that is one run.
    if (text === null) continue;
    const candidates = input.index.withText(text);
    const choice = input.choices[id];
    if (choice === null) continue;
    if (choice) {
      bindings.push({
        captureId: id,
        text,
        key: choice.key,
        filePath: choice.filePath,
        candidates,
      });
      continue;
    }
    const named = input.pageKeys.get(id);
    if (named) {
      const known = input.index.withKey(named.key);
      const filePath = named.sourcePath ?? (known.length === 1 ? known[0]!.filePath : null);
      bindings.push({ captureId: id, text, key: named.key, filePath, candidates: known });
      continue;
    }
    const match = likeliest(candidates);
    if (match) {
      bindings.push({ captureId: id, text, key: match.key, filePath: match.filePath, candidates });
    }
  }
  return bindings;
}
