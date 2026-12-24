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
import type { IDocumentData, IWorkbookData, Univer } from "@univerjs/core";
import type { IRender } from "@univerjs/engine-render";
import type { ISlideData } from "@univerjs/slides";

import type {
  ContentEditorOfficeKind,
  ContentEditorOfficeSnapshot,
  ContentEditorPptxBase,
} from "@/components/content-editor/file-view/content-editor-office-convert";
import { mountPptxSlideViewer } from "@/components/content-editor/file-view/content-editor-pptx-slide-viewer";
import { mountPptxTextForm } from "@/components/content-editor/file-view/content-editor-pptx-text-form";
import { mountPptxTranslationEditor } from "@/components/content-editor/file-view/content-editor-pptx-translation-editor";

export type ContentEditorUniverHostHandle = {
  getSnapshot: () => ContentEditorOfficeSnapshot;
  dispose: () => void;
};

type ContentEditorPptxSnapshot = Extract<ContentEditorOfficeSnapshot, { kind: "pptx" }>;

/** What Univer runs when someone changes a text document, by typing or from the toolbar. */
const DOCUMENT_EDIT_COMMANDS: ReadonlySet<string> = new Set(["doc.mutation.rich-text-editing"]);
/** The same for a sheet. Its mutations also run when formulas are worked out, so these are commands. */
const SHEET_EDIT_COMMANDS: ReadonlySet<string> = new Set([
  "sheet.command.set-range-values",
  "sheet.command.clear-selection-content",
  "sheet.command.set-style",
]);

/** Calls `onEdit` for each change a person makes to the open file. */
async function watchEdits(univer: Univer, commands: ReadonlySet<string>, onEdit?: () => void) {
  if (!onEdit) return;
  const { ICommandService } = await import("@univerjs/core");
  univer
    .__getInjector()
    .get(ICommandService)
    .onCommandExecuted(({ id }) => {
      if (commands.has(id)) onEdit();
    });
}

type UniverApi = {
  createDocument: (data?: Partial<IDocumentData>) => unknown;
  createWorkbook: (data?: Partial<IWorkbookData>) => unknown;
  createUnit?: (type: number, data: unknown) => unknown;
  getActiveDocument?: () => {
    save: () => IDocumentData;
    getPermission: () => { setPoint: (action: number, value: boolean) => Promise<void> };
  } | null;
  getActiveWorkbook?: () => { save: () => IWorkbookData } | null;
  dispose: () => void;
};

/** `UnitAction.Edit` from `@univerjs/protocol`, which this app does not depend on directly. */
const UNIT_ACTION_EDIT = 1;

/**
 * Univer draws a blinking cursor wherever the page was last clicked, even when the document
 * cannot be edited. This clears the cursor as soon as it appears. A dragged selection is left
 * alone, so text can still be copied.
 */
async function hideCursor(univer: Univer, unitId: string): Promise<void> {
  const { IRenderManagerService } = await import("@univerjs/engine-render");
  const { DocSelectionRenderService } = await import("@univerjs/docs-ui");
  const renders = univer.__getInjector().get(IRenderManagerService);

  function watch(render: IRender) {
    if (render.unitId !== unitId) {
      return;
    }
    const selection = render.with(DocSelectionRenderService);
    selection.textSelectionInner$.subscribe((current) => {
      if (current?.textRanges.some((range) => range.collapsed)) {
        selection.removeAllRanges();
      }
    });
  }

  const render = renders.getRenderUnitById(unitId);
  if (render) {
    watch(render);
  } else {
    renders.created$.subscribe(watch);
  }
}

/** Space Univer keeps on each side of the page, with room for its scrollbar. */
const PAGE_GUTTER = 24;
const MIN_FIT_ZOOM = 0.5;

/**
 * The zoom at which the whole page width fits the container when the document opens. It never
 * enlarges the page, and stops shrinking at `MIN_FIT_ZOOM` so text stays readable.
 */
function fitZoomRatio(container: HTMLElement, data: IDocumentData): number | undefined {
  const pageWidth = data.documentStyle.pageSize?.width;
  if (!pageWidth || container.clientWidth <= 0) {
    return undefined;
  }
  const fit = container.clientWidth / (pageWidth + PAGE_GUTTER * 2);
  // Whole percentages, rounded down so the page never ends up a pixel too wide.
  return Math.min(1, Math.max(MIN_FIT_ZOOM, Math.floor(fit * 100) / 100));
}

async function createDocsHost(
  container: HTMLElement,
  data: IDocumentData,
  readOnly: boolean,
  signal?: AbortSignal,
  onEdit?: () => void,
): Promise<ContentEditorUniverHostHandle> {
  const { UniverDocsCorePreset } = await import("@univerjs/preset-docs-core");
  const UniverPresetDocsCoreEnUS = (await import("@univerjs/preset-docs-core/locales/en-US"))
    .default;
  const { createUniver, LocaleType, mergeLocales } = await import("@univerjs/presets");
  await import("@univerjs/preset-docs-core/lib/index.css");
  signal?.throwIfAborted();

  const { univer, univerAPI } = createUniver({
    locale: LocaleType.EN_US,
    locales: {
      [LocaleType.EN_US]: mergeLocales(UniverPresetDocsCoreEnUS),
    },
    presets: [
      UniverDocsCorePreset({
        container,
        toolbar: !readOnly,
        // One toolbar row instead of the Start and Insert tabs.
        ribbonType: "simple",
      }),
    ],
  }) as { univer: Univer; univerAPI: UniverApi };

  const zoomRatio = fitZoomRatio(container, data);
  univerAPI.createDocument(
    zoomRatio === undefined ? data : { ...data, settings: { ...data.settings, zoomRatio } },
  );
  if (readOnly) {
    // Hiding the toolbar leaves the page itself editable, so the edit permission is switched off.
    await univerAPI.getActiveDocument?.()?.getPermission().setPoint(UNIT_ACTION_EDIT, false);
    await hideCursor(univer, data.id);
  }
  await watchEdits(univer, DOCUMENT_EDIT_COMMANDS, onEdit);

  return {
    getSnapshot: () => {
      const active = univerAPI.getActiveDocument?.();
      const snapshot = active?.save?.() ?? data;
      return { kind: "docx", data: snapshot };
    },
    dispose: () => {
      univerAPI.dispose();
    },
  };
}

async function createSheetsHost(
  container: HTMLElement,
  data: IWorkbookData,
  readOnly: boolean,
  signal?: AbortSignal,
  onEdit?: () => void,
): Promise<ContentEditorUniverHostHandle> {
  const { UniverSheetsCorePreset } = await import("@univerjs/preset-sheets-core");
  const UniverPresetSheetsCoreEnUS = (await import("@univerjs/preset-sheets-core/locales/en-US"))
    .default;
  const { createUniver, LocaleType, mergeLocales } = await import("@univerjs/presets");
  await import("@univerjs/preset-sheets-core/lib/index.css");
  signal?.throwIfAborted();

  const { univer, univerAPI } = createUniver({
    locale: LocaleType.EN_US,
    locales: {
      [LocaleType.EN_US]: mergeLocales(UniverPresetSheetsCoreEnUS),
    },
    presets: [
      UniverSheetsCorePreset({
        container,
        toolbar: !readOnly,
        formulaBar: !readOnly,
      }),
    ],
  }) as { univer: Univer; univerAPI: UniverApi };

  univerAPI.createWorkbook(data);
  await watchEdits(univer, SHEET_EDIT_COMMANDS, onEdit);

  return {
    getSnapshot: () => {
      const active = univerAPI.getActiveWorkbook?.();
      const snapshot = active?.save?.() ?? data;
      return { kind: "xlsx", data: snapshot };
    },
    dispose: () => {
      univerAPI.dispose();
    },
  };
}

/**
 * Univer slides 1.0.2 ships without its in-place text editor mounted, so it cannot edit a
 * deck's text. An editable deck is shown as its slides beside one field per paragraph, and
 * the edits travel with the snapshot to be written back into the file it was read from.
 */
function createPptxEditorHost(
  container: HTMLElement,
  snapshot: ContentEditorPptxSnapshot,
  base: ContentEditorPptxBase,
  onEdit?: () => void,
): ContentEditorUniverHostHandle {
  const editor = mountPptxTranslationEditor(container, base, onEdit);
  return {
    getSnapshot: () => ({ ...snapshot, edits: editor.getEdits() }),
    dispose: editor.dispose,
  };
}

/** Lists a deck's text read-only, for a deck whose slides cannot be drawn. */
function createPptxTextListHost(
  container: HTMLElement,
  snapshot: ContentEditorPptxSnapshot,
  base: ContentEditorPptxBase,
): ContentEditorUniverHostHandle {
  const form = mountPptxTextForm(container, base.slides, { readOnly: true });
  return { getSnapshot: () => snapshot, dispose: form.dispose };
}

/** A read-only deck is drawn as its slides. A deck that cannot be drawn lists its text. */
async function createPptxSlideHost(
  container: HTMLElement,
  snapshot: ContentEditorPptxSnapshot,
  base: ContentEditorPptxBase,
  signal?: AbortSignal,
): Promise<ContentEditorUniverHostHandle> {
  try {
    const viewer = await mountPptxSlideViewer(container, base.content, { signal });
    return { getSnapshot: () => snapshot, dispose: viewer.dispose };
  } catch {
    signal?.throwIfAborted();
    container.replaceChildren();
    return createPptxTextListHost(container, snapshot, base);
  }
}

async function createSlidesHost(
  container: HTMLElement,
  data: ISlideData,
  readOnly: boolean,
  signal?: AbortSignal,
): Promise<ContentEditorUniverHostHandle> {
  const { LocaleType, Univer, UniverInstanceType, mergeLocales } = await import("@univerjs/core");
  const { UniverRenderEnginePlugin } = await import("@univerjs/engine-render");
  const { UniverFormulaEnginePlugin } = await import("@univerjs/engine-formula");
  const { UniverUIPlugin } = await import("@univerjs/ui");
  const { UniverDocsPlugin } = await import("@univerjs/docs");
  const { UniverDocsUIPlugin } = await import("@univerjs/docs-ui");
  const { UniverDrawingPlugin } = await import("@univerjs/drawing");
  const { UniverSlidesPlugin } = await import("@univerjs/slides");
  const { UniverSlidesUIPlugin } = await import("@univerjs/slides-ui");
  const DesignEnUS = (await import("@univerjs/design/locale/en-US")).default;
  const UIEnUS = (await import("@univerjs/ui/locale/en-US")).default;
  const DocsUIEnUS = (await import("@univerjs/docs-ui/locale/en-US")).default;
  const SlidesUIEnUS = (await import("@univerjs/slides-ui/locale/en-US")).default;

  await import("@univerjs/design/lib/index.css");
  await import("@univerjs/ui/lib/index.css");
  await import("@univerjs/docs-ui/lib/index.css");
  await import("@univerjs/slides-ui/lib/index.css");
  signal?.throwIfAborted();

  const univer = new Univer({
    locale: LocaleType.EN_US,
    locales: {
      [LocaleType.EN_US]: mergeLocales(DesignEnUS, UIEnUS, DocsUIEnUS, SlidesUIEnUS),
    },
  });

  univer.registerPlugin(UniverRenderEnginePlugin);
  univer.registerPlugin(UniverFormulaEnginePlugin);
  univer.registerPlugin(UniverUIPlugin, {
    container,
    toolbar: !readOnly,
    // One toolbar row instead of the Start and Insert tabs, as for Word files.
    ribbonType: "simple",
  });
  univer.registerPlugin(UniverDocsPlugin);
  univer.registerPlugin(UniverDocsUIPlugin);
  univer.registerPlugin(UniverDrawingPlugin);
  univer.registerPlugin(UniverSlidesPlugin);
  univer.registerPlugin(UniverSlidesUIPlugin);

  const unit = univer.createUnit(UniverInstanceType.UNIVER_SLIDE, data) as {
    getSnapshot: () => ISlideData;
  };

  return {
    getSnapshot: () => ({ kind: "pptx", data: unit.getSnapshot() }),
    dispose: () => {
      univer.dispose();
    },
  };
}

/**
 * Univer clips its toolbar and relies on moving tools into the overflow menu. The toolbar is
 * made scrollable so every tool, and the overflow menu itself, stays reachable if that falls short.
 */
const MOUNT_NODE_CLASS = [
  "h-full w-full",
  "[&_[data-u-comp=ribbon-toolbar]]:overflow-x-auto!",
  "[&_[data-u-comp=ribbon-toolbar]]:[scrollbar-width:thin]!",
].join(" ");

function createHost(
  mountNode: HTMLElement,
  snapshot: ContentEditorOfficeSnapshot,
  readOnly: boolean,
  signal?: AbortSignal,
  onEdit?: () => void,
): Promise<ContentEditorUniverHostHandle> {
  switch (snapshot.kind) {
    case "docx":
      return createDocsHost(mountNode, snapshot.data, readOnly, signal, onEdit);
    case "xlsx":
      return createSheetsHost(mountNode, snapshot.data, readOnly, signal, onEdit);
    case "pptx":
      if (!snapshot.base) {
        return createSlidesHost(mountNode, snapshot.data, readOnly, signal);
      }
      return readOnly
        ? createPptxSlideHost(mountNode, snapshot, snapshot.base, signal)
        : Promise.resolve(createPptxEditorHost(mountNode, snapshot, snapshot.base, onEdit));
  }
}

export async function mountCatUniverHost(input: {
  container: HTMLElement;
  snapshot: ContentEditorOfficeSnapshot;
  readOnly: boolean;
  signal?: AbortSignal;
  /** Called for each change the person makes to the file. */
  onEdit?: () => void;
}): Promise<ContentEditorUniverHostHandle> {
  // Univer renders its own React root into the element it is given and may finish unmounting
  // after dispose() returns. Each editor gets its own element, removed as a whole, so nothing
  // clears DOM out from under a root that is still unmounting.
  const mountNode = document.createElement("div");
  mountNode.className = MOUNT_NODE_CLASS;
  input.container.append(mountNode);

  try {
    const host = await createHost(
      mountNode,
      input.snapshot,
      input.readOnly,
      input.signal,
      input.onEdit,
    );
    return {
      getSnapshot: host.getSnapshot,
      dispose: () => {
        host.dispose();
        mountNode.remove();
      },
    };
  } catch (error) {
    mountNode.remove();
    throw error;
  }
}

export function isCatOfficeKind(value: string): value is ContentEditorOfficeKind {
  return value === "docx" || value === "xlsx" || value === "pptx";
}
