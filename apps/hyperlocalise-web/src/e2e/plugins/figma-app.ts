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
 * Stands in for the Figma app: one open file with pages, frames, text layers and variables. The plugin's own
 * canvas code (`code.ts`) runs in it, and changes the layers as it does in Figma.
 */
type SandboxMessage = import("../../../../figma-plugin/src/plugin-messages").SandboxToUiMessage;
type UiMessage = import("../../../../figma-plugin/src/plugin-messages").UiToSandboxMessage;

let lastId = 0;
const nextId = () => `${(lastId += 1)}:1`;

/** The plugin's own notes on a part of a file, saved with it for everyone who opens the file. */
class WithPluginData {
  protected pluginData = new Map<string, string>();
  getPluginData(key: string) {
    return this.pluginData.get(key) ?? "";
  }
  setPluginData(key: string, value: string) {
    this.pluginData.set(key, value);
  }
}

/** What every part of a page has. */
class FigmaNode extends WithPluginData {
  readonly id = nextId();
  parent: FigmaParent | null = null;
  constructor(
    readonly type: "TEXT" | "FRAME" | "PAGE" | "DOCUMENT",
    public name: string,
  ) {
    super();
  }
  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((child) => child !== this);
      this.parent = null;
    }
  }
}

/** Every letter is as wide as the next in this Figma, so a test can say what fits. */
export const CHARACTER_WIDTH = 8;
const LINE_HEIGHT = 16;

export class FigmaText extends FigmaNode {
  visible = true;
  locked = false;
  readonly hasMissingFont = false;
  readonly fontName = { family: "Inter", style: "Regular" };
  /** How wide the layer's box is, in pixels. Without a width, the box grows with its text. */
  width: number | null = null;
  constructor(
    public characters: string,
    name = characters,
  ) {
    super("TEXT", name);
  }
  get textAutoResize() {
    return this.width === null ? "WIDTH_AND_HEIGHT" : "NONE";
  }
  get absoluteBoundingBox() {
    return { x: 0, y: 0, width: this.width ?? this.textWidth, height: LINE_HEIGHT };
  }
  /** What is drawn, on one line. It can stick out of a box with a fixed width. */
  get absoluteRenderBounds() {
    return { x: 0, y: 0, width: this.textWidth, height: LINE_HEIGHT };
  }
  private get textWidth() {
    return Array.from(this.characters).length * CHARACTER_WIDTH;
  }
  getRangeAllFontNames() {
    return [this.fontName];
  }
  /** Copying a layer, or a frame around it, copies the plugin's notes on it. */
  clone(): FigmaText {
    const copy = new FigmaText(this.characters, this.name);
    copy.width = this.width;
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

type VariableValue = string | number | { type: "VARIABLE_ALIAS"; id: string };

/** A variable of a collection. It has a value in each of the collection's modes. */
export class FigmaVariable extends WithPluginData {
  readonly id = `VariableID:${nextId()}`;
  readonly remote = false;
  readonly resolvedType: "STRING" | "FLOAT";
  readonly valuesByMode: Record<string, VariableValue> = {};
  constructor(
    readonly name: string,
    value: VariableValue,
    readonly description = "",
  ) {
    super();
    this.resolvedType = typeof value === "number" ? "FLOAT" : "STRING";
    this.valuesByMode[DEFAULT_MODE_ID] = value;
  }
  setValueForMode(modeId: string, value: VariableValue) {
    if (!(modeId in this.valuesByMode)) {
      throw new Error(`in setValueForMode: Mode ${modeId} does not exist`);
    }
    this.valuesByMode[modeId] = value;
  }
}

const DEFAULT_MODE_ID = "0:0";

/** A variable collection. `modeLimit` is how many modes the person's Figma plan allows. */
export class FigmaVariableCollection {
  readonly id = `VariableCollectionId:${nextId()}`;
  readonly defaultModeId = DEFAULT_MODE_ID;
  readonly modes: { modeId: string; name: string }[];
  modeLimit = 40;
  constructor(
    readonly name: string,
    defaultModeName: string,
    readonly variables: FigmaVariable[],
    /** Comes from a library, so this file can only use it. */
    readonly remote = false,
  ) {
    this.modes = [{ modeId: DEFAULT_MODE_ID, name: defaultModeName }];
  }
  get variableIds() {
    return this.variables.map(({ id }) => id);
  }
  /** As in Figma, each variable starts with its default value in a new mode. */
  addMode(name: string) {
    if (this.modes.length >= this.modeLimit) {
      throw new Error(`in addMode: Limited to ${this.modeLimit} modes only`);
    }
    const modeId = nextId();
    this.modes.push({ modeId, name });
    for (const variable of this.variables) {
      variable.valuesByMode[modeId] = variable.valuesByMode[DEFAULT_MODE_ID]!;
    }
    return modeId;
  }
  /** What each variable says in a mode, by the variable's name. */
  valuesIn(modeName: string) {
    const mode = this.modes.find(({ name }) => name === modeName);
    if (!mode) {
      throw new Error(`${this.name} has no mode ${modeName}`);
    }
    return Object.fromEntries(
      this.variables.map(({ name, valuesByMode }) => [name, valuesByMode[mode.modeId]]),
    );
  }
}

export class FigmaFile {
  readonly fileKey = `e2e${crypto.randomUUID().replaceAll("-", "")}`;
  readonly root: FigmaParent;
  readonly variableCollections: FigmaVariableCollection[] = [];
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
  variables: {
    getLocalVariableCollectionsAsync: async () => currentFile().variableCollections,
    getVariableCollectionByIdAsync: async (id: string) =>
      currentFile().variableCollections.find((collection) => collection.id === id) ?? null,
    getVariableByIdAsync: async (id: string) =>
      currentFile()
        .variableCollections.flatMap(({ variables }) => variables)
        .find((variable) => variable.id === id) ?? null,
  },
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
