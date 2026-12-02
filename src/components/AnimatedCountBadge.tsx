import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useReducedMotion } from '@/hooks/useReducedMotion';

type AnimatedCountBadgeProps = {
  count: number;
  max?: number;
  label?: string;
  prefix?: string;
  style: StyleProp<ViewStyle>;
  textStyle: StyleProp<TextStyle>;
  prefixStyle?: StyleProp<TextStyle>;
};

export default function AnimatedCountBadge({
  count, max, label, prefix, style, textStyle, prefixStyle,
}: AnimatedCountBadgeProps) {
  const reduceMotion = useReducedMotion();
  const previousCount = useRef(count);
  const [visibleCount, setVisibleCount] = useState(count);
  const [scale] = useState(() => new Animated.Value(1));
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const previous = previousCount.current;
    previousCount.current = count;
    if (reduceMotion || previous === count) {
      scale.setValue(1);
      opacity.setValue(1);
      setVisibleCount(count);
      return;
    }

    if (count === 0) {
      const exit = Animated.parallel([
        Animated.timing(scale, { toValue: 0.74, duration: 180, useNativeDriver: true, isInteraction: false }),
        Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true, isInteraction: false }),
      ]);
      exit.start(({ finished }) => { if (finished) setVisibleCount(0); });
      return () => exit.stop();
    }

    setVisibleCount(count);
    const increase = count > previous;
    scale.setValue(increase ? 0.8 : 1);
    opacity.setValue(previous > 0 ? 1 : 0.65);
    const change = Animated.parallel([
      Animated.sequence([
        Animated.timing(scale, {
          toValue: increase ? 1.16 : 0.87, duration: 125,
          easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false,
        }),
        Animated.timing(scale, {
          toValue: 1, duration: 150,
          easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false,
        }),
      ]),
      Animated.timing(opacity, { toValue: 1, duration: 140, useNativeDriver: true, isInteraction: false }),
    ]);
    change.start();
    return () => change.stop();
  }, [count, opacity, reduceMotion, scale]);

  const displayed = count || (reduceMotion ? 0 : visibleCount);
  if (displayed <= 0) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLabel={count > 0 ? label : undefined}
      accessibilityElementsHidden={count === 0}
      importantForAccessibility={count === 0 ? 'no-hide-descendants' : undefined}
      style={[style, !reduceMotion && { opacity, transform: [{ scale }] }]}
    >
      {prefix ? <Text style={prefixStyle}>{prefix}</Text> : null}
      <Text style={textStyle}>{max !== undefined && displayed > max ? `${max}+` : displayed}</Text>
    </Animated.View>
  );
}
