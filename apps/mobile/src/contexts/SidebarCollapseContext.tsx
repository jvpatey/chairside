import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import { getTabletSidebarWidth } from '@/components/navigation/sidebarDimensions';

/** Collapse is web-only — native iPad keeps a fixed expanded rail. */
const SIDEBAR_COLLAPSE_ENABLED = Platform.OS === 'web';

type SidebarCollapseContextValue = {
  isCollapsed: boolean;
  toggleCollapsed: () => void;
  sidebarWidth: number;
};

const SidebarCollapseContext = createContext<SidebarCollapseContextValue | null>(null);

export function SidebarCollapseProvider({
  children,
  defaultCollapsed = false,
}: {
  children: ReactNode;
  /** Worker companion shell defaults collapsed on web for a quieter chrome. */
  defaultCollapsed?: boolean;
}) {
  const [collapsedState, setCollapsedState] = useState(
    SIDEBAR_COLLAPSE_ENABLED && defaultCollapsed,
  );
  const isCollapsed = SIDEBAR_COLLAPSE_ENABLED && collapsedState;

  const toggleCollapsed = useCallback(() => {
    if (!SIDEBAR_COLLAPSE_ENABLED) return;
    setCollapsedState((current) => !current);
  }, []);

  const value = useMemo(
    () => ({
      isCollapsed,
      toggleCollapsed,
      sidebarWidth: getTabletSidebarWidth(isCollapsed),
    }),
    [isCollapsed, toggleCollapsed],
  );

  return (
    <SidebarCollapseContext.Provider value={value}>{children}</SidebarCollapseContext.Provider>
  );
}

export function useSidebarCollapse(): SidebarCollapseContextValue {
  const context = useContext(SidebarCollapseContext);
  if (!context) {
    throw new Error('useSidebarCollapse must be used within SidebarCollapseProvider');
  }
  return context;
}
