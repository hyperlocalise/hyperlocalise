"use client";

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
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { isComposing } from "@ui-sdk/core";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import {
  applyMarkerDrag,
  isDrawnMarkerTooSmall,
  markerFromPoints,
  nudgeMarker,
  pointInRect,
  type MarkerBox,
  type MarkerDragMode,
  type MarkerPoint,
} from "./image-lightbox-markers";
import { imageLightboxMessages } from "./image-lightbox.messages";

/** How a marker is drawn: a manual tag, an automatic match waiting for review, or lost. */
export type ImageLightboxMarkerTone = "manual" | "auto" | "missing";

export type ImageLightboxEditableMarker = MarkerBox & {
  id: string;
  label: string;
  tone: ImageLightboxMarkerTone;
  number?: number;
};

export type ImageLightboxEditOptions = {
  markers: ImageLightboxEditableMarker[];
  selectedMarkerId: string | null;
  onSelectMarker: (id: string | null) => void;
  /** Called once a move, resize or nudge ends. */
  onChangeMarker: (id: string, marker: MarkerBox) => void;
  onRemoveMarker: (id: string) => void;
  /** A box drawn and waiting for a string. */
  draft: MarkerBox | null;
  onDraftChange: (marker: MarkerBox | null) => void;
  /** Drag data type that may be dropped onto the image. */
  dropDataType: string;
  onDrop: (
    data: string,
    point: MarkerPoint,
    imageSize: { width: number; height: number } | null,
  ) => void;
  /** Read-only: markers can be selected but not drawn, moved or removed. */
  readOnly?: boolean;
};

type DragState =
  | {
      kind: "draw";
      pointerId: number;
      start: MarkerPoint;
    }
  | {
      kind: "marker";
      pointerId: number;
      id: string;
      mode: MarkerDragMode;
      origin: MarkerBox;
      startX: number;
      startY: number;
      moved: boolean;
    };

type Preview = { id: string | null; marker: MarkerBox };

const RESIZE_HANDLES: { mode: MarkerDragMode; className: string }[] = [
  { mode: "resize-nw", className: "-start-1.5 -top-1.5 cursor-nwse-resize" },
  { mode: "resize-ne", className: "-end-1.5 -top-1.5 cursor-nesw-resize" },
  { mode: "resize-sw", className: "-start-1.5 -bottom-1.5 cursor-nesw-resize" },
  { mode: "resize-se", className: "-end-1.5 -bottom-1.5 cursor-nwse-resize" },
];

const TONE_CLASSES: Record<ImageLightboxMarkerTone, string> = {
  manual: "border-solid border-success-solid bg-success-solid/20",
  auto: "border-dashed border-warning-border bg-warning-muted",
  missing: "border-dashed border-destructive-solid bg-destructive-solid/15",
};

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

function boxStyle(marker: MarkerBox) {
  return {
    left: `${marker.left}%`,
    top: `${marker.top}%`,
    width: `${marker.width}%`,
    height: `${marker.height}%`,
  };
}

/**
 * Sits over the image inside the zoom transform, so percentages map to the image at any
 * zoom. Drag on empty image draws a box; drag a marker to move it or a corner to resize.
 * Hold Space to pan instead.
 */
export function ImageLightboxEditLayer({
  edit,
  imageRef,
}: {
  edit: ImageLightboxEditOptions;
  imageRef: RefObject<HTMLImageElement | null>;
}) {
  const intl = useIntl();
  const layerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [isDropTarget, setIsDropTarget] = useState(false);
  const editRef = useRef(edit);
  useLayoutEffect(() => {
    editRef.current = edit;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isComposing(event)) return;
      const current = editRef.current;
      if (event.key === "Escape") {
        // Also from the string search, which takes focus once a box is drawn. The dialog
        // ignores Escape while something here is in progress (see ImageLightbox).
        if (dragRef.current?.kind === "draw") {
          dragRef.current = null;
          setPreview(null);
        } else if (current.draft) {
          current.onDraftChange(null);
        } else if (current.selectedMarkerId) {
          current.onSelectMarker(null);
        }
        return;
      }
      if (isTypingTarget(event.target)) {
        return;
      }
      if (event.key === " ") {
        setIsPanning(true);
        return;
      }
      const target = current.markers.find((marker) => marker.id === current.selectedMarkerId);
      if (!target || current.readOnly) {
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        current.onRemoveMarker(target.id);
        return;
      }
      const nudged = nudgeMarker(target, event.key, event.shiftKey);
      if (nudged) {
        event.preventDefault();
        current.onChangeMarker(target.id, nudged);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === " ") {
        setIsPanning(false);
      }
    };
    const onBlur = () => setIsPanning(false);
    // Capture: the dialog handles Escape on the document and stops it there.
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  const pointFor = (clientX: number, clientY: number) => {
    const rect = layerRef.current?.getBoundingClientRect();
    return rect ? pointInRect(rect, clientX, clientY) : { x: 0, y: 0 };
  };

  const capture = (pointerId: number) => {
    try {
      layerRef.current?.setPointerCapture(pointerId);
    } catch {
      // Synthetic pointers (tests, some pens) have no capture target.
    }
  };

  const handleLayerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    event.stopPropagation();
    if (edit.readOnly) {
      edit.onSelectMarker(null);
      return;
    }
    const start = pointFor(event.clientX, event.clientY);
    dragRef.current = { kind: "draw", pointerId: event.pointerId, start };
    capture(event.pointerId);
    setPreview({ id: null, marker: markerFromPoints(start, start) });
  };

  const handleMarkerPointerDown = (
    event: ReactPointerEvent<HTMLElement>,
    marker: ImageLightboxEditableMarker,
    mode: MarkerDragMode,
  ) => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    event.stopPropagation();
    edit.onSelectMarker(marker.id);
    if (edit.readOnly) {
      return;
    }
    dragRef.current = {
      kind: "marker",
      pointerId: event.pointerId,
      id: marker.id,
      mode,
      origin: { left: marker.left, top: marker.top, width: marker.width, height: marker.height },
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    capture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if (drag.kind === "draw") {
      setPreview({
        id: null,
        marker: markerFromPoints(drag.start, pointFor(event.clientX, event.clientY)),
      });
      return;
    }
    const rect = layerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const delta = {
      x: ((event.clientX - drag.startX) / rect.width) * 100,
      y: ((event.clientY - drag.startY) / rect.height) * 100,
    };
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 2) {
      return;
    }
    drag.moved = true;
    setPreview({ id: drag.id, marker: applyMarkerDrag(drag.origin, drag.mode, delta) });
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
    if (layerRef.current?.hasPointerCapture?.(event.pointerId)) {
      layerRef.current.releasePointerCapture(event.pointerId);
    }
    const last = preview;
    setPreview(null);
    if (cancelled) {
      return;
    }
    if (drag.kind === "draw") {
      const box = markerFromPoints(drag.start, pointFor(event.clientX, event.clientY));
      if (isDrawnMarkerTooSmall(box)) {
        // A click on empty image: let go of the selection and any waiting box.
        edit.onSelectMarker(null);
        edit.onDraftChange(null);
        return;
      }
      edit.onSelectMarker(null);
      edit.onDraftChange(box);
      return;
    }
    if (drag.moved && last?.id === drag.id) {
      edit.onChangeMarker(drag.id, last.marker);
    }
  };

  const handleDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (edit.readOnly || !event.dataTransfer.types.includes(edit.dropDataType)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsDropTarget(true);
  };

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    setIsDropTarget(false);
    if (edit.readOnly) {
      return;
    }
    const data = event.dataTransfer.getData(edit.dropDataType);
    if (!data) {
      return;
    }
    event.preventDefault();
    const image = imageRef.current;
    const imageSize =
      image && image.naturalWidth > 0 && image.naturalHeight > 0
        ? { width: image.naturalWidth, height: image.naturalHeight }
        : null;
    edit.onDrop(data, pointFor(event.clientX, event.clientY), imageSize);
  };

  return (
    <div
      ref={layerRef}
      data-testid="image-lightbox-edit-layer"
      aria-label={intl.formatMessage(
        edit.readOnly ? imageLightboxMessages.editLayerReadOnly : imageLightboxMessages.editLayer,
      )}
      role="group"
      className={cn(
        "absolute inset-0 touch-none select-none",
        isPanning ? "pointer-events-none" : edit.readOnly ? "cursor-default" : "cursor-crosshair",
        isDropTarget && "outline-2 outline-offset-2 outline-info",
      )}
      onPointerDown={handleLayerPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => finishDrag(event, false)}
      onPointerCancel={(event) => finishDrag(event, true)}
      onDragOver={handleDragOver}
      onDragLeave={() => setIsDropTarget(false)}
      onDrop={handleDrop}
    >
      {edit.markers.map((marker) => {
        const isSelected = marker.id === edit.selectedMarkerId;
        const box = preview?.id === marker.id ? preview.marker : marker;
        return (
          <div
            key={marker.id}
            role="button"
            tabIndex={-1}
            aria-pressed={isSelected}
            aria-label={
              marker.number === undefined
                ? intl.formatMessage(imageLightboxMessages.markerLabel, { label: marker.label })
                : intl.formatMessage(imageLightboxMessages.numberedMarkerLabel, {
                    number: marker.number,
                    label: marker.label,
                  })
            }
            data-marker-id={marker.id}
            data-tone={marker.tone}
            className={cn(
              "absolute rounded-sm border-2 inset-ring inset-ring-white/35",
              TONE_CLASSES[marker.tone],
              edit.readOnly ? "cursor-pointer" : "cursor-move",
              isSelected && "z-10 ring-2 ring-white ring-offset-1 ring-offset-black/40",
            )}
            style={boxStyle(box)}
            onPointerDown={(event) => handleMarkerPointerDown(event, marker, "move")}
          >
            {marker.number !== undefined ? (
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute -top-2.5 start-full ms-1 grid min-w-5 place-items-center rounded-full px-1 text-2xs leading-5 font-semibold text-white shadow-resting",
                  marker.tone === "manual"
                    ? "bg-success-solid"
                    : "bg-warning-solid text-warning-foreground",
                  isSelected && "bg-primary-solid text-primary-foreground",
                )}
              >
                {marker.number}
              </span>
            ) : null}
            {isSelected && !edit.readOnly
              ? RESIZE_HANDLES.map((handle) => (
                  <span
                    key={handle.mode}
                    data-handle={handle.mode}
                    aria-hidden="true"
                    className={cn(
                      "absolute size-3 rounded-full border border-black/40 bg-white",
                      handle.className,
                    )}
                    onPointerDown={(event) => handleMarkerPointerDown(event, marker, handle.mode)}
                  />
                ))
              : null}
          </div>
        );
      })}
      {edit.draft && !(preview && preview.id === null) ? (
        <div
          role="img"
          data-testid="image-lightbox-draft-marker"
          aria-label={intl.formatMessage(imageLightboxMessages.draftMarker)}
          className="pointer-events-none absolute rounded-sm border-2 border-dashed border-info bg-info-muted"
          style={boxStyle(edit.draft)}
        />
      ) : null}
      {preview && preview.id === null ? (
        <div
          className="pointer-events-none absolute rounded-sm border-2 border-dashed border-info bg-info-muted"
          style={boxStyle(preview.marker)}
        />
      ) : null}
    </div>
  );
}
