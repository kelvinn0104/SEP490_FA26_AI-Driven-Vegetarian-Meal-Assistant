import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ChevronRight, Shuffle } from 'lucide-react-native';
import { imgUrl } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { ui } from '../../components/ui/Kit';
import { Veggie } from '../../components/ui/Veggie';
import { number } from '../../styles/content.mjs';
import { c, font, r } from '../../styles/theme';

export function RecipeRoll({ recipes, query, open }) {
  const { width, fontScale } = useWindowDimensions();
  const progress = useRef(new Animated.Value(0)).current;
  const lock = useRef(false);
  const mounted = useRef(true);
  const [recipe, setRecipe] = useState(null);
  const [rolling, setRolling] = useState(false);
  const [imageError, setImageError] = useState(false);
  const photo = recipe && imgUrl(recipe.imageUrl);
  const failed = query.isError && !recipes.length;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      progress.stopAnimation();
    };
  }, [progress]);

  async function roll() {
    if (!recipes.length || lock.current) return;
    lock.current = true;
    const others = recipes.filter(item => item.id !== recipe?.id);
    const candidates = others.length ? others : recipes;
    const next = candidates[Math.floor(Math.random() * candidates.length)];
    const reveal = () => {
      lock.current = false;
      if (!mounted.current) return;
      setImageError(false);
      setRecipe(next);
      setRolling(false);
    };
    if (await AccessibilityInfo.isReduceMotionEnabled().catch(() => true)) {
      reveal();
      return;
    }
    if (!mounted.current) return;
    setRolling(true);
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: 410, useNativeDriver: true }).start(reveal);
  }

  const disabled = query.isPending || rolling || (!failed && !recipes.length);
  const spin = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  if (!recipe || failed) {
    const hint = failed ? 'Tải lại kho món' : query.isPending ? 'Đang tải kho món…'
      : !recipes.length ? 'Kho món chưa có công thức' : rolling ? 'Veggie đang chọn…' : 'Bốc một món';
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={failed ? 'Tải lại kho' : 'Bốc một món'}
        accessibilityState={{ disabled, busy: query.isPending || rolling }} disabled={disabled}
        onPress={failed ? () => query.refetch() : roll}
        style={({ pressed }) => [s.invitation, pressed && { opacity: 0.8 }]}>
        <Veggie size={50} working={rolling} />
        <View style={ui.fill}>
          <Text style={s.title}>Hôm nay ăn gì?</Text>
          <Text style={ui.small} accessibilityLiveRegion="polite">{hint}</Text>
        </View>
        <Animated.View style={[s.shuffle, rolling && { transform: [{ rotate: spin }] }]}>
          <Shuffle size={19} color={c.primaryDark} />
        </Animated.View>
      </Pressable>
    );
  }

  return (
    <View style={s.result}>
      <View style={s.resultTop}>
        {photo && !imageError
          ? <Image source={{ uri: photo }} onError={() => setImageError(true)} style={s.photo} resizeMode="cover" />
          : <Veggie size={62} greeting working={rolling} />}
        <View style={[ui.fill, s.copy]} accessibilityLiveRegion="polite">
          <Text style={ui.small}>{rolling ? 'Veggie đang chọn…' : 'Món Veggie chọn'}</Text>
          <Text style={s.title} accessibilityRole="header">{recipe.title}</Text>
          {recipe.kcalPerServing > 0 && <Text style={ui.small}>{number(recipe.kcalPerServing, 'kcal')} / phần</Text>}
        </View>
      </View>
      <View style={[s.actions, (width < 350 || fontScale > 1.2) && s.actionsStacked]}>
        <Button title="Bốc lại" icon={Shuffle} variant="outline" disabled={disabled || recipes.length < 2}
          onPress={roll} />
        <Button title="Xem món" trailingIcon={ChevronRight} variant="primary" disabled={rolling}
          onPress={() => open(recipe.id)} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  invitation: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14,
    paddingVertical: 9, borderRadius: r.lg, backgroundColor: c.primaryLight },
  shuffle: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: r.pill, backgroundColor: c.lime },
  result: { borderRadius: r.lg, backgroundColor: c.primaryLight, padding: 14, gap: 12 },
  resultTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { gap: 3 },
  title: { fontFamily: font.serifBold, fontSize: 20, lineHeight: 27, color: c.ink },
  photo: { width: 68, height: 68, borderRadius: r.md },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  actionsStacked: { flexDirection: 'column' },
});
