import React, { useRef, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Bell, CheckCheck, Leaf, MessageCircle, ShieldCheck } from 'lucide-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationService } from '../../api/services/notificationService';
import { Button } from '../../components/ui/Button';
import { Empty, Notice, Page, QueryState, SegmentedControl, ui } from '../../components/ui/Kit';
import { c, font, r } from '../../styles/theme';
import { formatPostDate, listOf } from '../../styles/content.mjs';

function notificationKind(type, content) {
  const code = String(type ?? '').toLowerCase();
  if (code.includes('report')) return { label: 'Kiểm duyệt', Icon: ShieldCheck };
  if (code.includes('post')) return { label: 'Cộng đồng', Icon: MessageCircle };
  if (/b12|sắt|đạm|vi chất|dinh dưỡng/i.test(String(content ?? ''))) return { label: 'Dinh dưỡng', Icon: Leaf };
  return { label: 'Thông báo', Icon: Bell };
}

export function NotificationsScreen({ navigation }) {
  const client = useQueryClient();
  const markPending = useRef(false);
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const unreadOnly = filter === 'unread';

  const query = useQuery({
    queryKey: ['notifications', unreadOnly, page],
    queryFn: ({ signal }) => notificationService.getNotifications(page, unreadOnly, signal),
  });

  const items = listOf(query.data);
  const totalPages = query.data?.totalPages || 1;
  const unread = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: ({ signal }) => notificationService.getUnreadCount(signal),
  });
  const hasUnread = unread.data > 0 || items.some(item => !item.isRead);
  const action = useMutation({
    mutationFn: id => (id == null ? notificationService.markAllRead() : notificationService.markRead(id)),
    onSuccess: async (_, id) => {
      if (unreadOnly && (id == null || items.length === 1)) setPage(1);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['notifications'] }),
        client.invalidateQueries({ queryKey: ['notifications-unread'] }),
      ]);
    },
    onSettled: () => { markPending.current = false; },
  });

  function mark(id) {
    if (markPending.current) return;
    markPending.current = true;
    action.mutate(id);
  }

  return (
    <Page
      title="Thông báo"
      back={navigation.goBack}
      refreshControl={
        <RefreshControl refreshing={query.isRefetching} onRefresh={() => { query.refetch(); unread.refetch(); }} colors={[c.terracotta]} />
      }
    >
      <SegmentedControl
        options={[
          ['all', 'Tất cả'],
          ['unread', 'Chưa đọc'],
        ]}
        value={filter}
        onChange={next => {
          setFilter(next);
          setPage(1);
        }}
      />

      {hasUnread ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Đánh dấu tất cả đã đọc"
          accessibilityState={{ disabled: action.isPending, busy: action.isPending && action.variables == null }}
          disabled={action.isPending} onPress={() => mark(null)} style={s.markAll}>
          <CheckCheck size={17} color={c.primary} />
          <Text style={s.markLabel}>{action.isPending && action.variables == null ? 'Đang cập nhật…' : 'Đọc tất cả'}</Text>
        </Pressable>
      ) : null}

      <Notice error>{action.error?.message}</Notice>

      <QueryState query={query} skeletonCount={4}>
        {!items.length ? (
          <Empty
            icon={Bell}
            title={unreadOnly ? 'Bạn đã đọc hết thông báo' : 'Chưa có thông báo mới'}
            detail="Nhắc nhở vi chất, bài viết cộng đồng và hoạt động tài khoản sẽ hiển thị tại đây."
          />
        ) : (
          <View style={s.stream}>
            {items.map((item, idx) => {
              const { label, Icon } = notificationKind(item.type, item.content);
              const date = formatPostDate(item.createdAt);
              const title = item.title?.trim() || label;
              const content = (
                <>
                  <View style={[s.icon, !item.isRead && s.iconUnread]} importantForAccessibility="no-hide-descendants">
                    <Icon size={18} color={c.primary} />
                    {!item.isRead && <View style={s.dot} />}
                  </View>
                  <View style={[ui.fill, s.copy]}>
                    <Text style={s.kind}>{title}</Text>
                    <Text style={[s.content, item.isRead && s.contentRead]}>{item.content}</Text>
                    {date ? <Text style={ui.small}>{date}</Text> : null}
                  </View>
                </>
              );
              const rowStyle = [s.row, idx < items.length - 1 && s.rowDivider];
              return item.isRead ? (
                <View key={item.id} style={rowStyle}>{content}</View>
              ) : (
                <Pressable key={item.id} accessibilityRole="button"
                  accessibilityLabel={`Chưa đọc. ${title}. ${item.content}. ${date}`}
                  accessibilityHint="Đánh dấu đã đọc"
                  accessibilityState={{ disabled: action.isPending }}
                  disabled={action.isPending}
                  onPress={() => mark(item.id)}
                  style={({ pressed }) => [...rowStyle, pressed && { backgroundColor: c.primarySoft }]}>
                  {content}
                </Pressable>
              );
            })}
          </View>
        )}

        {(page > 1 || page < totalPages) && (
          <View style={ui.between}>
            <Button
              title="Trang trước"
              variant="outline"
              size="sm"
              disabled={page <= 1 || action.isPending}
              onPress={() => setPage(page - 1)}
            />
            <Text style={ui.small}>
              Trang {page} / {totalPages}
            </Text>
            <Button
              title="Trang sau"
              variant="outline"
              size="sm"
              disabled={page >= totalPages || action.isPending}
              onPress={() => setPage(page + 1)}
            />
          </View>
        )}
      </QueryState>
    </Page>
  );
}

const s = StyleSheet.create({
  stream: {
    backgroundColor: c.surfaceElevated,
    borderRadius: r.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
    overflow: 'hidden',
  },
  markAll: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', minHeight: 44, gap: 6 },
  markLabel: { flexShrink: 1, fontFamily: font.semi, fontSize: 13, color: c.primary },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, padding: 12 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  icon: {
    width: 36, height: 36, alignItems: 'center', justifyContent: 'center',
    borderRadius: r.pill, backgroundColor: c.surfaceMuted,
  },
  iconUnread: { backgroundColor: c.limeSoft },
  dot: { position: 'absolute', top: 0, right: 0, width: 8, height: 8, borderRadius: 4, backgroundColor: c.terracotta },
  copy: { gap: 4 },
  kind: { fontFamily: font.semi, fontSize: 12, color: c.primary },
  content: { fontFamily: font.medium, fontSize: 14.5, lineHeight: 22, color: c.ink, includeFontPadding: false },
  contentRead: { fontFamily: font.regular, color: c.inkSoft },
});
