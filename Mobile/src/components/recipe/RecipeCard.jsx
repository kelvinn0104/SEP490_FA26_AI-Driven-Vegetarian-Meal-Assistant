import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useRecipeImage } from '../../api/recipeImages';
import { c, categoryTones, font, r, type } from '../../styles/theme';
import { categoryName, number } from '../../styles/content.mjs';
import { ui } from '../ui/Kit';

function toneForCategory(category, categoryId) {
  const raw = String(category || '');
  const idx = Math.abs(Number(categoryId || raw.length || 0)) % categoryTones.length;
  return categoryTones[idx];
}

// Typographic monogram plate instead of clip-art pot/sun icons
export function FoodImage({ uri, title, category, categoryId, style, hideFallback = false, accessibilityLabel }) {
  const [failed, setFailed] = useState(null);
  const source = useRecipeImage(uri);
  const tone = toneForCategory(category, categoryId);

  if (source && failed !== source.uri) {
    return (
      <Image
        accessible={!!accessibilityLabel}
        accessibilityLabel={accessibilityLabel}
        source={source}
        style={[s.photo, style]}
        resizeMode="cover"
        resizeMethod="resize"
        onError={() => setFailed(source.uri)}
      />
    );
  }
  if (hideFallback) return null;
  return (
    <View importantForAccessibility="no-hide-descendants" style={[s.photo, s.monogramBox, { backgroundColor: tone.bg, borderColor: tone.rule }, style]}>
      <Text style={[s.monogramChar, { color: tone.accent }]}>
        {(title?.trim() || categoryName(category) || 'Chay').charAt(0).toLocaleUpperCase('vi-VN')}
      </Text>
    </View>
  );
}

/**
 * Editorial Recipe Card — Unified rhythm across photo & non-photo recipes.
 * Zero clip-art icons; suppresses duplicate stock photos automatically via `suppressPhoto`.
 */
export function RecipeCard({ recipe, onPress, reason, suppressPhoto = false }) {
  if (!recipe?.title) return null;

  const tone = toneForCategory(recipe.category, recipe.categoryId);
  const catLabel = recipe.category ? categoryName(recipe.category) : 'Món chay';
  const hasKcal = recipe.kcalPerServing != null && Number(recipe.kcalPerServing) > 0;
  const hasProtein = recipe.proteinG != null && Number(recipe.proteinG) > 0;

  const nutritionMeta = [];
  if (hasKcal) nutritionMeta.push(number(recipe.kcalPerServing, 'kcal'));
  if (hasProtein) nutritionMeta.push(`${number(recipe.proteinG, 'g')} đạm`);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'Xem công thức ' + recipe.title}
      android_ripple={{ color: 'rgba(20,38,28,0.05)' }}
      onPress={() => onPress(recipe)}
      style={({ pressed }) => [s.editorialRow, pressed && s.pressed]}
    >
      <FoodImage uri={suppressPhoto ? undefined : recipe.imageUrl} title={recipe.title}
        category={recipe.category} categoryId={recipe.categoryId} style={s.thumb} />
      <View style={[ui.fill, { gap: 4 }]}>
        <Text style={[s.kicker, { color: tone.accent }]} numberOfLines={1}>
          {catLabel}
        </Text>
        <Text style={s.serifTitle}>
          {recipe.title}
        </Text>
        {reason ? (
          <Text style={s.reasonText} numberOfLines={2}>
            {reason}
          </Text>
        ) : null}
        {nutritionMeta.length > 0 ? (
          <Text style={s.metaText}>
            {nutritionMeta.join('  ·  ')}
          </Text>
        ) : null}
      </View>

      <ChevronRight size={16} color={c.muted} strokeWidth={1.8} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  photo: { backgroundColor: c.surfaceMuted },
  monogramBox: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  monogramChar: {
    fontFamily: font.serifBold,
    fontSize: 18,
    includeFontPadding: false,
  },
  pressed: { opacity: 0.78 },
  editorialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 76,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  kicker: { ...type.caption, fontFamily: font.medium },
  serifTitle: {
    ...type.item,
    color: c.ink,
  },
  reasonText: {
    ...type.caption,
    color: c.muted,
  },
  metaText: {
    ...type.caption,
    color: c.muted,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    marginTop: 1,
  },
  thumb: {
    width: 60,
    height: 60,
    borderRadius: r.md,
  },
});
