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
 * Project icons: an icon or an emoji on a pastel color. A project without one shows an icon
 * picked from its ID, so it stays the same when the project is renamed.
 *
 * go-svc checks the stored value too (`apps/go-svc/project-icon.go`): keep the color keys and
 * length limits in step.
 */

export const PROJECT_ICON_COLORS = [
  "rose",
  "peach",
  "butter",
  "mint",
  "sage",
  "sky",
  "periwinkle",
  "lavender",
  "blush",
  "stone",
] as const;

export type ProjectIconColor = (typeof PROJECT_ICON_COLORS)[number];

type ProjectIconSwatch = {
  /** Tile background in light mode. */
  background: string;
  /** Glyph color in light mode. */
  foreground: string;
  /** Tile background in dark mode. */
  darkBackground: string;
  /** Glyph color in dark mode. */
  darkForeground: string;
};

/** Pastel tiles with a deeper glyph of the same hue, so the icon reads in both themes. */
export const PROJECT_ICON_SWATCHES: Record<ProjectIconColor, ProjectIconSwatch> = {
  rose: {
    background: "#FDE2E7",
    foreground: "#C2456A",
    darkBackground: "#4A2330",
    darkForeground: "#F6A9BD",
  },
  peach: {
    background: "#FFE6D5",
    foreground: "#C2622D",
    darkBackground: "#4A2D1E",
    darkForeground: "#F8BE98",
  },
  butter: {
    background: "#FFF2C2",
    foreground: "#9A7310",
    darkBackground: "#463B17",
    darkForeground: "#F2D77A",
  },
  mint: {
    background: "#D8F4E4",
    foreground: "#2E8657",
    darkBackground: "#1C3F2C",
    darkForeground: "#94DDB4",
  },
  sage: {
    background: "#E5EEDA",
    foreground: "#5C7A3A",
    darkBackground: "#2E3A22",
    darkForeground: "#BCD39E",
  },
  sky: {
    background: "#DAEDFC",
    foreground: "#2D76B3",
    darkBackground: "#1C3447",
    darkForeground: "#9ACBF2",
  },
  periwinkle: {
    background: "#E2E5FD",
    foreground: "#4E5AD3",
    darkBackground: "#262B4D",
    darkForeground: "#AEB6F7",
  },
  lavender: {
    background: "#EEE3FB",
    foreground: "#8150C1",
    darkBackground: "#33264A",
    darkForeground: "#CFB2F2",
  },
  blush: {
    background: "#FBE1F2",
    foreground: "#AE428C",
    darkBackground: "#46213B",
    darkForeground: "#EFAAD8",
  },
  stone: {
    background: "#ECEAE6",
    foreground: "#6A645E",
    darkBackground: "#34312E",
    darkForeground: "#CBC5BE",
  },
};

export type ProjectIconCategory =
  | "work"
  | "smileysPeople"
  | "animalsNature"
  | "foodDrink"
  | "activity"
  | "travelPlaces"
  | "objects"
  | "symbols";

export const PROJECT_ICON_CATEGORIES: readonly ProjectIconCategory[] = [
  "work",
  "smileysPeople",
  "animalsNature",
  "foodDrink",
  "activity",
  "travelPlaces",
  "objects",
  "symbols",
];

/** Icons people can pick, by category. Search matches the name and the keywords. */
export const PROJECT_ICON_GLYPHS = [
  { name: "bookmark", category: "work", keywords: "save view" },
  { name: "list-checks", category: "work", keywords: "tasks todo list" },
  { name: "check-circle", category: "work", keywords: "done approved complete" },
  { name: "eye", category: "work", keywords: "review watch look" },
  { name: "warning", category: "work", keywords: "alert problem risk" },
  { name: "bug", category: "work", keywords: "issue error qa" },
  { name: "clock", category: "work", keywords: "time due late" },
  { name: "hourglass", category: "work", keywords: "wait time pending" },
  { name: "funnel", category: "work", keywords: "filter" },
  { name: "tag", category: "work", keywords: "label" },
  { name: "stack", category: "work", keywords: "layers all" },
  { name: "magnifying-glass", category: "work", keywords: "search find look" },
  { name: "smiley", category: "smileysPeople", keywords: "happy face" },
  { name: "smiley-wink", category: "smileysPeople", keywords: "wink face" },
  { name: "heart", category: "smileysPeople", keywords: "love like" },
  { name: "hand-waving", category: "smileysPeople", keywords: "hello wave hi" },
  { name: "thumbs-up", category: "smileysPeople", keywords: "like approve yes" },
  { name: "user", category: "smileysPeople", keywords: "person profile" },
  { name: "users-three", category: "smileysPeople", keywords: "team people group" },
  { name: "robot", category: "smileysPeople", keywords: "bot ai agent" },
  { name: "ghost", category: "smileysPeople", keywords: "spooky" },
  { name: "alien", category: "smileysPeople", keywords: "space ufo" },
  { name: "leaf", category: "animalsNature", keywords: "plant green eco" },
  { name: "tree", category: "animalsNature", keywords: "forest plant" },
  { name: "flower", category: "animalsNature", keywords: "bloom plant" },
  { name: "plant", category: "animalsNature", keywords: "sprout grow" },
  { name: "cactus", category: "animalsNature", keywords: "desert plant" },
  { name: "sun", category: "animalsNature", keywords: "sunny day weather" },
  { name: "moon", category: "animalsNature", keywords: "night sleep" },
  { name: "cloud", category: "animalsNature", keywords: "weather sky" },
  { name: "rainbow", category: "animalsNature", keywords: "weather color" },
  { name: "snowflake", category: "animalsNature", keywords: "winter cold" },
  { name: "lightning", category: "animalsNature", keywords: "bolt fast energy" },
  { name: "fire", category: "animalsNature", keywords: "flame hot" },
  { name: "drop", category: "animalsNature", keywords: "water liquid" },
  { name: "mountains", category: "animalsNature", keywords: "hills landscape" },
  { name: "butterfly", category: "animalsNature", keywords: "insect" },
  { name: "bird", category: "animalsNature", keywords: "animal" },
  { name: "cat", category: "animalsNature", keywords: "animal pet" },
  { name: "dog", category: "animalsNature", keywords: "animal pet" },
  { name: "fish", category: "animalsNature", keywords: "animal sea" },
  { name: "paw-print", category: "animalsNature", keywords: "animal pet" },
  { name: "coffee", category: "foodDrink", keywords: "cup drink cafe" },
  { name: "pizza", category: "foodDrink", keywords: "food slice" },
  { name: "hamburger", category: "foodDrink", keywords: "burger food" },
  { name: "cookie", category: "foodDrink", keywords: "biscuit snack" },
  { name: "cake", category: "foodDrink", keywords: "birthday dessert" },
  { name: "ice-cream", category: "foodDrink", keywords: "dessert sweet" },
  { name: "carrot", category: "foodDrink", keywords: "vegetable" },
  { name: "orange-slice", category: "foodDrink", keywords: "fruit citrus" },
  { name: "bowl-food", category: "foodDrink", keywords: "noodles soup meal" },
  { name: "wine", category: "foodDrink", keywords: "glass drink" },
  { name: "trophy", category: "activity", keywords: "award win prize" },
  { name: "medal", category: "activity", keywords: "award winner" },
  { name: "game-controller", category: "activity", keywords: "gaming play" },
  { name: "basketball", category: "activity", keywords: "sport ball" },
  { name: "soccer-ball", category: "activity", keywords: "football sport" },
  { name: "music-notes", category: "activity", keywords: "song audio" },
  { name: "headphones", category: "activity", keywords: "audio listen" },
  { name: "microphone", category: "activity", keywords: "voice podcast" },
  { name: "paint-brush", category: "activity", keywords: "art design" },
  { name: "palette", category: "activity", keywords: "art color design" },
  { name: "camera", category: "activity", keywords: "photo picture" },
  { name: "film-slate", category: "activity", keywords: "video movie" },
  { name: "globe", category: "travelPlaces", keywords: "world web international" },
  { name: "globe-hemisphere-west", category: "travelPlaces", keywords: "world earth" },
  { name: "map-pin", category: "travelPlaces", keywords: "location place" },
  { name: "compass", category: "travelPlaces", keywords: "direction explore" },
  { name: "airplane", category: "travelPlaces", keywords: "flight travel" },
  { name: "rocket", category: "travelPlaces", keywords: "launch space ship" },
  { name: "planet", category: "travelPlaces", keywords: "space saturn" },
  { name: "train", category: "travelPlaces", keywords: "rail travel" },
  { name: "car", category: "travelPlaces", keywords: "vehicle drive" },
  { name: "bicycle", category: "travelPlaces", keywords: "bike ride" },
  { name: "sailboat", category: "travelPlaces", keywords: "boat sea" },
  { name: "anchor", category: "travelPlaces", keywords: "sea harbor" },
  { name: "tent", category: "travelPlaces", keywords: "camping outdoor" },
  { name: "house", category: "travelPlaces", keywords: "home" },
  { name: "buildings", category: "travelPlaces", keywords: "city office company" },
  { name: "storefront", category: "travelPlaces", keywords: "shop store retail" },
  { name: "book-open", category: "objects", keywords: "read docs guide" },
  { name: "briefcase", category: "objects", keywords: "work business" },
  { name: "code", category: "objects", keywords: "developer software" },
  { name: "terminal", category: "objects", keywords: "cli command" },
  { name: "database", category: "objects", keywords: "data storage" },
  { name: "cube", category: "objects", keywords: "box 3d product" },
  { name: "package", category: "objects", keywords: "box shipping" },
  { name: "gift", category: "objects", keywords: "present" },
  { name: "key", category: "objects", keywords: "lock access" },
  { name: "lightbulb", category: "objects", keywords: "idea" },
  { name: "megaphone", category: "objects", keywords: "marketing announce" },
  { name: "puzzle-piece", category: "objects", keywords: "plugin integration" },
  { name: "shopping-bag", category: "objects", keywords: "shop ecommerce" },
  { name: "wallet", category: "objects", keywords: "money payment" },
  { name: "credit-card", category: "objects", keywords: "payment money" },
  { name: "device-mobile", category: "objects", keywords: "phone app ios android" },
  { name: "desktop", category: "objects", keywords: "computer web" },
  { name: "envelope", category: "objects", keywords: "email mail" },
  { name: "file-text", category: "objects", keywords: "document page" },
  { name: "flask", category: "objects", keywords: "lab science experiment" },
  { name: "atom", category: "objects", keywords: "science" },
  { name: "umbrella", category: "objects", keywords: "rain" },
  { name: "bell", category: "objects", keywords: "notification alert" },
  { name: "calendar", category: "objects", keywords: "date schedule" },
  { name: "translate", category: "symbols", keywords: "language localisation" },
  { name: "chat-circle", category: "symbols", keywords: "message talk" },
  { name: "star", category: "symbols", keywords: "favorite" },
  // oxlint-disable-next-line hyperlocalise/no-sparkles-icon -- an icon people pick themselves, saved by name
  { name: "sparkle", category: "symbols", keywords: "magic ai new" },
  { name: "diamond", category: "symbols", keywords: "gem premium" },
  { name: "crown", category: "symbols", keywords: "king premium" },
  { name: "flag", category: "symbols", keywords: "country milestone" },
  { name: "target", category: "symbols", keywords: "goal aim" },
  { name: "shield", category: "symbols", keywords: "security protect" },
  { name: "wrench", category: "symbols", keywords: "tool settings" },
] as const satisfies readonly {
  name: string;
  category: ProjectIconCategory;
  keywords: string;
}[];

export type ProjectIconName = (typeof PROJECT_ICON_GLYPHS)[number]["name"];

/** Emojis people can pick, by category. Search matches the keywords. */
export const PROJECT_ICON_EMOJIS = [
  { emoji: "😀", category: "smileysPeople", keywords: "smile happy" },
  { emoji: "😎", category: "smileysPeople", keywords: "cool sunglasses" },
  { emoji: "🤩", category: "smileysPeople", keywords: "star struck excited" },
  { emoji: "🥳", category: "smileysPeople", keywords: "party celebrate" },
  { emoji: "🤓", category: "smileysPeople", keywords: "nerd glasses" },
  { emoji: "🤖", category: "smileysPeople", keywords: "robot bot ai" },
  { emoji: "👋", category: "smileysPeople", keywords: "wave hello" },
  { emoji: "👍", category: "smileysPeople", keywords: "thumbs up like" },
  { emoji: "🙌", category: "smileysPeople", keywords: "hands celebrate" },
  { emoji: "🧠", category: "smileysPeople", keywords: "brain smart" },
  { emoji: "👀", category: "smileysPeople", keywords: "eyes look" },
  { emoji: "❤️", category: "smileysPeople", keywords: "heart love red" },
  { emoji: "🌱", category: "animalsNature", keywords: "seedling sprout grow" },
  { emoji: "🌸", category: "animalsNature", keywords: "cherry blossom flower" },
  { emoji: "🌻", category: "animalsNature", keywords: "sunflower" },
  { emoji: "🌵", category: "animalsNature", keywords: "cactus desert" },
  { emoji: "🍀", category: "animalsNature", keywords: "clover luck" },
  { emoji: "🌈", category: "animalsNature", keywords: "rainbow" },
  { emoji: "☀️", category: "animalsNature", keywords: "sun sunny" },
  { emoji: "🌙", category: "animalsNature", keywords: "moon night" },
  { emoji: "⚡", category: "animalsNature", keywords: "lightning bolt fast" },
  { emoji: "🔥", category: "animalsNature", keywords: "fire hot" },
  { emoji: "🌊", category: "animalsNature", keywords: "wave ocean sea" },
  { emoji: "🦊", category: "animalsNature", keywords: "fox animal" },
  { emoji: "🐼", category: "animalsNature", keywords: "panda animal" },
  { emoji: "🐙", category: "animalsNature", keywords: "octopus animal" },
  { emoji: "🦋", category: "animalsNature", keywords: "butterfly" },
  { emoji: "🐳", category: "animalsNature", keywords: "whale animal" },
  { emoji: "🦄", category: "animalsNature", keywords: "unicorn magic" },
  { emoji: "🐝", category: "animalsNature", keywords: "bee honey" },
  { emoji: "☕", category: "foodDrink", keywords: "coffee cafe" },
  { emoji: "🍕", category: "foodDrink", keywords: "pizza" },
  { emoji: "🍔", category: "foodDrink", keywords: "burger" },
  { emoji: "🍣", category: "foodDrink", keywords: "sushi japan" },
  { emoji: "🍜", category: "foodDrink", keywords: "noodles ramen" },
  { emoji: "🥐", category: "foodDrink", keywords: "croissant france" },
  { emoji: "🌮", category: "foodDrink", keywords: "taco mexico" },
  { emoji: "🍩", category: "foodDrink", keywords: "donut" },
  { emoji: "🍓", category: "foodDrink", keywords: "strawberry fruit" },
  { emoji: "🍋", category: "foodDrink", keywords: "lemon fruit" },
  { emoji: "🍉", category: "foodDrink", keywords: "watermelon fruit" },
  { emoji: "🧋", category: "foodDrink", keywords: "bubble tea boba" },
  { emoji: "🏆", category: "activity", keywords: "trophy win" },
  { emoji: "🎯", category: "activity", keywords: "target goal" },
  { emoji: "🎨", category: "activity", keywords: "art palette design" },
  { emoji: "🎬", category: "activity", keywords: "film movie video" },
  { emoji: "🎧", category: "activity", keywords: "headphones music" },
  { emoji: "🎮", category: "activity", keywords: "game controller" },
  { emoji: "🎉", category: "activity", keywords: "party celebrate" },
  { emoji: "⚽", category: "activity", keywords: "soccer football" },
  { emoji: "🎸", category: "activity", keywords: "guitar music" },
  { emoji: "📸", category: "activity", keywords: "camera photo" },
  { emoji: "🌍", category: "travelPlaces", keywords: "globe world europe africa" },
  { emoji: "🌎", category: "travelPlaces", keywords: "globe world americas" },
  { emoji: "🌏", category: "travelPlaces", keywords: "globe world asia" },
  { emoji: "🚀", category: "travelPlaces", keywords: "rocket launch" },
  { emoji: "✈️", category: "travelPlaces", keywords: "airplane travel" },
  { emoji: "🗺️", category: "travelPlaces", keywords: "map" },
  { emoji: "🏝️", category: "travelPlaces", keywords: "island beach" },
  { emoji: "🏔️", category: "travelPlaces", keywords: "mountain snow" },
  { emoji: "🏙️", category: "travelPlaces", keywords: "city skyline" },
  { emoji: "🗼", category: "travelPlaces", keywords: "tokyo tower" },
  { emoji: "🏠", category: "travelPlaces", keywords: "house home" },
  { emoji: "🛍️", category: "travelPlaces", keywords: "shopping bags" },
  { emoji: "📱", category: "objects", keywords: "phone mobile app" },
  { emoji: "💻", category: "objects", keywords: "laptop computer" },
  { emoji: "📦", category: "objects", keywords: "package box" },
  { emoji: "📚", category: "objects", keywords: "books docs" },
  { emoji: "📝", category: "objects", keywords: "memo note write" },
  { emoji: "📣", category: "objects", keywords: "megaphone marketing" },
  { emoji: "💡", category: "objects", keywords: "idea lightbulb" },
  { emoji: "🔑", category: "objects", keywords: "key" },
  { emoji: "🧩", category: "objects", keywords: "puzzle piece" },
  { emoji: "🧪", category: "objects", keywords: "test tube lab" },
  { emoji: "🔧", category: "objects", keywords: "wrench tool" },
  { emoji: "💳", category: "objects", keywords: "credit card payment" },
  { emoji: "💰", category: "objects", keywords: "money bag" },
  { emoji: "🎁", category: "objects", keywords: "gift present" },
  { emoji: "✨", category: "symbols", keywords: "sparkles magic new" },
  { emoji: "⭐", category: "symbols", keywords: "star" },
  { emoji: "💎", category: "symbols", keywords: "gem diamond" },
  { emoji: "💬", category: "symbols", keywords: "speech chat" },
  { emoji: "🔤", category: "symbols", keywords: "letters language" },
  { emoji: "✅", category: "symbols", keywords: "check done" },
  { emoji: "🏁", category: "symbols", keywords: "flag finish" },
  { emoji: "🔮", category: "symbols", keywords: "crystal ball" },
] as const satisfies readonly {
  emoji: string;
  category: ProjectIconCategory;
  keywords: string;
}[];

export type ProjectIcon =
  | { type: "icon"; name: string; color: ProjectIconColor }
  | { type: "emoji"; emoji: string; color: ProjectIconColor };

/** Longest icon name and emoji go-svc accepts, in UTF-16 code units. */
export const PROJECT_ICON_VALUE_MAX_LENGTH = 32;

const ICON_NAMES = new Set<string>(PROJECT_ICON_GLYPHS.map((glyph) => glyph.name));
const COLOR_KEYS = new Set<string>(PROJECT_ICON_COLORS);

export function isProjectIconName(value: string): value is ProjectIconName {
  return ICON_NAMES.has(value);
}

export function isProjectIconColor(value: unknown): value is ProjectIconColor {
  return typeof value === "string" && COLOR_KEYS.has(value);
}

/** Reads a stored icon; anything it does not recognize counts as no icon. */
export function parseProjectIcon(value: unknown): ProjectIcon | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (!isProjectIconColor(record.color)) {
    return null;
  }
  if (record.type === "icon" && typeof record.name === "string" && isProjectIconName(record.name)) {
    return { type: "icon", name: record.name, color: record.color };
  }
  if (
    record.type === "emoji" &&
    typeof record.emoji === "string" &&
    record.emoji.length > 0 &&
    record.emoji.length <= PROJECT_ICON_VALUE_MAX_LENGTH
  ) {
    return { type: "emoji", emoji: record.emoji, color: record.color };
  }
  return null;
}

/** Icons a project without one may get. Friendly, recognizable shapes only. */
const DEFAULT_ICON_NAMES: readonly ProjectIconName[] = [
  "rocket",
  "globe",
  "leaf",
  // oxlint-disable-next-line hyperlocalise/no-sparkles-icon -- an icon people pick themselves, saved by name
  "sparkle",
  "star",
  "heart",
  "cube",
  "lightbulb",
  "flower",
  "sun",
  "moon",
  "cloud",
  "lightning",
  "coffee",
  "book-open",
  "palette",
  "compass",
  "planet",
  "diamond",
  "butterfly",
  "cat",
  "paw-print",
  "music-notes",
  "puzzle-piece",
  "gift",
  "flask",
  "atom",
  "trophy",
  "rainbow",
  "plant",
  "anchor",
  "crown",
];

/** Colors a project without an icon may get; stone is left for people who want something quiet. */
const DEFAULT_ICON_COLORS: readonly ProjectIconColor[] = PROJECT_ICON_COLORS.filter(
  (color) => color !== "stone",
);

/** 32-bit FNV-1a: small, fast and the same on every client. */
function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** The icon a project shows until someone picks one; the same seed always gives the same icon. */
export function defaultProjectIcon(seed: string): ProjectIcon {
  const hash = hashSeed(seed);
  const name = DEFAULT_ICON_NAMES[hash % DEFAULT_ICON_NAMES.length]!;
  const color =
    DEFAULT_ICON_COLORS[Math.floor(hash / DEFAULT_ICON_NAMES.length) % DEFAULT_ICON_COLORS.length]!;
  return { type: "icon", name, color };
}

/** The icon to show: the one picked, or else the default for the seed. */
export function resolveProjectIcon(icon: unknown, seed: string): ProjectIcon {
  return parseProjectIcon(icon) ?? defaultProjectIcon(seed);
}

/** Search text match for the picker: every word of the query must appear. */
export function matchesProjectIconQuery(haystack: string, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return true;
  }
  const text = haystack.toLowerCase();
  return words.every((word) => text.includes(word));
}
