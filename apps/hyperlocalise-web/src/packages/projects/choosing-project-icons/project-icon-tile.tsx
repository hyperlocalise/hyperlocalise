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
  AirplaneIcon,
  AlienIcon,
  AnchorIcon,
  AtomIcon,
  BasketballIcon,
  BellIcon,
  BicycleIcon,
  BirdIcon,
  BookOpenIcon,
  BowlFoodIcon,
  BriefcaseIcon,
  BuildingsIcon,
  ButterflyIcon,
  CactusIcon,
  CakeIcon,
  CalendarIcon,
  CameraIcon,
  CarIcon,
  CarrotIcon,
  CatIcon,
  ChatCircleIcon,
  CloudIcon,
  CodeIcon,
  CoffeeIcon,
  CompassIcon,
  CookieIcon,
  CreditCardIcon,
  CrownIcon,
  CubeIcon,
  DatabaseIcon,
  DesktopIcon,
  DeviceMobileIcon,
  DiamondIcon,
  DogIcon,
  DropIcon,
  EnvelopeIcon,
  FileTextIcon,
  FilmSlateIcon,
  FireIcon,
  FishIcon,
  FlagIcon,
  FlaskIcon,
  FlowerIcon,
  GameControllerIcon,
  GhostIcon,
  GiftIcon,
  GlobeHemisphereWestIcon,
  GlobeIcon,
  HamburgerIcon,
  HandWavingIcon,
  HeadphonesIcon,
  HeartIcon,
  HouseIcon,
  IceCreamIcon,
  KeyIcon,
  LeafIcon,
  LightbulbIcon,
  LightningIcon,
  MapPinIcon,
  MedalIcon,
  MegaphoneIcon,
  MicrophoneIcon,
  MoonIcon,
  MountainsIcon,
  MusicNotesIcon,
  OrangeSliceIcon,
  PackageIcon,
  PaintBrushIcon,
  PaletteIcon,
  PawPrintIcon,
  PizzaIcon,
  PlanetIcon,
  PlantIcon,
  PuzzlePieceIcon,
  RainbowIcon,
  RobotIcon,
  RocketIcon,
  SailboatIcon,
  ShieldIcon,
  ShoppingBagIcon,
  SmileyIcon,
  SmileyWinkIcon,
  SnowflakeIcon,
  SoccerBallIcon,
  // oxlint-disable-next-line hyperlocalise/no-sparkles-icon -- an icon people pick themselves, saved by name
  SparkleIcon,
  StarIcon,
  StorefrontIcon,
  SunIcon,
  TargetIcon,
  TentIcon,
  TerminalIcon,
  ThumbsUpIcon,
  TrainIcon,
  TranslateIcon,
  TreeIcon,
  TrophyIcon,
  UmbrellaIcon,
  UserIcon,
  UsersThreeIcon,
  WalletIcon,
  WineIcon,
  WrenchIcon,
  MagnifyingGlassIcon,
  HourglassIcon,
  ClockIcon,
  BookmarkIcon,
  StackIcon,
  ListChecksIcon,
  FunnelIcon,
  TagIcon,
  BugIcon,
  WarningIcon,
  CheckCircleIcon,
  EyeIcon,
  type Icon,
} from "@phosphor-icons/react";
import type { CSSProperties } from "react";

import { cn } from "@/lib/primitives/cn";
import {
  PROJECT_ICON_SWATCHES,
  type ProjectIcon,
  type ProjectIconColor,
  type ProjectIconName,
} from "./project-icon";

/** Phosphor component for each pickable icon name. */
export const PROJECT_ICON_COMPONENTS: Record<ProjectIconName, Icon> = {
  smiley: SmileyIcon,
  "smiley-wink": SmileyWinkIcon,
  heart: HeartIcon,
  "hand-waving": HandWavingIcon,
  "thumbs-up": ThumbsUpIcon,
  user: UserIcon,
  "users-three": UsersThreeIcon,
  robot: RobotIcon,
  ghost: GhostIcon,
  alien: AlienIcon,
  leaf: LeafIcon,
  tree: TreeIcon,
  flower: FlowerIcon,
  plant: PlantIcon,
  cactus: CactusIcon,
  sun: SunIcon,
  moon: MoonIcon,
  cloud: CloudIcon,
  rainbow: RainbowIcon,
  snowflake: SnowflakeIcon,
  lightning: LightningIcon,
  fire: FireIcon,
  drop: DropIcon,
  mountains: MountainsIcon,
  butterfly: ButterflyIcon,
  bird: BirdIcon,
  cat: CatIcon,
  dog: DogIcon,
  fish: FishIcon,
  "paw-print": PawPrintIcon,
  coffee: CoffeeIcon,
  pizza: PizzaIcon,
  hamburger: HamburgerIcon,
  cookie: CookieIcon,
  cake: CakeIcon,
  "ice-cream": IceCreamIcon,
  carrot: CarrotIcon,
  "orange-slice": OrangeSliceIcon,
  "bowl-food": BowlFoodIcon,
  wine: WineIcon,
  trophy: TrophyIcon,
  medal: MedalIcon,
  "game-controller": GameControllerIcon,
  basketball: BasketballIcon,
  "soccer-ball": SoccerBallIcon,
  "music-notes": MusicNotesIcon,
  headphones: HeadphonesIcon,
  microphone: MicrophoneIcon,
  "paint-brush": PaintBrushIcon,
  palette: PaletteIcon,
  camera: CameraIcon,
  "film-slate": FilmSlateIcon,
  globe: GlobeIcon,
  "globe-hemisphere-west": GlobeHemisphereWestIcon,
  "map-pin": MapPinIcon,
  compass: CompassIcon,
  airplane: AirplaneIcon,
  rocket: RocketIcon,
  planet: PlanetIcon,
  train: TrainIcon,
  car: CarIcon,
  bicycle: BicycleIcon,
  sailboat: SailboatIcon,
  anchor: AnchorIcon,
  tent: TentIcon,
  house: HouseIcon,
  buildings: BuildingsIcon,
  storefront: StorefrontIcon,
  "book-open": BookOpenIcon,
  briefcase: BriefcaseIcon,
  code: CodeIcon,
  terminal: TerminalIcon,
  database: DatabaseIcon,
  cube: CubeIcon,
  package: PackageIcon,
  gift: GiftIcon,
  key: KeyIcon,
  lightbulb: LightbulbIcon,
  megaphone: MegaphoneIcon,
  "puzzle-piece": PuzzlePieceIcon,
  "shopping-bag": ShoppingBagIcon,
  wallet: WalletIcon,
  "credit-card": CreditCardIcon,
  "device-mobile": DeviceMobileIcon,
  desktop: DesktopIcon,
  envelope: EnvelopeIcon,
  "file-text": FileTextIcon,
  flask: FlaskIcon,
  atom: AtomIcon,
  umbrella: UmbrellaIcon,
  bell: BellIcon,
  calendar: CalendarIcon,
  translate: TranslateIcon,
  "chat-circle": ChatCircleIcon,
  star: StarIcon,
  sparkle: SparkleIcon,
  diamond: DiamondIcon,
  crown: CrownIcon,
  flag: FlagIcon,
  target: TargetIcon,
  shield: ShieldIcon,
  wrench: WrenchIcon,
  "magnifying-glass": MagnifyingGlassIcon,
  hourglass: HourglassIcon,
  clock: ClockIcon,
  bookmark: BookmarkIcon,
  stack: StackIcon,
  "list-checks": ListChecksIcon,
  funnel: FunnelIcon,
  tag: TagIcon,
  bug: BugIcon,
  warning: WarningIcon,
  "check-circle": CheckCircleIcon,
  eye: EyeIcon,
};

/** CSS variables the tile classes read, so one class list covers every color and both themes. */
export function projectIconSwatchStyle(color: ProjectIconColor): CSSProperties {
  const swatch = PROJECT_ICON_SWATCHES[color];
  return {
    "--project-icon-bg": swatch.background,
    "--project-icon-fg": swatch.foreground,
    "--project-icon-bg-dark": swatch.darkBackground,
    "--project-icon-fg-dark": swatch.darkForeground,
  } as CSSProperties;
}

export const PROJECT_ICON_TILE_CLASS =
  "bg-(--project-icon-bg) text-(--project-icon-fg) dark:bg-(--project-icon-bg-dark) dark:text-(--project-icon-fg-dark)";

/**
 * The glyph alone: an emoji, or a Phosphor icon in the current text color. `colored` gives it its own
 * color, for places too small for a tile.
 */
export function ProjectIconGlyph({
  icon,
  colored = false,
  className,
}: {
  icon: ProjectIcon;
  colored?: boolean;
  className?: string;
}) {
  if (icon.type === "emoji") {
    return (
      <span aria-hidden className={cn("leading-none", className)}>
        {icon.emoji}
      </span>
    );
  }
  const Glyph = PROJECT_ICON_COMPONENTS[icon.name as ProjectIconName];
  if (!Glyph) {
    return null;
  }
  return (
    <Glyph
      aria-hidden
      weight="fill"
      style={colored ? projectIconSwatchStyle(icon.color) : undefined}
      className={cn(
        colored && "text-(--project-icon-fg) dark:text-(--project-icon-fg-dark)",
        className,
      )}
    />
  );
}

const TILE_SIZES = {
  /** Beside a line of text, such as in a menu. */
  "2xs": { tile: "size-4 rounded-sm", glyph: "size-2.5", emoji: "text-[0.5rem]" },
  // oxlint-disable-next-line hyperlocalise/small-text -- An emoji, not text.
  xs: { tile: "size-5 rounded-md", glyph: "size-3", emoji: "text-2xs" },
  /** In a compact row of a list, which is a taller one on phones. */
  row: {
    tile: "size-8 rounded-lg sm:size-5 sm:rounded-md",
    glyph: "size-4.5 sm:size-3",
    // oxlint-disable-next-line hyperlocalise/small-text -- An emoji, not text.
    emoji: "text-base sm:text-2xs",
  },
  sm: { tile: "size-8 rounded-lg", glyph: "size-4.5", emoji: "text-base" },
  md: { tile: "size-10 rounded-xl", glyph: "size-5.5", emoji: "text-xl" },
  lg: { tile: "size-14 rounded-2xl", glyph: "size-7", emoji: "text-3xl" },
} as const;

export type ProjectIconTileSize = keyof typeof TILE_SIZES;

/** A project icon on its pastel tile. To let people change it, use `ProjectIconPicker`. */
export function ProjectIconTile({
  icon,
  size = "sm",
  className,
}: {
  icon: ProjectIcon;
  size?: ProjectIconTileSize;
  className?: string;
}) {
  const sizes = TILE_SIZES[size];
  return (
    <span
      data-slot="project-icon-tile"
      data-color={icon.color}
      style={projectIconSwatchStyle(icon.color)}
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        PROJECT_ICON_TILE_CLASS,
        sizes.tile,
        className,
      )}
    >
      <ProjectIconGlyph icon={icon} className={icon.type === "emoji" ? sizes.emoji : sizes.glyph} />
    </span>
  );
}
