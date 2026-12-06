import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { fontSemibold, useThemedStyles } from '@/theme';
import { radii } from '@/theme/tokens';

/** How far the card slides to rest open (button width + gap). */
const ACTION_WIDTH = 100;
/** Space between the card and the rounded action button, like iOS. */
const ACTION_GAP = 8;
/** Dragging past this share of the row width clears immediately. */
const FULL_SWIPE_RATIO = 0.6;
const OPEN_SNAP_RATIO = 0.4;

type SwipeToClearRowProps = {
  children: ReactNode;
  /** Return false (or throw) when clearing failed so the row snaps back. */
  onClear: () => boolean | void | Promise<boolean | void>;
  label?: string;
  disabled?: boolean;
  borderRadius?: number;
};

/**
 * Swipe a row left to reveal a Clear action; swiping all the way clears it.
 * Built on PanResponder so it needs no native gesture dependency.
 */
export function SwipeToClearRow({
  children,
  onClear,
  label = 'Clear',
  disabled = false,
  borderRadius = radii.lg,
}: SwipeToClearRowProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const widthRef = useRef(0);
  const startXRef = useRef(0);
  const isOpenRef = useRef(false);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const [isOpen, setIsOpen] = useState(false);
  const [clip, setClip] = useState(false);
  const [rowWidth, setRowWidth] = useState(0);

  const styles = useThemedStyles(({ colors }) => ({
    root: {},
    // Starts just past the card's right edge (plus the gap) and travels with it, so the
    // button stretches as the card is pulled further. Its far side is clipped by the row.
    action: {
      position: 'absolute' as const,
      top: 0,
      bottom: 0,
      backgroundColor: colors.secondary,
    },
    actionButton: {
      width: ACTION_WIDTH - ACTION_GAP,
      flex: 1,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      gap: 4,
    },
    actionLabel: {
      fontSize: 13,
      lineHeight: 16,
      fontFamily: fontSemibold,
      fontWeight: '600' as const,
      color: '#FFFFFF',
    },
    closeOverlay: {
      position: 'absolute' as const,
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
  }));

  const settle = useCallback(
    (toValue: number, open: boolean) => {
      isOpenRef.current = open;
      setIsOpen(open);
      if (open) setClip(true);
      Animated.spring(translateX, {
        toValue,
        useNativeDriver: true,
        bounciness: 0,
        speed: 22,
      }).start(({ finished }) => {
        if (finished && !open) setClip(false);
      });
    },
    [translateX],
  );

  const runClear = useCallback(async () => {
    const width = widthRef.current || 320;
    setClip(true);
    Animated.timing(translateX, {
      toValue: -width,
      duration: 160,
      useNativeDriver: true,
    }).start();
    try {
      const result = await onClear();
      if (result === false) settle(0, false);
    } catch {
      settle(0, false);
    }
  }, [onClear, settle, translateX]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          !disabledRef.current &&
          Math.abs(gesture.dx) > 12 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          setClip(true);
          translateX.stopAnimation((value) => {
            startXRef.current = value;
          });
        },
        onPanResponderMove: (_event, gesture) => {
          const width = widthRef.current || 320;
          const next = Math.min(0, Math.max(-width, startXRef.current + gesture.dx));
          translateX.setValue(next);
        },
        onPanResponderRelease: (_event, gesture) => {
          const width = widthRef.current || 320;
          const position = Math.min(0, startXRef.current + gesture.dx);
          if (position < -width * FULL_SWIPE_RATIO) {
            void runClear();
          } else if (position < -ACTION_WIDTH * OPEN_SNAP_RATIO) {
            settle(-ACTION_WIDTH, true);
          } else {
            settle(0, false);
          }
        },
        onPanResponderTerminate: () => {
          settle(isOpenRef.current ? -ACTION_WIDTH : 0, isOpenRef.current);
        },
      }),
    [runClear, settle, translateX],
  );

  const handleLayout = (event: LayoutChangeEvent) => {
    widthRef.current = event.nativeEvent.layout.width;
    setRowWidth(event.nativeEvent.layout.width);
  };

  const actionOpacity = translateX.interpolate({
    inputRange: [-24, 0],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  return (
    <View
      style={[
        styles.root,
        { borderRadius, overflow: clip ? 'hidden' : 'visible' },
      ]}
      onLayout={handleLayout}
      accessibilityActions={[{ name: 'clear', label }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'clear') void onClear();
      }}>
      {rowWidth > 0 ? (
        <Animated.View
          style={[
            styles.action,
            {
              left: rowWidth + ACTION_GAP,
              width: rowWidth,
              borderRadius,
              opacity: actionOpacity,
              transform: [{ translateX }],
            },
          ]}
          pointerEvents={isOpen ? 'auto' : 'none'}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            disabled={disabled}
            onPress={() => void runClear()}
            style={styles.actionButton}>
            <Ionicons name="checkmark-done-outline" size={20} color="#FFFFFF" />
            <Text style={styles.actionLabel}>{label}</Text>
          </Pressable>
        </Animated.View>
      ) : null}

      <Animated.View style={{ transform: [{ translateX }] }} {...panResponder.panHandlers}>
        {children}
        {isOpen ? (
          <Pressable
            accessibilityLabel="Close"
            style={styles.closeOverlay}
            onPress={() => settle(0, false)}
          />
        ) : null}
      </Animated.View>
    </View>
  );
}
