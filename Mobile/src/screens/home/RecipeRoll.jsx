import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ArrowUpRight, CookingPot, Shuffle } from 'lucide-react-native';
import { imgUrl } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { ui } from '../../components/ui/Kit';
import { Veggie } from '../../components/ui/Veggie';
import { number } from '../../styles/content.mjs';
import { c, r } from '../../styles/theme';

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

  return (
    <View style={s.card}>
      <View style={s.top}>
        <View style={[ui.fill, s.copy]} accessibilityLiveRegion="polite">
          <Text style={s.title} accessibilityRole="header">Hôm nay{'\n'}ăn gì?</Text>
          {rolling ? <Text style={ui.small}>Veggie đang chọn…</Text> : recipe ? (
            <>
              <Text style={ui.label}>{recipe.title}</Text>
              {recipe.kcalPerServing > 0 && <Text style={ui.small}>{number(recipe.kcalPerServing, 'kcal')} / phần</Text>}
            </>
          ) : <Text style={ui.small}>{failed ? 'Chưa tải được kho món.' : !query.isPending && !recipes.length
            ? 'Kho món chưa có công thức.' : 'Veggie bốc món cho bạn.'}</Text>}
        </View>
        <View style={s.stage} importantForAccessibility="no-hide-descendants">
          <View style={s.ring} />
          <View style={s.plate}>
            <CookingPot color={c.primary} size={27} strokeWidth={1.4} />
            {photo && !imageError ? <Image source={{ uri: photo }} onError={() => setImageError(true)}
              resizeMode="cover" resizeMethod="resize" fadeDuration={140} style={s.photo} /> : null}
          </View>
          {rolling ? <Animated.View style={[s.lid, {
            opacity: progress.interpolate({ inputRange: [0, 0.50, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -55] }) },
              { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -24] }) },
              { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-22deg'] }) },
            ],
          }]}><View style={s.lidKnob} /></Animated.View> : null}
          <View style={s.veggie}><Veggie size={67} greeting={!!recipe && !rolling} working={rolling} /></View>
        </View>
      </View>
      <View style={[s.actions, !!recipe && (width < 380 || fontScale > 1.2) && s.actionsStacked]}>
        <Button title={failed ? 'Tải lại kho' : recipe ? 'Bốc lại' : 'Bốc một món'} icon={Shuffle}
          variant={recipe ? 'outline' : 'lime'} disabled={query.isPending || rolling || (!failed && (!recipes.length || !!recipe && recipes.length < 2))}
          onPress={failed ? () => query.refetch() : roll} style={ui.fill} />
        {recipe && !rolling && <Button title="Xem món" trailingIcon={ArrowUpRight} variant="primary"
          onPress={() => open(recipe.id)} style={ui.fill} />}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: r.xl, borderWidth: 1, borderColor: c.line, overflow: 'hidden', backgroundColor: c.primaryLight, padding: 16, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 144 },
  copy: { gap: 4 },
  title: { ...ui.hero, fontSize: 29, lineHeight: 34, marginBottom: 4 },
  stage: { width: 116, height: 142, justifyContent: 'center', alignItems: 'center', marginRight: 4 },
  ring: { position: 'absolute', width: 118, height: 118, borderWidth: 1, borderStyle: 'dashed', borderColor: c.sage, borderRadius: r.pill },
  plate: { width: 96, height: 96, borderRadius: r.pill, borderWidth: 6, borderColor: c.surfaceElevated,
    backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo: { position: 'absolute', width: '100%', height: '100%' },
  lid: { position: 'absolute', width: 96, height: 96, borderRadius: r.pill, borderWidth: 6, borderColor: c.primaryLight,
    backgroundColor: c.surfaceElevated, alignItems: 'center', justifyContent: 'center' },
  lidKnob: { width: 13, height: 13, borderRadius: r.pill, backgroundColor: c.primary },
  veggie: { position: 'absolute', right: -15, bottom: -2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionsStacked: { flexDirection: 'column', flexWrap: 'nowrap' },
});
