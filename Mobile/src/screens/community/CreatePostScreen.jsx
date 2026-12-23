import { youtubeId } from '../ai/chatMedia.mjs';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { BookOpen, Clock3, Film, ImagePlus, Link2, Send, X } from 'lucide-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { communityService } from '../../api/services/communityService';
import { recipeService } from '../../api/services/recipeService';
import { useAuthStore } from '../../store/useAuthStore';
import {
  Avatar, Empty, Field, Notice, Page, QueryState, RowLink, SearchBar, SegmentedControl, ui,
} from '../../components/ui/Kit';
import { Button } from '../../components/ui/Button';
import { PostMedia } from './PostMedia';
import { c, r, type } from '../../styles/theme';
import { fold, isDemo, listOf } from '../../styles/content.mjs';

export function CreatePostScreen({ navigation, route }) {
  const id = route.params?.postId;
  const existing = useQuery({
    queryKey: ['post', id],
    queryFn: ({ signal }) => communityService.getPostById(id, signal),
    enabled: !!id,
  });
  const [submitting, setSubmitting] = useState(false);

  return (
    <Page title={id ? 'Chỉnh sửa bài' : 'Tạo bài viết'} back={() => { if (!submitting) navigation.goBack(); }} keyboard>
      {id ? (
        <QueryState query={existing} skeletonCount={2}>
          {existing.data?.canEdit ? (
            <Composer key={id} post={existing.data} navigation={navigation} setSubmitting={setSubmitting} />
          ) : (
            <Empty title="Bạn không có quyền chỉnh sửa bài viết này" />
          )}
        </QueryState>
      ) : (
        <Composer tool={route.params?.tool} navigation={navigation} setSubmitting={setSubmitting} />
      )}
    </Page>
  );
}

function Composer({ post, tool, navigation, setSubmitting }) {
  const client = useQueryClient();
  const user = useAuthStore(state => state.user);
  const author = user?.displayName || user?.name || 'Bạn';
  const [postType, setType] = useState(post?.postType || 'blog');
  const [content, setContent] = useState(post?.content || '');
  const [media, setMedia] = useState(post?.mediaUrl || '');
  const [attachment, setAttachment] = useState(null);
  const [showLink, setShowLink] = useState(false);
  const [recipe, setRecipe] = useState(post?.recipeId ? { id: post.recipeId, title: post.recipeTitle } : null);
  const [picking, setPicking] = useState(tool === 'recipe');
  const [filter, setFilter] = useState('');
  const [fileError, setFileError] = useState('');
  const [saved, setSaved] = useState(null);
  const uploaded = useRef(null);
  const openingPicker = useRef(false);
  const submitLock = useRef(false);
  const [stage, setStage] = useState('');
  const [choosingMedia, setChoosingMedia] = useState(false);

  const recipes = useQuery({
    queryKey: ['recipes'],
    queryFn: ({ signal }) => recipeService.getRecipes(signal),
    enabled: picking,
  });
  const choices = listOf(recipes.data)
    .filter(item => item.status === 'published' && !isDemo(item) && fold(item.title).includes(fold(filter)))
    .slice(0, 6);

  const mutation = useMutation({
    mutationFn: async () => {
      const text = content.trim();
      let mediaUrl = media.trim();
      let type = !mediaUrl ? 'blog' : youtubeId(mediaUrl) || /\.(mp4|mov|webm|m4v)(?:[?#]|$)/i.test(mediaUrl) ? 'video' : postType;
      if (mediaUrl && mediaUrl !== post?.mediaUrl) {
        let valid = false;
        try {
          const url = new URL(mediaUrl);
          valid = url.protocol === 'https:' && !url.username && !url.password && !/\s/.test(mediaUrl);
        } catch { /* Invalid URL. */ }
        if (!valid) throw new Error('Nhập liên kết HTTPS hợp lệ cho ảnh hoặc video.');
      }

      if (attachment) {
        if (uploaded.current?.asset !== attachment) {
          setStage('Đang tải tệp…');
          uploaded.current = { asset: attachment, result: await communityService.uploadPostMedia(attachment) };
        }
        mediaUrl = uploaded.current.result.url;
        type = uploaded.current.result.kind === 'video' ? 'video' : 'blog';
      }
      if (!text && !mediaUrl) throw new Error('Viết nội dung hoặc đính kèm ảnh, video.');
      const firstLine = text.split('\n')[0].slice(0, 200);
      const oldFirstLine = post?.content?.trim().split('\n')[0].slice(0, 200);
      const body = {
        title: (post?.title && post.title !== oldFirstLine ? post.title : firstLine) ||
          (type === 'video' ? 'Video chia sẻ' : 'Ảnh chia sẻ'),
        content: text || null,
        mediaUrl: mediaUrl || null,
        recipeId: recipe?.id ?? null,
        postType: type,
      };
      setStage('Đang gửi bài…');
      const result = await (post ? communityService.updatePost(post.id, body) : communityService.createPost(body));
      if (!result?.id) throw new Error('Chưa xác nhận được bài viết đã gửi. Kiểm tra mục Bài của tôi.');
      return result;
    },
    onMutate: () => { setSubmitting(true); setStage('Đang chuẩn bị…'); },
    onSettled: () => {
      submitLock.current = false;
      setSubmitting(false);
    },
    onSuccess: result => {
      client.setQueryData(['post', result.id], result);
      client.invalidateQueries({ queryKey: ['posts'] });
      setSaved(result);
    },
  });
  const busy = mutation.isPending;
  const dirty = !!attachment || content !== (post?.content || '') || media !== (post?.mediaUrl || '') ||
    postType !== (post?.postType || 'blog') || (recipe?.id ?? null) !== (post?.recipeId ?? null);
  usePreventRemove(!saved && (busy || dirty), ({ data }) => {
    if (busy) return;
    if (Platform.OS === 'web') {
      if (globalThis.confirm('Bỏ bản nháp này?')) navigation.dispatch(data.action);
      return;
    }
    Alert.alert('Bỏ bản nháp này?', 'Nội dung đang soạn sẽ bị mất.', [
      { text: 'Tiếp tục soạn', style: 'cancel' },
      { text: 'Bỏ bản nháp', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  function acceptMedia(asset) {
    const video = asset.type === 'video';
    const max = (video ? 50 : 8) * 1024 ** 2;
    if (!asset.uri || asset.fileSize === 0 || asset.fileSize > max) {
      setFileError(video ? 'Chọn video có dung lượng tối đa 50 MB.' : 'Chọn ảnh có dung lượng tối đa 8 MB.');
      return;
    }
    setAttachment(asset);
    setMedia('');
    setShowLink(false);
    uploaded.current = null;
  }

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let mounted = true;
    ImagePicker.getPendingResultAsync().then(raw => {
      if (!mounted) return;
      const result = Array.isArray(raw) ? raw[0] : raw;
      if (result?.assets?.[0]) acceptMedia(result.assets[0]);
      if (result?.code) setFileError('Chưa khôi phục được tệp đã chọn. Hãy chọn lại.');
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  async function pickAttachment() {
    if (openingPicker.current || busy) return;
    Keyboard.dismiss();
    openingPicker.current = true;
    setChoosingMedia(true);
    setFileError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'], allowsEditing: false, quality: 0.82,
      });
      if (!result.canceled && result.assets?.[0]) acceptMedia(result.assets[0]);
    } catch {
      setFileError('Chưa mở được thư viện ảnh và video. Hãy thử lại.');
    } finally {
      openingPicker.current = false;
      setChoosingMedia(false);
    }
  }

  if (saved) {
    const published = saved.status === 'published';
    return (
      <View style={[ui.card, s.success]} accessibilityLiveRegion="polite">
        <View style={s.statusIcon}><Clock3 size={26} color={c.primary} /></View>
        <Text accessibilityRole="header" style={ui.h2}>{published ? 'Đã đăng bài' : 'Đã gửi duyệt'}</Text>
        <Text style={[ui.body, s.center]}>{published ? 'Bài đã xuất hiện trên bảng tin.' : 'Bài sẽ xuất hiện trên bảng tin sau khi được duyệt.'}</Text>
        {uploaded.current?.result.durable === false ? (
          <Notice warning>Máy chủ hiện lưu tệp tạm thời; tệp có thể mất sau lần cập nhật máy chủ.</Notice>
        ) : null}
        <Button title="Bài của tôi" onPress={() => navigation.popTo('MainTabs', {
          screen: 'CommunityTab', params: { showMyPostsAt: Date.now() },
        })} />
        <Button title="Xem bài" variant="outline" onPress={() => navigation.replace('PostDetail', { postId: saved.id })} />
      </View>
    );
  }

  return (
    <>
      <View style={ui.card}>
        <View style={ui.row}>
          <Avatar name={author} size={42} tone="paper" />
          <View style={ui.fill}>
            <Text style={ui.label}>{author}</Text>
            <Text style={ui.small}>Bài sẽ hiển thị sau khi duyệt</Text>
          </View>
        </View>
        {tool === 'file' && !attachment && !media.trim() && !showLink ? (
          <Button title="Chọn ảnh hoặc video từ máy" icon={ImagePlus} variant="outline" disabled={busy} onPress={pickAttachment} />
        ) : null}
        <TextInput
          accessibilityLabel="Nội dung bài viết"
          placeholder="Bạn muốn chia sẻ gì?"
          placeholderTextColor={c.muted}
          multiline
          maxLength={20000}
          value={content}
          onChangeText={setContent}
          editable={!busy}
          style={s.input}
        />
        {attachment || (media.trim() && !showLink) ? (
          <View style={s.attachment}>
            {attachment ? (
              attachment.type === 'video' ? <View style={ui.row}>
                <Film size={20} color={c.primary} /><Text numberOfLines={1} style={[ui.label, ui.fill]}>{attachment.fileName || 'Video đã chọn'}</Text>
              </View> : <Image accessibilityLabel="Xem trước ảnh" source={{ uri: attachment.uri }} style={s.preview} />
            ) : <PostMedia key={media} value={media} video={postType === 'video'} height={156} />}
            <Pressable accessibilityRole="button" accessibilityLabel="Bỏ tệp đính kèm" disabled={busy}
              style={s.close} onPress={() => { setAttachment(null); setMedia(''); uploaded.current = null; }}>
              <X size={18} color={c.ink} />
            </Pressable>
          </View>
        ) : null}
        {showLink ? (
          <>
            <Field label="Liên kết ảnh hoặc video" autoCapitalize="none" keyboardType="url" placeholder="https://…"
              maxLength={500} value={media} onChangeText={setMedia} editable={!busy} />
            <SegmentedControl options={[[ 'blog', 'Ảnh' ], [ 'video', 'Video' ]]} value={postType} onChange={setType} disabled={busy} />
          </>
        ) : null}
        {recipe ? (
          <View style={s.attachedChip}>
            <BookOpen size={18} color={c.primary} />
            <Text style={[ui.label, ui.fill]} numberOfLines={2}>{recipe.title || 'Công thức đã gắn'}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Bỏ công thức" disabled={busy} style={s.iconButton} onPress={() => setRecipe(null)}>
              <X size={17} color={c.ink} />
            </Pressable>
          </View>
        ) : null}
        <View style={s.tools}>
          <Button title="Ảnh/clip" accessibilityLabel="Thêm ảnh hoặc video" icon={ImagePlus}
            variant="ghost" size="sm" style={s.toolButton} disabled={busy} onPress={pickAttachment} />
          <Button title="Liên kết" accessibilityLabel="Thêm liên kết" icon={Link2}
            variant="ghost" size="sm" style={s.toolButton} disabled={busy || !!attachment} onPress={() => setShowLink(!showLink)} />
          <Button title="Gắn món" accessibilityLabel="Gắn công thức" icon={BookOpen}
            variant="ghost" size="sm" style={s.toolButton} disabled={busy} onPress={() => setPicking(!picking)} />
        </View>
        {picking ? (
          <View style={s.pickerBox}>
            <SearchBar label="Tìm công thức đính kèm" placeholder="Tìm công thức đã duyệt…" value={filter} onChangeText={setFilter} />
            <QueryState query={recipes}>
              {choices.length ? choices.map((item, idx) => (
                <RowLink key={item.id} border={idx < choices.length - 1} label={item.title} onPress={() => {
                  if (busy) return;
                  const numericId = Number(String(item.id).replace(/^r/i, ''));
                  if (Number.isInteger(numericId) && numericId > 0 && numericId <= 2147483647) {
                    setRecipe({ id: numericId, title: item.title });
                    setPicking(false);
                  }
                }} />
              )) : <Text style={ui.small}>Chưa có công thức phù hợp.</Text>}
            </QueryState>
          </View>
        ) : null}
      </View>
      {busy ? <Text accessibilityLiveRegion="polite" style={ui.small}>{stage}</Text> : null}
      <Notice error>{fileError || mutation.error?.message}</Notice>
      <Button title={post ? 'Lưu và gửi duyệt lại' : 'Gửi duyệt'} icon={Send} loading={busy}
        disabled={busy || choosingMedia || (!content.trim() && !media.trim() && !attachment)}
        onPress={() => {
          if (submitLock.current) return;
          Keyboard.dismiss();
          submitLock.current = true;
          mutation.mutate();
        }} />
    </>
  );
}

const s = StyleSheet.create({
  input: { minHeight: 112, ...type.body, textAlignVertical: 'top', color: c.ink, paddingVertical: 8 },
  attachment: { padding: 8, paddingRight: 48, backgroundColor: c.surfaceMuted, borderRadius: r.md },
  preview: { width: '100%', height: 156, borderRadius: r.sm, resizeMode: 'contain' },
  iconButton: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  close: { position: 'absolute', right: 4, top: 4, width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  attachedChip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, borderRadius: r.md, backgroundColor: c.primarySoft },
  pickerBox: { gap: 8, padding: 12, borderRadius: r.md, backgroundColor: c.background },
  tools: { flexDirection: 'row', alignItems: 'stretch', gap: 4, paddingTop: 6, borderTopWidth: 1, borderTopColor: c.line },
  toolButton: { flex: 1, minWidth: 0, minHeight: 56, flexDirection: 'column', paddingHorizontal: 0, gap: 4 },
  success: { alignItems: 'stretch', padding: 20 },
  statusIcon: { backgroundColor: c.primaryLight, alignSelf: 'flex-start', padding: 12, borderRadius: r.pill },
  center: { marginBottom: 4 },
});
