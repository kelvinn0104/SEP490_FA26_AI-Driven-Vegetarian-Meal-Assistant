import React, { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  ArrowUpRight,
  BookOpen,
  Flag,
  Heart,
  MessageCircle,
  PenLine,
  Send,
  Trash2,
} from 'lucide-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { communityService as api } from '../../api/services/communityService';
import { useAuthStore } from '../../store/useAuthStore';
import {
  Avatar,
  Chip,
  Empty,
  Field,
  Notice,
  Page,
  QueryState,
  SectionHeader,
  ui,
} from '../../components/ui/Kit';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/Header';
import { Readable } from '../../components/ui/Readable';
import { c, font, r, type } from '../../styles/theme';
import { formatPostDate, isDemo, listOf, stripDuplicateHeading } from '../../styles/content.mjs';
import { PostMedia } from './PostMedia';
import { postStatus } from './CommunityScreen';

export function PostDetailScreen({ route, navigation }) {
  const id = route.params?.postId;
  const signedIn = useAuthStore(state => !!state.token);
  const client = useQueryClient();
  const scroll = useRef(null);
  const commentsY = useRef(null);
  const initialComments = useRef(!!route.params?.comments);
  const [page, setPage] = useState(1);
  const [comment, setComment] = useState('');
  const [report, setReport] = useState(null);
  const [editing, setEditing] = useState(null);
  const [category, setCategory] = useState('other');
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState('');
  const writing = useRef(false);

  useEffect(() => {
    if (!signedIn) {
      setComment('');
      setEditing(null);
      setReport(null);
      setReason('');
      setFeedback('');
    }
  }, [signedIn]);

  const query = useQuery({
    queryKey: ['post', id],
    queryFn: ({ signal }) => api.getPostById(id, signal),
    enabled: !!id,
    refetchInterval: q => q.state.data?.communityRecipe?.status === 'pending' &&
      !q.state.error && q.state.dataUpdateCount < 6 ? 4000 : false,
  });

  const post = query.data;
  const [expandedId, setExpandedId] = useState(null);
  const full = expandedId === id;
  const published = post?.status === 'published';

  const comments = useQuery({
    queryKey: ['comments', id, page],
    queryFn: ({ signal }) => api.getComments(id, page, signal),
    enabled: published,
  });

  const action = useMutation({
    mutationFn: async ({ type, entryId }) => {
      if (type === 'save-recipe') return api.saveRecipe(id, !post.communityRecipe.saved);
      if (type === 'like') return api.setLike(post, post.myVote !== 1);
      if (type === 'comment' || type === 'edit-comment') {
        const result = type === 'comment' ? await api.addComment(id, comment.trim())
          : await api.updateComment(editing.id, editing.content.trim());
        if (!result?.id) throw new Error('Chưa xác nhận được bình luận.');
        return result;
      }
      if (type === 'delete' || type === 'delete-comment') {
        const removed = type === 'delete' ? await api.deletePost(id) : await api.deleteComment(entryId);
        if (removed !== true) throw new Error('Chưa xác nhận được nội dung đã xóa.');
        return;
      }
      const result = await api.report({ targetId: report.id, targetType: report.type, category, reason: reason.trim() || null });
      if (!result?.id) throw new Error('Chưa xác nhận được báo cáo.');
      return result;
    },
    onSuccess: async (result, { type }) => {
      if (type === 'save-recipe') {
        client.setQueryData(['post', id], data => data ? {
          ...data, communityRecipe: { ...data.communityRecipe, saved: result.saved, saveCount: result.saveCount },
        } : data);
        client.invalidateQueries({ queryKey: ['saved-community'] });
      }
      if (type === 'like') {
        client.setQueryData(['post', id], data => ({ ...data, ...result }));
      }
      if (['comment', 'edit-comment', 'delete-comment'].includes(type)) {
        if (type === 'comment') {
          setComment('');
          // The API returns oldest first. Open the last page so the new comment is visible.
          const pageSize = comments.data?.pageSize || 20;
          const count = Math.max(comments.data?.totalCount ?? 0, post.commentCount ?? 0) + 1;
          setPage(Math.ceil(count / pageSize));
        } else if (type === 'edit-comment') {
          setEditing(null);
        } else if (commentItems.length === 1 && page > 1) {
          setPage(page - 1);
        }
        await Promise.all([
          client.invalidateQueries({ queryKey: ['comments', id] }),
          client.invalidateQueries({ queryKey: ['post', id] }),
        ]);
        setFeedback({ comment: 'Đã gửi bình luận.', 'edit-comment': 'Đã sửa bình luận.', 'delete-comment': 'Đã xóa bình luận.' }[type]);
      }
      if (type === 'report') {
        setReport(null);
        setReason('');
        setFeedback('Đã ghi nhận báo cáo để kiểm duyệt.');
      }
      client.invalidateQueries({ queryKey: ['posts'] });
      if (type === 'delete') navigation.popToTop();
    },
    onSettled: () => { writing.current = false; },
  });

  const run = (type, extra = {}) => {
    if (!signedIn) return navigation.navigate('Login');
    if (writing.current) return;
    if (['comment', 'edit-comment', 'report'].includes(type)) Keyboard.dismiss();
    writing.current = true;
    setFeedback('');
    action.mutate({ type, ...extra });
  };

  function openReport(type, targetId) {
    if (!signedIn) return navigation.navigate('Login');
    action.reset();
    setFeedback('');
    setCategory('other');
    setReason('');
    setReport({ type, id: targetId });
  }

  const back = () =>
    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs', { screen: 'CommunityTab' });

  const commentItems = listOf(comments.data);
  const totalComments = Math.max(Number(post?.commentCount) || 0, commentItems.length);
  const validPost = post && (post.canEdit || !isDemo(post));

  const showComments = () => {
    if (commentsY.current != null) {
      scroll.current?.scrollTo?.({ y: commentsY.current, animated: !initialComments.current });
    }
  };

  const reportForm = signedIn && report && (
    <View style={[ui.card, { borderColor: c.errorBorder }]}>
      <SectionHeader
        title={report.type === 'comment' ? 'Báo cáo bình luận' : 'Báo cáo bài viết'}
        actionLabel="Đóng"
        onAction={() => { if (!action.isPending) setReport(null); }}
      />
      <View style={[ui.row, { flexWrap: 'wrap' }]}>
        {[
          ['spam', 'Spam'],
          ['offensive', 'Xúc phạm'],
          ['inappropriate', 'Không phù hợp'],
          ['nutrition_misinformation', 'Sai lệch dinh dưỡng'],
          ['other', 'Khác'],
        ].map(([key, label]) => (
          <Chip
            key={key}
            label={label}
            selected={category === key}
            onPress={() => setCategory(key)}
          />
        ))}
      </View>
      <Field
        label="Mô tả thêm (tùy chọn)"
        multiline
        maxLength={1000}
        value={reason}
        onChangeText={setReason}
      />
      {action.variables?.type === 'report' ? <Notice error>{action.error?.message}</Notice> : null}
      <Button
        title="Gửi báo cáo"
        variant="danger"
        loading={action.isPending && action.variables?.type === 'report'}
        onPress={() => run('report')}
      />
    </View>

  );

  return (
    <Page
      ref={scroll}
      title="Bài viết"
      back={back}
      keyboard
      action={
        validPost ? (
          <View style={ui.row}>
            {post.canEdit ? (
              <IconButton
                label="Chỉnh sửa bài viết"
                icon={PenLine}
                tone="plain"
                disabled={action.isPending}
                onPress={() => navigation.navigate('CreatePost', { postId: id })}
              />
            ) : null}
            {post.canDelete ? (
              <IconButton
                label="Xóa bài viết"
                icon={Trash2}
                tone="plain"
                disabled={action.isPending}
                onPress={() =>
                  Alert.alert('Xóa bài viết?', 'Bài viết và toàn bộ bình luận sẽ bị xóa vĩnh viễn.', [
                    { text: 'Hủy', style: 'cancel' },
                    { text: 'Xóa bài', style: 'destructive', onPress: () => run('delete') },
                  ])
                }
              />
            ) : null}
            {published && !post.canEdit ? (
              <IconButton
                label={report ? 'Đóng báo cáo' : 'Báo cáo bài viết'}
                icon={Flag}
                tone={report ? 'soft' : 'plain'}
                disabled={action.isPending}
                onPress={() => report ? setReport(null) : openReport('post', id)}
              />
            ) : null}
          </View>
        ) : null
      }
    >
      {!id ? (
        <Empty title="Thiếu mã bài viết" />
      ) : [403, 404].includes(query.error?.status) ? (
        <Empty title="Không xem được bài viết" detail="Bài viết không còn công khai hoặc bạn chưa có quyền xem.">
          <Button title="Quay lại" variant="secondary" onPress={back} />
        </Empty>
      ) : (
        <QueryState query={query} skeletonCount={2}>
          {!validPost ? (
            <Empty title="Bài viết chưa khả dụng" detail="Bài viết có thể đang chờ duyệt hoặc đã được gỡ." />
          ) : (
            <>
              <View style={s.authorRow}>
                  <Avatar name={post.authorName} size={36} tone="terracotta" />
                  <View style={ui.fill}>
                    <Text style={ui.label}>{post.authorName || 'Thành viên VeggieAI'}</Text>
                    <Text style={ui.small}>{formatPostDate(post.createdAt)}</Text>
                  </View>
              </View>

              {(() => {
                const rawBody = post.content || post.videoSummary || '';
                const firstLine = rawBody.trim().split(/\r?\n/)[0] || '';
                const truncatedTitle = firstLine.length > 200 && firstLine.slice(0, 200) === post.title;
                const body = truncatedTitle ? rawBody : stripDuplicateHeading(rawBody, post.title);
                const fold = body.length > 520 || body.split('\n').length > 9;
                return (
                  <>
                    {post.title && !truncatedTitle && !(post.communityRecipe?.status === 'ready' && post.communityRecipe.title === post.title) ? (
                      <Text accessibilityRole="header" style={ui.h2}>{post.title}</Text>
                    ) : null}

                    {!published ? (
                      <Notice warning>
                        {postStatus(post)}
                        {post.moderation?.note ? '\n' + post.moderation.note : ''}
                      </Notice>
                    ) : null}

                    <PostRecipe key={post.id} recipe={post.communityRecipe} initial={!!route.params?.recipe}
                      save={published ? () => run('save-recipe') : null} busy={action.isPending}
                      error={action.variables?.type === 'save-recipe' && action.error} />
                    <PostMedia key={post.mediaUrl} value={post.mediaUrl} video={post.postType === 'video'} />
                    {body ? (
                      <View style={s.articleBody}>
                        {fold && !full ? <Text style={{ color: c.ink, fontSize: 16, lineHeight: 24 }} numberOfLines={6}>{body}</Text>
                          : <Readable content={body} />}
                        {fold && <Pressable accessibilityRole="button" accessibilityState={{ expanded: full }}
                          style={ui.linkBtn} onPress={() => setExpandedId(full ? null : id)}>
                          <Text style={ui.linkText}>{full ? 'Thu gọn' : 'Xem toàn bộ bài viết'}</Text>
                        </Pressable>}
                      </View>
                    ) : null}
                  </>
                );
              })()}



              {post.recipeId && post.recipeTitle ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('RecipePreview', { recipeId: post.recipeId })}
                  style={({ pressed }) => [s.recipeAttach, pressed && { opacity: 0.82 }]}
                >
                  <BookOpen size={19} color={c.terracotta} strokeWidth={1.9} />
                  <View style={ui.fill}>
                    <Text style={s.recipeAttachTitle} numberOfLines={2}>
                      {post.recipeTitle}
                    </Text>
                  </View>
                  <ArrowUpRight size={18} color={c.terracotta} />
                </Pressable>
              ) : null}

              {['like', 'delete'].includes(action.variables?.type) ? <Notice error>{action.error?.message}</Notice> : null}
              {action.variables?.type === 'report' && report == null ? <Notice success>{feedback}</Notice> : null}

              {published && (
                <>
                  <View style={s.voteBar}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${post.myVote === 1 ? 'Bỏ thích' : 'Thích'}, ${post.likeCount ?? post.score ?? 0} ${post.likeCount == null ? 'điểm hữu ích' : 'lượt thích'}`}
                      accessibilityState={{ selected: post.myVote === 1 }}
                      disabled={action.isPending}
                      onPress={() => run('like')}
                      style={[s.votePill, post.myVote === 1 && s.votePillActive]}
                    >
                      <Heart size={18} color={c.terracotta} fill={post.myVote === 1 ? c.terracotta : 'none'} />
                      <Text style={s.voteText}>{post.myVote === 1 ? 'Đã thích' : 'Thích'} · {post.likeCount ?? post.score ?? 0}</Text>
                    </Pressable>

                    <Pressable accessibilityRole="button" onPress={showComments} style={[ui.row, s.commentShortcut]}>
                      <MessageCircle size={16} color={c.muted} />
                      <Text style={ui.label}>{totalComments} bình luận</Text>
                    </Pressable>
                  </View>

                  {report?.type === 'post' ? reportForm : null}

                  <View style={s.comments} onLayout={({ nativeEvent }) => {
                    commentsY.current = nativeEvent.layout.y;
                    if (initialComments.current) {
                      showComments();
                      initialComments.current = false;
                    }
                  }}>
                    <SectionHeader title="Bình luận" count={`${totalComments}`} />

                    {signedIn ? (
                      <View style={s.commentComposer}>
                        <TextInput
                          accessibilityLabel="Viết bình luận"
                          placeholder="Chia sẻ cảm nhận hoặc mẹo nấu của bạn…"
                          placeholderTextColor={c.subtle}
                          multiline
                          maxLength={2000}
                          value={comment}
                          onChangeText={setComment}
                          editable={!action.isPending}
                          selectionColor={c.terracotta}
                          style={s.commentInput}
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Gửi bình luận"
                          disabled={!comment.trim() || action.isPending}
                          onPress={() => run('comment')}
                          style={[
                            s.commentSend,
                            (!comment.trim() || action.isPending) && { opacity: 0.38 },
                          ]}
                        >
                          <Send size={16} color="#FFFEFA" strokeWidth={2} />
                        </Pressable>
                      </View>
                    ) : (
                      <Button
                        title="Đăng nhập để tham gia thảo luận"
                        variant="outline"
                        onPress={() => navigation.navigate('Login')}
                      />
                    )}

                    {['comment', 'edit-comment', 'delete-comment'].includes(action.variables?.type) ? (
                      <>
                        <Notice error>{action.error?.message}</Notice>
                        <Notice success>{feedback}</Notice>
                      </>
                    ) : null}
                    <QueryState query={comments}>
                      {!commentItems.length ? (
                        <Text style={[ui.small, { paddingVertical: 6 }]}>
                          Chưa có bình luận.
                        </Text>
                      ) : (
                        <View style={{ gap: 12, paddingTop: 4 }}>
                          {commentItems.map((entry, idx) => (
                            <View
                              key={entry.id}
                              style={[s.commentItem, idx === commentItems.length - 1 && { borderBottomWidth: 0 }]}
                            >
                              <Avatar name={entry.authorName} size={30} tone="paper" />
                              <View style={[ui.fill, { gap: 3 }]}>
                                <View style={[ui.between, { flexWrap: 'wrap' }]}>
                                  <Text style={ui.label}>{entry.authorName}</Text>
                                  <Text style={ui.small}>{formatPostDate(entry.createdAt)}</Text>
                                </View>
                                {signedIn && editing?.id === entry.id ? (
                                  <View style={{ gap: 6 }}>
                                    <Field label="Sửa bình luận" multiline maxLength={2000}
                                      value={editing.content} editable={!action.isPending}
                                      onChangeText={content => setEditing({ ...editing, content })} />
                                    <View style={ui.row}>
                                      <Button title="Hủy" size="sm" variant="ghost" disabled={action.isPending} onPress={() => setEditing(null)} />
                                      <Button title="Lưu" size="sm" disabled={!editing.content.trim() || action.isPending} onPress={() => run('edit-comment')} />
                                    </View>
                                  </View>
                                ) : (
                                  <View style={{ gap: 4 }}>
                                    <Text style={s.commentBody}>{entry.content}</Text>
                                    {signedIn && <View style={[ui.row, { flexWrap: 'wrap' }]}>
                                      {entry.canEdit ? <Button title="Sửa" variant="ghost" size="sm" disabled={action.isPending}
                                        onPress={() => setEditing({ id: entry.id, content: entry.content })} /> : null}
                                      {entry.canDelete ? <Button title="Xóa" variant="ghost" size="sm" disabled={action.isPending}
                                        onPress={() => Alert.alert('Xóa bình luận?', 'Bình luận sẽ được gỡ khỏi bài viết.', [
                                          { text: 'Hủy', style: 'cancel' },
                                          { text: 'Xóa', style: 'destructive', onPress: () => run('delete-comment', { entryId: entry.id }) },
                                        ])} /> : null}
                                      {!entry.canEdit && !entry.canDelete ? <Button title="Báo cáo" variant="ghost" size="sm" disabled={action.isPending}
                                        onPress={() => openReport('comment', entry.id)} /> : null}
                                    </View>}
                                  </View>
                                )}
                                {report?.type === 'comment' && report.id === entry.id ? reportForm : null}
                              </View>
                            </View>
                          ))}
                        </View>
                      )}

                      {(page > 1 || page < (comments.data?.totalPages || 1)) && (
                        <View style={ui.between}>
                          <Button
                            title="Trước"
                            variant="outline"
                            size="sm"
                            disabled={page === 1}
                            onPress={() => setPage(page - 1)}
                          />
                          <Text style={ui.small}>
                            Trang {page} / {comments.data?.totalPages || 1}
                          </Text>
                          <Button
                            title="Sau"
                            variant="outline"
                            size="sm"
                            disabled={page >= (comments.data?.totalPages || 1)}
                            onPress={() => setPage(page + 1)}
                          />
                        </View>
                      )}
                    </QueryState>
                  </View>
                </>
              )}
            </>
          )}
        </QueryState>
      )}
    </Page>
  );
}

const s = StyleSheet.create({
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  articleBody: {
    paddingVertical: 4,
  },
  recipeAttach: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: r.md,
    borderLeftWidth: 3,
    borderLeftColor: c.terracotta,
    backgroundColor: c.surfaceElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  recipeAttachTitle: {
    ...type.item,
    fontFamily: font.serifBold,
    color: c.ink,
    includeFontPadding: false,
  },
  voteBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 6,
  },
  votePill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    borderRadius: r.pill,
    borderWidth: 1,
    borderColor: c.lineStrong,
    backgroundColor: c.surface,
  },
  votePillActive: {
    backgroundColor: c.terracottaSoft,
    borderColor: c.terracottaSoft,
  },
  voteText: {
    ...type.caption,
    fontFamily: font.medium,
    color: c.ink,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  commentShortcut: { marginLeft: 'auto', minHeight: 44, paddingHorizontal: 8 },
  comments: { gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line },
  commentComposer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 7,
    paddingLeft: 13,
    borderRadius: r.lg,
    borderWidth: 1,
    borderColor: c.lineStrong,
    backgroundColor: c.surfaceElevated,
  },
  commentInput: {
    ...type.body,
    flex: 1,
    minHeight: 38,
    maxHeight: 110,
    color: c.ink,
    paddingVertical: 6,
    textAlignVertical: 'center',
    includeFontPadding: false,
    outlineStyle: 'none',
  },
  commentSend: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.terracotta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  commentBody: {
    ...type.body,
    color: c.inkSoft,
    includeFontPadding: false,
  },
});

function PostRecipe({ recipe, initial, save, busy, error }) {
  const [expanded, setExpanded] = useState(initial);
  if (recipe?.status === 'pending') return <Text style={ui.small}>Đang đọc nguyên liệu và cách làm…</Text>;
  if (recipe?.status === 'failed') return <Text style={ui.small}>Chưa tách được công thức. Bạn vẫn có thể xem bài gốc.</Text>;
  if (recipe?.status !== 'ready') return null;
  const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients.filter(row => row?.name) : [];
  const steps = Array.isArray(recipe.steps) ? recipe.steps.filter(step => typeof step === 'string' && step.trim()) : [];
  if (!ingredients.length && !steps.length) return null;
  const info = [recipe.servings > 1 && recipe.servings + ' phần', recipe.cookMinutes > 0 && recipe.cookMinutes + ' phút',
    ingredients.length && ingredients.length + ' nguyên liệu', steps.length && steps.length + ' bước'].filter(Boolean);
  return (
    <View style={[ui.card, { gap: 12, backgroundColor: c.surfaceMuted }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => setExpanded(value => !value)} style={ui.between}>
        <BookOpen size={20} color={c.primary} />
        <View style={ui.fill}>
          <Text style={ui.small}>Công thức trong bài</Text>
          {!!recipe.title && <Text style={ui.h3}>{recipe.title}</Text>}
          <Text style={ui.small}>{info.join(' · ')}</Text>
        </View>
        <Text style={ui.linkText}>{expanded ? 'Thu gọn' : 'Mở'}</Text>
      </Pressable>
      {expanded && <>
        {!!recipe.summary && <Text style={ui.small}>{recipe.summary}</Text>}
        {save && <Button variant="outline" size="sm" title={recipe.saved ? 'Bỏ lưu công thức' : 'Lưu công thức'}
          onPress={save} disabled={busy} />}
        {error && <Notice error>Chưa cập nhật được món đã lưu. Hãy thử lại.</Notice>}
        {!!ingredients.length && <Text style={ui.label}>Nguyên liệu</Text>}
        {ingredients.map((item, i) => <View key={i} style={ui.between}>
          <Text style={[ui.fill, { color: c.ink, fontSize: 15 }]}>{item.name}</Text>
          {!!item.amount && <Text style={[ui.label, { maxWidth: '46%', textAlign: 'right', fontSize: 14 }]}>{item.amount}</Text>}
        </View>)}
        {!!steps.length && <Text style={ui.label}>Cách làm</Text>}
        {steps.map((step, i) => <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
          <Text style={ui.linkText}>{i + 1}.</Text>
          <Text style={[ui.fill, { color: c.ink, fontSize: 16, lineHeight: 24 }]}>{step}</Text>
        </View>)}
      </>}
    </View>
  );
}
