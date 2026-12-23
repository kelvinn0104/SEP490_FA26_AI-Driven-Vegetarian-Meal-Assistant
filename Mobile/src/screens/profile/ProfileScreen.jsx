import { useIsFocused } from '@react-navigation/native';
import { Settings, Volume2, CircleStop } from 'lucide-react-native';
import { speeds, useVoiceSettings } from '../ai/voiceSettings';
import { useChatVoice } from '../ai/useChatVoice';
import { IconButton } from '../../components/ui/Header';
import app from '../../../app.json';
import React, { useState } from 'react';
import { Alert, Linking, ScrollView, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Bookmark, CalendarDays, ChevronDown, ChevronUp, LogOut, MessageCircle, UserRound } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../store/useAuthStore';
import { notificationService } from '../../api/services/notificationService';
import { recipeService } from '../../api/services/recipeService';
import { communityService } from '../../api/services/communityService';
import { mealPlanService } from '../../api/services/mealPlanService';
import { Button } from '../../components/ui/Button';
import {
  Avatar, Sheet, Chip,
  GuestGate,
  Notice,
  Page,
  RowLink,
  SectionHeader,
  ui,
} from '../../components/ui/Kit';
import { c, font, r, sh, type } from '../../styles/theme';
import { categoryName, dietLabel, isDemo, listOf, number } from '../../styles/content.mjs';

function totalCountOf(data, filteredList) {
  const explicit = data?.totalCount ?? data?.totalItems ?? data?.total;
  if (Number.isFinite(Number(explicit))) return Number(explicit);
  return filteredList.length;
}

export function ProfileScreen({ navigation }) {
  const user = useAuthStore(state => state.user);
  const logout = useAuthStore(state => state.logout);
  const [settings, setSettings] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const label = user?.displayName || user?.name || 'Thành viên VeggieAI';

  const unread = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: ({ signal }) => notificationService.getUnreadCount(signal),
    enabled: !!user,
  });

  const favorites = useQuery({
    queryKey: ['favorites', 1],
    queryFn: ({ signal }) => recipeService.getFavorites(1, signal),
    enabled: !!user,
  });

  const communitySaved = useQuery({
    queryKey: ['saved-community', 1],
    queryFn: ({ signal }) => communityService.savedRecipes(1, signal),
    enabled: !!user,
  });

  const myPosts = useQuery({
    queryKey: ['posts', true, 1, '', '', 'newest'],
    queryFn: ({ signal }) =>
      communityService.getPosts({ mine: true, page: 1, keyword: '', postType: '', sort: 'newest' }, signal),
    enabled: !!user,
  });

  const plans = useQuery({
    queryKey: ['plan-history', 1],
    queryFn: ({ signal }) => mealPlanService.getHistory(1, signal),
    enabled: !!user,
  });

  const savedList = listOf(favorites.data).filter(item => !isDemo(item));
  const postList = listOf(myPosts.data);
  const planList = listOf(plans.data);

  const savedTotal = favorites.data && communitySaved.data
    ? totalCountOf(favorites.data, savedList) + totalCountOf(communitySaved.data, listOf(communitySaved.data)) : '—';
  const postTotal = myPosts.data ? totalCountOf(myPosts.data, postList) : '—';
  const planTotal = plans.data ? totalCountOf(plans.data, planList) : '—';
  const refreshing =
    unread.isRefetching || favorites.isRefetching || communitySaved.isRefetching || myPosts.isRefetching || plans.isRefetching;
  const refreshAll = () => {
    if (!user) return;
    unread.refetch();
    favorites.refetch();
    communitySaved.refetch();
    myPosts.refetch();
    plans.refetch();
  };
  return (
    <Page
      title="Cá nhân"
      action={<IconButton label="Cài đặt ứng dụng" icon={Settings} onPress={() => setSettings(true)} />}
      tab
      refreshControl={
        user ? (
          <RefreshControl refreshing={refreshing} onRefresh={refreshAll} colors={[c.terracotta]} />
        ) : undefined
      }
    >
      {!user ? (
          <GuestGate
            navigation={navigation}
            icon={UserRound}
            title="Tài khoản VeggieAI"
            detail="Đăng nhập để lưu món, thực đơn và nhật ký."
          />
      ) : (
        <>
          <View style={s.chefHeader}>
            <Avatar name={label} uri={user.avatar} size={58} tone="paper" />
            <View style={[ui.fill, { gap: 3 }]}>
              <Text style={s.chefName} numberOfLines={2}>
                {label}
              </Text>
              {user.dietType ? <Text style={ui.small}>{dietLabel(user.dietType)}</Text> : null}
              <Text style={ui.small} numberOfLines={1}>
                {user.email}
              </Text>
            </View>
          </View>

          {user.hasHealthProfile === false ? (
            <Notice warning>
              Thêm hồ sơ sức khỏe để tính nhu cầu năng lượng và lọc dị ứng.
            </Notice>
          ) : null}

          <View style={s.ledgerCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Món đã lưu, ${savedTotal}`}
              onPress={() => navigation.navigate('SavedRecipes')}
              style={({ pressed }) => [s.statCol, s.statDivider, pressed && { opacity: 0.7 }]}
            >
              <Bookmark size={17} color={c.primary} />
              <Text style={s.statValue}>{savedTotal}</Text>
              <Text style={s.statLabel}>Đã lưu</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Bài của tôi, ${postTotal}`}
              onPress={() => navigation.navigate('CommunityTab', { showMyPostsAt: Date.now() })}
              style={({ pressed }) => [s.statCol, s.statDivider, pressed && { opacity: 0.7 }]}
            >
              <MessageCircle size={17} color={c.primary} />
              <Text style={s.statValue}>{postTotal}</Text>
              <Text style={s.statLabel}>Bài viết</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Thực đơn, ${planTotal}`}
              onPress={() => navigation.navigate('PlannerTab')}
              style={({ pressed }) => [s.statCol, pressed && { opacity: 0.7 }]}
            >
              <CalendarDays size={17} color={c.primary} />
              <Text style={s.statValue}>{planTotal}</Text>
              <Text style={s.statLabel}>Thực đơn</Text>
            </Pressable>
          </View>

          <View style={ui.flatSection}>
            <SectionHeader title="Tiện ích" />
            <View>
              <RowLink
                label="Hồ sơ sức khỏe"
                rightText={user.hasHealthProfile ? 'Đã lưu' : 'Chưa thiết lập'}
                onPress={() => navigation.navigate('HealthProfile')}
              />
              <RowLink
                label="Nhật ký dinh dưỡng"
                onPress={() => navigation.navigate('Nutrition')}
              />
              <RowLink
                label="Quét nguyên liệu"
                onPress={() => navigation.navigate('VisionScan')}
              />
              <RowLink
                border={false}
                label="Thông báo"
                rightText={unread.data > 0 ? `${unread.data} chưa đọc` : undefined}
                onPress={() => navigation.navigate('Notifications')}
              />
            </View>
          </View>

          {(savedList.length > 0 || postList.length > 0) && (
            <View>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: recentOpen }}
                style={ui.rowLink} onPress={() => setRecentOpen(!recentOpen)}>
                <Text style={[ui.label, ui.fill]}>Hoạt động gần đây</Text>
                {recentOpen ? <ChevronUp size={17} color={c.primary} /> : <ChevronDown size={17} color={c.primary} />}
              </Pressable>
              {recentOpen && <>
                {savedList.length > 0 ? (
                  <View style={ui.flatSection}>
                    <SectionHeader
                      title="Món lưu gần đây"
                      actionLabel="Mở bộ sưu tập"
                      onAction={() => navigation.navigate('SavedRecipes')}
                    />
                    <View>
                      {savedList.slice(0, 3).map((recipe, idx, arr) => {
                        const meta = [
                          categoryName(recipe.category),
                          recipe.kcalPerServing > 0 ? number(recipe.kcalPerServing, 'kcal') : null,
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                          <RowLink
                            key={recipe.id}
                            border={idx < arr.length - 1}
                            label={recipe.title}
                            detail={meta || undefined}
                            onPress={() => navigation.navigate('RecipePreview', { recipeId: recipe.id })}
                          />
                        );
                      })}
                    </View>
                  </View>
                ) : null}

                {postList.length > 0 ? (
                  <View style={ui.flatSection}>
                    <SectionHeader
                      title="Bài của tôi"
                      actionLabel="Xem tất cả"
                      onAction={() => navigation.navigate('CommunityTab', { showMyPostsAt: Date.now() })}
                    />
                    <View>
                      {postList.slice(0, 2).map((post, idx, arr) => (
                        <RowLink
                          key={post.id}
                          border={idx < arr.length - 1}
                          label={post.title}
                          rightText={post.likeCount == null ? undefined : `${post.likeCount} thích`}
                          onPress={() => navigation.navigate('PostDetail', { postId: post.id })}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

              </>}
            </View>
          )}

          <Button
            title="Đăng xuất"
            variant="outline"
            icon={LogOut}
            onPress={() =>
              Alert.alert(
                'Đăng xuất khỏi VeggieAI?',
                'Bạn vẫn có thể xem công thức và đọc bài viết cộng đồng ở chế độ khách.',
                [
                  { text: 'Hủy', style: 'cancel' },
                  {
                    text: 'Đăng xuất',
                    style: 'destructive',
                    onPress: () => logout().catch(() => {}),
                  },
                ]
              )
            }
          />
        </>
      )}
      {settings && <SettingsSheet close={() => setSettings(false)} />}
    </Page>
  );
}

const s = StyleSheet.create({
  chefHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: r.xl,
    backgroundColor: c.primaryLight,
  },
  chefName: {
    ...type.screen,
    color: c.ink,
    letterSpacing: -0.3,
    includeFontPadding: false,
  },
  ledgerCard: {
    flexDirection: 'row',
    backgroundColor: c.surfaceElevated,
    borderRadius: r.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
    paddingVertical: 8,
    ...sh.card,
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  statDivider: {
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: c.line,
  },
  statValue: {
    fontFamily: font.semi,
    fontSize: 23,
    lineHeight: 29,
    color: c.ink,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  statLabel: {
    fontFamily: font.regular,
    fontSize: 12.5,
    color: c.muted,
    textAlign: 'center',
    includeFontPadding: false,
  },
});

function SettingsSheet({ close }) {
  const { rate, saving, error, save } = useVoiceSettings();
  const focused = useIsFocused();
  const voice = useChatVoice('sample', focused);
  const [settingsError, setSettingsError] = useState('');
  return <Sheet visible title="Cài đặt" close={close}>
    <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 14 }}>
      <Text style={ui.h3}>Tốc độ đọc tiếng Việt</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {speeds.map(speed => <Chip label={String(speed).replace('.', ',') + '×'} key={speed}
          selected={rate === speed} disabled={saving} onPress={() => {
            if (voice.reading) voice.read('sample', '');
            save(speed);
          }} />)}
      </View>
      <Button variant="secondary" icon={voice.reading ? CircleStop : Volume2}
        title={voice.reading ? 'Dừng đọc' : 'Nghe thử'} disabled={saving}
        onPress={() => voice.read('sample', 'Bạn muốn nấu món gì hôm nay? Mình có thể gợi ý món từ nguyên liệu bạn có.')} />
      <Notice error>{error || voice.error || settingsError}</Notice>
      <RowLink label="Quyền truy cập" detail="Máy ảnh và micro" onPress={() => Linking.openSettings()
        .catch(() => setSettingsError('Hãy mở Cài đặt Android, chọn Ứng dụng rồi chọn VeggieAI.'))} />
      <Text style={ui.small}>Khi bạn bật micro, dịch vụ nhận giọng nói của thiết bị có thể dùng mạng. Bạn có thể sửa câu hỏi trước khi gửi.</Text>
      <Text style={ui.small}>VeggieAI · Phiên bản {app.expo.version}</Text>
    </ScrollView>
  </Sheet>;
}
