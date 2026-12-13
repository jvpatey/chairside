import { Children, isValidElement, type ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';

import { FadeInSection } from '@/components/dashboard/FadeInSection';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { IS_WEB, webOnlyStyle } from '@/lib/webPressableStyles';
import { useThemedStyles } from '@/theme';
import { webMotion } from '@/theme/web';

type CoverageCardGridProps = {
  children: ReactNode;
  /** Cap animated items to avoid long cascades. */
  maxAnimatedItems?: number;
  /** Force a column count (e.g. 1 inside a master–detail list pane). */
  columns?: number;
};

/**
 * Home / hub card layout — single column on phone, 2-col on wide web,
 * 3-col from ~1280px viewport (see GRID_THREE_COLUMNS_MIN_WIDTH).
 */
export function CoverageCardGrid({
  children,
  maxAnimatedItems = 12,
  columns: columnsProp,
}: CoverageCardGridProps) {
  const { gridColumns, isWide } = useResponsiveLayout();
  const columns = columnsProp ?? (IS_WEB && isWide ? gridColumns : 1);
  const useWebGrid = IS_WEB && columns > 1;

  const styles = useThemedStyles(({ spacing }) => ({
    grid: {
      width: '100%' as const,
      gap: spacing.sm,
    },
    stackGrid: {
      flexDirection: 'column' as const,
    },
    cell: {
      width: '100%' as const,
      minWidth: 0,
      ...(useWebGrid
        ? webOnlyStyle({
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignSelf: 'stretch',
          } as ViewStyle)
        : {}),
    },
    cellChild: useWebGrid
      ? webOnlyStyle({
          flex: 1,
          height: '100%',
          alignSelf: 'stretch',
        } as ViewStyle)
      : {},
  }));

  const gridLayoutStyle: ViewStyle = useWebGrid
    ? webOnlyStyle({
        display: 'grid',
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        alignItems: 'stretch',
        transitionProperty: 'grid-template-columns',
        transitionDuration: webMotion.normal,
        transitionTimingFunction: webMotion.easingOut,
      } as ViewStyle)
    : styles.stackGrid;

  const items = Children.toArray(children).filter(isValidElement);

  return (
    <View style={[styles.grid, gridLayoutStyle]}>
      {items.map((child, index) => (
        <View key={child.key ?? index} style={styles.cell}>
          {index < maxAnimatedItems ? (
            <FadeInSection delayMs={index * 40} style={styles.cellChild}>
              {child}
            </FadeInSection>
          ) : (
            <View style={styles.cellChild}>{child}</View>
          )}
        </View>
      ))}
    </View>
  );
}
