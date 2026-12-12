export const BREAKPOINTS = {
  /** Phone and narrow Split View widths */
  compact: 600,
  /** iPad regular width — sidebar navigation threshold */
  regular: 768,
  /** iPad landscape / wide Stage Manager windows */
  wide: 1024,
  /** Large desktop monitors */
  xwide: 1440,
} as const;

/**
 * Viewport width where dashboard / browse card grids prefer 3 columns.
 * Below `xwide` so typical laptop widths (with sidebar) still get three-up.
 */
export const GRID_THREE_COLUMNS_MIN_WIDTH = 1280;

export const CONTENT_MAX_WIDTH = {
  phone: undefined as number | undefined,
  regular: 960,
  wide: 1200,
  xwide: 1320,
} as const;

/**
 * Extra top inset below the safe area for aligned sidebar + section headers.
 * Kept generous enough that iPad chrome clears the status bar comfortably.
 */
export const TABLET_TOP_INSET_EXTRA = 16;

/** Floor when safe-area top reports 0 on iOS (edge-to-edge / metrics lag). */
export const TABLET_TOP_INSET_FALLBACK_IOS = 20;

/** Web sidebar glass panel inset from viewport — matches `TabletSidebar` outerWeb padding. */
export const WEB_SIDEBAR_OUTER_INSET = 8;

/** Matches sidebar profile avatar row height for cross-pane alignment. */
export const TABLET_PROFILE_ROW_HEIGHT = 56;

export type WidthTier = 'compact' | 'regular' | 'wide' | 'xwide';

export function getWidthTier(width: number): WidthTier {
  if (width >= BREAKPOINTS.xwide) return 'xwide';
  if (width >= BREAKPOINTS.wide) return 'wide';
  if (width >= BREAKPOINTS.regular) return 'regular';
  return 'compact';
}

export function isTabletWidth(width: number): boolean {
  return width >= BREAKPOINTS.regular;
}

export function isWideWidth(width: number): boolean {
  return width >= BREAKPOINTS.wide;
}

export function isXWideWidth(width: number): boolean {
  return width >= BREAKPOINTS.xwide;
}

export function getContentMaxWidth(width: number): number | undefined {
  const tier = getWidthTier(width);
  if (tier === 'xwide') return CONTENT_MAX_WIDTH.xwide;
  if (tier === 'wide') return CONTENT_MAX_WIDTH.wide;
  if (tier === 'regular') return CONTENT_MAX_WIDTH.regular;
  return CONTENT_MAX_WIDTH.phone;
}

/**
 * Side inset for public marketing pages (nav, hero, sections, footer).
 * Scales up on desktop so content isn't pinned to the browser chrome.
 */
export function getMarketingPageGutter(width: number): number {
  if (width >= BREAKPOINTS.xwide) return 72;
  if (width >= BREAKPOINTS.wide) return 56;
  if (width >= BREAKPOINTS.regular) return 40;
  return 24;
}

/** Shared tablet top inset used by sidebar panel and native Screen. */
export function getTabletTopPadding(
  safeTop: number,
  options?: { applyIosFloor?: boolean },
): number {
  const floor = options?.applyIosFloor ? TABLET_TOP_INSET_FALLBACK_IOS : 0;
  return Math.max(safeTop, floor) + TABLET_TOP_INSET_EXTRA;
}

/**
 * Web tablet content top — matches sidebar `outerWeb` inset + panel top padding
 * so dashboard hero / page headings align with the sidebar profile card.
 */
export function getWebTabletContentTopPadding(safeTop = 0): number {
  return WEB_SIDEBAR_OUTER_INSET + getTabletTopPadding(safeTop, { applyIosFloor: false });
}
