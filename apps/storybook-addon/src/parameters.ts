/**
 * `parameters.hyperlocalise`: what a story asks the capture runner to do, how it is
 * validated, and the serializable settings it resolves to.
 *
 * Storybook merges parameters from the project, the component and the story before the
 * addon sees them. Plain objects (`bindings`, `variants`) are merged key by key, and arrays
 * (`viewports`, `locales`) are replaced. A `null` binding or variant removes an inherited one.
 */

export const PARAMETER_KEY = "hyperlocalise";
export const SETTINGS_VERSION = 1;

export const DEFAULT_VIEWPORT_WIDTH = 1280;
export const DEFAULT_KEY_ATTRIBUTE = "data-i18n-key";
export const DEFAULT_SOURCE_PATH_ATTRIBUTE = "data-i18n-source-path";
export const DEFAULT_LOCALE_GLOBAL = "locale";
export const DEFAULT_VARIANT = "default";

/** The limits of an HTML preview bundle manifest (`internal/previewbundle`), in UTF-8 bytes. */
export const MAX_VIEWPORT_SIDE = 10_000;
export const MAX_LOCALE_BYTES = 35;
export const MAX_NAME_BYTES = 512;
export const MAX_KEY_BYTES = 2_048;
export const MAX_SOURCE_PATH_BYTES = 2_048;
const MAX_SELECTOR_BYTES = 4_096;
export const MAX_VIEWPORTS = 20;
export const MAX_LOCALES = 100;
export const MAX_VARIANTS = 20;
export const MAX_BINDINGS = 1_000;
export const MAX_SELECTORS = 100;

const VARIANT_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const ATTRIBUTE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_.:-]*$/;

export type ViewportParameter = number | { width: number; height?: number };

export type BindingParameter = string | { selector: string; sourcePath?: string };

export type LocaleParameter = string | { locale: string; globals?: Record<string, string> };

export interface VariantParameter {
  /** Storybook globals the runner sets for this variant, such as `{ theme: "dark" }`. */
  globals?: Record<string, string>;
}

/** The value of `parameters.hyperlocalise` on a project, component or story. */
export interface HyperlocaliseParameters {
  /** Skip the story. The runner captures nothing for it. */
  disable?: boolean;
  /** Widths in CSS pixels, or `{ width, height }`. Without a height the runner measures the page. */
  viewports?: ViewportParameter[];
  /** String key to the CSS selector of the element that shows it. `null` removes an inherited binding. */
  bindings?: Record<string, BindingParameter | null>;
  /** The file every key of the story comes from, when a key is in more than one file. */
  sourcePath?: string;
  /** The attribute that names an element's string key. Defaults to `data-i18n-key`. */
  keyAttribute?: string;
  /** The attribute that names an element's source file. Defaults to `data-i18n-source-path`. */
  sourcePathAttribute?: string;
  /** Locales to capture. A string sets the `localeGlobal` global to that locale. */
  locales?: LocaleParameter[];
  /** The Storybook global that selects the locale. Defaults to `locale`. */
  localeGlobal?: string;
  /** Named variants, merged over `{ default: {} }`. `null` removes one. */
  variants?: Record<string, VariantParameter | null>;
  /** CSS selectors of elements to leave out of the preview and its screenshot. */
  exclude?: string[];
  /** CSS selectors of elements to keep, with their text and images hidden. */
  redact?: string[];
}

export interface ResolvedViewport {
  width: number;
  /** `null`: the runner measures the rendered page. */
  height: number | null;
}

export interface ResolvedBinding {
  key: string;
  selector: string;
  sourcePath: string | null;
}

export interface ResolvedLocale {
  /** `null`: capture the locale the story renders in, read from `<html lang>`. */
  locale: string | null;
  globals: Record<string, string>;
}

export interface ResolvedVariant {
  name: string;
  globals: Record<string, string>;
}

/** The settings of one story, as the capture runner reads them. Plain JSON. */
export interface HyperlocaliseStorySettings {
  version: typeof SETTINGS_VERSION;
  storyId: string;
  title: string;
  name: string;
  skip: boolean;
  viewports: ResolvedViewport[];
  keyAttribute: string;
  sourcePathAttribute: string;
  sourcePath: string | null;
  bindings: ResolvedBinding[];
  locales: ResolvedLocale[];
  variants: ResolvedVariant[];
  exclude: string[];
  redact: string[];
}

export type SettingsProblemCode =
  | "invalid_type"
  | "invalid_value"
  | "unknown_field"
  | "invalid_selector"
  | "duplicate"
  | "too_many";

export interface SettingsProblem {
  code: SettingsProblemCode;
  /** Where the problem is, such as `hyperlocalise.viewports[1]`. */
  path: string;
  message: string;
}

export interface StoryIdentity {
  id: string;
  title: string;
  name: string;
}

export interface ResolveOptions {
  /** Checks CSS selector syntax. The preview passes one that asks the browser. */
  isValidSelector?: (selector: string) => boolean;
}

export type ResolveResult =
  | { ok: true; settings: HyperlocaliseStorySettings }
  | { ok: false; problems: SettingsProblem[] };

const KNOWN_FIELDS = new Set<string>([
  "disable",
  "viewports",
  "bindings",
  "sourcePath",
  "keyAttribute",
  "sourcePathAttribute",
  "locales",
  "localeGlobal",
  "variants",
  "exclude",
  "redact",
]);

const utf8 = new TextEncoder();

/** Bundle limits count UTF-8 bytes, like Go's `len`. */
function byteLength(value: string): number {
  return utf8.encode(value).length;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  return typeof value === "object" ? "an object" : `a ${typeof value}`;
}

class Checker {
  readonly problems: SettingsProblem[] = [];

  add(code: SettingsProblemCode, path: string, message: string): void {
    this.problems.push({ code, path, message });
  }

  string(value: unknown, path: string, maxBytes = MAX_NAME_BYTES): string | undefined {
    if (typeof value !== "string") {
      this.add("invalid_type", path, `must be a string, not ${describe(value)}`);
      return undefined;
    }
    const trimmed = value.trim();
    if (trimmed === "" || byteLength(trimmed) > maxBytes) {
      this.add("invalid_value", path, `must be 1 to ${maxBytes} bytes`);
      return undefined;
    }
    return trimmed;
  }

  side(value: unknown, path: string): number | undefined {
    if (typeof value !== "number" || !Number.isInteger(value)) {
      this.add(
        "invalid_type",
        path,
        `must be a whole number of CSS pixels, not ${describe(value)}`,
      );
      return undefined;
    }
    if (value < 1 || value > MAX_VIEWPORT_SIDE) {
      this.add("invalid_value", path, `must be between 1 and ${MAX_VIEWPORT_SIDE}`);
      return undefined;
    }
    return value;
  }

  globals(value: unknown, path: string): Record<string, string> | undefined {
    if (value === undefined) return {};
    if (!isPlainObject(value)) {
      this.add("invalid_type", path, `must be an object of strings, not ${describe(value)}`);
      return undefined;
    }
    const globals: Record<string, string> = {};
    for (const [name, globalValue] of Object.entries(value)) {
      if (typeof globalValue !== "string") {
        this.add(
          "invalid_type",
          `${path}.${name}`,
          `must be a string, not ${describe(globalValue)}`,
        );
        continue;
      }
      globals[name] = globalValue;
    }
    return globals;
  }

  unknownFields(value: Record<string, unknown>, known: readonly string[], path: string): void {
    for (const field of Object.keys(value)) {
      if (!known.includes(field)) {
        this.add("unknown_field", `${path}.${field}`, `is not a known field`);
      }
    }
  }
}

function resolveViewports(check: Checker, value: unknown, path: string): ResolvedViewport[] {
  if (value === undefined) {
    return [{ width: DEFAULT_VIEWPORT_WIDTH, height: null }];
  }
  if (!Array.isArray(value)) {
    check.add("invalid_type", path, `must be an array, not ${describe(value)}`);
    return [];
  }
  if (value.length === 0) {
    check.add("invalid_value", path, "must list at least one viewport");
    return [];
  }
  if (value.length > MAX_VIEWPORTS) {
    check.add("too_many", path, `must list at most ${MAX_VIEWPORTS} viewports`);
    return [];
  }
  const viewports: ResolvedViewport[] = [];
  const seen = new Set<string>();
  value.forEach((entry: unknown, index) => {
    const entryPath = `${path}[${index}]`;
    let viewport: ResolvedViewport | undefined;
    if (typeof entry === "number") {
      const width = check.side(entry, entryPath);
      viewport = width === undefined ? undefined : { width, height: null };
    } else if (isPlainObject(entry)) {
      check.unknownFields(entry, ["width", "height"], entryPath);
      const width = check.side(entry.width, `${entryPath}.width`);
      const height =
        entry.height === undefined ? null : check.side(entry.height, `${entryPath}.height`);
      viewport =
        width === undefined || height === undefined ? undefined : { width, height: height };
    } else {
      check.add(
        "invalid_type",
        entryPath,
        `must be a width or { width, height }, not ${describe(entry)}`,
      );
    }
    if (!viewport) return;
    const id = `${viewport.width}x${viewport.height ?? "auto"}`;
    if (seen.has(id)) {
      check.add("duplicate", entryPath, `repeats viewport ${id}`);
      return;
    }
    seen.add(id);
    viewports.push(viewport);
  });
  return viewports.sort((a, b) => a.width - b.width || (a.height ?? 0) - (b.height ?? 0));
}

function resolveBindings(
  check: Checker,
  value: unknown,
  path: string,
  isValidSelector: ((selector: string) => boolean) | undefined,
): ResolvedBinding[] {
  if (value === undefined) return [];
  if (!isPlainObject(value)) {
    check.add("invalid_type", path, `must be an object of key to selector, not ${describe(value)}`);
    return [];
  }
  const entries = Object.entries(value).filter(([, binding]) => binding !== null);
  if (entries.length > MAX_BINDINGS) {
    check.add("too_many", path, `must have at most ${MAX_BINDINGS} bindings`);
    return [];
  }
  const bindings: ResolvedBinding[] = [];
  for (const [rawKey, binding] of entries) {
    const entryPath = `${path}[${JSON.stringify(rawKey)}]`;
    const key = rawKey.trim();
    if (key === "" || byteLength(key) > MAX_KEY_BYTES) {
      check.add("invalid_value", entryPath, `key must be 1 to ${MAX_KEY_BYTES} bytes`);
      continue;
    }
    let selector: string | undefined;
    let sourcePath: string | null = null;
    if (typeof binding === "string") {
      selector = check.string(binding, entryPath, MAX_SELECTOR_BYTES);
    } else if (isPlainObject(binding)) {
      check.unknownFields(binding, ["selector", "sourcePath"], entryPath);
      selector = check.string(binding.selector, `${entryPath}.selector`, MAX_SELECTOR_BYTES);
      if (binding.sourcePath !== undefined) {
        sourcePath =
          check.string(binding.sourcePath, `${entryPath}.sourcePath`, MAX_SOURCE_PATH_BYTES) ??
          null;
      }
    } else {
      check.add(
        "invalid_type",
        entryPath,
        `must be a selector or { selector, sourcePath }, not ${describe(binding)}`,
      );
      continue;
    }
    if (selector === undefined) continue;
    if (isValidSelector && !isValidSelector(selector)) {
      check.add(
        "invalid_selector",
        typeof binding === "string" ? entryPath : `${entryPath}.selector`,
        `${JSON.stringify(selector)} is not a valid CSS selector`,
      );
      continue;
    }
    bindings.push({ key, selector, sourcePath });
  }
  return bindings.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

function resolveLocales(
  check: Checker,
  value: unknown,
  path: string,
  localeGlobal: string,
): ResolvedLocale[] {
  if (value === undefined) return [{ locale: null, globals: {} }];
  if (!Array.isArray(value)) {
    check.add("invalid_type", path, `must be an array, not ${describe(value)}`);
    return [];
  }
  if (value.length === 0) {
    check.add("invalid_value", path, "must list at least one locale");
    return [];
  }
  if (value.length > MAX_LOCALES) {
    check.add("too_many", path, `must list at most ${MAX_LOCALES} locales`);
    return [];
  }
  const locales: ResolvedLocale[] = [];
  const seen = new Set<string>();
  value.forEach((entry: unknown, index) => {
    const entryPath = `${path}[${index}]`;
    let resolved: ResolvedLocale | undefined;
    if (typeof entry === "string") {
      const locale = check.string(entry, entryPath, MAX_LOCALE_BYTES);
      resolved = locale === undefined ? undefined : { locale, globals: { [localeGlobal]: locale } };
    } else if (isPlainObject(entry)) {
      check.unknownFields(entry, ["locale", "globals"], entryPath);
      const locale = check.string(entry.locale, `${entryPath}.locale`, MAX_LOCALE_BYTES);
      const globals =
        entry.globals === undefined && locale !== undefined
          ? { [localeGlobal]: locale }
          : check.globals(entry.globals, `${entryPath}.globals`);
      resolved = locale === undefined || globals === undefined ? undefined : { locale, globals };
    } else {
      check.add(
        "invalid_type",
        entryPath,
        `must be a locale or { locale, globals }, not ${describe(entry)}`,
      );
    }
    if (!resolved || resolved.locale === null) return;
    if (seen.has(resolved.locale)) {
      check.add("duplicate", entryPath, `repeats locale ${resolved.locale}`);
      return;
    }
    seen.add(resolved.locale);
    locales.push(resolved);
  });
  return locales;
}

function resolveVariants(check: Checker, value: unknown, path: string): ResolvedVariant[] {
  const merged: Record<string, unknown> = { [DEFAULT_VARIANT]: {} };
  if (value !== undefined) {
    if (!isPlainObject(value)) {
      check.add("invalid_type", path, `must be an object of variants, not ${describe(value)}`);
      return [];
    }
    Object.assign(merged, value);
  }
  const variants: ResolvedVariant[] = [];
  for (const [name, variant] of Object.entries(merged)) {
    if (variant === null) continue;
    const entryPath = `${path}.${name}`;
    if (byteLength(name) > MAX_NAME_BYTES || !VARIANT_NAME_PATTERN.test(name)) {
      check.add(
        "invalid_value",
        entryPath,
        "variant names use letters, digits, '.', '_' and '-', and start with a letter or digit",
      );
      continue;
    }
    if (!isPlainObject(variant)) {
      check.add("invalid_type", entryPath, `must be { globals } or null, not ${describe(variant)}`);
      continue;
    }
    check.unknownFields(variant, ["globals"], entryPath);
    const globals = check.globals(variant.globals, `${entryPath}.globals`);
    if (globals) variants.push({ name, globals });
  }
  if (variants.length > MAX_VARIANTS) {
    check.add("too_many", path, `must have at most ${MAX_VARIANTS} variants`);
    return [];
  }
  if (variants.length === 0 && check.problems.length === 0) {
    check.add("invalid_value", path, "must leave at least one variant");
  }
  return variants;
}

function resolveSelectors(
  check: Checker,
  value: unknown,
  path: string,
  isValidSelector: ((selector: string) => boolean) | undefined,
): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    check.add("invalid_type", path, `must be an array of selectors, not ${describe(value)}`);
    return [];
  }
  if (value.length > MAX_SELECTORS) {
    check.add("too_many", path, `must list at most ${MAX_SELECTORS} selectors`);
    return [];
  }
  const selectors: string[] = [];
  value.forEach((entry: unknown, index) => {
    const entryPath = `${path}[${index}]`;
    const selector = check.string(entry, entryPath, MAX_SELECTOR_BYTES);
    if (selector === undefined) return;
    if (isValidSelector && !isValidSelector(selector)) {
      check.add(
        "invalid_selector",
        entryPath,
        `${JSON.stringify(selector)} is not a valid CSS selector`,
      );
      return;
    }
    selectors.push(selector);
  });
  return selectors;
}

function resolveAttribute(check: Checker, value: unknown, path: string, fallback: string): string {
  if (value === undefined) return fallback;
  const name = check.string(value, path, 256);
  if (name === undefined) return fallback;
  if (!ATTRIBUTE_NAME_PATTERN.test(name)) {
    check.add("invalid_value", path, `${JSON.stringify(name)} is not a valid attribute name`);
    return fallback;
  }
  return name.toLowerCase();
}

/**
 * Validates a story's merged `parameters.hyperlocalise` and resolves it with the defaults.
 * An absent value resolves to the defaults: one 1280-pixel viewport, the story's own
 * locale, the `default` variant, and keys from `data-i18n-key`.
 */
export function resolveStorySettings(
  story: StoryIdentity,
  value: unknown,
  options: ResolveOptions = {},
): ResolveResult {
  const check = new Checker();
  const path = PARAMETER_KEY;
  let input: Record<string, unknown> = {};
  if (value !== undefined && value !== null) {
    if (isPlainObject(value)) {
      input = value;
    } else {
      check.add("invalid_type", path, `must be an object, not ${describe(value)}`);
    }
  }

  for (const field of Object.keys(input)) {
    if (!KNOWN_FIELDS.has(field)) {
      check.add("unknown_field", `${path}.${field}`, "is not a known field");
    }
  }

  let skip = false;
  if (input.disable !== undefined) {
    if (typeof input.disable === "boolean") {
      skip = input.disable;
    } else {
      check.add(
        "invalid_type",
        `${path}.disable`,
        `must be a boolean, not ${describe(input.disable)}`,
      );
    }
  }

  const localeGlobal =
    input.localeGlobal === undefined
      ? DEFAULT_LOCALE_GLOBAL
      : (check.string(input.localeGlobal, `${path}.localeGlobal`, 256) ?? DEFAULT_LOCALE_GLOBAL);
  const sourcePath =
    input.sourcePath === undefined
      ? null
      : (check.string(input.sourcePath, `${path}.sourcePath`, MAX_SOURCE_PATH_BYTES) ?? null);

  const settings: HyperlocaliseStorySettings = {
    version: SETTINGS_VERSION,
    storyId: story.id,
    title: story.title,
    name: story.name,
    skip,
    viewports: resolveViewports(check, input.viewports, `${path}.viewports`),
    keyAttribute: resolveAttribute(
      check,
      input.keyAttribute,
      `${path}.keyAttribute`,
      DEFAULT_KEY_ATTRIBUTE,
    ),
    sourcePathAttribute: resolveAttribute(
      check,
      input.sourcePathAttribute,
      `${path}.sourcePathAttribute`,
      DEFAULT_SOURCE_PATH_ATTRIBUTE,
    ),
    sourcePath,
    bindings: resolveBindings(check, input.bindings, `${path}.bindings`, options.isValidSelector),
    locales: resolveLocales(check, input.locales, `${path}.locales`, localeGlobal),
    variants: resolveVariants(check, input.variants, `${path}.variants`),
    exclude: resolveSelectors(check, input.exclude, `${path}.exclude`, options.isValidSelector),
    redact: resolveSelectors(check, input.redact, `${path}.redact`, options.isValidSelector),
  };

  if (check.problems.length > 0) {
    return { ok: false, problems: check.problems };
  }
  return { ok: true, settings };
}

/** Types a story's or meta's `parameters.hyperlocalise` without changing it. */
export function defineHyperlocaliseParameters(
  parameters: HyperlocaliseParameters,
): HyperlocaliseParameters {
  return parameters;
}
