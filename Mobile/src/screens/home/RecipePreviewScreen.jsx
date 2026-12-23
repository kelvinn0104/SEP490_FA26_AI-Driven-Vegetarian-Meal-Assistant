import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BookOpen } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { recipeService } from '../../api/services/recipeService';
import { Button } from '../../components/ui/Button';
import { FoodImage } from '../../components/recipe/RecipeCard';
import { Empty, QueryState, SheetPanel, ui } from '../../components/ui/Kit';
import { categoryName, isDemo, number } from '../../styles/content.mjs';
import { r } from '../../styles/theme';

export function RecipePreviewScreen({ navigation, route }) {
  const recipeId = route.params?.recipeId;
  const mealScale = route.params?.mealScale || 1;
  const query = useQuery({
    queryKey: ['recipe', recipeId],
    queryFn: ({ signal }) => recipeService.getRecipeById(recipeId, signal),
    enabled: !!recipeId,
  });
  const recipe = query.data;
  const published = recipe?.status === 'published' && !isDemo(recipe);
  const facts = published ? [
    recipe.kcalPerServing != null && number(recipe.kcalPerServing * mealScale, 'kcal'),
    recipe.proteinG != null && number(recipe.proteinG * mealScale, 'g') + ' đạm',
  ].filter(Boolean) : [];

  return (
    <SheetPanel title="Xem nhanh" close={navigation.goBack}>
      <ScrollView style={s.scroll} contentContainerStyle={s.body}>
        {!recipeId ? <Empty title="Thiếu mã công thức" /> : (
          <QueryState query={query} skeletonCount={2}>
            {published ? (
              <>
                <FoodImage uri={recipe.imageUrl} title={recipe.title} hideFallback
                  accessibilityLabel={'Ảnh ' + recipe.title} style={s.photo} />
                <View style={ui.group}>
                  {recipe.category ? <Text style={ui.kicker}>{categoryName(recipe.category)}</Text> : null}
                  <Text accessibilityRole="header" style={ui.h2}>{recipe.title}</Text>
                  {facts.length ? <Text style={ui.small}>{mealScale === 1 ? 'Mỗi suất' : 'Theo thực đơn'} · {facts.join(' · ')}</Text> : null}
                </View>
                {recipe.description ? <Text style={ui.body} numberOfLines={4}>{recipe.description}</Text> : null}
              </>
            ) : <Empty title="Công thức này chưa khả dụng" />}
          </QueryState>
        )}
      </ScrollView>
      {published && <Button title="Xem công thức đầy đủ" icon={BookOpen}
        onPress={() => navigation.replace('RecipeDetail', { recipeId, mealScale })} />}
    </SheetPanel>
  );
}

const s = StyleSheet.create({
  photo: { width: '100%', height: 156, borderRadius: r.md },
  scroll: { flexShrink: 1, flexGrow: 0 },
  body: { gap: 12 },
});
