/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */

/**
 * Stands in for the Figma app: one open file with pages, frames and text layers. The plugin's own
 * canvas code (`code.ts`) runs in it, and changes the layers as it does in Figma.
 */
type SandboxMessage = import("../../../../figma-plugin/src/plugin-messages").SandboxToUiMessage;
type UiMessage = import("../../../../figma-plugin/src/plugin-messages").UiToSandboxMessage;

let lastId = 0;
const nextId = () => `${(lastId += 1)}:1`;

/** What every part of a file has. Plugin data is saved with the file, for everyone who opens it. */
class FigmaNode {
  readonly id = nextId();
  parent: FigmaParent | null = null;
  protected pluginData = new Map<string, string>();
  constructor(
    readonly type: "TEXT" | "FRAME" | "PAGE" | "DOCUMENT",
    public name: string,
  ) {}
  getPluginData(key: string) {
    return this.pluginData.get(key) ?? "";
  }
  setPluginData(key: string, value: string) {
    this.pluginData.set(key, value);
  }
  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((child) => child !== this);
      this.parent = null;
    }
  }
}

export class FigmaText extends FigmaNode {
  visible = true;
  locked = false;
  readonly hasMissingFont = false;
  readonly fontName = { family: "Inter", style: "Regular" };
  readonly textAutoResize = "WIDTH_AND_HEIGHT";
  readonly absoluteBoundingBox = null;
  readonly absoluteRenderBounds = null;
  constructor(
    public characters: string,
    name = characters,
  ) {
    super("TEXT", name);
  }
  getRangeAllFontNames() {
    return [this.fontName];
  }
  /** Copying a layer, or a frame around it, copies the plugin's notes on it. */
  clone(): FigmaText {
    const copy = new FigmaText(this.characters, this.name);
    copy.pluginData = new Map(this.pluginData);
    return copy;
  }
}

class FigmaParent extends FigmaNode {
  children: FigmaNode[] = [];
  appendChild(child: FigmaNode) {
    this.insertChild(this.children.length, child);
  }
  insertChild(index: number, child: FigmaNode) {
    child.remove();
    child.parent = this;
    this.children.splice(index, 0, child);
  }
  findAll(matches: (node: FigmaNode) => boolean): FigmaNode[] {
    return this.children.flatMap((child) => [
      ...(matches(child) ? [child] : []),
      ...(child instanceof FigmaParent ? child.findAll(matches) : []),
    ]);
  }
}

class FigmaFrame extends FigmaParent {
  visible = true;
  locked = false;
  readonly clipsContent = false;
  constructor(name: string) {
    super("FRAME", name);
  }
  clone(): FigmaFrame {
    const copy = new FigmaFrame(this.name);
    copy.pluginData = new Map(this.pluginData);
    for (const child of this.children) {
      copy.appendChild((child as FigmaFrame | FigmaText).clone());
    }
    return copy;
  }
}

export class FigmaPage extends FigmaParent {
  readonly selection: FigmaNode[] = [];
  constructor(name: string) {
    super("PAGE", name);
  }
  async loadAsync() {}

  /** What the page's text layers say, from top to bottom. */
  texts() {
    return this.layers().map((layer) => layer.characters);
  }
  layers() {
    return this.findAll((node) => node.type === "TEXT") as FigmaText[];
  }
  layer(text: string) {
    const layer = this.layers().find((candidate) => candidate.characters === text);
    if (!layer) {
      throw new Error(`No layer on ${this.name} says ${JSON.stringify(text)}`);
    }
    return layer;
  }
}

/** A page with frames. Each text is a layer: its name, and what it says. */
export function figmaPage(name: string, frames: Record<string, Record<string, string>>) {
  const page = new FigmaPage(name);
  for (const [frameName, texts] of Object.entries(frames)) {
    const frame = new FigmaFrame(frameName);
    for (const [layerName, text] of Object.entries(texts)) {
      frame.appendChild(new FigmaText(text, layerName));
    }
    page.appendChild(frame);
  }
  return page;
}

export class FigmaFile {
  readonly fileKey = `e2e${crypto.randomUUID().replaceAll("-", "")}`;
  readonly root: FigmaParent;
  constructor(name: string, pages: FigmaPage[]) {
    this.root = new FigmaParent("DOCUMENT", name);
    pages.forEach((page) => this.root.appendChild(page));
  }
  pages() {
    return this.root.children as FigmaPage[];
  }
  find(id: string) {
    return this.root.findAll((node) => node.id === id)[0] ?? null;
  }
}

let openFile: FigmaFile | null = null;
let answers: SandboxMessage[] = [];

function currentFile() {
  if (!openFile) {
    throw new Error("No Figma file is open");
  }
  return openFile;
}

/** The parts of Figma's plugin API that uploading, translating and applying use. */
const figma = {
  mixed: Symbol("mixed"),
  ui: {
    onmessage: null as ((message: UiMessage) => Promise<void>) | null,
    postMessage: (message: SandboxMessage) => void answers.push(message),
    resize: () => {},
  },
  showUI: () => {},
  on: () => {},
  notify: () => {},
  loadFontAsync: async () => {},
  /** This person's own settings. They have none yet. */
  clientStorage: { getAsync: async () => undefined, setAsync: async () => {} },
  getNodeByIdAsync: async (id: string) => currentFile().find(id),
  createPage: () => {
    const page = new FigmaPage("Page");
    currentFile().root.appendChild(page);
    return page;
  },
  get root() {
    return currentFile().root;
  },
  get fileKey() {
    return currentFile().fileKey;
  },
  get currentPage() {
    return currentFile().pages()[0];
  },
};

/** Sends a message from the plugin's window to its canvas code, and returns the answer. */
export async function askFigma<Type extends SandboxMessage["type"]>(
  file: FigmaFile,
  message: UiMessage,
  expected: Type,
): Promise<Extract<SandboxMessage, { type: Type }>> {
  Object.assign(globalThis, { figma, __html__: "" });
  await import("../../../../figma-plugin/src/code");
  openFile = file;
  answers = [];
  await figma.ui.onmessage!(message);
  const [answer] = answers;
  if (answer?.type === "error") {
    throw new Error(answer.message);
  }
  if (answer?.type !== expected) {
    throw new Error(`Figma answered ${answer?.type} to ${message.type}`);
  }
  return answer as Extract<SandboxMessage, { type: Type }>;
}
