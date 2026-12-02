import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Image, View } from 'react-native';

const resting = require('../../../assets/veggie-sprite.webp');
const happy = require('../../../assets/veggie-reaction.webp');

export function Veggie({ size = 48, greeting = false, working = false }) {
  const offset = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!working) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(offset, { toValue: -4, duration: 460, useNativeDriver: true, isInteraction: false }),
      Animated.timing(offset, { toValue: 0, duration: 460, useNativeDriver: true, isInteraction: false }),
    ]));
    let mounted = true;
    const setReduced = reduce => {
      if (!mounted) return;
      if (reduce) {
        animation.stop();
        offset.setValue(0);
      } else {
        animation.start();
      }
    };
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => {});
    return () => {
      mounted = false;
      listener.remove();
      animation.stop();
      offset.setValue(0);
    };
  }, [offset, working]);

  return <Animated.View style={{ transform: [{ translateY: offset }] }} importantForAccessibility="no-hide-descendants">
    <View style={{ width: size, height: size, overflow: 'hidden' }}>
      <Image accessible={false} source={greeting ? happy : resting} resizeMode="stretch"
        fadeDuration={0} style={{ width: size * 4, height: size, marginLeft: greeting ? -size * 3 : 0 }} />
    </View>
  </Animated.View>;
}
