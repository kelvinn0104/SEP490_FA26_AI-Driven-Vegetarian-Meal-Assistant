import { communityService } from '../../api/services/communityService';
import React, { useMemo, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { Bookmark, Compass } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { Empty, Page, QueryState, RowLink, SegmentedControl, ui } from '../../components/ui/Kit';
import { Button } from '../../components/ui/Button';
import { RecipeCard } from '../../components/recipe/RecipeCard';
import { recipeService } from '../../api/services/recipeService';
import { duplicateImageUrls, isDemo, listOf } from '../../styles/content.mjs';
import { c } from '../../styles/theme';

export function SavedRecipesScreen({ navigation }) {
  const [tab, setTab] = useState('catalog');
  const community = tab === 'community';
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: [community ? 'saved-community' : 'favorites', page],
    queryFn: ({ signal }) => community ? communityService.savedRecipes(page, signal) : recipeService.getFavorites(page, signal),
  });

  const recipes = useMemo(
    () => listOf(query.data).filter(recipe => !isDemo(recipe)),
    [query.data]
  );
  const dupes = useMemo(() => duplicateImageUrls(recipes), [recipes]);
  const total = query.data?.totalPages || 1;

  return (
    <Page
      title="Món đã lưu"
      back={navigation.goBack}
      refreshControl={
        <RefreshControl refreshing={query.isRefetching} onRefresh={query.refetch} colors={[c.terracotta]} />
      }
    >
      <SegmentedControl value={tab} options={[[ 'catalog', 'Kho món' ], [ 'community', 'Cộng đồng' ]]}
        onChange={value => { setPage(1); setTab(value); }} />
      <QueryState query={query} skeletonCount={4}>
        {!recipes.length ? (
          <Empty
            title={community ? "Chưa lưu công thức từ bài viết" : "Chưa lưu món nào"}
            icon={Bookmark}
          >
            <Button
              title={community ? "Xem cộng đồng" : "Tìm món chay"}
              icon={Compass}
              onPress={() => {
                navigation.popToTop();
                navigation.navigate('MainTabs', { screen: community ? 'CommunityTab' : 'HomeTab' });
              }}
            />
          </Empty>
        ) : (
          <View style={{ gap: 12 }}>
            {community ? recipes.map(item => (
              <RowLink key={item.postId} label={item.recipe?.title || item.postTitle} detail={item.authorName}
                onPress={() => navigation.navigate('PostDetail', { postId: item.postId, recipe: true })} />
            )) : recipes.map(recipe => (
              <RecipeCard
                key={recipe.id}
                recipe={recipe}
                suppressPhoto={dupes.has(String(recipe.imageUrl ?? '').trim())}
                onPress={() => navigation.navigate('RecipePreview', { recipeId: recipe.id })}
              />
            ))}
          </View>
        )}

        {(page > 1 || page < total) && (
          <View style={ui.between}>
            <Button
              title="Trang trước"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onPress={() => setPage(page - 1)}
            />
            <Text style={ui.small}>
              Trang {page} / {total}
            </Text>
            <Button
              title="Trang sau"
              variant="outline"
              size="sm"
              disabled={page >= total}
              onPress={() => setPage(page + 1)}
            />
          </View>
        )}
      </QueryState>
    </Page>
  );
}
