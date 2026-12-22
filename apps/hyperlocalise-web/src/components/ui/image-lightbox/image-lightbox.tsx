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
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  ArrowLeftIcon,
  XIcon,
  MagnifyingGlassPlusIcon,
  MagnifyingGlassMinusIcon,
} from "@phosphor-icons/react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogOverlay, DialogPortal, DialogTrigger } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import {
  centerBetweenPoints,
  clampLightboxScale,
  distanceBetweenPoints,
  DRAG_THRESHOLD_PX,
  LIGHTBOX_DOUBLE_TAP_ZOOM,
  LIGHTBOX_ZOOM_STEP,
  MAX_LIGHTBOX_SCALE,
  MIN_LIGHTBOX_SCALE,
  TAP_MAX_DISTANCE_PX,
  TAP_MAX_DURATION_MS,
  translateForZoom,
  type Point,
  type Translate,
} from "@/components/ui/image-lightbox/image-lightbox-gestures";
import {
  ImageLightboxEditLayer,
  type ImageLightboxEditOptions,
} from "@/components/ui/image-lightbox/image-lightbox-edit-layer";
import { imageLightboxMessages } from "@/components/ui/image-lightbox/image-lightbox.messages";

export type ImageLightboxMarker = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type ImageLightboxViewportProps = {
  alt: string;
  imageUrl: string;
  markers?: ImageLightboxMarker[];
  /** Turns the viewer into tagging mode; `markers` is ignored. */
  edit?: ImageLightboxEditOptions;
  workspace?: boolean;
};

type PinchState = {
  startDistance: number;
  startScale: number;
  startTranslate: Translate;
  center: Point;
};

type TapState = {
  time: number;
  x: number;
  y: number;
};

function ImageLightboxViewport({
  alt,
  imageUrl,
  markers = [],
  edit,
  workspace = false,
}: ImageLightboxViewportProps) {
  const intl = useIntl();
  const controlClass = workspace ? undefined : "text-white hover:bg-white/10 hover:text-white";
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [scale, setScale] = useState(MIN_LIGHTBOX_SCALE);
  const [translate, setTranslate] = useState<Translate>({ x: 0, y: 0 });
  const [isGesturing, setIsGesturing] = useState(false);

  const scaleRef = useRef(scale);
  const translateRef = useRef(translate);
  const activePointersRef = useRef(new Map<number, Point>());
  const dragPointerRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const pinchStateRef = useRef<PinchState | null>(null);
  const lastTapRef = useRef<TapState | null>(null);
  const pointerStartRef = useRef<{ pointerId: number; x: number; y: number; time: number } | null>(
    null,
  );
  const hasDraggedRef = useRef(false);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    translateRef.current = translate;
  }, [translate]);

  const commitView = useCallback((nextScale: number, nextTranslate: Translate) => {
    scaleRef.current = nextScale;
    translateRef.current = nextTranslate;
    setScale(nextScale);
    setTranslate(nextTranslate);
  }, []);

  const resetView = useCallback(() => {
    commitView(MIN_LIGHTBOX_SCALE, { x: 0, y: 0 });
  }, [commitView]);

  const applyZoom = useCallback(
    (getNextScale: (currentScale: number) => number, anchor?: Point) => {
      const currentScale = scaleRef.current;
      const nextScale = clampLightboxScale(getNextScale(currentScale));
      if (nextScale === currentScale) {
        return;
      }

      if (anchor && viewportRef.current) {
        const nextTranslate = translateForZoom({
          viewportRect: viewportRef.current.getBoundingClientRect(),
          anchor,
          currentTranslate: translateRef.current,
          currentScale,
          nextScale,
        });
        commitView(nextScale, nextTranslate);
        return;
      }

      commitView(
        nextScale,
        nextScale === MIN_LIGHTBOX_SCALE ? { x: 0, y: 0 } : translateRef.current,
      );
    },
    [commitView],
  );

  const zoomIn = useCallback(() => {
    applyZoom((currentScale) => currentScale + LIGHTBOX_ZOOM_STEP);
  }, [applyZoom]);

  const zoomOut = useCallback(() => {
    applyZoom((currentScale) => currentScale - LIGHTBOX_ZOOM_STEP);
  }, [applyZoom]);

  const toggleDoubleTapZoom = useCallback(
    (anchor: Point) => {
      if (scaleRef.current > MIN_LIGHTBOX_SCALE) {
        resetView();
        return;
      }

      applyZoom(() => LIGHTBOX_DOUBLE_TAP_ZOOM, anchor);
    },
    [applyZoom, resetView],
  );

  const updatePinch = useCallback(() => {
    const pointers = [...activePointersRef.current.values()];
    const pinchState = pinchStateRef.current;
    const viewport = viewportRef.current;

    if (pointers.length < 2 || !pinchState || !viewport) {
      return;
    }

    const distance = distanceBetweenPoints(pointers[0]!, pointers[1]!);
    if (distance <= 0 || pinchState.startDistance <= 0) {
      return;
    }

    const nextScale = clampLightboxScale(
      pinchState.startScale * (distance / pinchState.startDistance),
    );
    const nextTranslate = translateForZoom({
      viewportRect: viewport.getBoundingClientRect(),
      anchor: pinchState.center,
      currentTranslate: pinchState.startTranslate,
      currentScale: pinchState.startScale,
      nextScale,
    });

    commitView(nextScale, nextTranslate);
  }, [commitView]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomIn();
      } else if (event.key === "-") {
        event.preventDefault();
        zoomOut();
      } else if (event.key === "0") {
        event.preventDefault();
        resetView();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [resetView, zoomIn, zoomOut]);

  const handleWheel = useCallback(
    (event: ReactWheelEvent<HTMLDivElement>) => {
      event.preventDefault();
      const direction = event.deltaY < 0 ? LIGHTBOX_ZOOM_STEP : -LIGHTBOX_ZOOM_STEP;
      applyZoom((currentScale) => currentScale + direction, {
        x: event.clientX,
        y: event.clientY,
      });
    },
    [applyZoom],
  );

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    activePointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    setIsGesturing(true);

    if (activePointersRef.current.size === 2) {
      const [first, second] = [...activePointersRef.current.values()];
      pinchStateRef.current = {
        startDistance: distanceBetweenPoints(first!, second!),
        startScale: scaleRef.current,
        startTranslate: translateRef.current,
        center: centerBetweenPoints(first!, second!),
      };
      dragPointerRef.current = null;
      pointerStartRef.current = null;
      hasDraggedRef.current = true;
      return;
    }

    pointerStartRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: Date.now(),
    };
    hasDraggedRef.current = false;
  }, []);

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!activePointersRef.current.has(event.pointerId)) {
        return;
      }

      activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      if (activePointersRef.current.size >= 2) {
        if (!pinchStateRef.current) {
          const [first, second] = [...activePointersRef.current.values()];
          pinchStateRef.current = {
            startDistance: distanceBetweenPoints(first!, second!),
            startScale: scaleRef.current,
            startTranslate: translateRef.current,
            center: centerBetweenPoints(first!, second!),
          };
        }

        updatePinch();
        return;
      }

      const pointerStart = pointerStartRef.current;
      if (!pointerStart || pointerStart.pointerId !== event.pointerId) {
        return;
      }

      const deltaX = event.clientX - pointerStart.x;
      const deltaY = event.clientY - pointerStart.y;
      const distanceMoved = Math.hypot(deltaX, deltaY);

      if (!hasDraggedRef.current) {
        if (distanceMoved < DRAG_THRESHOLD_PX || scaleRef.current <= MIN_LIGHTBOX_SCALE) {
          return;
        }

        hasDraggedRef.current = true;
        dragPointerRef.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }

      const dragPointer = dragPointerRef.current;
      if (!dragPointer || dragPointer.pointerId !== event.pointerId) {
        return;
      }

      const frameDeltaX = event.clientX - dragPointer.x;
      const frameDeltaY = event.clientY - dragPointer.y;

      dragPointerRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      };

      const nextTranslate = {
        x: translateRef.current.x + frameDeltaX,
        y: translateRef.current.y + frameDeltaY,
      };
      translateRef.current = nextTranslate;
      setTranslate(nextTranslate);
    },
    [updatePinch],
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const pointerStart = pointerStartRef.current;
      const wasPinching = pinchStateRef.current != null;

      activePointersRef.current.delete(event.pointerId);

      if (activePointersRef.current.size < 2) {
        pinchStateRef.current = null;
      }

      if (dragPointerRef.current?.pointerId === event.pointerId) {
        dragPointerRef.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }

      if (
        pointerStart?.pointerId === event.pointerId &&
        !hasDraggedRef.current &&
        !wasPinching &&
        activePointersRef.current.size === 0
      ) {
        const now = Date.now();
        const lastTap = lastTapRef.current;
        const tapDistance = lastTap
          ? Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y)
          : Number.POSITIVE_INFINITY;

        if (
          lastTap &&
          now - lastTap.time <= TAP_MAX_DURATION_MS &&
          tapDistance <= TAP_MAX_DISTANCE_PX
        ) {
          lastTapRef.current = null;
          toggleDoubleTapZoom({ x: event.clientX, y: event.clientY });
        } else {
          lastTapRef.current = {
            time: now,
            x: event.clientX,
            y: event.clientY,
          };
        }
      }

      if (pointerStart?.pointerId === event.pointerId) {
        pointerStartRef.current = null;
      }

      if (activePointersRef.current.size === 0) {
        setIsGesturing(false);
      }
    },
    [toggleDoubleTapZoom],
  );

  return (
    <>
      <div
        ref={viewportRef}
        data-testid="image-lightbox-viewport"
        className={cn(
          "relative min-h-0 flex-1 touch-none overflow-hidden",
          workspace ? "bg-secondary [container-type:size]" : "bg-black/40",
          scale > MIN_LIGHTBOX_SCALE
            ? "cursor-grab active:cursor-grabbing"
            : edit
              ? "cursor-default"
              : "cursor-zoom-in",
        )}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div
          className={cn("flex size-full items-center justify-center", workspace && "p-3 sm:p-6")}
        >
          <div
            className={cn(
              "relative max-h-full max-w-full will-change-transform",
              !isGesturing && "transition-transform duration-75",
            )}
            style={{
              transform: `translate(${translate.x}px, ${translate.y}px) scale(${scale})`,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imageRef}
              src={imageUrl || undefined}
              alt={alt}
              className={cn(
                "block max-h-[calc(100dvh-7rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] object-contain select-none",
                edit ? "max-w-full" : "max-w-[calc(100vw-2rem)]",
                workspace && "max-h-[calc(100cqh-1.5rem)] rounded-md sm:max-h-[calc(100cqh-3rem)]",
              )}
              draggable={false}
            />
            {edit ? <ImageLightboxEditLayer edit={edit} imageRef={imageRef} /> : null}
            {(edit ? [] : markers).map((marker, index) => (
              <span
                key={`${marker.left}-${marker.top}-${index}`}
                className={cn(
                  "pointer-events-none absolute rounded-sm border-2 border-success-solid bg-success-solid/20",
                  "inset-ring inset-ring-white/35",
                )}
                style={{
                  left: `${marker.left}%`,
                  top: `${marker.top}%`,
                  width: `${marker.width}%`,
                  height: `${marker.height}%`,
                }}
              />
            ))}
          </div>
        </div>
      </div>

      <div
        className={cn(
          "flex items-center gap-1 border-t px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]",
          workspace ? "justify-start bg-background" : "justify-center border-white/10 bg-black/60",
        )}
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={controlClass}
                onClick={zoomOut}
                disabled={scale <= MIN_LIGHTBOX_SCALE}
                aria-label={intl.formatMessage(imageLightboxMessages.zoomOut)}
              >
                <MagnifyingGlassMinusIcon />
              </Button>
            }
          />
          <TooltipContent side="top">
            <FormattedMessage {...imageLightboxMessages.zoomOut} />
          </TooltipContent>
        </Tooltip>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn("min-w-16", controlClass)}
          onClick={resetView}
          disabled={scale === MIN_LIGHTBOX_SCALE && translate.x === 0 && translate.y === 0}
        >
          <span className="sr-only">{intl.formatMessage(imageLightboxMessages.resetZoom)} </span>
          <FormattedMessage
            {...imageLightboxMessages.zoomLevel}
            values={{ percent: Math.round(scale * 100) }}
          />
        </Button>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={controlClass}
                onClick={zoomIn}
                disabled={scale >= MAX_LIGHTBOX_SCALE}
                aria-label={intl.formatMessage(imageLightboxMessages.zoomIn)}
              >
                <MagnifyingGlassPlusIcon />
              </Button>
            }
          />
          <TooltipContent side="top">
            <FormattedMessage {...imageLightboxMessages.zoomIn} />
          </TooltipContent>
        </Tooltip>
      </div>
    </>
  );
}

export type ImageLightboxProps = {
  alt: string;
  imageUrl: string;
  markers?: ImageLightboxMarker[];
  title?: string | null;
  /** Opens the viewer on click. Leave it out and pass `open` to control the viewer. */
  trigger?: ReactNode;
  triggerClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Edit mode: markers can be drawn, moved, resized and removed. */
  edit?: ImageLightboxEditOptions;
  /** Shown beside the image, for example the strings tagged on it. */
  sidePanel?: ReactNode;
  /** Extra buttons in the header, before Close. */
  headerActions?: ReactNode;
  /** Uses the app surface and a return button for an embedded editing workflow. */
  workspaceBackLabel?: string;
};

export function ImageLightbox({
  alt,
  imageUrl,
  markers,
  title,
  trigger,
  triggerClassName,
  open: controlledOpen,
  onOpenChange,
  edit,
  sidePanel,
  headerActions,
  workspaceBackLabel,
}: ImageLightboxProps) {
  const intl = useIntl();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [viewportKey, setViewportKey] = useState(0);
  const open = controlledOpen ?? uncontrolledOpen;
  const workspace = workspaceBackLabel !== undefined;

  const handleOpenChange = useCallback(
    (nextOpen: boolean, details?: DialogPrimitive.Root.ChangeEventDetails) => {
      // In edit mode Escape first cancels the box being drawn or lets go of the selection;
      // the edit layer handles that, so the viewer stays open.
      if (
        !nextOpen &&
        edit &&
        details?.reason === "escape-key" &&
        (edit.draft || edit.selectedMarkerId)
      ) {
        details.cancel();
        return;
      }
      setUncontrolledOpen(nextOpen);
      onOpenChange?.(nextOpen);
      if (!nextOpen) {
        setViewportKey((current) => current + 1);
      }
    },
    [edit, onOpenChange],
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? (
        <DialogTrigger
          render={
            <button
              type="button"
              className={cn(
                "block w-full cursor-zoom-in text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                triggerClassName,
              )}
            />
          }
          aria-label={intl.formatMessage(imageLightboxMessages.openPreview)}
        >
          {trigger}
        </DialogTrigger>
      ) : null}
      <DialogPortal>
        <DialogOverlay tone="media" />
        <DialogPrimitive.Popup
          data-slot="dialog-content"
          className="fixed inset-0 z-dialog flex flex-col outline-none transition-opacity duration-enter data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-exit"
        >
          {workspace ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <DialogPrimitive.Close render={<Button type="button" variant="ghost" size="sm" />}>
                <ArrowLeftIcon />
                {workspaceBackLabel}
              </DialogPrimitive.Close>
              <DialogPrimitive.Title className="min-w-0 flex-1 truncate border-s ps-3 text-sm font-semibold sm:text-base">
                {title ?? alt}
              </DialogPrimitive.Title>
              {headerActions}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-black/60 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
              <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-sm font-medium">
                {title ?? alt}
              </DialogPrimitive.Title>
              {headerActions}
              <Tooltip>
                <TooltipTrigger
                  render={
                    <DialogPrimitive.Close
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="text-white hover:bg-white/10 hover:text-white"
                          aria-label={intl.formatMessage(imageLightboxMessages.close)}
                        >
                          <XIcon />
                        </Button>
                      }
                    />
                  }
                />
                <TooltipContent side="bottom" align="end">
                  <FormattedMessage {...imageLightboxMessages.close} />
                </TooltipContent>
              </Tooltip>
            </div>
          )}

          {open ? (
            sidePanel ? (
              <div className="flex min-h-0 flex-1 flex-col md:flex-row">
                <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                  <ImageLightboxViewport
                    key={viewportKey}
                    alt={alt}
                    imageUrl={imageUrl}
                    markers={markers}
                    edit={edit}
                    workspace={workspace}
                  />
                </div>
                <aside
                  className={cn(
                    "flex max-h-[52dvh] min-h-0 w-full flex-col border-t bg-background text-foreground md:max-h-none md:w-96 md:border-t-0 md:border-s",
                    workspace ? "lg:w-[25rem]" : "border-white/10",
                  )}
                >
                  {sidePanel}
                </aside>
              </div>
            ) : (
              <ImageLightboxViewport
                key={viewportKey}
                alt={alt}
                imageUrl={imageUrl}
                markers={markers}
                edit={edit}
              />
            )
          ) : null}
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}
