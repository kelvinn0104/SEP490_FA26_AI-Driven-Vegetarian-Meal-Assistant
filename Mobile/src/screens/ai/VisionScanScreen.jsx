import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Image, Keyboard, Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Camera,
  Check,
  Images,
  History,
  MessageCircle,
  ScanLine,
  Square,
  SquareCheck,
} from 'lucide-react-native';
import { scanService } from '../../api/services/scanService';
import { imgUrl } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/Header';
import {
  Empty,
  Notice,
  Page,
  Pending,
  QueryState,
  RowLink,
  SectionHeader,
  Sheet,
  ui,
} from '../../components/ui/Kit';
import { RecipeCard } from '../../components/recipe/RecipeCard';
import { c, r, type } from '../../styles/theme';
import {
  allowedIngredient,
  duplicateImageUrls,
  formatPostDate,
  isDemo,
  listOf,
  mealNames,
  number,
} from '../../styles/content.mjs';

import { photoError, scanChoices, chatError } from './chatMedia.mjs';

export function VisionScanScreen({ navigation }) {
  const { width, fontScale } = useWindowDimensions();
  const compact = width / Math.max(1, fontScale) < 315;
  const client = useQueryClient();
  const [photo, setPhoto] = useState(null);
  const [result, setResult] = useState(null);
  const [detected, setDetected] = useState([]);
  const [selected, setSelected] = useState([]);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [choosing, setChoosing] = useState(false);
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [showNutrition, setShowNutrition] = useState(false);
  const picking = useRef(false);
  const submitting = useRef(false);

  const history = useQuery({
    queryKey: ['scan-history', page],
    queryFn: ({ signal }) => scanService.getScanHistory(page, signal),
    enabled: historyOpen,
  });

  const action = useMutation({
    mutationFn: async ({ type, id }) => {
      const data = type === 'scan' ? await scanService.uploadScan(photo)
        : type === 'confirm' ? await scanService.confirmScan(result.scanId, selected)
        : await scanService.getScanById(id);
      if (!data?.scanId || !Array.isArray(data.detectedItems)) {
        throw new Error('Chưa tải được kết quả. Hãy thử lại.');
      }
      if (type === 'scan' && /^(Không gọi được AI nhận diện|AI trả về kết quả không đọc được|Chưa cấu hình API key)/i.test(data.message)) {
        throw new Error('Veggie chưa đọc được ảnh lúc này. Hãy thử lại.');
      }
      return data;
    },
    onSuccess: (data, { type }) => {
      setResult(data);
      setConfirmed(type === 'confirm');
      if (type !== 'confirm') {
        setShowNutrition(false);
        const choices = scanChoices(data);
        setDetected([...choices, ...data.detectedItems.filter(item => item && !allowedIngredient(item))]);
        setSelected(choices.filter(item => item.confidence == null || item.confidence >= 0.4)
          .map(item => item.ingredientId));
      }
      if (type === 'history') {
        setPhoto(null);
        setHistoryOpen(false);
      }
      if (type === 'scan' || type === 'confirm') client.invalidateQueries({ queryKey: ['scan-history'] });
    },
    onSettled: () => { submitting.current = false; },
  });

  function run(type, id) {
    if (submitting.current || picking.current || (type === 'scan' && !photo)
      || (type === 'confirm' && !selected.length)) return;
    submitting.current = true;
    setError('');
    action.mutate({ type, id });
  }

  function accept(next) {
    const message = photoError(next);
    setError(message);
    if (message) return;
    action.reset();
    setPhoto(next);
    setResult(null);
    setConfirmed(false);
    setSelected([]);
    setDetected([]);
    setShowNutrition(false);
  }

  useEffect(() => {
    let live = true;
    ImagePicker.getPendingResultAsync()
      .then(raw => {
        if (!live) return;
        const pending = Array.isArray(raw) ? raw[0] : raw;
        if (pending?.assets?.[0]) accept(pending.assets[0]);
        if (pending?.code) setError('Chưa khôi phục được ảnh đã chọn. Hãy chọn lại.');
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  async function choose(camera) {
    if (picking.current || submitting.current) return;
    Keyboard.dismiss();
    picking.current = true;
    setChoosing(true);
    setSourcesOpen(false);
    setError('');
    setCameraBlocked(false);
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setCameraBlocked(!permission.canAskAgain);
          setError(permission.canAskAgain ? 'Chưa có quyền dùng máy ảnh. Bạn có thể chọn ảnh từ thư viện.'
            : 'Bật quyền máy ảnh trong Cài đặt hoặc chọn ảnh từ thư viện.');
          return;
        }
      }
      const pick = camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
      const next = await pick({ mediaTypes: ['images'], quality: 0.82, allowsEditing: false });
      if (!next.canceled && next.assets?.[0]) accept(next.assets[0]);
    } catch {
      setError('Chưa mở được ảnh. Vui lòng thử lại.');
    } finally {
      picking.current = false;
      setChoosing(false);
    }
  }

  const busy = action.isPending || choosing;
  const validDetected = detected.filter(allowedIngredient);
  const validIds = [...new Set(validDetected.map(item => item.ingredientId))];
  const canConfirm = validDetected.length > 0;
  const confirmedNames = confirmed ? validDetected.filter(item => selected.includes(item.ingredientId))
    .map(item => (item.nameVi || item.name)?.trim()).filter(Boolean) : [];
  const ready = result && confirmed;
  const recipes = (result?.suggestedRecipes || []).filter(recipe => recipe.recipeId && !isDemo(recipe));
  const dupes = duplicateImageUrls(recipes);
  const menu = (result?.suggestedMenu?.meals || []).filter(
    meal => meal.recipeId && !isDemo({ title: meal.recipeTitle })
  );
  const photoUri = photo?.uri || imgUrl(result?.imageUrl);
  const isScanning = action.isPending && action.variables?.type === 'scan';
  const isConfirming = action.isPending && action.variables?.type === 'confirm';
  const requestError = action.error?.status === 429 ? chatError(action.error) : action.error?.message;
  const friendlyError = error || (/Unsupported FormDataPart/i.test(requestError ?? '')
    ? 'Chưa tải được ảnh. Hãy chọn lại rồi thử quét.' : requestError);
  const resultNotice = result?.message?.replace(/^Đã cập nhật danh sách nguyên liệu[.\s]*/, '').trim();
  const closeHistory = useCallback(() => {
    if (!submitting.current) {
      setError('');
      action.reset();
      setHistoryOpen(false);
    }
  }, [action.reset]);

  useFocusEffect(useCallback(() => {
    if (!historyOpen) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      closeHistory();
      return true;
    });
    return () => listener.remove();
  }, [historyOpen, closeHistory]));

  const toTab = (screen, params) => {
    navigation.popTo('MainTabs', { screen, params });
  };

  return (
    <Page
      title={historyOpen ? 'Lịch sử quét ảnh' : compact ? 'Quét ảnh' : 'Quét nguyên liệu'}
      back={historyOpen ? closeHistory : navigation.goBack}
      action={!historyOpen && <IconButton label="Xem lịch sử quét" icon={History} disabled={busy}
        onPress={() => {
          action.reset();
          setError('');
          setHistoryOpen(true);
        }} />}
    >
      {historyOpen && <Notice error>{friendlyError}</Notice>}
      {historyOpen && action.isPending && <Pending label="Đang mở lượt quét…" />}
      {historyOpen ? (
        <QueryState query={history} skeletonCount={4}>
          {!listOf(history.data).length ? (
            <Empty
              title="Chưa có lượt quét nào"
              detail="Các lần chụp ảnh nguyên liệu của bạn sẽ lưu lại ở đây."
              icon={ScanLine}
            />
          ) : (
            <View style={s.historyList}>
              {listOf(history.data).map((entry, idx, arr) => {
                const thumb = imgUrl(entry.imageUrl);
                return (
                  <Pressable
                    key={entry.id}
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => run('history', entry.id)}
                    style={({ pressed }) => [
                      s.historyRow,
                      idx < arr.length - 1 && s.historyBorder,
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    {thumb ? (
                      <Image source={{ uri: thumb }} style={s.historyThumb} resizeMode="cover" />
                    ) : (
                      <View style={[s.historyThumb, s.historyPlaceholder]}>
                        <ScanLine size={18} color={c.muted} />
                      </View>
                    )}
                    <View style={ui.fill}>
                      <Text style={ui.label} numberOfLines={1}>
                        {entry.itemNames?.slice(0, 3).join(', ') || 'Lượt quét nguyên liệu'}
                      </Text>
                      <Text style={ui.small}>
                        {formatPostDate(entry.createdAt)}
                        {entry.itemCount > 0 ? ` · ${entry.itemCount} nguyên liệu` : ''}
                      </Text>
                    </View>
                    <ArrowRight size={16} color={c.subtle} />
                  </Pressable>
                );
              })}
            </View>
          )}
          {(page > 1 || page < (history.data?.totalPages || 1)) && (
            <View style={ui.between}>
              <Button
                title="Trang trước"
                variant="outline"
                size="sm"
                disabled={busy || page === 1}
                onPress={() => setPage(page - 1)}
              />
              <Text style={ui.small}>
                Trang {page} / {history.data?.totalPages || 1}
              </Text>
              <Button
                title="Trang sau"
                variant="outline"
                size="sm"
                disabled={busy || page >= (history.data?.totalPages || 1)}
                onPress={() => setPage(page + 1)}
              />
            </View>
          )}
        </QueryState>
      ) : (
        <>
          {!result ? (
            <View style={s.capture}>
              {photoUri ? (
                <Image source={{ uri: photoUri }} accessibilityLabel="Ảnh đã chọn"
                  style={s.preview} resizeMode="contain" />
              ) : (
                <View style={s.placeholder}>
                  <View style={s.scanMark}><ScanLine size={26} color={c.primary} strokeWidth={1.75} /></View>
                  <Text accessibilityRole="header" style={ui.h2}>Chọn ảnh để quét</Text>
                  <Text style={s.hint}>Ảnh rõ, đủ sáng để Veggie nhận diện nguyên liệu.</Text>
                </View>
              )}
              {isScanning && <Text accessibilityLiveRegion="polite" style={ui.small}>Veggie đang đọc ảnh…</Text>}
              <Notice error>{friendlyError}</Notice>
              {cameraBlocked && <Button title="Mở cài đặt máy ảnh" variant="ghost"
                onPress={() => Linking.openSettings().catch(() => setError('Mở Cài đặt để bật quyền máy ảnh.'))} />}
              {photo ? (
                <View style={s.actionRow}>
                  <Button title="Đổi ảnh" icon={Images} style={s.actionItem} variant="outline"
                    disabled={busy} onPress={() => setSourcesOpen(true)} />
                  <Button title={action.isError ? 'Thử lại' : 'Quét ảnh'} icon={ScanLine} style={s.actionItem}
                    loading={isScanning} disabled={choosing} onPress={() => run('scan')} />
                </View>
              ) : (
                <View style={s.actionRow}>
                  <Button title="Chụp ảnh" icon={Camera} style={s.actionItem} disabled={busy} onPress={() => choose(true)} />
                  <Button title="Thư viện" icon={Images} style={s.actionItem} variant="outline"
                    disabled={busy} onPress={() => choose(false)} />
                </View>
              )}
            </View>
          ) : (
            <>
              <View style={s.summary}>
                {photoUri && <Image source={{ uri: photoUri }} style={s.summaryPhoto} accessible={false} />}
                <Text style={[ui.h3, ui.fill]} accessibilityRole="header">{result.dishName || 'Ảnh đã quét'}</Text>
                <Button title="Đổi ảnh" size="sm" variant="outline" disabled={busy}
                  onPress={() => setSourcesOpen(true)} />
              </View>

              <Notice error>{friendlyError}</Notice>
              {cameraBlocked && <Button title="Mở cài đặt máy ảnh" variant="ghost"
                onPress={() => Linking.openSettings().catch(() => setError('Mở Cài đặt để bật quyền máy ảnh.'))} />}
              {resultNotice && <Notice warning>{resultNotice}</Notice>}

              {(result.dishDescription || result.estimatedDishNutrition) && (
                <View style={s.disclosure}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: showNutrition }}
                    onPress={() => setShowNutrition(!showNutrition)} style={s.disclosureAction}>
                    <Text style={[ui.label, ui.fill]}>{result.estimatedDishNutrition ? 'Dinh dưỡng ước tính' : 'Chi tiết món ăn'}</Text>
                    {showNutrition ? <ChevronUp size={17} color={c.primary} /> : <ChevronDown size={17} color={c.primary} />}
                  </Pressable>
                  {showNutrition && <>
                    {result.dishDescription && <Text style={ui.body}>{result.dishDescription}</Text>}
                    {result.estimatedDishNutrition && (
                      <View style={s.metrics}>
                        {[
                          ['Năng lượng', 'kcal', 'kcal'],
                          ['Chất đạm', 'proteinG', 'g'],
                          ['Tinh bột', 'carbG', 'g'],
                          ['Chất béo', 'fatG', 'g'],
                        ].map(([label, field, unit]) => (
                          <View key={field} style={s.metric}>
                            <Text style={ui.small}>{label}</Text>
                            <Text style={s.metricNum}>{number(result.estimatedDishNutrition[field], unit)}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </>}
                </View>
              )}

              {confirmed ? (
                <View style={s.summary}>
                  <Check size={20} color={c.primary} />
                  <Text style={[ui.label, ui.fill]}>{selected.length} nguyên liệu đã xác nhận</Text>
                  <Button title="Chỉnh lại" size="sm" variant="ghost" onPress={() => {
                    setConfirmed(false);
                    action.reset();
                  }} />
                </View>
              ) : (
                <View style={ui.flatSection}>
                  <SectionHeader title="Nguyên liệu"
                    count={validIds.length ? `${selected.length}/${validIds.length} đã chọn` : undefined}
                    actionLabel={!busy && selected.length < validIds.length ? 'Chọn hết' : undefined}
                    onAction={() => setSelected(validIds)} />

                  {detected.length ? detected.map((item, index) => {
                    const allowed = allowedIngredient(item);
                    const checked = allowed && selected.includes(item.ingredientId);
                    const label = item.nameVi || item.name || 'Chưa rõ tên';
                    const hint = item.freshness === 'spoiled' ? 'Có dấu hiệu hỏng'
                      : item.isVegetarian === false ? 'Không phải đồ chay'
                      : item.ingredientId == null ? 'Ngoài danh mục'
                      : item.confidence != null && item.confidence < 0.4 ? 'Cần kiểm tra lại'
                      : '';
                    const Mark = checked ? SquareCheck : Square;

                    return (
                      <Pressable key={index} accessibilityRole="checkbox"
                        accessibilityLabel={hint ? `${label}, ${hint}` : label}
                        accessibilityState={{ checked, disabled: !allowed || busy }}
                        disabled={!allowed || busy} style={s.ingredientRow}
                        onPress={() => {
                          action.reset();
                          setSelected(previous => checked
                            ? previous.filter(id => id !== item.ingredientId)
                            : [...previous, item.ingredientId]);
                        }}>
                        <Mark size={21} color={checked ? c.primary : c.muted} strokeWidth={1.8} />
                        <View style={ui.fill}>
                          <Text style={ui.label}>{label}</Text>
                          {hint && <Text style={[ui.small, !allowed && { color: c.terracotta }]}>{hint}</Text>}
                        </View>
                        {item.estimatedQuantityG > 0 && (
                          <Text style={s.quantity}>~{number(item.estimatedQuantityG, 'g')}</Text>
                        )}
                      </Pressable>
                    );
                  }) : <Text style={ui.body}>Chưa nhận diện được nguyên liệu. Hãy thử ảnh rõ hơn.</Text>}
                  {canConfirm && <Button title={selected.length ? `Xác nhận (${selected.length})` : 'Xác nhận'}
                    loading={isConfirming} icon={Check} disabled={choosing || !selected.length}
                    onPress={() => run('confirm')} />}
                  {detected.length > 0 && <Text style={ui.small}>Kiểm tra độ tươi và dị ứng trước khi dùng.</Text>}
                </View>
              )}

              {!canConfirm && <View style={ui.group}>
                <Text style={ui.small}>Chưa tìm được nguyên liệu phù hợp. Bạn có thể đổi ảnh hoặc nhập tên nguyên liệu để hỏi Veggie.</Text>
                <Button title="Hỏi Veggie" variant="secondary" icon={MessageCircle}
                  onPress={() => toTab('ChatTab', {})} />
              </View>}
              {confirmed && <View style={s.actionRow}>
                {confirmedNames.length > 0 && <Button title="Hỏi Veggie" icon={MessageCircle} style={s.actionItem}
                  onPress={() => toTab('ChatTab', {
                    scanAttachment: { id: result.scanId, ingredients: confirmedNames, result: { ...result, localUri: photo?.uri } },
                  })} />}
                <Button title="Lên thực đơn" icon={CalendarDays} style={s.actionItem} variant="outline"
                  onPress={() => toTab('PlannerTab', { scanId: result.scanId, createRequestedAt: Date.now() })} />
              </View>}

              {ready && (
                <>
                  {recipes.length > 0 ? (
                    <View style={ui.flatSection}>
                      <SectionHeader title="Món gợi ý" count={`${recipes.length} món`} />
                      {recipes.map(recipe => (
                        <RecipeCard
                          key={recipe.recipeId}
                          compact
                          recipe={{ ...recipe, id: recipe.recipeId }}
                          suppressPhoto={dupes.has(String(recipe.imageUrl ?? '').trim())}
                          reason={recipe.reason}
                          onPress={() => navigation.navigate('RecipePreview', { recipeId: recipe.recipeId })}
                        />
                      ))}
                    </View>
                  ) : null}

                  {menu.length > 0 ? (
                    <View style={ui.flatSection}>
                      <SectionHeader title="Gợi ý bữa ăn" />
                      {result.suggestedMenu.notes ? (
                        <Text style={ui.body}>{result.suggestedMenu.notes}</Text>
                      ) : null}
                      {menu.map((meal, idx) => (
                        <RowLink
                          key={meal.mealType + meal.recipeId}
                          border={idx < menu.length - 1}
                          label={meal.recipeTitle}
                          detail={`${mealNames[meal.mealType] || 'Bữa ăn'} · ${number(meal.nutrition?.kcal, 'kcal')}`}
                          onPress={() => navigation.navigate('RecipePreview', { recipeId: meal.recipeId })}
                        />
                      ))}
                    </View>
                  ) : null}

                  {confirmed && !recipes.length && !menu.length && (
                    <Text style={ui.small}>Chưa có món khớp trong kho.</Text>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      <Sheet title="Đổi ảnh" visible={sourcesOpen} close={() => setSourcesOpen(false)}>
        <View style={s.actionRow}>
          <Button title="Chụp ảnh" icon={Camera} style={s.actionItem} onPress={() => choose(true)} />
          <Button title="Thư viện" icon={Images} style={s.actionItem} variant="outline" onPress={() => choose(false)} />
        </View>
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  capture: { padding: 12, gap: 12, borderRadius: r.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.surfaceElevated },
  placeholder: { alignItems: 'center', gap: 8, padding: 16, borderRadius: r.md, backgroundColor: c.primarySoft },
  scanMark: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: r.md, backgroundColor: c.primaryLight },
  hint: { ...type.caption, color: c.muted, textAlign: 'center', maxWidth: 270 },
  preview: { width: '100%', aspectRatio: 4 / 3, maxHeight: 276, borderRadius: r.md, backgroundColor: c.surfaceMuted },
  actionRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  actionItem: { flex: 1, minWidth: 0, paddingHorizontal: 8 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 64, padding: 8, borderRadius: r.md, backgroundColor: c.primarySoft },
  summaryPhoto: { width: 48, height: 48, borderRadius: r.sm, backgroundColor: c.surfaceMuted },
  disclosure: { paddingHorizontal: 12, paddingBottom: 4, borderRadius: r.md, backgroundColor: c.surfaceElevated },
  disclosureAction: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  historyList: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  historyBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  historyThumb: {
    width: 52,
    height: 52,
    borderRadius: r.sm,
    backgroundColor: c.surfaceMuted,
  },
  historyPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ingredientRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line,
  },
  quantity: { ...type.caption, color: c.muted, textAlign: 'right', fontVariant: ['tabular-nums'], maxWidth: '25%' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 8, rowGap: 8 },
  metric: { width: '50%', paddingRight: 8 },
  metricNum: { ...type.item, color: c.ink, fontVariant: ['tabular-nums'] },
});
