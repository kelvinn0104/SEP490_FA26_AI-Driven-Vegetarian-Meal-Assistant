import React, { useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ArrowUpDown, ArrowUpRight, BookOpen, Check, Clock3, Heart, MessageCircle, PenLine, Users } from 'lucide-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../store/useAuthStore';
import { communityService } from '../../api/services/communityService';
import { Button } from '../../components/ui/Button';
import {
  Avatar,
  Badge,
  Empty,
  Notice,
  Page,
  QueryState,
  SearchBar,
  SegmentedControl,
  Sheet,
  ui,
} from '../../components/ui/Kit';
import { PostMedia } from './PostMedia';
import { c, font, r, type } from '../../styles/theme';
import { formatPostDate, isDemo, listOf } from '../../styles/content.mjs';

export function postStatus(post) {
  if (post.moderation?.decision === 'rejected') return 'Không được duyệt';
  if (post.moderation?.decision === 'revision' && post.status !== 'published') return 'Cần chỉnh sửa';
  return (
    {
      pending: 'Chờ duyệt',
      published: 'Đã đăng',
      removed: 'Đã gỡ',
      flagged: 'Đang xem xét',
    }[post.status] || post.status
  );
}

export function postStatusTone(post) {
  if (post.moderation?.decision === 'revision' && post.status !== 'published') return 'warm';
  if (post.status === 'published') return 'done';
  if (post.status === 'removed') return 'error';
  return 'soft';
}

function FeedCard({ post, mine, navigation, signedIn }) {
  const client = useQueryClient();
  const reaction = useMutation({
    mutationFn: () => communityService.setLike(post, post.myVote !== 1),
    onSuccess: result => {
      client.setQueriesData({ queryKey: ['posts'] }, data => Array.isArray(data?.items) ? {
        ...data, items: data.items.map(item => item.id === post.id ? { ...item, ...result } : item),
      } : data);
      client.setQueryData(['post', post.id], data => data ? { ...data, ...result } : data);
    },
  });
  const open = (comments = false) => navigation.navigate('PostDetail', { postId: post.id, comments });
  const liked = post.myVote === 1;
  const sameTitle = post.title && post.excerpt && (post.excerpt.startsWith(post.title) || post.title.startsWith(post.excerpt.replace(/…$/, '')));
  return (
    <View style={s.articleRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Đọc bài ${post.title}`}
        onPress={() => open()} style={({ pressed }) => [s.postCopy, pressed && s.pressed]}>
        <View style={ui.between}>
          <View style={[ui.row, ui.fill]}>
            <Avatar name={post.authorName} size={40} tone="paper" />
            <View style={ui.fill}>
              <Text style={ui.label} numberOfLines={1}>{post.authorName || 'Thành viên VeggieAI'}</Text>
              <Text style={ui.small}>{formatPostDate(post.createdAt)}</Text>
            </View>
          </View>
          {mine ? <Badge label={postStatus(post)} tone={postStatusTone(post)} /> : null}
        </View>
        {!sameTitle && post.title ? <Text style={s.postTitle} numberOfLines={2}>{post.title}</Text> : null}
        {post.excerpt ? <Text style={s.excerpt} numberOfLines={4}>{post.excerpt}</Text> : null}
        {post.excerpt?.endsWith('…') ? <Text style={[ui.label, { color: c.primary }]}>Xem thêm</Text> : null}
      </Pressable>
      {mine && post.moderation?.note ? <Notice warning>{post.moderation.note}</Notice> : null}
      {post.mediaUrl ? <PostMedia key={post.mediaUrl} value={post.mediaUrl} video={post.postType === 'video'} /> : null}
      {post.communityRecipeTitle ? (
        <Pressable accessibilityRole="button" style={s.recipeAttach} onPress={() =>
          navigation.navigate('PostDetail', { postId: post.id, recipe: true })}>
          <BookOpen size={18} color={c.primary} />
          <View style={ui.fill}>
            <Text style={ui.small}>Xem công thức trong bài</Text>
            <Text style={ui.label} numberOfLines={2}>{post.communityRecipeTitle}</Text>
          </View>
          <ArrowUpRight size={17} color={c.primary} />
        </Pressable>
      ) : null}
      {post.recipeId && post.recipeTitle ? (
        <Pressable accessibilityRole="button" style={s.recipeAttach}
          onPress={() => navigation.navigate('RecipePreview', { recipeId: post.recipeId })}>
          <BookOpen size={18} color={c.primary} />
          <View style={ui.fill}>
            <Text style={ui.small}>Công thức đính kèm</Text>
            <Text style={ui.label} numberOfLines={2}>{post.recipeTitle}</Text>
          </View>
          <ArrowUpRight size={17} color={c.primary} />
        </Pressable>
      ) : null}
      {post.status === 'published' ? (
        <>
          {post.likeCount == null && post.score != null ? <Text style={ui.small}>{post.score} điểm hữu ích</Text> : null}
          <View style={s.actions}>
            <FeedAction icon={Heart} label={liked ? 'Đã thích' : 'Thích'} selected={liked} disabled={reaction.isPending}
              count={post.likeCount}
              onPress={() => signedIn ? reaction.mutate() : navigation.navigate('Login')} />
            <FeedAction icon={MessageCircle} label="Bình luận" count={post.commentCount} onPress={() => open(true)} />
          </View>
        </>
      ) : null}
      {mine && post.canEdit ? (
        <View style={s.actions}>
          <FeedAction icon={PenLine} label="Sửa bài" onPress={() => navigation.navigate('CreatePost', { postId: post.id })} />
        </View>
      ) : null}
      <Notice error>{reaction.error?.message}</Notice>
    </View>
  );
}

function FeedAction({ icon: Icon, label, count, onPress, selected, disabled }) {
  const { width, fontScale } = useWindowDimensions();
  const showLabel = count == null || width / Math.max(1, fontScale) >= 315;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={count == null ? label : `${label}, ${count}`}
      accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.action, selected && s.actionSelected, pressed && s.pressed]}>
      <Icon size={18} color={selected ? c.terracotta : c.primary} fill={selected ? c.terracotta : 'none'} />
      {showLabel ? <Text style={[ui.label, s.actionLabel]}>{label}</Text> : null}
      {count != null ? <Text style={s.actionCount}>{count}</Text> : null}
    </Pressable>
  );
}

export function CommunityScreen({ navigation, route }) {
  const signedIn = useAuthStore(state => !!state.token);
  const user = useAuthStore(state => state.user);
  const [mineRequested, setMine] = useState(false);
  const mine = signedIn && mineRequested;
  const [postType, setType] = useState('');
  const [sort, setSort] = useState('newest');
  const [sortOpen, setSortOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const showMyPostsAt = route.params?.showMyPostsAt;

  useEffect(() => {
    if (!signedIn || !showMyPostsAt) return;
    setMine(true);
    setPage(1);
  }, [signedIn, showMyPostsAt]);

  const query = useQuery({
    queryKey: ['posts', mine, page, keyword, postType, sort, user?.id ?? user?.email ?? (signedIn ? 'user' : 'guest')],
    queryFn: ({ signal }) => communityService.getPosts({ mine, page, keyword, postType, sort }, signal),
  });

  const posts = listOf(query.data).filter(post => mine || !isDemo(post));
  const pendingKeyword = search.trim() !== keyword;

  const submitSearch = () => {
    setKeyword(search.trim());
    setPage(1);
  };

  return (
    <Page
      title="Cộng đồng"
      tab
      keyboard
      action={signedIn && <Button title="Viết bài" icon={PenLine} size="sm"
        onPress={() => navigation.navigate('CreatePost')} />}
      refreshControl={
        <RefreshControl refreshing={query.isRefetching} onRefresh={query.refetch} colors={[c.terracotta]} />
      }
    >
      <SegmentedControl
        options={signedIn
          ? [['feed', 'Bảng tin'], ['video', 'Video'], ['mine', 'Bài của tôi']]
          : [['feed', 'Bảng tin'], ['video', 'Video']]}
        value={mine ? 'mine' : postType || 'feed'}
        onChange={val => {
          setMine(val === 'mine');
          setType(val === 'video' ? 'video' : '');
          setPage(1);
        }}
      />

      {!signedIn && <Button title="Đăng nhập để viết bài" variant="ghost" size="sm"
        onPress={() => navigation.navigate('Login')} />}
      {mine ? (
        <View style={s.reviewNote}>
          <Clock3 size={17} color={c.primary} />
          <Text style={[ui.small, ui.fill]}>Bài chờ duyệt sẽ lên bảng tin sau khi được duyệt.</Text>
        </View>
      ) : null}

      {!mine ? (
        <View style={{ gap: 10 }}>
          <View style={s.searchRow}>
            <View style={ui.fill}>
              <SearchBar
                label="Tìm bài viết cộng đồng"
                placeholder="Tìm bài viết…"
                value={search}
                onChangeText={setSearch}
                onSubmit={submitSearch}
                onClear={() => {
                  setKeyword('');
                  setPage(1);
                }}
              />
            </View>
            <Button title="Tìm" size="sm" variant="outline" style={s.searchAction}
              disabled={!pendingKeyword} onPress={submitSearch} />
            <Pressable accessibilityRole="button" accessibilityLabel={`Sắp xếp: ${sort === 'newest' ? 'Mới nhất' : 'Nổi bật'}`}
              onPress={() => setSortOpen(true)} style={s.sortBtn}>
              <ArrowUpDown size={18} color={c.inkSoft} strokeWidth={1.9} />
            </Pressable>
          </View>
        </View>
      ) : null}

      <QueryState query={query} skeletonCount={3}>
        {!posts.length ? (
          <Empty
            icon={Users}
            title={mine ? 'Bạn chưa đăng bài viết nào' : 'Chưa có bài viết phù hợp'}
            detail={
              mine
                ? 'Chia sẻ một góc bếp hoặc công thức tâm đắc của bạn với mọi người.'
                : keyword || postType
                  ? 'Thử đổi từ khóa hoặc chọn lại bộ lọc.'
                  : undefined
            }
          >
            {mine ? (
              <Button title="Viết bài đầu tiên" icon={PenLine} onPress={() => navigation.navigate('CreatePost')} />
            ) : keyword || postType ? (
              <Button
                title="Xóa bộ lọc"
                variant="outline"
                onPress={() => {
                  setSearch('');
                  setKeyword('');
                  setType('');
                  setPage(1);
                }}
              />
            ) : null}
          </Empty>
        ) : (
          <View style={s.stream}>
            {posts.map(post => (
              <FeedCard key={post.id} post={post} mine={mine} navigation={navigation} signedIn={signedIn} />
            ))}
          </View>
        )}

        {(page > 1 || page < (query.data?.totalPages || 1)) && (
          <View style={ui.between}>
            <Button
              title="Trang trước"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onPress={() => setPage(page - 1)}
            />
            <Text style={ui.small}>
              Trang {page} / {query.data?.totalPages || 1}
            </Text>
            <Button
              title="Trang sau"
              variant="outline"
              size="sm"
              disabled={page >= (query.data?.totalPages || 1)}
              onPress={() => setPage(page + 1)}
            />
          </View>
        )}
      </QueryState>
      <Sheet title="Sắp xếp bài viết" visible={sortOpen} close={() => setSortOpen(false)}>
        {[['newest', 'Mới nhất'], ['top', 'Nổi bật']].map(([key, label]) => (
          <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: sort === key }}
            style={ui.rowLink} onPress={() => { setSort(key); setPage(1); setSortOpen(false); }}>
            <Text style={[ui.label, ui.fill]}>{label}</Text>
            {sort === key && <Check size={18} color={c.primary} />}
          </Pressable>
        ))}
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchAction: { minHeight: 48, borderRadius: r.md },
  sortBtn: {
    width: 48, height: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: r.md, borderWidth: 1, borderColor: c.lineStrong,
  },
  stream: { gap: 12 },
  articleRow: {
    padding: 14, gap: 12, backgroundColor: c.surfaceElevated, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, borderRadius: r.lg,
  },
  postCopy: { gap: 8 },
  postTitle: { ...type.item, color: c.ink },
  excerpt: { ...type.body, color: c.inkSoft },
  reviewNote: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.turmericBg, padding: 12, borderRadius: r.md,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 3 },
  action: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5, paddingHorizontal: 3, borderRadius: r.sm },
  actionLabel: { flexShrink: 1 },
  actionSelected: { backgroundColor: c.terracottaSoft },
  actionCount: { fontFamily: font.medium, color: c.muted, fontSize: 12, fontVariant: ['tabular-nums'], includeFontPadding: false },
  pressed: { opacity: 0.72 },
  recipeAttach: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: r.sm, backgroundColor: c.primarySoft,
  },
});
