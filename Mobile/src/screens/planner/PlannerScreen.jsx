import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ChevronUp,
  History,
  MessageCircle,
  MoreHorizontal,
  Plus,
  RefreshCw,
  ShoppingBasket,
  Utensils,
  Zap,
} from 'lucide-react-native';
import { useAuthStore } from '../../store/useAuthStore';
import { mealPlanService as api } from '../../api/services/mealPlanService';
import { recipeService } from '../../api/services/recipeService';
import { healthProfileService } from '../../api/services/healthProfileService';
import { FoodImage } from '../../components/recipe/RecipeCard';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/Header';
import { StepProgress } from '../../components/ui/Gauges';
import {
  Chip,
  DateField,
  Empty,
  Field,
  GuestGate,
  Notice,
  Page,
  Pending,
  QueryState,
  RowLink,
  SearchBar,
  SegmentedControl,
  Sheet,
  ui,
} from '../../components/ui/Kit';
import { aisleTones, c, font, mealTones, r, type } from '../../styles/theme';
import { Veggie } from '../../components/ui/Veggie';
import {
  addDays,
  fold,
  groupShoppingByAisle,
  ingredientLabel,
  isDemo,
  listOf,
  loggedMealIds,
  mealNames,
  number,
  planDisplayStatus,
  shortDate,
  today,
  validDate,
} from '../../styles/content.mjs';

const defaultMeals = ['breakfast', 'lunch', 'dinner'];
const shortMealNames = { breakfast: 'Sáng', lunch: 'Trưa', dinner: 'Tối' };
const styles = [['balanced', 'Cân bằng'], ['variety', 'Đổi vị'], ['saved', 'Món đã lưu']];
const dayFormat = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: 'Asia/Ho_Chi_Minh' });
const shortDayLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function weekdayCode(isoDate) {
  const dt = new Date(isoDate + 'T12:00:00Z');
  return shortDayLabels[dt.getUTCDay()];
}

function planPeriod(start, end) {
  if (!validDate(start) || !validDate(end)) return shortDate(start) || shortDate(end);
  const last = new Date(end + 'T12:00:00Z');
  if (start.slice(0, 7) === end.slice(0, 7)) {
    const firstDay = Number(start.slice(-2));
    const lastDay = last.getUTCDate();
    return (firstDay === lastDay ? lastDay : firstDay + '–' + lastDay) + ' tháng ' + (last.getUTCMonth() + 1);
  }
  if (start.slice(0, 4) === end.slice(0, 4)) return shortDate(start) + ' – ' + shortDate(end);
  return shortDate(start) + '/' + start.slice(0, 4) + ' – ' + shortDate(end) + '/' + end.slice(0, 4);
}

async function loadPlan(id, signal) {
  if (id) {
    try {
      return await api.getPlan(id, signal);
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  const active = await api.getCurrentPlan(signal);
  if (active) return active;
  const draft = listOf(await api.getHistory(1, signal, 'draft')).find(item => item.endDate >= today());
  return draft ? api.getPlan(draft.id, signal) : null;
}

export function PlannerScreen(props) {
  const user = useAuthStore(state => state.user);
  if (!user) {
    return (
      <Page title="Thực đơn" tab>
        <GuestGate
          navigation={props.navigation}
          icon={CalendarDays}
          title="Lên lịch ăn chay"
          detail="Đăng nhập để tạo thực đơn và danh sách đi chợ."
        />
      </Page>
    );
  }
  return <Planner {...props} user={user} />;
}

function Planner({ user, route, navigation }) {
  const { width, fontScale } = useWindowDimensions();
  const compact = width / Math.max(1, fontScale) < 315;
  const scanId = route.params?.scanId;
  const client = useQueryClient();

  const [selection, setSelection] = useState(null);
  const [screen, setScreen] = useState('plan');
  const [historyPage, setHistoryPage] = useState(1);
  const [mode, setMode] = useState('quick');
  const [quickDays, setQuickDays] = useState(3);
  const [days, setDays] = useState('7');
  const [customStart, setCustomStart] = useState(today);
  const [mealTypes, setMealTypes] = useState(defaultMeals);
  const [style, setStyle] = useState('balanced');
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState('');
  const [selectedMeal, setSelectedMeal] = useState(null);
  const [servings, setServings] = useState(1);
  const [dayDate, setDayDate] = useState(today);
  const [generation, setGeneration] = useState(null);
  const [statusAction, setStatusAction] = useState(null);
  const [showWarnings, setShowWarnings] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [shopping, setShopping] = useState(null);
  const [shopFilter, setShopFilter] = useState('all');
  const pending = useRef(false);

  const quick = mode === 'quick';
  const start = quick ? today() : customStart;
  const dayCount = quick ? quickDays : Number(days);
  const dateOk = validDate(start) && start >= today();
  const daysOk = /^\d+$/.test(String(dayCount)) && dayCount >= 1 && dayCount <= 60;
  const end = dateOk && daysOk ? addDays(start, dayCount - 1) : '';
  const rangeOk = validDate(end);

  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: ({ signal }) => healthProfileService.getProfile(signal),
    enabled: screen === 'create' && user.hasHealthProfile !== false,
  });

  useEffect(() => {
    if (!route.params?.createRequestedAt) return;
    setMode(scanId ? 'custom' : 'quick');
    setScreen('create');
  }, [route.params?.createRequestedAt, scanId]);

  useEffect(() => {
    if (!route.params?.planId) return;
    setSelection(String(route.params.planId));
    setDayDate(validDate(route.params.planDate) ? route.params.planDate : today());
    setScreen('plan');
    navigation.setParams({ planId: undefined, planDate: undefined });
  }, [route.params?.planId, route.params?.planDate, navigation]);

  const query = useQuery({
    queryKey: ['plan', selection],
    queryFn: ({ signal }) => loadPlan(selection, signal),
  });

  const plan = query.data;
  const planDays = plan?.days || [];
  const selectedIndex = Math.max(
    planDays.findIndex(d => d.date === dayDate),
    0
  );
  const day = planDays[selectedIndex];

  const history = useQuery({
    queryKey: ['plan-history', historyPage],
    queryFn: ({ signal }) => api.getHistory(historyPage, signal),
    enabled: screen === 'history',
  });

  const canLogDay = !!day && day.date <= today();
  const diary = useQuery({
    queryKey: ['diary', day?.date],
    queryFn: ({ signal }) => api.daily(day.date, signal),
    enabled: screen === 'plan' && canLogDay,
  });

  const logged = loggedMealIds(diary.data, day?.date);
  const diaryReady = canLogDay && diary.data?.date === day.date && !diary.isError;
  const canRecord = diaryReady && ['active', 'completed'].includes(plan?.status);
  const meals = (day?.meals || []).filter(meal => !isDemo({ title: meal.recipeTitle }));

  function selectPlan(next) {
    if (!next?.id || !Array.isArray(next.days)) throw new Error('Chưa nhận được thực đơn hợp lệ.');
    const id = String(next.id);
    client.setQueryData(['plan', id], next);
    setSelection(id);
    setDayDate(previous => (next.days.some(item => item.date === previous) ? previous : next.days[0]?.date));
  }

  function changeScreen(next) {
    mutation.reset();
    setFeedback('');
    setScreen(next);
  }

  const mutation = useMutation({
    mutationFn: async ({ type, id, item, portion, logDate }) => {
      if (type === 'generate') {
        return api.generatePlan({
          startDate: start,
          days: dayCount,
          ...(quick ? { quick: true, mealTypes: defaultMeals, selectionStyle: 'balanced' }
            : { note: note.trim() || null, mealTypes, selectionStyle: style }),
          ...(scanId && { scanId }),
        });
      }
      if (type === 'open') return api.getPlan(id);
      if (type === 'activate') return api.activate(plan.id);
      if (type === 'stop') return api.stop(plan.id);
      if (type === 'swap') {
        const result = await api.swap(plan.id, item.id);
        return result?.plan || api.getPlan(plan.id);
      }
      if (type === 'add') return api.add(plan.id, item);
      if (type === 'edit') return api.edit(plan.id, item.id, { servings: portion });
      if (type === 'remove') return api.remove(plan.id, item.id);
      if (type === 'log') return api.log(item.id, logDate);
      if (type === 'shop') return api.shopping(plan.id);
      return api.buy(plan.id, item.id, !item.isBought);
    },
    onSuccess: async (data, { type, item, logDate }) => {
      if (type === 'generate') {
        selectPlan(data?.plan);
        setGeneration({ id: data.plan.id, source: data.generatedBy, warnings: data.validationWarnings || [] });
        setShowWarnings(false);
        setScreen('plan');
        navigation.setParams({ scanId: undefined, createRequestedAt: undefined });
      } else if (['open', 'activate', 'stop', 'swap', 'add', 'edit', 'remove'].includes(type)) {
        selectPlan(data);
        if (type === 'open' || type === 'add') setScreen('plan');
        if (type !== 'open') {
          setFeedback({ activate: 'Đã áp dụng thực đơn.', stop: 'Đã dừng áp dụng.', swap: 'Đã đổi món.', add: 'Đã thêm món vào thực đơn.', edit: 'Đã lưu khẩu phần.', remove: 'Đã bỏ món.' }[type]);
        }
      } else if (type === 'log') {
        await client.invalidateQueries({ queryKey: ['diary', logDate] });
        setFeedback('Đã ghi nhận bữa ăn.');
      } else if (type === 'shop') {
        if (!Array.isArray(data?.items)) throw new Error('Chưa nhận được danh sách đi chợ.');
        setShopping(data);
        setShopFilter('all');
        setScreen('shop');
      } else {
        if (!data || data.id !== item.id) throw new Error('Chưa xác nhận được món đã mua.');
        setShopping(previous => ({
          ...previous,
          items: previous.items.map(entry => (entry.id === item.id ? data : entry)),
        }));
      }
      if (['generate', 'activate', 'stop', 'swap', 'add', 'edit', 'remove'].includes(type)) {
        client.invalidateQueries({ queryKey: ['plan', null] });
        client.invalidateQueries({ queryKey: ['plan-history'] });
        client.invalidateQueries({ queryKey: ['current-plan-home'] });
      }
    },
    onSettled: async (_data, error, variables) => {
      if (error && variables.type === 'generate') client.invalidateQueries({ queryKey: ['plan-history'] });
      if (error && variables.type === 'log' && (!error.status || error.status === 409)) {
        await client.invalidateQueries({ queryKey: ['diary', variables.logDate] });
      }
      pending.current = false;
    },
  });

  const run = (type, extra = {}) => {
    if (pending.current) return;
    if (type === 'log' && (!canRecord || logged.has(String(extra.item.id)))) return;
    pending.current = true;
    Keyboard.dismiss();
    setFeedback('');
    mutation.mutate({ type, ...extra, ...(type === 'log' && { logDate: day.date }) });
  };

  const busy = mutation.isPending;

  const backToPlan = useCallback(() => {
    if (busy && screen === 'add') return;
    navigation.setParams({ scanId: undefined, createRequestedAt: undefined });
    if (!busy) mutation.reset();
    setFeedback('');
    setScreen('plan');
  }, [busy, screen, mutation.reset, navigation]);

  useFocusEffect(
    useCallback(() => {
      if (screen === 'plan') return;
      const listener = BackHandler.addEventListener('hardwareBackPress', () => {
        backToPlan();
        return true;
      });
      return () => listener.remove();
    }, [screen, backToPlan])
  );

  const showCurrent = () => {
    setSelection(null);
    setDayDate(today());
    changeScreen('plan');
  };

  const startNew = () => {
    navigation.setParams({ scanId: undefined, createRequestedAt: undefined });
    setMode('quick');
    changeScreen('create');
  };
  const askAbout = meal => {
    setSelectedMeal(null);
    navigation.navigate('ChatTab', { planId: plan.id, planDate: day.date, mealType: meal?.mealType });
  };
  const openRecipe = recipeId => navigation.navigate('RecipePreview', { recipeId });
  const details = generation?.id === plan?.id ? generation : null;
  const generationPending = busy && mutation.variables?.type === 'generate';
  const checkHistory =
    mutation.variables?.type === 'generate' &&
    mutation.error &&
    (!mutation.error.status || mutation.error.status >= 500);

  const headerTitle = {
    plan: 'Thực đơn',
    create: 'Tạo thực đơn',
    add: 'Thêm món',
    history: 'Thực đơn đã lưu',
    shop: 'Đi chợ',
  }[screen];

  const aisleGroups = useMemo(() => {
    const raw = shopping?.items || [];
    const filtered =
      shopFilter === 'todo'
        ? raw.filter(i => !i.isBought)
        : shopFilter === 'done'
          ? raw.filter(i => i.isBought)
          : raw;
    return groupShoppingByAisle(filtered);
  }, [shopping?.items, shopFilter]);

  const statusMeta = planDisplayStatus(plan);
  const canEditPlan = !!plan && plan.endDate >= today() && ['active', 'draft'].includes(plan.status);
  const hasMeals = planDays.some(entry => entry.meals?.length);

  return (
    <Page
      title={headerTitle}
      tab
      back={screen !== 'plan' ? backToPlan : undefined}
      keyboard={screen === 'create' || screen === 'add'}
      action={
        screen === 'plan' ? (
          <View style={ui.row}>
            <IconButton
              label="Lịch sử thực đơn"
              icon={History}
              disabled={busy}
              onPress={() => changeScreen('history')}
            />
            <Button title={compact ? 'Tạo' : 'Tạo nhanh'} accessibilityLabel="Tạo nhanh"
              icon={Plus} size="sm" variant="ink" disabled={busy} onPress={startNew} />
          </View>
        ) : null
      }
      refreshControl={
        screen === 'plan' ? (
          <RefreshControl refreshing={query.isRefetching} onRefresh={query.refetch} colors={[c.terracotta]} />
        ) : undefined
      }
    >
      <Notice error>{mutation.error?.message}</Notice>
      {checkHistory ? (
        <Button
          title="Kiểm tra bản nháp trong lịch sử"
          variant="outline"
          onPress={() => changeScreen('history')}
        />
      ) : null}
      <Notice success>{feedback}</Notice>
      {busy && !generationPending ? (
        <Pending
          label={
            {
              swap: 'Đang chọn món thay thế…',
              shop: 'Đang gom nguyên liệu…',
            }[mutation.variables?.type] || 'Đang cập nhật…'
          }
        />
      ) : null}
      {generationPending && screen !== 'create' ? <Pending label="Veggie đang xếp bữa…" /> : null}

      {screen === 'add' && day && (
        <AddMealForm date={day.date} busy={busy} compact={compact} submit={item => run('add', { item })} />
      )}

      {screen === 'create' && (
        user.hasHealthProfile === false || profile.error?.status === 404 || (profile.isSuccess && !profile.data) ? (
          <Empty title="Cần hồ sơ sức khỏe" detail="Thiết lập mục tiêu và dị ứng trước khi lên thực đơn." icon={Utensils}>
            <Button title="Thiết lập hồ sơ" onPress={() => navigation.navigate('HealthProfile')} />
          </Empty>
        ) : <QueryState query={profile}>
          <View style={[ui.card, s.createCard]}>
            <SegmentedControl options={[[ 'quick', 'Tạo nhanh' ], [ 'custom', 'Tùy chỉnh' ]]}
              value={mode} onChange={setMode} disabled={busy} />
            {scanId ? <Notice>Ưu tiên nguyên liệu đã xác nhận.</Notice> : null}
            {quick ? (
              <>
                <View style={s.quickIntro}>
                  <View style={s.quickArt}><Veggie size={70} greeting={!generationPending} working={generationPending} /></View>
                  <View style={ui.fill}>
                    <Text accessibilityRole="header" style={ui.h2}>Sáng, trưa, tối</Text>
                    <Text style={ui.small}>Bắt đầu hôm nay</Text>
                  </View>
                </View>
                <View style={s.quickDays}>
                  {[1, 3, 7].map(value => (
                    <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: quickDays === value, disabled: busy }}
                      android_ripple={{ color: c.primaryLight }} disabled={busy} onPress={() => setQuickDays(value)}
                      style={[s.quickDay, quickDays === value && s.quickDaySelected]}>
                      <Text style={ui.label}>{value} ngày</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <>
                <View style={s.createFields}>
                  <View style={ui.fill}><DateField label="Ngày bắt đầu" value={customStart}
                    minYear={Number(today().slice(0, 4))} maxYear={Number(today().slice(0, 4)) + 2}
                    disabled={busy} onChange={setCustomStart} /></View>
                  <View style={s.countField}><Field label="Số ngày" value={days} onChangeText={setDays}
                    inputMode="numeric" maxLength={2} editable={!busy} /></View>
                </View>
                {!dateOk ? <Notice error>Chọn ngày hôm nay hoặc muộn hơn.</Notice> : null}
                {!daysOk ? <Notice error>Nhập số ngày từ 1 đến 60.</Notice> : null}
                <Text style={ui.label}>Bữa ăn</Text>
                <View style={ui.row}>
                  {defaultMeals.map(value => <Chip key={value}
                    label={compact ? shortMealNames[value] : mealNames[value]} accessibilityLabel={mealNames[value]}
                    selected={mealTypes.includes(value)}
                    disabled={busy || (mealTypes.length === 1 && mealTypes.includes(value))}
                    onPress={() => setMealTypes(previous => previous.includes(value)
                      ? previous.filter(meal => meal !== value) : [...previous, value])} />)}
                </View>
                <Text style={ui.label}>Cách chọn món</Text>
                <View style={ui.row}>
                  {styles.map(([value, label]) => <Chip key={value} label={label} selected={value === style}
                    disabled={busy} onPress={() => setStyle(value)} />)}
                </View>
                <RowLink label="Khẩu vị" detail={note.trim() || undefined} border={false}
                  onPress={() => !busy && setShowNote(value => !value)} />
                {showNote && <Field label="Ghi chú" placeholder="Ví dụ: ít cay" value={note}
                  onChangeText={setNote} multiline maxLength={500} editable={!busy} />}
              </>
            )}
            <Button variant="primary" icon={quick ? Zap : undefined} title={quick ? 'Tạo thực đơn ' + dayCount + ' ngày' : 'Tạo thực đơn'}
              loading={generationPending} disabled={busy || !rangeOk || !profile.data || profile.isError}
              onPress={() => run('generate')} />
            {generationPending ? <Pending label="Veggie đang xếp bữa…" /> : null}
          </View>
        </QueryState>
      )}

      {/* HISTORY VIEW — Flat editorial list */}
      {screen === 'history' && (
        <QueryState query={history} skeletonCount={4}>
          {!listOf(history.data).length ? (
            <Empty
              title="Chưa có thực đơn nào"
              detail="Tạo lịch ăn tuần để lưu trữ tại đây."
              icon={CalendarDays}
            >
              <Button title="Tạo thực đơn" onPress={startNew} />
            </Empty>
          ) : (
            <View>
              {listOf(history.data).map((entry, idx, arr) => {
                const st = planDisplayStatus(entry);
                return (
                  <RowLink
                    key={entry.id}
                    border={idx < arr.length - 1}
                    label={planPeriod(entry.startDate, entry.endDate)}
                    detail={entry.itemCount > 0 ? `${entry.itemCount} bữa ăn` : undefined}
                    rightText={st.label}
                    onPress={() => {
                      if (!busy) run('open', { id: entry.id });
                    }}
                  />
                );
              })}
            </View>
          )}
          {(historyPage > 1 || historyPage < (history.data?.totalPages || 1)) && (
            <View style={ui.between}>
              <Button
                title="Trước"
                variant="outline"
                size="sm"
                disabled={historyPage <= 1 || busy}
                onPress={() => setHistoryPage(historyPage - 1)}
              />
              <Text style={ui.small}>
                Trang {historyPage} / {history.data?.totalPages || 1}
              </Text>
              <Button
                title="Sau"
                variant="outline"
                size="sm"
                disabled={historyPage >= (history.data?.totalPages || 1) || busy}
                onPress={() => setHistoryPage(historyPage + 1)}
              />
            </View>
          )}
        </QueryState>
      )}

      {/* SHOPPING LIST VIEW — Grouped by Vietnamese Market Aisles */}
      {screen === 'shop' && shopping && (
        <>
          <StepProgress
            label="Nguyên liệu đã chuẩn bị"
            current={shopping.items.filter(item => item.isBought).length}
            total={Math.max(1, shopping.items.length)}
          />

          <SegmentedControl
            options={[
              ['all', `Tất cả · ${shopping.items.length}`],
              ['todo', `Cần mua · ${shopping.items.filter(i => !i.isBought).length}`],
              ['done', `Đã có · ${shopping.items.filter(i => i.isBought).length}`],
            ]}
            value={shopFilter}
            onChange={setShopFilter}
          />

          {!aisleGroups.length ? (
            <Empty title="Không có nguyên liệu trong mục này" icon={ShoppingBasket} />
          ) : (
            <View style={{ gap: 18 }}>
              {aisleGroups.map(group => {
                const aisle = aisleTones[group.key] || aisleTones.pantry;
                const boughtInAisle = group.items.filter(i => i.isBought).length;
                return (
                  <View key={group.key} style={{ gap: 6 }}>
                    <View style={s.aisleHeader}>
                      <View style={[s.aisleBar, { backgroundColor: aisle.color }]} />
                      <Text style={[s.aisleTitle, { color: aisle.color }]}>{aisle.label}</Text>
                      <Text style={ui.countText}>
                        {boughtInAisle}/{group.items.length}
                      </Text>
                    </View>

                    <View style={ui.card}>
                      {group.items.map((item, idx) => (
                        <Pressable
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: !!item.isBought, disabled: busy }}
                          key={item.id}
                          disabled={busy}
                          style={[s.shopRow, idx === group.items.length - 1 && { borderBottomWidth: 0 }]}
                          onPress={() => run('buy', { item })}
                        >
                          <View style={[s.checkBox, item.isBought && s.checkBoxDone]}>
                            {item.isBought ? <Check size={14} color={c.ink} strokeWidth={2.5} /> : null}
                          </View>
                          <Text style={[s.shopName, ui.fill, item.isBought && s.boughtText]}>
                            {ingredientLabel(item.ingredientName)}
                          </Text>
                          <Text style={s.shopQty}>{number(item.quantityG, 'g')}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </>
      )}

      {/* MAIN PLAN VIEW */}
      {screen === 'plan' && (
        <QueryState query={query} skeletonCount={3}>
          {!day ? (
            <Empty
              title="Chưa có thực đơn"
              icon={CalendarDays}
            >
              <Button title="Lên thực đơn" onPress={startNew} />
            </Empty>
          ) : (
            <>
              <View style={s.planMasthead}>
                {selection && plan.status !== 'active' && (
                  <Button title="Về thực đơn hiện hành" size="sm" variant="ghost" disabled={busy} onPress={showCurrent} />
                )}
                <View style={ui.between}>
                  <View style={ui.fill}>
                    <Text accessibilityRole="header" style={s.planHeadline}>
                      {planPeriod(plan.startDate, plan.endDate)}
                    </Text>
                    <Text style={ui.small}>{statusMeta.label} · {planDays.length} ngày</Text>
                  </View>
                  {plan.status === 'active' && !statusMeta.expired ? (
                    <IconButton label="Tùy chọn thực đơn" icon={MoreHorizontal} disabled={busy}
                      onPress={() => setStatusAction('stop')} />
                  ) : plan.status !== 'active' && plan.endDate >= today() && hasMeals ? (
                    <Button title="Áp dụng" size="sm" disabled={busy} onPress={() => setStatusAction('activate')} />
                  ) : null}
                </View>

                <WeekRail days={planDays} index={selectedIndex} disabled={busy} select={setDayDate} />

                <View style={s.utilityStrip}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy || !hasMeals}
                    onPress={() => run('shop')}
                    style={s.utilLink}
                  >
                    <ShoppingBasket size={16} color={c.inkSoft} strokeWidth={1.9} />
                    <Text style={s.utilLinkText}>Đi chợ</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => askAbout()}
                    style={s.utilLink}
                  >
                    <MessageCircle size={16} color={c.inkSoft} strokeWidth={1.9} />
                    <Text style={s.utilLinkText}>Hỏi Veggie</Text>
                  </Pressable>
                </View>
              </View>

              {statusAction && (
                <Sheet visible title={statusAction === 'stop' ? 'Dừng thực đơn này?' : 'Dùng thực đơn này?'}
                  close={() => setStatusAction(null)}>
                  <Text style={ui.body}>{statusAction === 'stop' ? 'Bạn vẫn có thể xem lại thực đơn và nhật ký.'
                    : 'Nếu trùng ngày, thực đơn đang dùng sẽ dừng áp dụng.'}</Text>
                  <Button title={statusAction === 'stop' ? 'Dừng áp dụng' : 'Dùng thực đơn'}
                    variant={statusAction === 'stop' ? 'danger' : 'primary'} disabled={busy}
                    onPress={() => {
                      setStatusAction(null);
                      run(statusAction);
                    }} />
                </Sheet>
              )}

              {details?.warnings?.length ? (
                <View style={ui.group}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setShowWarnings(prev => !prev)}
                    style={ui.between}
                  >
                    <Text style={ui.small}>Lưu ý cân đối dinh dưỡng ({details.warnings.length})</Text>
                    {showWarnings ? <ChevronUp size={15} color={c.muted} /> : <ChevronDown size={15} color={c.muted} />}
                  </Pressable>
                  {showWarnings ? <Notice warning>{details.warnings.join('\n')}</Notice> : null}
                </View>
              ) : null}

              <View style={s.dayOverview}>
                <View style={ui.between}>
                  <Text accessibilityRole="header"
                    accessibilityLabel={`${dayFormat.format(new Date(day.date + 'T12:00:00Z'))}, ${shortDate(day.date)}`}
                    style={[s.selectedDayTitle, ui.fill]}>
                    {compact ? weekdayCode(day.date) : dayFormat.format(new Date(day.date + 'T12:00:00Z'))}
                    {compact ? ' · ' : ', '}{shortDate(day.date)}
                  </Text>
                  {canEditPlan && <Button title={compact ? 'Thêm' : 'Thêm món'} accessibilityLabel="Thêm món"
                    icon={Plus} size="sm" variant="outline"
                    disabled={busy} onPress={() => changeScreen('add')} />}
                </View>

                <View style={s.dayMetrics}>
                  <View style={s.metricRow}>
                    <View style={[s.dayMetric, s.energyMetric]}>
                      <Text style={ui.small}>Dự kiến</Text>
                      <Text style={s.metricValue}>{number(day.total?.kcal, 'kcal')}</Text>
                    </View>
                    <View style={s.dayMetric}>
                      <Text style={ui.small}>Chất đạm</Text>
                      <Text style={s.metricValue}>{number(day.total?.proteinG, 'g')}</Text>
                      {day.total?.carbG != null && <Text style={ui.small}>Tinh bột {number(day.total.carbG, 'g')}</Text>}
                    </View>
                  </View>
                  {day.kcalTarget > 0 && <Text style={[ui.small, s.energyTarget]}>Mục tiêu {number(day.kcalTarget, 'kcal').replace(/ (?=kcal$)/, '\u00a0')}</Text>}
                </View>

                {canLogDay && <View style={ui.between}>
                  <View style={[ui.fill, ui.group]}>
                    {diaryReady && meals.length > 0 && <>
                      <Text style={ui.small}>{meals.filter(m => logged.has(String(m.id))).length}/{meals.length} bữa đã ghi</Text>
                      <View style={s.progressStrip} importantForAccessibility="no-hide-descendants">
                        {meals.map(m => (
                          <View key={m.id} style={[s.progressSeg, logged.has(String(m.id)) && s.progressSegDone]} />
                        ))}
                      </View>
                    </>}
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Nhật ký"
                    style={s.journalLink} onPress={() => navigation.navigate('Nutrition', { date: day.date })}>
                    <Text style={ui.linkText}>Nhật ký</Text>
                    <ChevronRight size={15} color={c.terracotta} />
                  </Pressable>
                </View>}

              </View>

              {!meals.length ? (
                <Empty title="Chưa xếp bữa cho ngày này" icon={Utensils} />
              ) : (
                <View style={s.mealStack}>
                  {meals.map(meal => {
                    const done = logged.has(String(meal.id));
                    const tone = mealTones[meal.mealType] || mealTones.lunch;
                    const canLogMeal = canRecord;
                    const recording = busy && mutation.variables?.type === 'log' && mutation.variables?.item?.id === meal.id;
                    const mealLabel = mealNames[meal.mealType] || 'Bữa ăn';

                    return (
                      <View key={meal.id} style={s.mealRow}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={'Xem công thức ' + meal.recipeTitle}
                          onPress={() => openRecipe(meal.recipeId)}
                          style={({ pressed }) => [s.mealPress, pressed && { opacity: 0.74 }]}
                        >
                          <FoodImage uri={meal.recipeImageUrl || meal.imageUrl} title={meal.recipeTitle}
                            style={[s.mealThumbnail, { backgroundColor: tone.bg }]} />
                          <View style={[ui.fill, { gap: 2 }]}>
                            <Text accessibilityRole="header" style={[s.mealSession, { color: tone.text }]}>
                              {mealLabel}
                            </Text>
                            <Text style={s.mealDishTitle}>{meal.recipeTitle}</Text>
                            <View style={s.mealStats}>
                              {meal.servings != null && <Text style={s.mealMeta}>{number(meal.servings, 'phần')}</Text>}
                              {meal.nutrition?.kcal != null && <Text style={s.mealMeta}>{number(meal.nutrition.kcal, 'kcal')}</Text>}
                              {meal.nutrition?.proteinG != null && <Text style={s.mealMeta}>{number(meal.nutrition.proteinG, 'g')} đạm</Text>}
                            </View>
                          </View>
                        </Pressable>

                        <View style={s.mealFooter}>
                          <View style={ui.fill}>
                            {done ? (
                              <View style={s.mealLogStatus} accessibilityLiveRegion="polite">
                                <Check size={16} color={c.primary} strokeWidth={2.3} />
                                <Text style={s.mealLogText}>Đã ghi nhận</Text>
                              </View>
                            ) : canLogMeal ? (
                              <Button title="Ghi bữa" size="sm" icon={Plus} variant="secondary"
                                style={s.mealLogButton} loading={recording} disabled={busy}
                                onPress={() => run('log', { item: meal })} />
                            ) : null}
                          </View>
                          <IconButton label={'Tùy chọn ' + mealLabel.toLowerCase()} icon={MoreHorizontal}
                            disabled={busy} onPress={() => {
                              setServings(Number(meal.servings) || 1);
                              setSelectedMeal(meal);
                            }} />
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
              {selectedMeal ? (
                <Sheet visible title="Tùy chọn bữa" close={() => setSelectedMeal(null)}>
                  <View style={ui.between}>
                    <FoodImage uri={selectedMeal.recipeImageUrl || selectedMeal.imageUrl} title={selectedMeal.recipeTitle}
                      style={s.mealThumbnail} />
                    <View style={[ui.fill, ui.group]}>
                      <Text style={ui.small}>{mealNames[selectedMeal.mealType] || 'Bữa ăn'}</Text>
                      <Text style={ui.h3} numberOfLines={2}>{selectedMeal.recipeTitle}</Text>
                    </View>
                  </View>
                  {selectedMeal.recipeId ? <Button title="Xem công thức" icon={Utensils} onPress={() => {
                    setSelectedMeal(null);
                    navigation.navigate('RecipeDetail', { recipeId: selectedMeal.recipeId });
                  }} /> : null}
                  <Button title="Hỏi Veggie" icon={MessageCircle} variant="secondary"
                    onPress={() => askAbout(selectedMeal)} />
                  {logged.has(String(selectedMeal.id)) ? <Text style={ui.small}>Đã ghi bữa. Chỉnh trong Nhật ký.</Text>
                    : canEditPlan && (!canLogDay || (diary.data?.date === day.date && !diary.isError)) ? (
                      <>
                        <View style={ui.between}>
                          <Text style={ui.label}>Khẩu phần</Text>
                          <View style={ui.row}>
                            <Button title="−" accessibilityLabel="Giảm khẩu phần" size="sm" variant="outline"
                              disabled={servings <= 0.25} onPress={() => setServings(n => n - 0.25)} />
                            <Text style={ui.label}>{number(servings)}</Text>
                            <Button title="+" accessibilityLabel="Tăng khẩu phần" size="sm" variant="outline"
                              disabled={servings >= 5} onPress={() => setServings(n => n + 0.25)} />
                          </View>
                        </View>
                        {servings !== selectedMeal.servings ? <Button title="Lưu khẩu phần" variant="ink" onPress={() => {
                          setSelectedMeal(null);
                          run('edit', { item: selectedMeal, portion: servings });
                        }} /> : null}
                        <Button title="Veggie chọn món khác" icon={RefreshCw} variant="outline" onPress={() => {
                          setSelectedMeal(null);
                          run('swap', { item: selectedMeal });
                        }} />
                        <Button title="Bỏ món" variant="danger" onPress={() => Alert.alert('Bỏ món này?', 'Danh sách đi chợ sẽ cập nhật.', [
                          { text: 'Giữ món', style: 'cancel' },
                          { text: 'Bỏ món', style: 'destructive', onPress: () => {
                            setSelectedMeal(null);
                            run('remove', { item: selectedMeal });
                          } },
                        ], { cancelable: true })} />
                      </>
                    ) : null}
                </Sheet>
              ) : null}
            </>
          )}
        </QueryState>
      )}
    </Page>
  );
}

function AddMealForm({ date, busy, compact, submit }) {
  const [mealType, setMealType] = useState('lunch');
  const [recipe, setRecipe] = useState(null);
  const [search, setSearch] = useState('');
  const [quantity, setQuantity] = useState('1');
  const catalog = useQuery({
    queryKey: ['recipes'],
    queryFn: ({ signal }) => recipeService.getRecipes(signal),
  });
  const term = fold(search);
  const options = listOf(catalog.data)
    .filter(item => item.status === 'published' && Number.isInteger(item.numericId) && item.numericId > 0
      && !isDemo(item) && fold(item.title).includes(term))
    .slice(0, 8);
  const servings = Number(quantity.trim().replace(',', '.'));
  const validPortion = /^\d+(?:[.,]\d+)?$/.test(quantity.trim()) && servings >= 0.25 && servings <= 5;

  return (
    <>
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.h2}>Ngày {shortDate(date)}</Text>
        <View accessibilityLabel="Chọn bữa" style={ui.row}>
          {defaultMeals.map(type => (
            <Chip key={type} label={compact ? shortMealNames[type] : mealNames[type]}
              accessibilityLabel={mealNames[type]} selected={type === mealType}
              onPress={() => { if (!busy) setMealType(type); }} />
          ))}
        </View>
        <Field label="Khẩu phần" inputMode="decimal" value={quantity} onChangeText={setQuantity} maxLength={5}
          editable={!busy} error={quantity && !validPortion ? 'Chọn từ 0,25 đến 5 phần.' : undefined} />
      </View>
      <SearchBar label="Tìm món để thêm" placeholder="Tìm trong kho công thức…" value={search}
        onChangeText={value => { if (!busy) setSearch(value); }} />
      <QueryState query={catalog} skeletonCount={3}>
        {options.length ? options.map(item => (
          <Pressable key={item.numericId} accessibilityRole="button"
            accessibilityLabel={item.title} accessibilityState={{ selected: recipe?.numericId === item.numericId, disabled: busy }}
            disabled={busy} onPress={() => { setRecipe(item); Keyboard.dismiss(); }}
            style={[ui.rowLink, { minHeight: 52 }]}>
            <Text style={[ui.label, ui.fill]}>{item.title}</Text>
            {recipe?.numericId === item.numericId && <Check size={20} color={c.primary} />}
          </Pressable>
        )) : <Empty title="Không tìm thấy món phù hợp" />}
      </QueryState>
      {recipe && <Text style={ui.small}>Đã chọn {recipe.title}</Text>}
      <Button title="Thêm vào bữa" icon={Plus} loading={busy} disabled={!recipe || !validPortion}
        onPress={() => submit({ planDate: date, mealType, recipeId: recipe.numericId, servings })} />
    </>
  );
}

function WeekRail({ days, index, disabled, select }) {
  const scroll = useRef(null);
  const [railWidth, setRailWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const currentToday = today();
  const weekStart = index - index % 7;
  const week = days.slice(weekStart, weekStart + 7);
  const cellWidth = Math.max(44, Math.ceil(fontScale * 34));
  const compact = fontScale > 1.15 && railWidth > 0 && railWidth < week.length * 34 * fontScale;

  const revealSelection = useCallback(() => {
    scroll.current?.scrollTo({ x: Math.max(0, (index % 7 - 2) * cellWidth), animated: false });
  }, [index, cellWidth]);

  useEffect(revealSelection, [revealSelection]);

  const renderItem = entry => {
    const selected = entry.date === days[index].date;
    const isToday = entry.date === currentToday;
    return (
      <Pressable
        key={entry.date}
        accessibilityRole="button"
        accessibilityLabel={'Ngày ' + shortDate(entry.date) + (isToday ? ', hôm nay' : '')}
        accessibilityState={{ selected, disabled }}
        disabled={disabled}
        style={[
          s.dayCell,
          compact ? { width: cellWidth } : s.dayColumn,
          selected && s.dayCellSelected,
        ]}
        onPress={() => select(entry.date)}
      >
        <Text style={[s.dayCode, selected && s.dayTextSelected]}>{weekdayCode(entry.date)}</Text>
        <Text style={[s.dayNumber, selected && s.dayTextSelected]}>{entry.date.slice(-2)}</Text>
        <View style={[s.todayDot, !isToday && { opacity: 0 }, selected && { backgroundColor: c.lime }]} />
      </Pressable>
    );
  };

  return (
    <View onLayout={event => setRailWidth(event.nativeEvent.layout.width)}>
      {days.length > 7 && (
        <View style={ui.between}>
          <IconButton label="Tuần trước" icon={ChevronLeft}
            disabled={disabled || weekStart === 0} onPress={() => select(days[weekStart - 7].date)} />
          <Text style={[ui.small, s.weekLabel]}>Tuần {Math.floor(index / 7) + 1}/{Math.ceil(days.length / 7)}</Text>
          <IconButton label="Tuần sau" icon={ChevronRight}
            disabled={disabled || weekStart + 7 >= days.length} onPress={() => select(days[weekStart + 7].date)} />
        </View>
      )}
      {compact ? (
        <ScrollView ref={scroll} onContentSizeChange={revealSelection} horizontal>
          {week.map(renderItem)}
        </ScrollView>
      ) : (
        <View style={s.weekGrid}>{week.map(renderItem)}</View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  createCard: { padding: 16, gap: 16 },
  createFields: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  countField: { flex: 0.68, minWidth: 84 },
  quickIntro: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.primarySoft, borderRadius: r.lg, padding: 10 },
  quickArt: { width: 74, height: 74, justifyContent: 'center', alignItems: 'center', backgroundColor: c.limeSoft, borderRadius: r.pill },
  quickDays: { flexDirection: 'row', gap: 8 },
  quickDay: { flex: 1, minHeight: 52, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4,
    borderWidth: 1, borderColor: c.line, borderRadius: r.md, overflow: 'hidden' },
  quickDaySelected: { borderColor: c.primary, backgroundColor: c.lime },
  mealPress: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8 },
  mealThumbnail: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: r.sm, overflow: 'hidden' },
  planMasthead: {
    gap: 10, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 3,
    backgroundColor: c.surfaceElevated, borderRadius: r.xl,
    borderWidth: StyleSheet.hairlineWidth, borderColor: c.line,
  },
  planHeadline: {
    fontFamily: font.serifBold, fontSize: 23, lineHeight: 30, color: c.ink, includeFontPadding: false,
  },
  utilityStrip: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  utilLink: {
    flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    minHeight: 46, gap: 7, paddingHorizontal: 3, paddingVertical: 4,
  },
  utilLinkText: { flexShrink: 1, fontFamily: font.semi, fontSize: 13.5, color: c.inkSoft, includeFontPadding: false },
  weekGrid: { flexDirection: 'row', gap: 2 },
  weekLabel: { flexShrink: 1, textAlign: 'center' },
  dayColumn: { flex: 1, minWidth: 0, maxWidth: 57 },
  dayCell: {
    minHeight: 52, paddingVertical: 5, alignItems: 'center', justifyContent: 'center', borderRadius: r.pill, gap: 1,
  },
  dayCellSelected: { backgroundColor: c.primaryDark },
  dayCode: { fontFamily: font.regular, fontSize: 11, color: c.muted, includeFontPadding: false },
  dayNumber: { fontFamily: font.semi, fontSize: 16, color: c.ink, fontVariant: ['tabular-nums'], includeFontPadding: false },
  dayTextSelected: { color: c.surfaceElevated },
  todayDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: c.primary, marginTop: 1 },
  journalLink: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  dayOverview: { gap: 8, padding: 12, backgroundColor: c.surfaceElevated, borderRadius: r.lg, borderWidth: 1, borderColor: c.line },
  selectedDayTitle: { ...type.section, color: c.ink },
  dayMetrics: { paddingVertical: 10, gap: 8, backgroundColor: c.primarySoft, borderRadius: r.md },
  metricRow: { flexDirection: 'row' },
  energyTarget: { paddingHorizontal: 12 },
  dayMetric: { flex: 1, minWidth: 0, gap: 3, paddingHorizontal: 12 },
  energyMetric: { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: c.lineStrong },
  metricValue: {
    fontFamily: font.semi,
    fontSize: 17,
    lineHeight: 24,
    color: c.ink,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  progressStrip: {
    flexDirection: 'row',
    gap: 4,
    height: 4,
  },
  progressSeg: {
    flex: 1,
    borderRadius: r.pill,
    backgroundColor: c.surfaceMuted,
  },
  progressSegDone: {
    backgroundColor: c.lime,
  },
  mealStack: { gap: 10 },
  mealRow: { borderRadius: r.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line,
    backgroundColor: c.surfaceElevated, overflow: 'hidden' },
  mealStats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 3 },
  mealFooter: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 12, paddingRight: 6, paddingBottom: 4 },
  mealSession: { ...type.caption, fontFamily: font.medium },
  mealDishTitle: { ...type.item, color: c.ink },
  mealMeta: { ...type.caption, color: c.muted, fontVariant: ['tabular-nums'] },
  mealLogButton: { alignSelf: 'flex-start', maxWidth: '100%', minHeight: 44, backgroundColor: c.limeSoft },
  mealLogStatus: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  mealLogText: { flexShrink: 1, fontFamily: font.semi, fontSize: 13, color: c.primary },
  aisleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aisleBar: {
    width: 4,
    height: 16,
    borderRadius: 2,
  },
  aisleTitle: {
    flex: 1,
    fontFamily: font.serifBold,
    fontSize: 16,
    includeFontPadding: false,
  },
  shopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 46,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderWidth: 1.3,
    borderColor: c.lineStrong,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxDone: {
    backgroundColor: c.lime,
    borderColor: c.lime,
  },
  shopName: {
    fontFamily: font.regular,
    fontSize: 14.5,
    color: c.ink,
    includeFontPadding: false,
  },
  boughtText: {
    color: c.muted,
    textDecorationLine: 'line-through',
  },
  shopQty: {
    fontFamily: font.regular,
    fontSize: 13,
    color: c.muted,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
});
