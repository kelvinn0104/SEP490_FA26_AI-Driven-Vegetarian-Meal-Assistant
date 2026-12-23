import React, { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { ArrowUpRight, Check, Play } from 'lucide-react-native';
import { imgUrl } from '../../api/client';
import { scanService } from '../../api/services/scanService';
import { Notice, ui } from '../../components/ui/Kit';
import { Button } from '../../components/ui/Button';
import { c, type } from '../../styles/theme';
import { isDemo } from '../../styles/content.mjs';
import { clock, scanChoices, videoUrl } from './chatMedia.mjs';

export function VideoAnswer({ video }) {
  const [hideThumbnail, setHideThumbnail] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const open = seconds => {
    setFailed(false);
    Linking.openURL(videoUrl(video.videoId, seconds)).catch(() => setFailed(true));
  };
  const ingredients = video.ingredients || [];
  const steps = video.steps || [];
  return <View style={s.stack}>
    <Pressable accessibilityRole="link" accessibilityLabel="Mở video trên YouTube" style={s.video} onPress={() => open()}>
      {!hideThumbnail && <Image onError={() => setHideThumbnail(true)} style={s.thumbnail} source={{ uri: 'https://i.ytimg.com/vi/' + video.videoId + '/hqdefault.jpg' }} />}
      <View style={ui.fill}>
        <Text style={ui.label} numberOfLines={3}>{video.title || video.videoTitle || 'Xem video'}</Text>
        <Text style={ui.small} numberOfLines={2}>{['YouTube', video.channelTitle, clock(video.durationSeconds)].filter(Boolean).join(' · ')}</Text>
      </View>
      <Play size={17} color={c.primary} />
    </Pressable>
    {failed && <Notice error>Chưa mở được YouTube trên thiết bị này.</Notice>}
    {['description', 'rule'].includes(video.source) && <Text style={ui.small}>Tóm tắt từ mô tả video</Text>}
    {!!video.summary && <Text selectable style={ui.body}>{video.summary}</Text>}
    {!!video.vegetarianNote && <Notice warning>{video.vegetarianNote}</Notice>}
    {!!video.allergyWarnings?.length && <Notice warning>{video.allergyWarnings.join('\n')}</Notice>}
    {!!ingredients.length && <Text style={ui.h3}>Nguyên liệu</Text>}
    {ingredients.map((item, i) => <View key={i}>
      <Text selectable style={ui.body}>{[item.name, item.amount].filter(Boolean).join(' · ')}</Text>
      {(item.vegetarian === false || item.substitute) && <Text style={s.warning}>
        {item.substitute ? 'Thay bằng ' + item.substitute : 'Nguyên liệu không chay'}
      </Text>}
    </View>)}
    {!!steps.length && <Text style={ui.h3}>Cách làm{video.cookMinutes > 0 ? ' · ' + video.cookMinutes + ' phút' : ''}</Text>}
    {steps.slice(0, showAll ? steps.length : 3).map((step, i) => <View key={i} style={s.row}>
      <Text selectable style={[ui.body, ui.fill]}>{i + 1}. {step.text}</Text>
      {!!clock(step.startSeconds) && <Pressable accessibilityRole="link" accessibilityLabel={'Xem từ ' + clock(step.startSeconds)}
        onPress={() => open(step.startSeconds)} style={s.time}><Text style={ui.label}>{clock(step.startSeconds)}</Text></Pressable>}
    </View>)}
    {steps.length > 3 && <Button variant="secondary" size="sm" title={showAll ? 'Thu gọn' : 'Xem thêm ' + (steps.length - 3) + ' bước'} onPress={() => setShowAll(!showAll)} />}
    {!!video.tips?.length && <Text style={ui.small}>{video.tips.join('\n')}</Text>}
  </View>;
}

export function ScanReview({ scan, selected, toggle, busy, confirm, remove }) {
  const choices = scanChoices(scan);
  const kcal = scan.estimatedDishNutrition?.kcal;
  return <View style={s.review}>
    <Text style={ui.h3}>{scan.dishName || 'Nguyên liệu trong ảnh'}</Text>
    {Number.isFinite(kcal) && kcal > 0 && <Text style={ui.small}>Ước tính {Math.round(kcal)} kcal</Text>}
    {!!scan.dishDescription && <Text style={ui.body}>{scan.dishDescription}</Text>}
    {scan.detectedItems.some(it => it && !it.ingredientId) && <Text style={ui.small}>
      Chưa khớp với kho: {scan.detectedItems.filter(it => it && !it.ingredientId).map(it => it.nameVi || it.name).filter(Boolean).join(', ') || 'Một số nguyên liệu'}.
    </Text>}
    {scan.detectedItems.some(it => it?.freshness === 'spoiled') && <Notice warning>Đã bỏ qua nguyên liệu có dấu hiệu hỏng.</Notice>}
    {scan.detectedItems.some(it => it?.isVegetarian === false) && <Notice warning>Đã bỏ qua nguyên liệu không chay.</Notice>}
    {choices.length ? <>
      <Text style={ui.small}>Đã chọn {selected.length}/{choices.length}. Chạm để thay đổi.</Text>
      <View style={s.choices}>
        {choices.map(item => {
          const active = selected.includes(item.ingredientId);
          return <Pressable key={item.ingredientId} accessibilityRole="checkbox" accessibilityState={{ checked: active }}
            disabled={busy} onPress={() => toggle(item.ingredientId)} style={[s.choice, active && s.active]}>
            {active && <Check size={16} color={c.primary} />}
            <Text style={[ui.label, { flexShrink: 1 }]}>{item.nameVi || item.name}
              {item.confidence != null && item.confidence < 0.4 ? ' · Kiểm tra lại' : ''}</Text>
          </Pressable>;
        })}
      </View>
      <Button title="Xác nhận và hỏi Veggie" disabled={busy || !selected.length} onPress={confirm} />
    </> : <Text style={ui.body}>Chưa tìm được nguyên liệu chay khớp với kho. Thử ảnh rõ hơn hoặc nhập tên nguyên liệu.</Text>}
    <Button title="Bỏ ảnh" size="sm" variant="outline" disabled={busy} onPress={remove} />
  </View>;
}

// The server stores chat text and scans separately. Keep only the link on this device.
export function rememberScan(messageId, scanId) {
  if (messageId && scanId) SecureStore.setItemAsync('chat_scan_' + messageId, String(scanId)).catch(() => {});
}

export function SentPhoto({ item, navigation, children }) {
  const [failures, setFailures] = useState([]);
  const { data } = useQuery({
    queryKey: ['chat-scan', item.id],
    enabled: !!item.id && !item.scan,
    queryFn: async ({ signal }) => {
      const id = Number(await SecureStore.getItemAsync('chat_scan_' + item.id));
      return id > 0 ? scanService.getScanById(id, signal) : null;
    },
    staleTime: Infinity, retry: false,
  });
  const scan = item.scan || data;
  const uri = [scan?.localUri, imgUrl(scan?.imageUrl)].find(url => url && !failures.includes(url));
  const recipes = (scan?.suggestedRecipes || []).filter(r => r.recipeId && !isDemo(r));
  if (!scan) return children;
  return <View style={s.stack}>
    {!!uri && <Image accessibilityLabel="Ảnh đã quét" onError={() => setFailures(prev => [...prev, uri])} source={{ uri }} style={s.photo} />}
    {children}
    <View style={s.review}>
    <Text style={ui.label}>{recipes.length ? 'Món khớp với ảnh' : 'Chưa có món khớp trong kho'}</Text>
    {recipes.slice(0, 3).map(r => <Pressable key={r.recipeId} accessibilityRole="button" style={s.video}
      onPress={() => navigation.navigate('RecipePreview', { recipeId: r.recipeId })}>
      <Text style={[ui.label, ui.fill]}>{r.title}</Text><ArrowUpRight color={c.primary} size={17} />
    </Pressable>)}
    {scan.scanId > 0 && <Button title="Lên thực đơn từ ảnh" variant="secondary" size="sm"
      onPress={() => navigation.navigate('PlannerTab', { scanId: scan.scanId, createRequestedAt: Date.now() })} />}
    </View>
  </View>;
}

const s = StyleSheet.create({
  stack: { gap: 10, minWidth: 0 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  thumbnail: { width: 78, height: 64, borderRadius: 9 },
  video: { flexDirection: 'row', gap: 9, alignItems: 'center', padding: 10, minHeight: 46, backgroundColor: c.surfaceMuted, borderRadius: 14 },
  time: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, backgroundColor: c.primarySoft, borderRadius: 10 },
  warning: { ...type.caption, color: c.terracotta },
  review: { padding: 14, borderRadius: 18, gap: 10, backgroundColor: c.surfaceElevated },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', paddingHorizontal: 12, minHeight: 44, borderRadius: 18, borderColor: c.line, borderWidth: 1 },
  active: { backgroundColor: c.primaryLight, borderColor: c.primary },
  photo: { width: '72%', alignSelf: 'flex-end', aspectRatio: 1.6, borderRadius: 12, backgroundColor: c.surfaceMuted },
});
