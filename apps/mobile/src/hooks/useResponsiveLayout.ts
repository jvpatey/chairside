import { useWindowDimensions } from 'react-native';

import {
  GRID_THREE_COLUMNS_MIN_WIDTH,
  getContentMaxWidth,
  getWidthTier,
  isTabletWidth,
  isWideWidth,
  isXWideWidth,
  type WidthTier,
} from '@/lib/breakpoints';

export type ResponsiveLayout = {
  width: number;
  height: number;
  tier: WidthTier;
  isCompact: boolean;
  isRegular: boolean;
  isWide: boolean;
  isXWide: boolean;
  isTablet: boolean;
  contentMaxWidth: number | undefined;
  /** Suggested column count for card grids */
  gridColumns: 1 | 2 | 3;
};

export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const tier = getWidthTier(width);

  return {
    width,
    height,
    tier,
    isCompact: tier === 'compact',
    isRegular: tier === 'regular',
    isWide: tier === 'wide' || tier === 'xwide',
    isXWide: isXWideWidth(width),
    isTablet: isTabletWidth(width),
    contentMaxWidth: getContentMaxWidth(width),
    gridColumns: width >= GRID_THREE_COLUMNS_MIN_WIDTH ? 3 : isWideWidth(width) ? 2 : 1,
  };
}
