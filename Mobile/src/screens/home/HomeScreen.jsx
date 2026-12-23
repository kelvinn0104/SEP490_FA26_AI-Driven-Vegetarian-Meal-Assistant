import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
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
  Check,
  ChevronRight,
  HeartPulse,
  LogIn,
} from 'lucide-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Chip,
  Empty,
  Frame,
  Notice,
  QueryState,
  SearchBar,
  SectionHeader,
  Sheet,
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
import { c, r, sh, type } from '../../styles/theme';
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
  ['kcal_asc', 'Ít calo'],
];

function MamComHomNay({ user, navigation }) {
  const client = useQueryClient();
  const currentDay = today();
  const logging = useRef(false);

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
    onSettled: async (_data, error) => {
      if (!error || !error.status || error.status === 409) {
        await client.invalidateQueries({ queryKey: ['diary', currentDay] });
      }
      logging.current = false;
    },
  });

  const dayEntry = (plan.data?.days || []).find(d => d.date === currentDay);
  const meals = (dayEntry?.meals || []).filter(m => !isDemo({ title: m.recipeTitle }));
  const logged = loggedMealIds(daily.data, currentDay);
  const diaryReady = !daily.isError && daily.data?.date === currentDay;
  const failed = [plan, daily].filter(item => item.isError);
  const retrying = failed.some(item => item.isFetching);
  const consumed = daily.data?.consumed;
  const target = daily.data?.target;

  return (
    <View style={s.traySurface}>
      <View style={ui.between}>
        <View style={ui.fill}>
          <Text style={s.dateLine} numberOfLines={1}>
            {fullViDate(currentDay)}
          </Text>
          <Text accessibilityRole="header" style={s.trayHeading}>Bữa ăn hôm nay</Text>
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

      {diaryReady && consumed?.kcal != null ? <CeramicBowlGauge
        compact
        value={consumed.kcal}
        target={target?.kcal}
        proteinG={consumed?.proteinG}
        proteinTarget={target?.proteinG}
        carbG={consumed?.carbG}
        fatG={consumed?.fatG}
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

      {!!failed.length && (
        <View style={ui.between}>
          <Text accessibilityLiveRegion="polite" style={[ui.small, ui.fill]}>
            {failed.length === 2 ? 'Chưa cập nhật được thực đơn và nhật ký.' :
              plan.isError ? 'Chưa cập nhật được thực đơn.' : 'Chưa cập nhật được nhật ký.'}
          </Text>
          <Pressable accessibilityRole="button" disabled={retrying} style={ui.linkBtn}
            hitSlop={8} onPress={() => failed.forEach(item => item.refetch())}>
            <Text style={ui.linkText}>{retrying ? 'Đang tải…' : 'Thử lại'}</Text>
          </Pressable>
        </View>
      )}
      {logMeal.error && !(logMeal.error.status === 409 && logged.has(String(logMeal.variables))) ? (
        <Notice error>{logMeal.error.message}</Notice>
      ) : null}

      {plan.isPending ? <Text style={ui.small}>Đang tải thực đơn…</Text> :
      plan.isError && (!dayEntry || [401, 403, 404].includes(plan.error?.status)) ? null : (
        <MealTrayAxis
          meals={meals}
          logged={logged}
          busyId={logMeal.isPending ? logMeal.variables : null}
          onOpenRecipe={(recipeId, mealScale) => navigation.navigate('RecipePreview', { recipeId, mealScale })}
          onToggleLog={!plan.isError && diaryReady && plan.data?.status === 'active' ? meal => {
            if (logging.current || logged.has(String(meal.id))) return;
            logging.current = true;
            logMeal.mutate(meal.id);
          } : undefined}
          onOpenPlanner={() => navigation.navigate('PlannerTab', plan.data?.id
            ? { planId: plan.data.id, planDate: currentDay }
            : { createRequestedAt: Date.now() })}
        />
      )}
    </View>
  );
}

export function HomeScreen({ navigation }) {
  const client = useQueryClient();
  const { width, fontScale } = useWindowDimensions();
  const compactHero = width < 350 || fontScale > 1.25;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(null);
  const [sortIndex, setSortIndex] = useState(0);
  const [sortOpen, setSortOpen] = useState(false);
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
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[ui.content, { gap: 10 }]}
        data={results}
        initialNumToRender={8}
        keyExtractor={item => String(item.id)}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => {
              query.refetch();
              if (signedIn) {
                unread.refetch();
                client.invalidateQueries({ queryKey: ['diary', today()] });
                client.invalidateQueries({ queryKey: ['current-plan-home'] });
              }
            }}
            colors={[c.terracotta]}
          />
        }
        renderItem={({ item }) => (
          <RecipeCard
            recipe={item}
            suppressPhoto={Boolean(item.imageUrl && dupes.has(String(item.imageUrl).trim()))}
            onPress={recipe => navigation.navigate('RecipePreview', { recipeId: recipe.id })}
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
                <View style={s.guestHero}>
                  <View style={s.editorialImage}>
                    <Image source={require('../../../assets/editorial-kitchen.webp')}
                      style={s.editorialPhoto} resizeMode="cover" accessible={false} />
                  </View>
                  <View style={s.guestCopy}>
                    <Text accessibilityRole="header" style={[s.guestHeroTitle, compactHero && s.guestHeroTitleCompact]}>
                      Bếp chay mỗi ngày
                    </Text>
                    <Button title="Lên thực đơn" size="sm" variant="lime" onPress={() => navigation.navigate('PlannerTab')} />
                  </View>
                </View>
              )}
              {!!recipes.length && <RecipeRoll recipes={recipes} query={query} open={recipeId => navigation.navigate('RecipePreview', { recipeId })} />}
            </>}

            <View style={s.catalogueHeader}>
              <SectionHeader
                title="Công thức chay"
                count={!query.isPending && !query.isError ? `${results.length} món${sortIndex ? ' · ' + sortLabel : ''}` : undefined}
              />

              {/* Distinct Filter Strip vs Distinct Sort Button */}
              {!!recipes.length && <View style={s.filterToolbar}>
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
                    onPress={() => setSortOpen(true)}
                    style={s.sortToggle}
                  >
                    <ArrowUpDown size={18} color={c.inkSoft} strokeWidth={1.9} />
                  </Pressable>
                ) : null}
              </View>}
            </View>

            {query.isRefetchError && !!results.length ? (
              <Notice error>Chưa cập nhật được danh sách mới. Kéo xuống để thử lại.</Notice>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          query.isError && !recipes.length ? <Button title="Tải lại công thức" variant="secondary"
            loading={query.isFetching} onPress={() => query.refetch()} /> :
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
      <Sheet title="Sắp xếp công thức" visible={sortOpen} close={() => setSortOpen(false)}>
        {SORT_MODES.map(([value, label], index) => (
          <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: sortIndex === index }}
            onPress={() => { setSortIndex(index); setSortOpen(false); }} style={ui.rowLink}>
            <Text style={[ui.label, ui.fill]}>{label}</Text>
            {sortIndex === index && <Check size={19} color={c.primary} />}
          </Pressable>
        ))}
      </Sheet>
    </Frame>
  );
}

const s = StyleSheet.create({
  headerBlock: { gap: 16, paddingBottom: 4 },
  guestHero: {
    minHeight: 152,
    borderRadius: r.lg,
    overflow: 'hidden',
    backgroundColor: c.primaryDark,
  },
  guestCopy: {
    width: '60%', alignItems: 'flex-start', justifyContent: 'center', padding: 16, gap: 8,
  },
  guestHeroTitle: { ...type.display, color: c.surfaceElevated },
  guestHeroTitleCompact: { ...type.section, fontFamily: type.display.fontFamily },
  editorialImage: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '40%' },
  editorialPhoto: { width: '100%', height: '100%' },
  traySurface: {
    backgroundColor: c.surfaceElevated,
    borderRadius: r.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
    padding: 14,
    gap: 10,
    ...sh.card,
  },
  dateLine: {
    ...type.caption,
    color: c.muted,
  },
  trayHeading: {
    ...type.screen,
    color: c.ink,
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
    ...type.caption,
    color: c.terracotta,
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
    width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: r.sm, backgroundColor: c.surfaceMuted,
  },
});
