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
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { imageGenerationLoadingCardMessages as messages } from "./image-generation-loading-card.messages";

/** Distance between halftone dot centres, in CSS pixels. */
const DOT_PITCH = 4;
/** Dot radius as a fraction of the pitch. */
const DOT_RADIUS_RATIO = 0.36;
/** Size of one colour-field sample, in CSS pixels; the field is upscaled smoothly. */
const FIELD_CELL = 6;
const HEX_ROW_RATIO = Math.sqrt(3) / 2;

/*
 * While the image generates, the card plays a train of ripples. Each one rises out of the dark as
 * a soft glow somewhere off-centre. Its outer edge races outward and squares off against the card,
 * while a dark hole opens more slowly behind it, so the glow thickens into a band and then thins
 * into a rim pressed against the edges. The next ripple is already rising inside the hole.
 */
const RIPPLE_INTERVAL_MS = 1_900;
const RIPPLE_LIFETIME_MS = 3_000;
const RIPPLE_FADE_IN = 0.15;
const RIPPLE_FADE_OUT_START = 0.68;
/** Outer edge at birth and at the end of its life, where 1 touches the card's edges. */
const RIPPLE_START_RADIUS = 0.3;
const RIPPLE_END_RADIUS = 1.18;
/** The hole as a fraction of the outer edge: nearly closed at birth, a thin rim at the end. */
const RIPPLE_START_HOLLOW = 0.05;
const RIPPLE_END_HOLLOW = 0.86;
/** Superellipse exponent: 2 is an ellipse, higher hugs the card's rounded rectangle. */
const RIPPLE_START_ROUNDNESS = 2;
const RIPPLE_END_ROUNDNESS = 4.5;
/** How far from the centre a ripple may be born, as a fraction of the half-size. */
const RIPPLE_ORIGIN_SPREAD = 0.45;
const RIPPLE_WOBBLE = 0.12;
/** Frame shown when the user prefers reduced motion: a band part-way across the card. */
const STATIC_FRAME_MS = RIPPLE_INTERVAL_MS + 1_300;

/*
 * When the image is ready the ripples sink into the dark and a point of light gathers in the
 * middle. It bursts open as a disc with a bright rim, the image showing through its dots, until
 * the disc fills the card. Then the dots dissolve into the image itself.
 */
const REVEAL_GATHER_MS = 380;
const REVEAL_BURST_MS = 900;
const REVEAL_SETTLE_MS = 480;
const REVEAL_SEED_RADIUS = 0.14;
const REVEAL_END_RADIUS = 1.3;
/** Where the image starts inside the disc, as a fraction of its radius. */
const REVEAL_IMAGE_EDGE = 0.72;

type Rgb = readonly [number, number, number];
type Stops = ReadonlyArray<readonly [position: number, color: Rgb]>;

type Palette = {
  /** The card's own surface; dots at this colour disappear into it. */
  floor: Rgb;
  /** Ripple colour across its band: 0 is the edge of the hole, 1 the outer edge. */
  band: Stops;
  /** Reveal disc colour by distance from its centre, where 1 is its rim. */
  disc: Stops;
};

/*
 * A diffraction spectrum: short wavelengths on the inside of each ring and long ones on the
 * outside. On the dark card the colours are luminous with a near-white crest where they overlap;
 * on the light card they are deeper and more saturated so they read against white.
 */
const DARK_FLOOR: Rgb = [14, 14, 14];
const DARK_PALETTE: Palette = {
  floor: DARK_FLOOR,
  band: [
    [-0.18, DARK_FLOOR],
    [0, [0x6a, 0x4c, 0xf5]],
    [0.12, [0x3d, 0x8b, 0xff]],
    [0.26, [0xe6, 0xf6, 0xff]],
    [0.38, [0x7c, 0xe8, 0xf2]],
    [0.5, [0x8c, 0xf0, 0x9a]],
    [0.62, [0xff, 0xe2, 0x6a]],
    [0.75, [0xff, 0x9a, 0x4a]],
    [0.88, [0xf2, 0x4d, 0x6e]],
    [1, [0x8a, 0x2c, 0x78]],
    [1.4, DARK_FLOOR],
  ],
  disc: [
    [0, [0xe6, 0xf6, 0xff]],
    [0.78, [0xe6, 0xf6, 0xff]],
    [0.86, [0x7c, 0xe8, 0xf2]],
    [0.92, [0x8c, 0xf0, 0x9a]],
    [0.98, [0xff, 0xe2, 0x6a]],
    [1.04, [0xff, 0x9a, 0x4a]],
    [1.12, [0xf2, 0x4d, 0x6e]],
    [1.22, [0x8a, 0x2c, 0x78]],
    [1.5, DARK_FLOOR],
  ],
};

const LIGHT_FLOOR: Rgb = [0xfa, 0xfa, 0xfa];
const LIGHT_PALETTE: Palette = {
  floor: LIGHT_FLOOR,
  band: [
    [-0.18, LIGHT_FLOOR],
    [0, [0x5b, 0x3d, 0xe8]],
    [0.14, [0x25, 0x63, 0xeb]],
    [0.28, [0x06, 0xb6, 0xd4]],
    [0.42, [0x16, 0xa3, 0x4a]],
    [0.56, [0xea, 0xb3, 0x08]],
    [0.7, [0xf9, 0x73, 0x16]],
    [0.84, [0xe1, 0x1d, 0x48]],
    [1, [0xc0, 0x26, 0xd3]],
    [1.4, LIGHT_FLOOR],
  ],
  disc: [
    [0, [0x9d, 0xb8, 0xff]],
    [0.78, [0x9d, 0xb8, 0xff]],
    [0.86, [0x06, 0xb6, 0xd4]],
    [0.92, [0x16, 0xa3, 0x4a]],
    [0.98, [0xea, 0xb3, 0x08]],
    [1.04, [0xf9, 0x73, 0x16]],
    [1.12, [0xe1, 0x1d, 0x48]],
    [1.22, [0xc0, 0x26, 0xd3]],
    [1.5, LIGHT_FLOOR],
  ],
};

/**
 * Keeps whichever colour stands out most from the card's surface, so overlapping ripples and the
 * reveal disc layer the same way on a dark or a light card.
 */
function keepStrongest(pixel: number[], floor: Rgb, color: readonly number[], amount: number) {
  let weight = 0;
  for (let channel = 0; channel < 3; channel++) {
    weight += Math.abs(color[channel] - floor[channel]) * amount;
  }
  if (weight <= pixel[3]) return;
  for (let channel = 0; channel < 3; channel++) {
    pixel[channel] = floor[channel] + (color[channel] - floor[channel]) * amount;
  }
  pixel[3] = weight;
}

const shapeClassNames = {
  block: "rounded-xl",
  control: "rounded-lg",
} as const;

const DEFAULT_ASPECT_RATIO = 4 / 3;
const DEFAULT_EXPECTED_DURATION_MS = 20_000;
/** Simulated progress approaches this ceiling and never claims completion. */
const SIMULATED_PROGRESS_CEILING = 95;
const PROGRESS_TICK_MS = 200;

function simulatedProgress(elapsedMs: number, expectedDurationMs: number) {
  const timeConstant = Math.max(expectedDurationMs, 1) / 2.5;
  return SIMULATED_PROGRESS_CEILING * (1 - Math.exp(-elapsedMs / timeConstant));
}

/** Interpolates a colour ramp at `position` into `out`. */
function sampleStops(stops: Stops, position: number, out: number[]) {
  let lower = stops[0];
  let upper = stops[stops.length - 1];
  for (let stop = 1; stop < stops.length; stop++) {
    if (position <= stops[stop][0]) {
      lower = stops[stop - 1];
      upper = stops[stop];
      break;
    }
    lower = upper = stops[stop];
  }
  const span = upper[0] - lower[0];
  const mix = span > 0 ? clamp01((position - lower[0]) / span) : 0;
  for (let channel = 0; channel < 3; channel++) {
    out[channel] = lower[1][channel] + (upper[1][channel] - lower[1][channel]) * mix;
  }
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(value: number) {
  return 1 - (1 - clamp01(value)) ** 3;
}

function easeOutQuad(value: number) {
  return 1 - (1 - clamp01(value)) ** 2;
}

function easeInOutSine(value: number) {
  return (1 - Math.cos(Math.PI * clamp01(value))) / 2;
}

/** Stable pseudo-random value in [-1, 1] for a ripple, so each one starts somewhere new. */
function rippleNoise(index: number, salt: number) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43_758.545_3;
  return (value - Math.floor(value)) * 2 - 1;
}

/** Distance from the centre in card space, rounding from an ellipse to the card's shape. */
function superellipse(x: number, y: number, roundness: number) {
  return (Math.abs(x) ** roundness + Math.abs(y) ** roundness) ** (1 / roundness);
}

type Ripple = {
  index: number;
  centerX: number;
  centerY: number;
  outer: number;
  hollow: number;
  roundness: number;
  strength: number;
};

function activeRipples(elapsedMs: number, dim: number): Ripple[] {
  const ripples: Ripple[] = [];
  if (dim <= 0) return ripples;
  const newest = Math.floor(elapsedMs / RIPPLE_INTERVAL_MS);
  const oldest = Math.max(0, Math.ceil((elapsedMs - RIPPLE_LIFETIME_MS) / RIPPLE_INTERVAL_MS));
  for (let index = oldest; index <= newest; index++) {
    const life = (elapsedMs - index * RIPPLE_INTERVAL_MS) / RIPPLE_LIFETIME_MS;
    if (life < 0 || life >= 1) continue;
    // The outer edge leads; the hole lags behind and catches up at the edges.
    const reach = easeOutCubic(life);
    const drift = 1 - reach;
    ripples.push({
      index,
      centerX: rippleNoise(index, 1) * RIPPLE_ORIGIN_SPREAD * drift,
      centerY: rippleNoise(index, 2) * RIPPLE_ORIGIN_SPREAD * drift,
      outer: RIPPLE_START_RADIUS + (RIPPLE_END_RADIUS - RIPPLE_START_RADIUS) * reach,
      hollow: RIPPLE_START_HOLLOW + (RIPPLE_END_HOLLOW - RIPPLE_START_HOLLOW) * easeInOutSine(life),
      roundness: RIPPLE_START_ROUNDNESS + (RIPPLE_END_ROUNDNESS - RIPPLE_START_ROUNDNESS) * reach,
      strength:
        dim *
        smoothstep(0, RIPPLE_FADE_IN, life) *
        (1 - smoothstep(RIPPLE_FADE_OUT_START, 1, life)),
    });
  }
  return ripples;
}

type RevealFrame = {
  /** Radius of the disc of light, where 1 touches the card's edges. */
  radius: number;
  roundness: number;
  /** How much of the image shows inside the disc, from 0 to 1. */
  imageAmount: number;
  /** How much of the loading ripples remain, from 1 down to 0. */
  ripples: number;
};

function revealFrame(revealMs: number): RevealFrame {
  const gather = clamp01(revealMs / REVEAL_GATHER_MS);
  const burst = clamp01((revealMs - REVEAL_GATHER_MS) / REVEAL_BURST_MS);
  const grown = easeOutQuad(burst);
  return {
    radius:
      REVEAL_SEED_RADIUS * easeOutCubic(gather) + (REVEAL_END_RADIUS - REVEAL_SEED_RADIUS) * grown,
    roundness: RIPPLE_START_ROUNDNESS + (RIPPLE_END_ROUNDNESS - RIPPLE_START_ROUNDNESS) * grown,
    imageAmount: smoothstep(0.05, 0.35, burst),
    ripples: 1 - smoothstep(0, 1, gather),
  };
}

/**
 * Writes one frame into the low-resolution colour field and, while revealing, the image mask:
 * where the mask is opaque the image shows through the dots instead of the field.
 */
function paintField(
  field: ImageData,
  mask: ImageData | null,
  palette: Palette,
  loadingMs: number,
  reveal: RevealFrame | null,
) {
  const { width: columns, height: rows, data } = field;
  const { floor } = palette;
  const ripples = activeRipples(loadingMs, reveal ? reveal.ripples : 1);
  const color = [0, 0, 0];
  /** Red, green, blue, and how far that colour stands out from the floor. */
  const pixel = [0, 0, 0, 0];

  for (let row = 0; row < rows; row++) {
    // Card coordinates from -1 to 1 on each axis, so shapes take the card's proportions.
    const cardY = ((row + 0.5) / rows) * 2 - 1;
    for (let column = 0; column < columns; column++) {
      const cardX = ((column + 0.5) / columns) * 2 - 1;
      const index = (row * columns + column) * 4;
      pixel[0] = floor[0];
      pixel[1] = floor[1];
      pixel[2] = floor[2];
      pixel[3] = 0;
      for (const ripple of ripples) {
        const x = cardX - ripple.centerX;
        const y = cardY - ripple.centerY;
        const angle = Math.atan2(y, x);
        const wobble =
          1 +
          RIPPLE_WOBBLE * Math.sin(2 * angle + ripple.index * 1.7 + loadingMs * 0.0009) +
          RIPPLE_WOBBLE * 0.5 * Math.sin(3 * angle - ripple.index * 2.3 - loadingMs * 0.0006);
        const distance = superellipse(x, y, ripple.roundness) / wobble;
        const inner = ripple.outer * ripple.hollow;
        sampleStops(palette.band, (distance - inner) / (ripple.outer - inner), color);
        keepStrongest(pixel, floor, color, ripple.strength);
      }
      let imageAlpha = 0;
      if (reveal && reveal.radius > 0) {
        const angle = Math.atan2(cardY, cardX);
        const wobble = 1 + 0.05 * Math.sin(3 * angle + reveal.radius * 4);
        const edge = superellipse(cardX, cardY, reveal.roundness) / (reveal.radius * wobble);
        imageAlpha = reveal.imageAmount * smoothstep(1, REVEAL_IMAGE_EDGE, edge);
        // The disc glows while it gathers, then fades to the card's surface wherever the image
        // takes over, so letterboxing around the image matches the card.
        sampleStops(palette.disc, edge, color);
        keepStrongest(pixel, floor, color, 1 - imageAlpha);
      }
      data[index] = pixel[0];
      data[index + 1] = pixel[1];
      data[index + 2] = pixel[2];
      data[index + 3] = 255;
      if (mask) {
        mask.data[index + 3] = imageAlpha * 255;
      }
    }
  }
}

/** One tile of a hexagonal dot grid, drawn in device pixels. */
function createDotTile(ratio: number) {
  const pitch = Math.max(2, Math.round(DOT_PITCH * ratio));
  const rowHeight = Math.max(2, Math.round(pitch * HEX_ROW_RATIO));
  const tile = document.createElement("canvas");
  tile.width = pitch;
  tile.height = rowHeight * 2;
  const context = tile.getContext("2d");
  if (!context) return null;
  const radius = pitch * DOT_RADIUS_RATIO;
  const dots: Array<[number, number]> = [
    [pitch / 2, rowHeight / 2],
    [0, rowHeight * 1.5],
    [pitch, rowHeight * 1.5],
  ];
  context.fillStyle = "#000";
  for (const [x, y] of dots) {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }
  return tile;
}

/** Draws `image` into `context`'s canvas the way `object-fit: contain` would. */
function drawContained(context: CanvasRenderingContext2D, image: HTMLImageElement) {
  const { width, height } = context.canvas;
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  context.clearRect(0, 0, width, height);
  context.drawImage(
    image,
    (width - drawWidth) / 2,
    (height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
}

export type ImageGenerationLoadingCardProps = {
  /** Expected output width in pixels; also sets the card's aspect ratio. */
  width?: number | null;
  /** Expected output height in pixels; also sets the card's aspect ratio. */
  height?: number | null;
  /** Controlled progress from 0 to 100. When omitted, progress is simulated. */
  progress?: number;
  /** Epoch milliseconds when generation began, so remounts keep simulated progress. */
  startedAt?: number;
  /** Typical generation time used to pace simulated progress. */
  expectedDurationMs?: number;
  /** CSS length capping the card height; width shrinks to keep the aspect ratio. */
  maxHeight?: string;
  /** The finished image. Once it loads, the card plays the reveal into it. */
  revealSrc?: string | null;
  /** Alt text for the finished image while the card shows it. */
  revealAlt?: string;
  /** Called when the reveal has finished, or at once when it cannot play. */
  onRevealComplete?: () => void;
  /** `control` has the corners of a small image in a gallery. */
  shape?: keyof typeof shapeClassNames;
};

/**
 * Holds the place of an image while a model makes it, then reveals it. For an image that exists and
 * is only loading, use `Skeleton`.
 */
export function ImageGenerationLoadingCard({
  width,
  height,
  progress,
  startedAt,
  expectedDurationMs = DEFAULT_EXPECTED_DURATION_MS,
  maxHeight,
  revealSrc,
  revealAlt = "",
  onRevealComplete,
  shape = "block",
}: ImageGenerationLoadingCardProps) {
  const intl = useIntl();
  const reduceMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [startTime] = useState(() => startedAt ?? Date.now());
  const [simulated, setSimulated] = useState(() =>
    Math.floor(simulatedProgress(Date.now() - startTime, expectedDurationMs)),
  );
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [settledSrc, setSettledSrc] = useState<string | null>(null);
  const onRevealCompleteRef = useRef(onRevealComplete);
  onRevealCompleteRef.current = onRevealComplete;
  /** Read by the animation loop, so a reveal can start without restarting the ripples. */
  const revealRef = useRef<{ image: HTMLImageElement; startedAt: number | null } | null>(null);

  const revealReady = Boolean(revealSrc) && loadedSrc === revealSrc;
  const settled = revealReady && settledSrc === revealSrc;

  useEffect(() => {
    if (progress !== undefined || revealSrc) return;
    const interval = window.setInterval(() => {
      setSimulated(Math.floor(simulatedProgress(Date.now() - startTime, expectedDurationMs)));
    }, PROGRESS_TICK_MS);
    return () => window.clearInterval(interval);
  }, [progress, revealSrc, startTime, expectedDurationMs]);

  // Hand the loaded image to the animation loop, or skip straight to it without motion.
  useEffect(() => {
    const image = imageRef.current;
    if (!revealReady || !revealSrc || !image) {
      revealRef.current = null;
      return;
    }
    if (reduceMotion) {
      setSettledSrc(revealSrc);
      onRevealCompleteRef.current?.();
      return;
    }
    revealRef.current = { image, startedAt: null };
    const settleTimer = window.setTimeout(
      () => setSettledSrc(revealSrc),
      REVEAL_GATHER_MS + REVEAL_BURST_MS,
    );
    const doneTimer = window.setTimeout(
      () => onRevealCompleteRef.current?.(),
      REVEAL_GATHER_MS + REVEAL_BURST_MS + REVEAL_SETTLE_MS,
    );
    return () => {
      window.clearTimeout(settleTimer);
      window.clearTimeout(doneTimer);
      revealRef.current = null;
    };
  }, [revealReady, revealSrc, reduceMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const field = document.createElement("canvas");
    const fieldContext = field.getContext("2d");
    const mask = document.createElement("canvas");
    const maskContext = mask.getContext("2d");
    const imageLayer = document.createElement("canvas");
    const imageLayerContext = imageLayer.getContext("2d");
    if (!canvas || !context || !fieldContext || !maskContext || !imageLayerContext) return;

    let frame = 0;
    let fieldImage: ImageData | null = null;
    let maskImage: ImageData | null = null;
    let dotPattern: CanvasPattern | null = null;
    let palette = DARK_PALETTE;
    const mountedAt = performance.now();
    // Dark mode is a `.dark` class on an ancestor (see globals.css).
    const readTheme = () => {
      palette = canvas.closest(".dark") ? DARK_PALETTE : LIGHT_PALETTE;
    };
    readTheme();

    const render = (nowMs: number, loadingMs: number) => {
      if (!fieldImage || !maskImage || !dotPattern) return;
      const reveal = revealRef.current;
      if (reveal && reveal.startedAt === null) reveal.startedAt = nowMs;
      const revealing = reveal ? revealFrame(nowMs - (reveal.startedAt ?? nowMs)) : null;
      paintField(fieldImage, revealing ? maskImage : null, palette, loadingMs, revealing);
      fieldContext.putImageData(fieldImage, 0, 0);

      context.globalCompositeOperation = "source-over";
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingEnabled = true;
      context.drawImage(field, 0, 0, canvas.width, canvas.height);

      if (reveal && revealing && revealing.imageAmount > 0) {
        // The image layer, cut to the disc, laid over the field before both become dots.
        maskContext.putImageData(maskImage, 0, 0);
        imageLayerContext.save();
        imageLayerContext.globalCompositeOperation = "source-over";
        drawContained(imageLayerContext, reveal.image);
        imageLayerContext.globalCompositeOperation = "destination-in";
        imageLayerContext.imageSmoothingEnabled = true;
        imageLayerContext.drawImage(mask, 0, 0, imageLayer.width, imageLayer.height);
        imageLayerContext.restore();
        context.drawImage(imageLayer, 0, 0);
      }

      context.globalCompositeOperation = "destination-in";
      context.fillStyle = dotPattern;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.globalCompositeOperation = "source-over";
    };
    const renderStatic = () => render(performance.now(), STATIC_FRAME_MS);
    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      const bounds = canvas.getBoundingClientRect();
      canvas.width = Math.round(bounds.width * ratio);
      canvas.height = Math.round(bounds.height * ratio);
      imageLayer.width = canvas.width;
      imageLayer.height = canvas.height;
      field.width = mask.width = Math.max(1, Math.ceil(bounds.width / FIELD_CELL));
      field.height = mask.height = Math.max(1, Math.ceil(bounds.height / FIELD_CELL));
      fieldImage = fieldContext.createImageData(field.width, field.height);
      maskImage = maskContext.createImageData(mask.width, mask.height);
      const tile = createDotTile(ratio);
      dotPattern = tile ? context.createPattern(tile, "repeat") : null;
      if (reduceMotion) renderStatic();
    };
    const loop = (timeMs: number) => {
      render(timeMs, timeMs - mountedAt);
      frame = window.requestAnimationFrame(loop);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    const themeObserver = new MutationObserver(() => {
      readTheme();
      if (reduceMotion) renderStatic();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    themeObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    resize();
    if (!reduceMotion) frame = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      themeObserver.disconnect();
    };
  }, [reduceMotion]);

  const value = revealReady ? 100 : Math.round(Math.min(100, Math.max(0, progress ?? simulated)));
  const percentLabel = intl.formatNumber(value / 100, { style: "percent" });
  const hasDimensions = Boolean(width && height);
  const aspectRatio = hasDimensions ? width! / height! : DEFAULT_ASPECT_RATIO;

  return (
    <div
      role="progressbar"
      aria-label={intl.formatMessage(messages.label)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-valuetext={percentLabel}
      className={cn(
        "relative mx-auto w-full overflow-hidden border border-black/10 bg-gray-50 dark:border-white/10",
        shapeClassNames[shape],
      )}
      style={{
        aspectRatio,
        ...(maxHeight ? { maxWidth: `calc(${maxHeight} * ${aspectRatio})` } : {}),
      }}
    >
      <canvas ref={canvasRef} aria-hidden className="absolute inset-0 size-full" />
      {revealSrc ? (
        <img
          ref={imageRef}
          key={revealSrc}
          src={revealSrc}
          alt={revealAlt}
          draggable={false}
          onLoad={() => setLoadedSrc(revealSrc)}
          onError={() => onRevealCompleteRef.current?.()}
          className={cn(
            "absolute inset-0 size-full object-contain transition-opacity ease-out",
            settled ? "opacity-100" : "opacity-0",
          )}
          style={{ transitionDuration: `${REVEAL_SETTLE_MS}ms` }}
        />
      ) : null}
      {hasDimensions && !revealReady ? (
        <span className="absolute top-3 inset-e-3 rounded-full bg-white/80 px-2.5 py-1 font-mono text-xs text-gray-700 tabular-nums shadow-resting backdrop-blur-sm dark:bg-black/55 dark:text-white/75 dark:shadow-none">
          {/* Width comes first in right-to-left pages too. */}
          <span dir="ltr">
            {intl.formatMessage(messages.dimensions, {
              width: intl.formatNumber(width!, { useGrouping: false }),
              height: intl.formatNumber(height!, { useGrouping: false }),
            })}
          </span>
        </span>
      ) : null}
      {!revealReady ? (
        <span className="absolute bottom-3 inset-s-3 rounded-full bg-white/80 px-2.5 py-1 font-mono text-xs text-gray-700 tabular-nums shadow-resting backdrop-blur-sm dark:bg-black/55 dark:text-white/75 dark:shadow-none">
          {percentLabel}
        </span>
      ) : null}
    </div>
  );
}
