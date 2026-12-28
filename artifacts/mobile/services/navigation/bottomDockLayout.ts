/**
 * Responsive hybrid layout solver for the 8-item bottom navigation dock.
 * Pure TypeScript so layout breakpoints and auto-centering math are tested under Node.
 */

export const NARROW_DOCK_BREAKPOINT = 400;
export const COMPACT_DOCK_BREAKPOINT = 440;
export const BOTTOM_DOCK_HEIGHT = 60;
export const BOTTOM_DOCK_HORIZONTAL_GUTTER = 12;
export const COMPACT_DOCK_HORIZONTAL_GUTTER = 8;
export const MIN_SCROLL_TAB_WIDTH = 56;
export const MIN_FIXED_PER_TAB_WIDTH = 46;

export interface BottomDockLayoutSpec {
  mode: 'fixed' | 'scrollable';
  viewportWidth: number;
  horizontalGutter: number;
  dockHeight: number;
  /** Width of each tab item in scrollable mode (`undefined` = equal `flex: 1` grid in fixed mode). */
  itemWidth?: number;
  iconSize: number;
  labelFontSize: number;
  labelLineHeight: number;
  showEdgeFades: boolean;
}

export function resolveBottomDockLayout(
  viewportWidth: number,
  tabCount = 8,
  fontScale = 1,
): BottomDockLayoutSpec {
  const safeWidth = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 390;
  const safeTabCount = Number.isFinite(tabCount) && tabCount > 0 ? tabCount : 8;
  const safeFontScale = Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1;
  const isCompactViewport = safeWidth < COMPACT_DOCK_BREAKPOINT;
  const horizontalGutter = isCompactViewport
    ? COMPACT_DOCK_HORIZONTAL_GUTTER
    : BOTTOM_DOCK_HORIZONTAL_GUTTER;
  const usableRowWidth = Math.max(0, safeWidth - horizontalGutter * 2 - 6);
  const perTabFixedWidth = usableRowWidth / safeTabCount;

  // Switch to scrollable pill dock whenever narrow viewport (<400dp), raised accessibility
  // font scale would clip labels, or per-tab fixed width drops below readable minimum.
  const shouldScroll =
    safeWidth < NARROW_DOCK_BREAKPOINT ||
    (safeFontScale > 1.08 && safeWidth < COMPACT_DOCK_BREAKPOINT) ||
    perTabFixedWidth < MIN_FIXED_PER_TAB_WIDTH;

  if (shouldScroll) {
    const scaledItemWidth = Math.round(
      MIN_SCROLL_TAB_WIDTH * Math.max(1, Math.min(1.22, safeFontScale)),
    );
    return {
      mode: 'scrollable',
      viewportWidth: safeWidth,
      horizontalGutter,
      dockHeight: BOTTOM_DOCK_HEIGHT,
      itemWidth: scaledItemWidth,
      iconSize: 19,
      labelFontSize: 10,
      labelLineHeight: 12,
      showEdgeFades: true,
    };
  }

  return {
    mode: 'fixed',
    viewportWidth: safeWidth,
    horizontalGutter,
    dockHeight: BOTTOM_DOCK_HEIGHT,
    itemWidth: undefined,
    iconSize: isCompactViewport ? 18.5 : 19.5,
    labelFontSize: isCompactViewport ? 9.4 : 10.2,
    labelLineHeight: 12,
    showEdgeFades: false,
  };
}

/**
 * Computes clamped horizontal scroll offset so the active tab is centered inside
 * the scrollable pill dock whenever viewport width < 400px.
 */
export function computeAutoCenterScrollX(params: {
  activeIndex: number;
  itemWidth: number;
  containerWidth: number;
  totalItems: number;
  horizontalPadding?: number;
}): number {
  const { activeIndex, itemWidth, containerWidth, totalItems, horizontalPadding = 8 } = params;
  if (
    totalItems <= 0 ||
    itemWidth <= 0 ||
    containerWidth <= 0 ||
    activeIndex < 0 ||
    activeIndex >= totalItems
  ) {
    return 0;
  }
  const contentWidth = totalItems * itemWidth + horizontalPadding * 2;
  const maxScrollX = Math.max(0, contentWidth - containerWidth);
  if (maxScrollX === 0) return 0;
  const itemCenter = horizontalPadding + activeIndex * itemWidth + itemWidth / 2;
  const targetX = itemCenter - containerWidth / 2;
  return Math.max(0, Math.min(maxScrollX, Math.round(targetX)));
}
