import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  ArrowUpDown,
  Bell,
  ChevronRight,
  HeartPulse,
  LogIn,
} from 'lucide-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Chip,
  Empty,
  FormScroll,
  Frame,
  Notice,
  QueryState,
  SearchBar,
  SectionHeader,
  ui,
} from '../../components/ui/Kit';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/Header';
import { CeramicBowlGauge, MealTrayAxis } from '../../components/ui/Gauges';
import { RecipeCard } from '../../components/recipe/RecipeCard';
import { RecipeRoll } from './RecipeRoll';
import { recipeService } from '../../api/services/recipeService';
import { mealPlanService } from '../../api/services/mealPlanService';
import { notificationService } from '../../api/services/notificationService';
import { c, font, r, sh } from '../../styles/theme';
import {
  categoryName,
  duplicateImageUrls,
  fold,
  fullViDate,
  isDemo,
  listOf,
  loggedMealIds,
  sortRecipes,
  today,
} from '../../styles/content.mjs';
import { useAuthStore } from '../../store/useAuthStore';

const SORT_MODES = [
  ['default', 'Mặc định'],
  ['protein', 'Giàu đạm'],
  ['kcal_asc', 'Nhẹ kcal'],
];

function MamComHomNay({ user, navigation }) {
  const client = useQueryClient();
  const currentDay = today();
  const displayName = (user?.displayName || user?.name || 'bạn')
    .replace(/^chef\s+/i, '')
    .trim()
    .split(/\s+/)
    .slice(-2)
    .join(' ');

  const daily = useQuery({
    queryKey: ['diary', currentDay],
    queryFn: ({ signal }) => mealPlanService.daily(currentDay, signal),
  });
  const plan = useQuery({
    queryKey: ['current-plan-home'],
    queryFn: ({ signal }) => mealPlanService.getCurrentPlan(signal),
  });

  const logMeal = useMutation({
    mutationFn: itemId => mealPlanService.log(itemId, currentDay),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['diary', currentDay] });
    },
  });

  const dayEntry = (plan.data?.days || []).find(d => d.date === currentDay);
  const meals = (dayEntry?.meals || []).filter(m => !isDemo({ title: m.recipeTitle }));
  const logged = loggedMealIds(daily.data, currentDay);
  const nextUnlogged = meals.find(m => !logged.has(String(m.id)));
  const consumed = daily.data?.consumed;
  const target = daily.data?.target;

  return (
    <View style={s.traySurface}>
      <View style={ui.between}>
        <View style={ui.fill}>
          <Text style={s.dateLine} numberOfLines={1}>
            {fullViDate(currentDay)}
          </Text>
          <Text accessibilityRole="header" style={s.trayHeading}>Chào {displayName}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mở nhật ký dinh dưỡng"
          hitSlop={8}
          onPress={() => navigation.navigate('Nutrition', { date: currentDay })}
          style={ui.linkBtn}
        >
          <Text style={ui.linkText}>Nhật ký</Text>
          <ChevronRight size={14} color={c.terracotta} strokeWidth={2} />
        </Pressable>
      </View>

      {daily.isSuccess ? <CeramicBowlGauge
        compact
        value={consumed?.kcal ?? 0}
        target={target?.kcal}
        proteinG={consumed?.proteinG ?? 0}
        proteinTarget={target?.proteinG}
        carbG={consumed?.carbG ?? 0}
        fatG={consumed?.fatG ?? 0}
        nextMealTitle={nextUnlogged?.recipeTitle}
        onPress={() => navigation.navigate('Nutrition', { date: currentDay })}
      /> : null}

      {user.hasHealthProfile === false ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('HealthProfile')}
          style={s.profileHint}
        >
          <HeartPulse size={16} color={c.terracotta} strokeWidth={1.9} />
          <Text style={s.profileHintText} numberOfLines={1}>
            Thiết lập hồ sơ sức khỏe
          </Text>
          <ChevronRight size={15} color={c.terracotta} />
        </Pressable>
      ) : null}

      {logMeal.error ? <Notice error>{logMeal.error.message}</Notice> : null}

      <MealTrayAxis
        meals={meals}
        logged={logged}
        busyId={logMeal.isPending ? logMeal.variables : null}
        onOpenRecipe={recipeId => navigation.navigate('RecipeDetail', { recipeId })}
        onToggleLog={meal => {
          if (!daily.isPending && !daily.isError) logMeal.mutate(meal.id);
        }}
        onOpenPlanner={() => navigation.navigate('PlannerTab', plan.data?.id
          ? { planId: plan.data.id, planDate: currentDay }
          : { createRequestedAt: Date.now() })}
      />
    </View>
  );
}

export function HomeScreen({ navigation }) {
  const { width, fontScale } = useWindowDimensions();
  const compactHero = width < 350 || fontScale > 1.35;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(null);
  const [sortIndex, setSortIndex] = useState(0);
  const sort = SORT_MODES[sortIndex][0];
  const sortLabel = SORT_MODES[sortIndex][1];

  const user = useAuthStore(state => state.user);
  const signedIn = useAuthStore(state => !!state.token);
  const notice = useAuthStore(state => state.notice);

  const query = useQuery({
    queryKey: ['recipes'],
    queryFn: ({ signal }) => recipeService.getRecipes(signal),
  });
  const unread = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: ({ signal }) => notificationService.getUnreadCount(signal),
    enabled: signedIn,
  });

  const recipes = useMemo(
    () => listOf(query.data).filter(recipe => recipe?.id && recipe.title && recipe.status === 'published' && !isDemo(recipe)),
    [query.data]
  );
  const dupes = useMemo(() => duplicateImageUrls(recipes), [recipes]);
  const categories = useMemo(
    () => [...new Set(recipes.map(recipe => recipe.category).filter(Boolean))],
    [recipes]
  );
  const term = fold(useDeferredValue(search));
  const results = useMemo(() => {
    const filtered = recipes.filter(
      recipe => (!category || recipe.category === category) && fold(recipe.title).includes(term)
    );
    return sortRecipes(filtered, sort);
  }, [recipes, category, term, sort]);


  return (
    <Frame
      title="VeggieAI"
      tab
      action={
        signedIn ? (
          <IconButton
            label="Thông báo"
            icon={Bell}
            badge={unread.data || 0}
            onPress={() => navigation.navigate('Notifications')}
          />
        ) : (
          <IconButton
            label="Đăng nhập"
            icon={LogIn}
            onPress={() => navigation.navigate('Login')}
          />
        )
      }
    >
      <FlatList
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[ui.content, { gap: 10 }]}
        renderScrollComponent={props => <FormScroll {...props} />}
        data={results}
        initialNumToRender={8}
        keyExtractor={item => String(item.id)}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => {
              query.refetch();
              if (signedIn) unread.refetch();
            }}
            colors={[c.terracotta]}
          />
        }
        renderItem={({ item }) => (
          <RecipeCard
            recipe={item}
            suppressPhoto={Boolean(item.imageUrl && dupes.has(String(item.imageUrl).trim()))}
            onPress={recipe => navigation.navigate('RecipeDetail', { recipeId: recipe.id })}
          />
        )}
        ListHeaderComponent={
          <View style={s.headerBlock}>
            <Notice>{notice}</Notice>

            <SearchBar
              label="Tìm công thức chay"
              placeholder="Tìm đậu hũ, nấm kho, canh…"
              value={search}
              onChangeText={setSearch}
            />

            {!search.trim() && !category && <>
              {signedIn ? (
                user ? <MamComHomNay user={user} navigation={navigation} /> : null
              ) : (
                <View style={[s.guestHero, compactHero && s.guestHeroStacked]}>
                  <View style={[s.guestCopy, compactHero && s.guestCopyStacked]}>
                    <Text accessibilityRole="header" style={s.guestHeroTitle}>{'Bếp chay\nmỗi ngày'}</Text>
                    <Button title="Lên thực đơn" size="sm" variant="lime" trailingIcon={ChevronRight} onPress={() => navigation.navigate('PlannerTab')} />
                  </View>
                  <View style={[s.editorialImage, compactHero && s.editorialImageStacked]}>
                    <Image source={require('../../../assets/editorial-kitchen.webp')}
                      style={s.editorialPhoto} resizeMode="cover" accessible={false} />
                  </View>
                </View>
              )}
              <RecipeRoll recipes={recipes} query={query} open={recipeId => navigation.navigate('RecipeDetail', { recipeId })} />
            </>}

            <View style={s.catalogueHeader}>
              <SectionHeader
                title="Công thức chay"
                count={!query.isPending && !query.isError ? `${results.length} món` : undefined}
              />

              {/* Distinct Filter Strip vs Distinct Sort Button */}
              <View style={s.filterToolbar}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={s.filterStrip}
                  style={ui.fill}
                >
                  <Chip label="Tất cả" selected={!category} onPress={() => setCategory(null)} />
                  {categories.map(name => (
                    <Chip
                      key={name}
                      label={categoryName(name)}
                      selected={category === name}
                      onPress={() => setCategory(category === name ? null : name)}
                    />
                  ))}
                </ScrollView>

                {recipes.length > 1 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Sắp xếp: ${sortLabel}`}
                    onPress={() => setSortIndex((sortIndex + 1) % SORT_MODES.length)}
                    style={s.sortToggle}
                  >
                    <ArrowUpDown size={13} color={c.inkSoft} strokeWidth={1.9} />
                    <Text style={s.sortToggleText}>{sortLabel}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {query.isRefetchError && !!results.length ? (
              <Notice error>Chưa cập nhật được danh sách mới. Kéo xuống để thử lại.</Notice>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <QueryState query={query} skeletonCount={4}>
            <Empty
              title={term || category ? 'Chưa tìm thấy món phù hợp' : 'Chưa có công thức'}
              detail={term || category ? 'Thử từ khóa khác hoặc bỏ bộ lọc danh mục.' : undefined}
            >
              {(term || category) && (
                <Button
                  variant="outline"
                  title="Xóa bộ lọc"
                  onPress={() => {
                    setSearch('');
                    setCategory(null);
                  }}
                />
              )}
            </Empty>
          </QueryState>
        }
      />
    </Frame>
  );
}

const s = StyleSheet.create({
  headerBlock: { gap: 16, paddingBottom: 4 },
  guestHero: {
    minHeight: 188,
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: r.xl,
    overflow: 'hidden',
    backgroundColor: c.primaryDark,
    ...sh.card,
  },
  guestHeroStacked: { flexDirection: 'column' },
  guestCopy: {
    flexGrow: 1, flexShrink: 1, flexBasis: 0,
    minWidth: 0,
    alignItems: 'flex-start',
    justifyContent: 'center',
    padding: 18,
    gap: 16,
  },
  guestCopyStacked: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  guestHeroTitle: {
    fontFamily: font.serifBold,
    fontSize: 29,
    lineHeight: 36,
    color: c.surfaceElevated,
    includeFontPadding: false,
  },
  editorialImage: {
    width: '46%',
    minHeight: 188,
  },
  editorialPhoto: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  editorialImageStacked: { width: '100%', height: 144, minHeight: 144 },
  // Single elevated surface on HomeScreen
  traySurface: {
    backgroundColor: c.surfaceElevated,
    borderRadius: r.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
    padding: 16,
    gap: 14,
    ...sh.card,
  },
  dateLine: {
    fontFamily: font.regular,
    fontSize: 12,
    color: c.muted,
    textTransform: 'capitalize',
    includeFontPadding: false,
  },
  trayHeading: {
    fontFamily: font.serifBold,
    fontSize: 24,
    lineHeight: 31,
    color: c.ink,
    includeFontPadding: false,
  },
  profileHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: r.sm,
    backgroundColor: c.terracottaSoft,
  },
  profileHintText: {
    flex: 1,
    fontFamily: font.regular,
    fontSize: 12.5,
    color: c.terracotta,
    includeFontPadding: false,
  },
  catalogueHeader: {
    gap: 10,
    paddingTop: 4,
  },
  filterToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterStrip: { gap: 7, paddingVertical: 2 },
  sortToggle: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: r.sm,
    backgroundColor: c.surfaceMuted,
  },
  sortToggleText: {
    fontFamily: font.medium,
    fontSize: 12,
    color: c.inkSoft,
    includeFontPadding: false,
  },
});
