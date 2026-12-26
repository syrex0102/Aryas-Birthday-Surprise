/**
 * Responsive hybrid layout solver for the 8-item bottom navigation dock.
 * Pure TypeScript so layout breakpoints and auto-centering math are tested under Node.
 */

export const NARROW_DOCK_BREAKPOINT = 400;
export const BOTTOM_DOCK_HEIGHT = 60;
export const BOTTOM_DOCK_HORIZONTAL_GUTTER = 12;
export const MIN_SCROLL_TAB_WIDTH = 56;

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
  _tabCount = 8,
): BottomDockLayoutSpec {
  const safeWidth = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 390;

  if (safeWidth < NARROW_DOCK_BREAKPOINT) {
    return {
      mode: 'scrollable',
      viewportWidth: safeWidth,
      horizontalGutter: BOTTOM_DOCK_HORIZONTAL_GUTTER,
      dockHeight: BOTTOM_DOCK_HEIGHT,
      itemWidth: MIN_SCROLL_TAB_WIDTH,
      iconSize: 19,
      labelFontSize: 10,
      labelLineHeight: 12,
      showEdgeFades: true,
    };
  }

  return {
    mode: 'fixed',
    viewportWidth: safeWidth,
    horizontalGutter: BOTTOM_DOCK_HORIZONTAL_GUTTER,
    dockHeight: BOTTOM_DOCK_HEIGHT,
    itemWidth: undefined,
    iconSize: 19.5,
    labelFontSize: 10.2,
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
