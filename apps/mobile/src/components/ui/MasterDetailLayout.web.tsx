import { Ionicons } from '@expo/vector-icons';
import { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppAtmosphere } from '@/components/navigation/AppAtmosphere';
import {
  useShellAtmosphere,
  useTabAtmosphere,
  useTabAtmosphereAccent,
} from '@/contexts/TabAtmosphereContext';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { getWebTabletContentTopPadding } from '@/lib/breakpoints';
import { webOnlyStyle, webPointer } from '@/lib/webPressableStyles';
import { MASTER_EXPAND_MS } from '@/components/ui/masterDetailMotion';
import { useTheme, useThemedStyles } from '@/theme';
import { getWebShadow, webMotion, webTransition } from '@/theme/web';

const DEFAULT_MASTER_WIDTH = 380;
const CONTEXT_WIDTH = 320;
const CONTEXT_RAIL_WIDTH = 44;

/** General pane sizing (context collapse, fixed master width). */
const PANE_TRANSITION = webOnlyStyle({
  transitionProperty: 'width, flex, flex-grow, flex-basis, max-width, opacity',
  transitionDuration: webMotion.normal,
  transitionTimingFunction: webMotion.easingOut,
} as ViewStyle);

/** Equal-pane expand/collapse — CSS grid `fr` tracks interpolate; flex grow does not. */
const MASTER_EXPAND_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

const EQUAL_PANE_ROW_TRANSITION = webOnlyStyle({
  display: 'grid',
  alignItems: 'stretch',
  transitionProperty: 'grid-template-columns, gap',
  transitionDuration: `${MASTER_EXPAND_MS}ms`,
  transitionTimingFunction: MASTER_EXPAND_EASE,
} as ViewStyle);

const DETAIL_EXPAND_TRANSITION = webOnlyStyle({
  transitionProperty: 'opacity, border-width, box-shadow',
  transitionDuration: `${Math.round(MASTER_EXPAND_MS * 0.55)}ms`,
  transitionTimingFunction: MASTER_EXPAND_EASE,
} as ViewStyle);

type MasterDetailLayoutProps = {
  master: ReactNode;
  detail?: ReactNode;
  context?: ReactNode;
  showDetail?: boolean;
  masterWidth?: number;
  style?: StyleProp<ViewStyle>;
  contextCollapsed?: boolean;
  onContextCollapsedChange?: (collapsed: boolean) => void;
  /** Card-style panes with rounded corners — for workspace split views like Applications. */
  roundedPanes?: boolean;
  /**
   * Top-level split hubs without an outer Screen (e.g. worker Applications).
   * Aligns rounded pane tops with the sidebar profile card.
   */
  alignToSidebar?: boolean;
  /** Skip rounded-pane top inset when chrome above the split already provides spacing. */
  flushTop?: boolean;
  /** Equal-width master and detail panes (e.g. worker Fill-ins). */
  equalPanes?: boolean;
  /**
   * Expand the master pane to fill the row while collapsing detail with a CSS width/opacity
   * transition — keeps the master tree mounted (no layout swap flash).
   */
  expandMaster?: boolean;
};

/** Web master/detail with optional third context pane at xwide widths. */
export function MasterDetailLayout({
  master,
  detail,
  context,
  showDetail = Boolean(detail),
  masterWidth = DEFAULT_MASTER_WIDTH,
  style,
  contextCollapsed = false,
  onContextCollapsedChange,
  roundedPanes = false,
  alignToSidebar = false,
  flushTop = false,
  equalPanes = false,
  expandMaster = false,
}: MasterDetailLayoutProps) {
  const insets = useSafeAreaInsets();
  const { colors, spacing } = useTheme();
  const { isTablet, isXWide } = useResponsiveLayout();
  const tabAtmosphere = useTabAtmosphere();
  const tabAtmosphereAccent = useTabAtmosphereAccent();
  const shellAtmosphere = useShellAtmosphere();
  const showAtmosphere = tabAtmosphere !== 'none' && !shellAtmosphere;
  const passThroughAtmosphere = showAtmosphere || shellAtmosphere;
  const atmosphereLayer = showAtmosphere ? (
    <AppAtmosphere intensity={tabAtmosphere} accent={tabAtmosphereAccent} />
  ) : null;
  const showContext = Boolean(context) && isXWide && !expandMaster;
  const contextCollapsible = showContext && Boolean(onContextCollapsedChange);
  const contextExpanded = !contextCollapsed || !contextCollapsible;
  const contextPaneWidth = contextExpanded ? CONTEXT_WIDTH : CONTEXT_RAIL_WIDTH;
  const roundedTopPadding = flushTop
    ? 0
    : alignToSidebar
      ? getWebTabletContentTopPadding(insets.top)
      : spacing.md;

  const styles = useThemedStyles(({ colors, spacing, radii, isDark }) => ({
    root: {
      flex: 1,
      minHeight: 0,
      backgroundColor: passThroughAtmosphere ? 'transparent' : colors.backgroundGrouped,
    },
    row: {
      flex: 1,
      flexDirection: 'row' as const,
      minHeight: 0,
      width: '100%',
    },
    rowRounded: {
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.md,
    },
    pane: {
      position: 'relative' as const,
      flexDirection: 'column' as const,
      minHeight: 0,
    },
    paneClip: {
      overflow: 'hidden' as const,
    },
    detailPane: {
      overflow: 'visible' as const,
    },
    /** Grid children — width comes from `grid-template-columns`, not flex. */
    equalPaneCell: {
      minWidth: 0,
      minHeight: 0,
      width: 'auto' as const,
      maxWidth: 'none' as const,
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 'auto' as const,
    },
    roundedShell: {
      borderRadius: radii.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      backgroundColor: colors.surface,
      boxShadow: getWebShadow(isDark, 'subtle') as ViewStyle['boxShadow'],
    },
    roundedDetailShell: {
      backgroundColor: colors.background,
    },
    masterFixed: {
      width: masterWidth,
      flexShrink: 0,
      flexGrow: 0,
      ...(roundedPanes
        ? null
        : {
            borderRightWidth: 0.5,
            borderRightColor: colors.separator,
            backgroundColor: passThroughAtmosphere ? 'transparent' : colors.backgroundGrouped,
          }),
    },
    masterExpanded: {
      flex: 1,
      flexShrink: 1,
      flexGrow: 1,
      minWidth: masterWidth,
      maxWidth: '42%',
      ...(roundedPanes
        ? null
        : {
            borderRightWidth: 0.5,
            borderRightColor: colors.separator,
            backgroundColor: passThroughAtmosphere ? 'transparent' : colors.backgroundGrouped,
          }),
    },
    detailBase: {
      minWidth: 0,
      ...(roundedPanes
        ? null
        : { backgroundColor: passThroughAtmosphere ? 'transparent' : colors.background }),
    },
    detailExpanded: {
      flex: 1.45,
      flexShrink: 1,
      flexGrow: 1.45,
    },
    detailCompact: {
      flex: 1,
      flexShrink: 1,
      flexGrow: 1,
    },
    detailCollapsedVisual: {
      opacity: 0,
      borderWidth: 0,
      boxShadow: 'none' as ViewStyle['boxShadow'],
    },
    contextPane: {
      flexShrink: 0,
      borderLeftWidth: 0.5,
      borderLeftColor: colors.separator,
      backgroundColor: passThroughAtmosphere ? 'transparent' : colors.surface,
      boxShadow: getWebShadow(isDark, 'subtle') as ViewStyle['boxShadow'],
    },
    contextInner: {
      width: CONTEXT_WIDTH,
      flex: 1,
      minHeight: 0,
    },
    contextRail: {
      ...StyleSheet.absoluteFill,
      alignItems: 'center',
      paddingTop: spacing.md,
      zIndex: 2,
    },
    contextRailButton: {
      width: 36,
      height: 36,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
      ...webPointer(),
    },
    contextRailButtonPressed: {
      opacity: 0.8,
    },
    paneContent: {
      flex: 1,
      minHeight: 0,
      minWidth: 0,
    },
  }));

  if (!isTablet || !showDetail) {
    return <View style={[styles.root, style]}>{master}</View>;
  }

  // Equal panes: animate via interpolatable grid tracks. Other splits keep flex + width.
  const useEqualGrid = equalPanes;
  const masterPaneStyle = useEqualGrid
    ? styles.equalPaneCell
    : contextExpanded
      ? styles.masterFixed
      : styles.masterExpanded;
  const detailPaneStyle = useEqualGrid
    ? styles.equalPaneCell
    : contextExpanded
      ? styles.detailCompact
      : styles.detailExpanded;
  const equalGridColumns = expandMaster
    ? 'minmax(0, 1fr) 0fr'
    : 'minmax(0, 1fr) minmax(0, 1fr)';

  return (
    <View style={[styles.root, style]}>
      <View
        style={[
          styles.row,
          roundedPanes ? styles.rowRounded : null,
          roundedPanes ? { paddingTop: roundedTopPadding } : null,
          useEqualGrid ? EQUAL_PANE_ROW_TRANSITION : PANE_TRANSITION,
          useEqualGrid
            ? ({
                gridTemplateColumns: equalGridColumns,
                gap: expandMaster ? 0 : spacing.md,
              } as ViewStyle)
            : null,
        ]}
      >
        <View
          style={[
            styles.pane,
            styles.paneClip,
            roundedPanes ? styles.roundedShell : null,
            masterPaneStyle,
            useEqualGrid ? null : PANE_TRANSITION,
          ]}
        >
          {!roundedPanes ? atmosphereLayer : null}
          <View style={styles.paneContent}>{master}</View>
        </View>

        <View
          pointerEvents={expandMaster ? 'none' : 'auto'}
          accessibilityElementsHidden={expandMaster}
          importantForAccessibility={expandMaster ? 'no-hide-descendants' : 'auto'}
          style={[
            styles.pane,
            roundedPanes || expandMaster ? styles.paneClip : styles.detailPane,
            roundedPanes ? styles.roundedShell : null,
            roundedPanes ? styles.roundedDetailShell : null,
            styles.detailBase,
            detailPaneStyle,
            expandMaster ? styles.detailCollapsedVisual : null,
            useEqualGrid ? DETAIL_EXPAND_TRANSITION : PANE_TRANSITION,
          ]}
        >
          <View style={styles.paneContent}>{detail}</View>
        </View>

        {showContext ? (
          <View
            style={[styles.pane, styles.contextPane, { width: contextPaneWidth }, PANE_TRANSITION]}
          >
            {atmosphereLayer}
            <View
              style={[
                styles.contextInner,
                {
                  opacity: contextExpanded ? 1 : 0,
                  pointerEvents: contextExpanded ? ('auto' as const) : ('none' as const),
                },
                webTransition(['opacity']),
              ]}
            >
              <View style={styles.paneContent}>{context}</View>
            </View>
            {contextCollapsible && !contextExpanded ? (
              <View style={styles.contextRail} pointerEvents="box-none">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Show details panel"
                  onPress={() => onContextCollapsedChange?.(false)}
                  style={({ pressed }) => [
                    styles.contextRailButton,
                    pressed && styles.contextRailButtonPressed,
                  ]}
                >
                  <Ionicons name="chevron-back" size={18} color={colors.labelSecondary} />
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}
