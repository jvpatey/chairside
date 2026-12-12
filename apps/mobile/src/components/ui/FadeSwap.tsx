import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

type FadeSwapProps = {
  /** Changing this key fades and lifts the children in. */
  swapKey: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  durationMs?: number;
  /**
   * `lift` — incoming fade + rise (default).
   * `crossfade` — overlap outgoing/incoming with a soft scale for layout swaps.
   */
  motion?: 'lift' | 'crossfade';
};

const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IN = Easing.bezier(0.4, 0, 1, 1);

/** Cross-platform (core Animated) fade when content swaps between states. */
export function FadeSwap({
  swapKey,
  children,
  style,
  durationMs = 280,
  motion = 'lift',
}: FadeSwapProps) {
  const reducedMotion = useReducedMotion();
  const useNativeDriver = Platform.OS !== 'web';

  const [active, setActive] = useState({ key: swapKey, node: children });
  const [outgoing, setOutgoing] = useState<ReactNode | null>(null);

  const inOpacity = useRef(new Animated.Value(1)).current;
  const inTranslateY = useRef(new Animated.Value(0)).current;
  const inScale = useRef(new Animated.Value(1)).current;
  const outOpacity = useRef(new Animated.Value(1)).current;
  const outScale = useRef(new Animated.Value(1)).current;
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  // Keep rendered content fresh when the key is unchanged (data updates).
  useEffect(() => {
    if (swapKey !== active.key) return;
    setActive({ key: swapKey, node: children });
  }, [active.key, children, swapKey]);

  useEffect(() => {
    if (swapKey === active.key) return;

    animRef.current?.stop();

    if (reducedMotion || motion === 'lift') {
      setOutgoing(null);
      setActive({ key: swapKey, node: children });
      inOpacity.setValue(0);
      inTranslateY.setValue(reducedMotion ? 0 : 12);
      inScale.setValue(1);
      animRef.current = Animated.parallel([
        Animated.timing(inOpacity, {
          toValue: 1,
          duration: reducedMotion ? 140 : durationMs,
          easing: EASE_OUT,
          useNativeDriver,
        }),
        Animated.timing(inTranslateY, {
          toValue: 0,
          duration: reducedMotion ? 140 : durationMs,
          easing: EASE_OUT,
          useNativeDriver,
        }),
      ]);
      animRef.current.start();
      return;
    }

    // Crossfade: hold previous tree while the next settles in.
    setOutgoing(active.node);
    setActive({ key: swapKey, node: children });
    outOpacity.setValue(1);
    outScale.setValue(1);
    inOpacity.setValue(0);
    inScale.setValue(0.975);
    inTranslateY.setValue(0);

    const outDuration = Math.round(durationMs * 0.4);
    animRef.current = Animated.parallel([
      Animated.timing(outOpacity, {
        toValue: 0,
        duration: outDuration,
        easing: EASE_IN,
        useNativeDriver,
      }),
      Animated.timing(outScale, {
        toValue: 1.015,
        duration: outDuration,
        easing: EASE_IN,
        useNativeDriver,
      }),
      Animated.timing(inOpacity, {
        toValue: 1,
        duration: durationMs,
        easing: EASE_OUT,
        useNativeDriver,
      }),
      Animated.timing(inScale, {
        toValue: 1,
        duration: durationMs,
        easing: EASE_OUT,
        useNativeDriver,
      }),
    ]);
    animRef.current.start(({ finished }) => {
      if (finished) {
        setOutgoing(null);
      }
    });
  }, [
    active.key,
    active.node,
    children,
    durationMs,
    inOpacity,
    inScale,
    inTranslateY,
    motion,
    outOpacity,
    outScale,
    reducedMotion,
    swapKey,
    useNativeDriver,
  ]);

  if (motion === 'crossfade' && !reducedMotion) {
    return (
      <View style={[styles.host, style]}>
        {outgoing != null ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.outgoing,
              {
                opacity: outOpacity,
                transform: [{ scale: outScale }],
              },
            ]}
          >
            {outgoing}
          </Animated.View>
        ) : null}
        <Animated.View
          style={[
            styles.incoming,
            {
              opacity: inOpacity,
              transform: [{ scale: inScale }],
            },
          ]}
        >
          {active.node}
        </Animated.View>
      </View>
    );
  }

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: inOpacity,
          transform: [{ translateY: inTranslateY }],
        },
      ]}
    >
      {active.node}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'relative',
  },
  outgoing: {
    ...StyleSheet.absoluteFillObject,
  },
  incoming: {
    flex: 1,
    minHeight: 0,
  },
});
