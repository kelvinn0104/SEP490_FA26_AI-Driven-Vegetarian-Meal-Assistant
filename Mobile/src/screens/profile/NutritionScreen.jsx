import React, { useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Flame, Footprints, Pencil } from 'lucide-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mealPlanService } from '../../api/services/mealPlanService';
import { apiRequest, writeJson } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/Header';
import { CeramicBowlGauge, MacroBar } from '../../components/ui/Gauges';
import {
  Chip,
  Empty,
  Field,
  Notice,
  Page,
  QueryState,
  SectionHeader,
  Sheet,
  ui,
} from '../../components/ui/Kit';
import { c, font, mealTones, r, type } from '../../styles/theme';
import { addDays, fullViDate, mealNames, number, shortDate, today, validDate } from '../../styles/content.mjs';

export function NutritionScreen({ route, navigation }) {
  const currentToday = today();
  const [date, setDate] = useState(() => validDate(route.params?.date) && route.params.date <= currentToday
    ? route.params.date : currentToday);
  const [pickerOpen, setPickerOpen] = useState(false);
  const dayWheel = useRef(null);
  const monthWheel = useRef(null);
  const [error, setError] = useState('');

  const curYear = Number(currentToday.slice(0, 4));
  const [y, setY] = useState(() => Number(date.slice(0, 4)));
  const [m, setM] = useState(() => Number(date.slice(5, 7)));
  const [d, setD] = useState(() => Number(date.slice(8, 10)));

  const daysInMonth = useMemo(() => new Date(Date.UTC(y, m, 0)).getUTCDate(), [y, m]);
  const safeDay = Math.min(d, daysInMonth);
  const years = useMemo(() => [curYear, curYear - 1, curYear - 2], [curYear]);

  const query = useQuery({
    queryKey: ['diary', date],
    queryFn: ({ signal }) => mealPlanService.daily(date, signal),
  });

  const goDay = delta => {
    const next = addDays(date, delta);
    if (next && next <= currentToday) {
      setError('');
      setDate(next);
    }
  };

  const openPicker = () => {
    Keyboard.dismiss();
    const base = validDate(date) ? date : currentToday;
    setY(Number(base.slice(0, 4)));
    setM(Number(base.slice(5, 7)));
    setD(Number(base.slice(8, 10)));
    setPickerOpen(true);
  };

  return (
    <Page title="Nhật ký dinh dưỡng" back={navigation.goBack} keyboard
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={query.refetch} colors={[c.primary]} />}>
      {/* 1-Tap Date Bar with Native-Feel Picker Modal */}
      <View style={s.dateBar}>
        <IconButton
          label="Ngày trước"
          icon={ChevronLeft}
          tone="plain"
          size={38}
          onPress={() => goDay(-1)}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Chọn ngày nhật ký"
          accessibilityValue={{ text: fullViDate(date) }}
          onPress={openPicker}
          style={s.dateCenter}
        >
          <CalendarDays size={15} color={c.terracotta} strokeWidth={1.9} />
          <Text style={s.dateTitle}>{date === currentToday ? 'Hôm nay, ' + shortDate(date) : fullViDate(date)}</Text>
        </Pressable>
        <IconButton
          label="Ngày tiếp theo"
          icon={ChevronRight}
          tone="plain"
          size={38}
          disabled={date >= currentToday}
          onPress={() => goDay(1)}
        />
      </View>

      {date !== currentToday ? (
        <View style={{ alignItems: 'center' }}>
          <Chip
            label="Quay về hôm nay"
            selected
            onPress={() => {
              setError('');
              setDate(currentToday);
            }}
          />
        </View>
      ) : null}

      <Sheet title="Chọn ngày nhật ký" visible={pickerOpen} close={() => setPickerOpen(false)}
        onShow={() => {
          dayWheel.current?.scrollTo({ y: Math.max(0, safeDay - 2) * 44, animated: false });
          monthWheel.current?.scrollTo({ y: Math.max(0, m - 2) * 44, animated: false });
        }}>
        <View style={s.pickerCols}>
          <View style={s.pickerCol}>
            <Text style={ui.small}>Ngày</Text>
            <ScrollView ref={dayWheel} style={s.pickerScroll} showsVerticalScrollIndicator={false}>
              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(dayNum => (
                <Pressable
                  key={dayNum}
                  accessibilityRole="button"
                  accessibilityState={{ selected: safeDay === dayNum }}
                  accessibilityLabel={`Ngày ${dayNum}`}
                  onPress={() => setD(dayNum)}
                  style={[s.pickerOpt, safeDay === dayNum && s.pickerOptActive]}
                >
                  <Text style={[s.pickerOptText, safeDay === dayNum && s.pickerOptTextActive]}>
                    {String(dayNum).padStart(2, '0')}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <View style={s.pickerCol}>
            <Text style={ui.small}>Tháng</Text>
            <ScrollView ref={monthWheel} style={s.pickerScroll} showsVerticalScrollIndicator={false}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map(monthNum => (
                <Pressable
                  key={monthNum}
                  accessibilityRole="button"
                  accessibilityState={{ selected: m === monthNum }}
                  accessibilityLabel={`Tháng ${monthNum}`}
                  onPress={() => setM(monthNum)}
                  style={[s.pickerOpt, m === monthNum && s.pickerOptActive]}
                >
                  <Text style={[s.pickerOptText, m === monthNum && s.pickerOptTextActive]}>
                    Thg {monthNum}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <View style={s.pickerCol}>
            <Text style={ui.small}>Năm</Text>
            <ScrollView style={s.pickerScroll} showsVerticalScrollIndicator={false}>
              {years.map(yr => (
                <Pressable
                  key={yr}
                  accessibilityRole="button"
                  accessibilityState={{ selected: y === yr }}
                  accessibilityLabel={`Năm ${yr}`}
                  onPress={() => setY(yr)}
                  style={[s.pickerOpt, y === yr && s.pickerOptActive]}
                >
                  <Text style={[s.pickerOptText, y === yr && s.pickerOptTextActive]}>{yr}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>

        <Button
          title={`Xem ngày ${String(safeDay).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`}
          onPress={() => {
            const candidate = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
            if (candidate > currentToday) {
              setError('Chưa thể xem nhật ký của ngày tương lai.');
              setPickerOpen(false);
              return;
            }
            setError('');
            setDate(candidate);
            setPickerOpen(false);
          }}
        />
      </Sheet>

      <Notice error>{error}</Notice>

      <QueryState query={query} skeletonCount={3}>
        {query.data?.date === date ? <Diary key={date} date={date} data={query.data} /> : (
          <Empty title="Chưa nhận được nhật ký của ngày này" detail="Thử tải lại để đồng bộ dữ liệu.">
            <Button variant="outline" title="Tải lại nhật ký" onPress={() => query.refetch()} />
          </Empty>
        )}
      </QueryState>
    </Page>
  );
}

function Diary({ date, data }) {
  const { width, fontScale } = useWindowDimensions();
  const roomyText = width < 350 || fontScale >= 1.25;
  const [showMicros, setShowMicros] = useState(false);
  const [steps, setSteps] = useState(data.steps == null ? '' : String(data.steps));
  const [burned, setBurned] = useState(data.kcalBurned == null ? '' : String(data.kcalBurned));
  const burnedRef = useRef(null);
  const [saved, setSaved] = useState('');
  const [logEditor, setLogEditor] = useState(null);
  const [portion, setPortion] = useState('');
  const amount = Number(portion.trim().replace(',', '.'));
  const validPortion = /^\d+(?:[.,]\d+)?$/.test(portion.trim()) && amount >= 0.25 && amount <= 10;
  const client = useQueryClient();

  const action = useMutation({
    mutationFn: ({ id, servings }) => {
      if (id && servings != null) return writeJson('/nutrition/logs/' + id, { servings }, 'PATCH');
      if (id) return apiRequest('/nutrition/logs/' + id, { method: 'DELETE' });
      const energy = Number(String(burned).replace(',', '.'));
      if (
        !/^\d+$/.test(steps) ||
        Number(steps) > 200000 ||
        !String(burned).trim() ||
        !(energy >= 0 && energy <= 10000)
      ) {
        throw new Error('Nhập từ 0–200.000 bước chân và 0–10.000 kcal tiêu hao.');
      }
      return writeJson(
        '/nutrition/activity',
        { activityDate: date, steps: Number(steps), kcalBurned: energy },
        'PUT'
      );
    },
    onSuccess: async (_, { id, servings }) => {
      if (id) setLogEditor(null);
      setSaved(servings != null ? 'Đã cập nhật lượng ăn.' : id ? 'Đã bỏ ghi nhận bữa ăn.' : 'Đã cập nhật chỉ số vận động.');
      await client.invalidateQueries({ queryKey: ['diary', date] });
    },
  });

  const consumed = data.consumed || {};
  const target = data.target || {};

  return (
    <>
      {!logEditor && <Notice error>{action.error?.message}</Notice>}
      <Notice success>{saved}</Notice>

      {/* Single Focal Surface: Unified Ceramic Bowl Gauge + Macros & Micronutrients */}
      <View style={ui.card}>
        {consumed.kcal != null ? (
          <CeramicBowlGauge value={consumed.kcal} target={target.kcal} compact />
        ) : <Text style={ui.body}>Chưa có số liệu năng lượng.</Text>}

        {data.kcalBurned > 0 || data.steps > 0 ? (
          <View style={s.netStrip}>
            <View style={ui.row}>
              <Footprints size={14} color={c.inkSoft} />
              <Text style={ui.small}>{number(data.steps, 'bước')}</Text>
            </View>
            <View style={ui.row}>
              <Flame size={14} color={c.terracotta} />
              <Text style={ui.small}>Tiêu hao {number(data.kcalBurned, 'kcal')}</Text>
            </View>
            {data.netKcal != null ? (
              <Text style={ui.label}>Thực nạp {number(data.netKcal, 'kcal')}</Text>
            ) : null}
          </View>
        ) : null}

        <View style={s.macroRow}>
          <MacroBar label="Chất đạm" value={consumed.proteinG} target={target.proteinG} tone={c.terracotta} />
          <MacroBar label="Tinh bột" value={consumed.carbG} target={target.carbG} tone={c.primary} />
          <MacroBar label="Chất béo" value={consumed.fatG} target={target.fatG} tone="#8B7332" />
        </View>

        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showMicros }}
          style={[ui.rowLink, s.microToggle]} onPress={() => setShowMicros(!showMicros)}>
          <Text style={[ui.label, ui.fill]}>Vi chất</Text>
          {showMicros ? <ChevronUp size={17} color={c.primary} /> : <ChevronDown size={17} color={c.primary} />}
        </Pressable>
        {showMicros && <View style={s.microStrip}>
          {[
            ['Sắt', 'ironMg', 'mg'],
            ['B12', 'b12Mcg', 'µg'],
            ['Canxi', 'calciumMg', 'mg'],
            ['Kẽm', 'zincMg', 'mg'],
          ].map(([label, key, unit], idx, arr) => (
            <View key={key} style={[s.microCell, roomyText && s.microCellHalf, (roomyText ? idx % 2 === 0 : idx < arr.length - 1) && s.microCellBorder]}>
              <Text style={ui.small}>{label}</Text>
              <Text style={s.microVal}>
                {number(consumed[key], unit)}
              </Text>
              {target[key] > 0 ? (
                <Text style={s.microTarget}>
                  /{number(target[key], unit)}
                </Text>
              ) : null}
            </View>
          ))}
        </View>}

      </View>

      {data.alerts?.map((alert, index) => (
        <Notice key={index} warning>
          {alert.message}
        </Notice>
      ))}

      {/* Flat Logged Meals Section on Paper */}
      <View style={ui.flatSection}>
        <SectionHeader
          title="Bữa đã ghi"
          count={data.logs?.length ? `${data.logs.length} bữa` : undefined}
        />
        {!data.logs?.length ? (
          <Text style={ui.body}>Chưa ghi bữa nào ngày này.</Text>
        ) : (
          <View>
            {data.logs.map((log, idx, arr) => {
              const tone = mealTones[log.mealType] || mealTones.lunch;
              return (
                <View key={log.id} style={idx < arr.length - 1 && s.logDivider}>
                  <View style={s.logRow}>
                    <View style={[s.mealDot, { backgroundColor: tone.fill }]} />
                    <View style={ui.fill}>
                      <Text style={ui.small}>
                        {mealNames[log.mealType] || 'Bữa ăn'} · {number(log.kcalConsumed, 'kcal')}
                        {log.servings ? ` · ${number(log.servings, 'phần')}` : ''}
                      </Text>
                      <Text style={s.dishTitle}>{log.recipeTitle}</Text>
                    </View>
                    <IconButton
                      label={'Sửa lượng đã ăn ' + log.recipeTitle}
                      icon={Pencil}
                      tone="plain"
                      disabled={action.isPending}
                      onPress={() => {
                        action.reset();
                        setPortion(String(log.servings ?? ''));
                        setLogEditor(log);
                      }}
                    />
                  </View>
                  {logEditor?.id === log.id && (
                    <View style={ui.card}>
                      <SectionHeader title="Sửa bữa đã ghi" detail={logEditor.recipeTitle} />
                      <Field label="Lượng đã ăn (suất chuẩn)" placeholder="0,25–10" value={portion}
                        onChangeText={setPortion} inputMode="decimal" returnKeyType="done"
                        onSubmitEditing={() => {
                          if (!action.isPending && validPortion && amount !== Number(logEditor.servings)) {
                            Keyboard.dismiss();
                            action.mutate({ id: logEditor.id, servings: amount });
                          }
                        }}
                        editable={!action.isPending} />
                      <Text style={ui.small}>Từ 0,25 đến 10 phần.</Text>
                      <Notice error>{action.error?.message}</Notice>
                      <Button title="Lưu lượng đã ăn" loading={action.isPending && action.variables?.servings != null}
                        disabled={action.isPending || !validPortion || amount === Number(logEditor.servings)}
                        onPress={() => {
                          Keyboard.dismiss();
                          action.mutate({ id: logEditor.id, servings: amount });
                        }} />
                      <Button title="Đóng" variant="outline" disabled={action.isPending}
                        onPress={() => { action.reset(); setLogEditor(null); }} />
                      <Button title="Bỏ ghi nhận" variant="danger" disabled={action.isPending}
                        onPress={() => Alert.alert('Bỏ ghi nhận bữa ăn?', logEditor.recipeTitle, [
                          { text: 'Hủy', style: 'cancel' },
                          { text: 'Bỏ ghi', style: 'destructive', onPress: () => action.mutate({ id: logEditor.id }) },
                        ])} />
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Flat Activity & Steps Section on Paper (Non-wrapping 4-column preset row) */}
      <View style={ui.flatSection}>
        <SectionHeader title="Vận động trong ngày" detail="Bước chân & năng lượng tiêu hao" />

        <View style={s.stepPresetRow}>
          {[3000, 5000, 8000, 10000].map(preset => {
            const active = Number(steps) === preset;
            return (
              <Pressable
                key={preset}
                accessibilityRole="button"
                accessibilityState={{ selected: active, disabled: action.isPending }}
                disabled={action.isPending}
                onPress={() => {
                  setSteps(String(preset));
                  if (!burned || Number(burned) === 0) setBurned(String(Math.round(preset * 0.04)));
                }}
                style={[s.stepPill, active && s.stepPillActive]}
              >
                <Text style={[s.stepPillText, active && s.stepPillTextActive]} numberOfLines={1}>
                  {preset / 1000}k bước
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={s.twoCols}>
          <View style={ui.fill}>
            <Field
              label="Số bước chân"
              inputMode="numeric"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => burnedRef.current?.focus()}
              placeholder="0"
              value={steps}
              onChangeText={setSteps}
              editable={!action.isPending}
            />
          </View>
          <View style={ui.fill}>
            <Field
              ref={burnedRef}
              label="Tiêu hao (kcal)"
              inputMode="decimal"
              returnKeyType="done"
              onSubmitEditing={() => {
                if (!action.isPending) {
                  Keyboard.dismiss();
                  action.mutate({});
                }
              }}
              placeholder="0"
              value={burned}
              onChangeText={setBurned}
              editable={!action.isPending}
            />
          </View>
        </View>
        <Button
          title="Lưu vận động"
          loading={action.isPending && !action.variables?.id}
          disabled={action.isPending}
          onPress={() => {
            Keyboard.dismiss();
            action.mutate({});
          }}
        />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: r.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.lineStrong,
    backgroundColor: c.surfaceElevated,
  },
  dateCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  dateTitle: { ...type.control, color: c.ink, flexShrink: 1 },
  pickerCols: {
    flexDirection: 'row',
    gap: 8,
    height: 188,
  },
  pickerCol: {
    flex: 1,
    gap: 6,
  },
  pickerScroll: {
    flex: 1,
    borderRadius: r.sm,
    backgroundColor: c.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  pickerOpt: {
    minHeight: 44,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerOptActive: {
    backgroundColor: c.ink,
  },
  pickerOptText: {
    fontFamily: font.regular,
    fontSize: 14,
    color: c.ink,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  pickerOptTextActive: {
    fontFamily: font.semi,
    color: '#FFFEFA',
  },
  netStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  macroRow: {
    flexDirection: 'row',
    gap: 12,
  },
  microToggle: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0 },
  microStrip: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  microCell: { width: '25%', paddingHorizontal: 6, gap: 2 },
  microCellHalf: { width: '50%' },
  microCellBorder: { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: c.line },
  microVal: { ...type.item, color: c.ink, fontVariant: ['tabular-nums'] },
  microTarget: { ...type.caption, color: c.muted, fontVariant: ['tabular-nums'] },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  logDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  mealDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  dishTitle: {
    fontFamily: font.serifBold,
    fontSize: 15.5,
    color: c.ink,
    includeFontPadding: false,
  },
  stepPresetRow: {
    flexDirection: 'row',
    gap: 6,
  },
  stepPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 36,
    borderRadius: r.pill,
    borderWidth: 1,
    borderColor: c.lineStrong,
    backgroundColor: c.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  stepPillActive: {
    backgroundColor: c.ink,
    borderColor: c.ink,
  },
  stepPillText: {
    fontFamily: font.medium,
    fontSize: 12.5,
    color: c.inkSoft,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  stepPillTextActive: {
    color: '#FFFEFA',
    fontFamily: font.semi,
  },
  twoCols: {
    flexDirection: 'row',
    gap: 10,
  },
});
