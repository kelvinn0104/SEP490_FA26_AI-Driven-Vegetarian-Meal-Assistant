import { useChatVoice } from './useChatVoice';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  BackHandler, Linking,
  FlatList,
  Image,
  Keyboard,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Mic, Volume2, CircleStop,
  ArrowRight,
  ArrowDown,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  CalendarDays,
  Camera,
  Images,
  Play,
  HeartPulse,
  History,
  MessageCircle,
  Plus,
  ScanLine,
  Send,
  X,
} from 'lucide-react-native';
import { useIsFocused } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { VideoAnswer, ScanReview, SentPhoto, rememberScan } from './ChatMedia';
import { chatError, photoError, scanChoices, videoUrl, youtubeId } from './chatMedia.mjs';
import { scanService } from '../../api/services/scanService';
import { chatService } from '../../api/services/chatService';
import { mealPlanService } from '../../api/services/mealPlanService';
import { useAuthStore } from '../../store/useAuthStore';
import {
  Empty,
  Frame,
  GuestGate,
  Notice,
  Page,
  Pending,
  QueryState,
  RowLink,
  Sheet,
  ui,
} from '../../components/ui/Kit';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/Header';
import { BowlChopsticksIcon } from '../../components/ui/Gauges';
import { Readable } from '../../components/ui/Readable';
import { Veggie } from '../../components/ui/Veggie';
import { c, font, r, sh, type } from '../../styles/theme';
import { chatContent, chatUnavailable, formatPostDate, listOf, planDisplayStatus, planQuestion, shortDate, validDate } from '../../styles/content.mjs';

const LIMIT = 2000;
const scanFooter = '\n\nNguyên liệu đã xác nhận từ ảnh: ';
const sourcesFooter = '\n\n**Nguồn tham khảo:**\n';

export function ChatbotScreen(props) {
  const signedIn = useAuthStore(state => !!state.token);
  if (!signedIn) {
    return (
      <Page title="Trợ lý bếp" tab>
        <GuestGate
          navigation={props.navigation}
          icon={BowlChopsticksIcon}
          title="Hỏi trợ lý bếp"
          detail="Đăng nhập để hỏi cách nấu và lưu cuộc trò chuyện."
        />
      </Page>
    );
  }
  return <Chat {...props} />;
}

const starterPrompts = [
  ['Chọn một món ngẫu nhiên', 'Chọn một món ngẫu nhiên cho tôi'],
  ['Thực đơn hôm nay', 'Thực đơn hôm nay có món gì?'],
  ['Xem hồ sơ sức khỏe', 'Hồ sơ sức khỏe của tôi có gì?'],
];

function Chat({ navigation, route }) {
  const client = useQueryClient();
  const focused = useIsFocused();
  const list = useRef(null);
  const input = useRef(null);
  const atBottom = useRef(true);
  const sending = useRef(false);
  const unsettled = useRef(new Map());

  const [session, setSession] = useState(null);
  const [planId, setPlanId] = useState(null);
  const [linkedDate, setLinkedDate] = useState(null);
  const [showPlans, setShowPlans] = useState(false);
  const [readAbove, setReadAbove] = useState(false);
  const [history, setHistory] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [attachments, setAttachments] = useState({});

  const [tools, setTools] = useState(false);
  const [videoMode, setVideoMode] = useState(false);
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [scanResult, setScanResult] = useState(null);
  const [selected, setSelected] = useState([]);
  const [mediaError, setMediaError] = useState('');
  const [processing, setProcessing] = useState('');
  const mediaLock = useRef(false);
  const key = session ?? 'new';
  const draft = drafts[key] || '';
  const attachment = attachments[key];
  const videoId = youtubeId(draft);
  const content = chatContent(draft, attachment);
  const maxQuestion = Math.max(0, LIMIT - (attachment ? chatContent('x', attachment).length - 1 : 0));
  const canFit = content.length <= LIMIT;

  const sessions = useQuery({
    queryKey: ['chat-sessions'],
    queryFn: ({ signal }) => chatService.getSessions(signal),
    enabled: history && focused,
  });
  const plans = useQuery({
    queryKey: ['plan-history', 1],
    queryFn: ({ signal }) => mealPlanService.getHistory(1, signal),
    enabled: showPlans && focused,
  });

  const transcript = useQuery({
    queryKey: ['chat', session],
    queryFn: ({ signal }) => chatService.getMessages(session, signal),
    enabled: !!session && focused && !history,
    staleTime: 30000,
    refetchOnWindowFocus: !sending.current,
  });

  const messages = useMemo(() => listOf(transcript.data).filter(
    message => message.sender === 'user' || !chatUnavailable(message.content)
  ), [transcript.data]);

  useEffect(() => {
    if (!history || !focused) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setHistory(false);
      return true;
    });
    return () => listener.remove();
  }, [history, focused]);

  useEffect(() => {
    if (!focused || history) return;
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      if (atBottom.current) {
        setTimeout(() => list.current?.scrollToEnd({ animated: true }), 40);
      }
    });
    return () => sub.remove();
  }, [focused, history]);

  const send = useMutation({
    mutationFn: async ({ text, original, scan, id, linkedPlan }) => {
      if (!id) {
        id = (await chatService.createSession(linkedPlan))?.id;
        if (!id) throw new Error('Chưa tạo được cuộc trò chuyện.');
        client.setQueryData(['chat', id], []);
        setDrafts(previous => ({ ...previous, [id]: original, new: '' }));
        setAttachments(previous => ({ ...previous, [id]: scan, new: undefined }));
        setSession(id);
      }

      const chatKey = ['chat', id];
      await client.cancelQueries({ queryKey: chatKey });
      const previousSend = unsettled.current.get(id);
      if (previousSend?.text === text) {
        const saved = listOf(await chatService.getMessages(id));
        const index = saved.findIndex(
          message =>
            message.sender === 'user' && message.content === text && !previousSend.before.has(message.id)
        );
        if (index >= 0) {
          const next = saved[index + 1];
          client.setQueryData(chatKey, saved);
          if (!next) throw { friendly: 'Câu hỏi đã được nhận. Thử lại sau để tải câu trả lời.' };
          if (next.sender === 'ai' && !chatUnavailable(next.content)) return { id, saved, messageId: saved[index].id };
        }
      }

      const before = new Set(listOf(client.getQueryData(chatKey)).map(message => message.id));
      unsettled.current.set(id, { text, before });
      try {
        const reply = await chatService.sendMessage(id, text);
        if (!reply?.userMessage || chatUnavailable(reply.aiMessage?.content)) {
          throw { friendly: 'Trợ lý chưa phản hồi. Bạn có thể gửi lại câu hỏi.' };
        }
        return { id, reply };
      } catch (error) {
        if (error.status >= 400 && error.status < 500 && error.status !== 408) unsettled.current.delete(id);
        throw error;
      }
    },
    onSuccess: ({ id, reply, saved, messageId }, { scan }) => {
      rememberScan(reply?.userMessage?.id || messageId, scan?.id);
      setVideoMode(false);
      if (reply) {
        client.setQueryData(['chat', id], previous => [
          ...listOf(previous).filter(
            message => message.id !== reply.userMessage.id && message.id !== reply.aiMessage.id
          ),
          { ...reply.userMessage, scan: scan?.result },
          { ...reply.aiMessage, citations: reply.aiMessage.citations ?? reply.citations },
        ]);
      } else {
        client.setQueryData(['chat', id], saved);
      }
      unsettled.current.delete(id);
      if (reply?.aiMessage?.videoRecipe || (reply?.aiMessage?.content ?? saved?.at(-1)?.content ?? '').length > 650) {
        atBottom.current = false;
        setReadAbove(true);
      }
      setDrafts(previous => ({ ...previous, [id]: '' }));
      setAttachments(previous => ({ ...previous, [id]: undefined }));
    },
    onSettled: () => {
      sending.current = false;
      client.invalidateQueries({ queryKey: ['chat-sessions'] });
    },
  });


  const voice = useChatVoice(key, focused && !history && !tools && !showPlans, setDrafts, maxQuestion);
  const busy = send.isPending || !!processing;
  function clearPhoto() {
    setPhoto(null);
    setScanResult(null);
    setSelected([]);
    setMediaError('');
  }

  async function pickPhoto(camera) {
    if (mediaLock.current || sending.current) return;
    setTools(false);
    Keyboard.dismiss();
    mediaLock.current = true;
    setCameraBlocked(false);
    setProcessing('Đang mở ảnh…');
    setMediaError('');
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setMediaError('Chưa có quyền chụp ảnh. Bạn có thể chọn ảnh trong thư viện.');
          setCameraBlocked(!permission.canAskAgain);
          return;
        }
      }
      const pick = camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
      const response = await pick({ mediaTypes: ['images'], quality: 0.82, allowsEditing: false });
      if (response.canceled) return;
      const next = response.assets?.[0];
      const error = photoError(next);
      if (error) return setMediaError(error);
      clearPhoto();
      send.reset();
      setVideoMode(false);
      setAttachments(prev => ({ ...prev, [key]: undefined }));
      setPhoto(next);
    } catch {
      setMediaError('Không mở được ảnh. Hãy chọn lại.');
    } finally {
      setProcessing('');
      mediaLock.current = false;
    }
  }

  async function processPhoto(confirm) {
    if (mediaLock.current || sending.current || !photo || (confirm && !selected.length)) return;
    const names = scanChoices(scanResult).filter(it => selected.includes(it.ingredientId)).map(it => it.nameVi || it.name);
    const question = draft.trim() || 'Gợi ý món dựa trên nguyên liệu trong ảnh';
    const fullText = chatContent(question, { ingredients: names });
    if (fullText.length > LIMIT) return setMediaError('Rút ngắn câu hỏi hoặc chọn ít nguyên liệu hơn.');
    if (videoId) return setMediaError('Hãy gửi ảnh và liên kết YouTube trong hai tin riêng.');
    Keyboard.dismiss();
    mediaLock.current = true;
    atBottom.current = true;
    setReadAbove(false);
    setMediaError('');
    setProcessing(confirm ? 'Đang tìm món phù hợp…' : 'Veggie đang nhận diện ảnh…');
    try {
      const data = confirm ? await scanService.confirmScan(scanResult.scanId, selected) : await scanService.uploadScan(photo);
      if (!data?.scanId || !Array.isArray(data.detectedItems) || /^(Không gọi được AI|AI trả về kết quả không đọc được|Chưa cấu hình API key)/i.test(data.message)) {
        throw { friendly: 'Veggie chưa đọc được ảnh. Bạn có thể thử lại.' };
      }
      client.invalidateQueries({ queryKey: ['scan-history'] });
      if (!confirm) {
        setScanResult(data);
        setSelected(scanChoices(data).filter(it => it.confidence == null || it.confidence >= 0.4).map(it => it.ingredientId));
        return;
      }
      const scan = { id: data.scanId, ingredients: names, result: { ...data, localUri: photo.uri } };
      setAttachments(prev => ({ ...prev, [key]: scan }));
      change(question);
      clearPhoto();
      sending.current = true;
      send.mutate({ text: fullText, original: question, scan, id: session, linkedPlan: planId });
    } catch (error) {
      setMediaError(chatError(error));
    } finally {
      mediaLock.current = false;
      setProcessing('');
    }
  }

  useEffect(() => {
    if (!route.params?.scanAttachment || send.isPending || processing) return;
    clearPhoto();
    setVideoMode(false);
    const scan = route.params.scanAttachment;
    if (scan?.ingredients?.length) {
      setAttachments(previous => ({ ...previous, [key]: scan }));
      setDrafts(previous => previous[key]?.trim() ? previous
        : { ...previous, [key]: 'Gợi ý món dựa trên nguyên liệu trong ảnh' });
    }
    setHistory(false);
    navigation.setParams({ scanAttachment: undefined });
  }, [route.params?.scanAttachment, key, navigation, send.isPending, processing]);

  useEffect(() => {
    if (!route.params?.planId || busy) return;
    startNew(route.params.planId, route.params.planDate, route.params.mealType);
    navigation.setParams({ planId: undefined, planDate: undefined, mealType: undefined });
  }, [route.params?.planId, route.params?.planDate, route.params?.mealType, busy, navigation]);

  function startNew(nextPlanId = null, date = null, meal = null) {
    Keyboard.dismiss();
    send.reset();
    clearPhoto();
    setVideoMode(false);
    setSession(null);
    setPlanId(nextPlanId);
    setLinkedDate(date);
    setHistory(false);
    setShowPlans(false);
    setReadAbove(false);
    setDrafts(previous => ({ ...previous, new: nextPlanId ? planQuestion(date, meal) : '' }));
    setAttachments(previous => ({ ...previous, new: undefined }));
    atBottom.current = true;
  }

  function submit() {
    if (cannotSend || sending.current || mediaLock.current) return;
    if (voice.reading != null) voice.read(voice.reading, '');
    voice.clear();
    if (photo) return processPhoto(false);
    sending.current = true;
    atBottom.current = true;
    setReadAbove(false);
    send.mutate({ text: content, original: draft, scan: attachment, id: session, linkedPlan: planId });
  }

  if (history) {
    return (
      <Page title="Lịch sử trò chuyện" back={() => setHistory(false)} tab>
        <Button title="Cuộc trò chuyện mới" icon={Plus} onPress={() => startNew()} />
        <QueryState query={sessions} skeletonCount={4}>
          {!listOf(sessions.data).length ? (
            <Empty
              title="Chưa có cuộc trò chuyện"
              detail="Mỗi câu hỏi về món chay và dinh dưỡng sẽ được lưu lại tại đây."
              icon={MessageCircle}
            />
          ) : (
            <View style={s.historyList}>
              {listOf(sessions.data).map((item, idx, arr) => (
                <RowLink
                  key={item.id}
                  border={idx < arr.length - 1}
                  label={
                    chatUnavailable(item.lastMessage)
                      ? 'Cuộc trò chuyện mới'
                      : item.lastMessage.split(sourcesFooter)[0].replace(/[*_#|]/g, '').replace(/\s+/g, ' ').trim()
                  }
                  detail={formatPostDate(item.createdAt)}
                  onPress={() => {
                    send.reset();
                    atBottom.current = true;
                    setVideoMode(false);
                    setMediaError('');
                    setSession(item.id);
                    setPlanId(item.planId);
                    setLinkedDate(null);
                    setReadAbove(false);
                    setHistory(false);
                  }}
                />
              ))}
            </View>
          )}
        </QueryState>
      </Page>
    );
  }

  const openPlanner = () =>
    navigation.navigate('PlannerTab', { createRequestedAt: Date.now(), scanId: undefined });
  const chooseVideo = () => {
    setTools(false);
    setVideoMode(true);
    setTimeout(() => input.current?.focus(), 280);
  };
  const choosePlan = () => {
    Keyboard.dismiss();
    setShowPlans(true);
  };
  const change = text => {
    voice.clear();
    setMediaError('');
    if (send.isError) send.reset();
    setDrafts(previous => ({ ...previous, [key]: text }));
  };
  const scrollToEnd = () => {
    if (atBottom.current) list.current?.scrollToEnd({ animated: false });
  };

  const last = messages.at(-1);
  const lastSources = listOf(last?.citations).filter(source => source?.title);
  const recipeCount = lastSources.filter(source => source.type === 'recipe').length;
  const followups = lastSources.some(source => source.type === 'profile' && source.id > 0)
    ? ['Tôi đã khai dị ứng gì?']
    : lastSources.some(source => source.type === 'plan' && source.id > 0)
      ? ['Còn ngày mai?', 'Còn bữa trưa?']
      : recipeCount === 1 ? ['Món này nấu thế nào?', 'Gợi ý món khác']
      : recipeCount > 1 ? ['Món đầu tiên nấu thế nào?'] : [];
  const alreadyVisible = last?.sender === 'user' && last.content === send.variables?.text;
  const cannotSend =
    busy || voice.listening || !!scanResult || (!photo && !draft.trim()) || !canFit || (!!session && transcript.data === undefined)
    || (videoMode && !videoId) || (!!attachment && !!videoId);

  return (
    <Frame
      title="Trợ lý bếp"
      tab
      keyboard
      action={
        <View style={s.headerActions}>
          <IconButton
            label="Lịch sử trò chuyện"
            icon={History}
            tone="plain"
            disabled={busy || !!photo}
            onPress={() => {
              Keyboard.dismiss();
              setHistory(true);
            }}
          />
          <IconButton
            label="Cuộc trò chuyện mới"
            icon={Plus}
            tone="surface"
            disabled={busy || voice.listening}
            onPress={() => startNew()}
          />
        </View>
      }
    >
      <FlatList
        key={key}
        ref={list}
        data={messages}
        style={ui.fill}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        initialNumToRender={10}
        contentContainerStyle={s.timeline}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={scrollToEnd}
        refreshControl={
          session && !photo ? (
            <RefreshControl
              refreshing={transcript.isRefetching}
              onRefresh={transcript.refetch}
              enabled={!send.isPending}
              colors={[c.terracotta]}
            />
          ) : undefined
        }
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          const nearby = contentSize.height - layoutMeasurement.height - contentOffset.y < 90;
          if (atBottom.current !== nearby) {
            atBottom.current = nearby;
            setReadAbove(!nearby);
          }
        }}
        scrollEventThrottle={32}
        keyExtractor={item => String(item.id)}
        ListEmptyComponent={
          session && transcript.data === undefined ? (
            <QueryState query={transcript} skeletonCount={2} />
          ) : !busy && !voice.listening && !photo && !videoMode ? (
            <View style={s.editorialIntro}>
              <View style={s.introBanner}>
                <Text accessibilityRole="header" style={[ui.h2, ui.fill]}>Bạn muốn nấu gì?</Text>
                <View style={s.motifBadge}><Veggie size={64} greeting /></View>
              </View>

              {!attachment && <View style={s.quickTools}>
                <Button title="Gửi ảnh" icon={Camera} variant="secondary" style={ui.fill}
                  onPress={() => { Keyboard.dismiss(); setTools(true); }} />
                <Button title="YouTube" icon={Play} variant="outline" style={ui.fill} onPress={chooseVideo} />
              </View>}
              <View style={s.promptList}>
                {(planId ? [['Xem thực đơn đã gắn', planQuestion(linkedDate)], ...starterPrompts.slice(1)] : starterPrompts).map(([label, prompt], idx) => (
                  <Pressable
                    key={label}
                    accessibilityRole="button"
                    onPress={() => {
                      change(prompt);
                      input.current?.focus();
                    }}
                    style={({ pressed }) => [
                      s.promptRow,
                      idx < starterPrompts.length - 1 && s.promptBorder,
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <View style={ui.fill}>
                      <Text style={s.promptLabel}>{label}</Text>
                    </View>
                    <ArrowRight size={17} color={c.terracotta} strokeWidth={1.9} />
                  </Pressable>
                ))}
              </View>

            </View>
          ) : null
        }
        renderItem={({ item }) => <Message item={item} navigation={navigation} voice={voice} />}
        ListFooterComponent={
          photo && (processing || scanResult) ? (
            <View style={{ gap: 10 }}>
              <Image source={{ uri: photo.uri }} accessibilityLabel="Ảnh đã gửi" style={s.scanPhoto} />
              {!!draft.trim() && <Text style={[s.ownText, { alignSelf: 'flex-end' }]}>{draft.trim()}</Text>}
              {processing ? <Pending label={processing} /> : <ScanReview scan={scanResult} selected={selected}
                busy={busy || voice.listening} remove={clearPhoto} confirm={() => processPhoto(true)}
                toggle={id => setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])} />}
            </View>
          ) : send.isPending && !alreadyVisible ? (
            <View style={{ gap: 10 }}>
              <Message item={{ sender: 'user', content: send.variables?.text, scan: send.variables?.scan?.result }} navigation={navigation} />
              <View style={s.thinkingBubble}>
                <Veggie size={40} working /><Pending label={videoId ? 'Đang đọc video YouTube…' : 'Veggie đang đọc câu hỏi…'} />
              </View>
            </View>
          ) : send.isPending ? (
            <View style={s.thinkingBubble}>
              <Pending label="Đang kiểm tra phản hồi…" />
            </View>
          ) : null
        }
      />
      {readAbove && !scanResult && messages.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Về tin nhắn mới nhất"
        style={[s.latest, s.followup, ui.row]} onPress={() => {
          atBottom.current = true;
          setReadAbove(false);
          list.current?.scrollToEnd({ animated: false });
        }}>
        <ArrowDown size={16} color={c.ink} />
        <Text style={ui.label}>Tin mới nhất</Text>
      </Pressable>}

      <View style={s.tray}>
        <View style={s.composer}>
          {!readAbove && !voice.listening && !draft && !photo && !videoMode && !busy && last?.sender === 'ai' && followups.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              style={{ flexGrow: 0 }} contentContainerStyle={s.followups}>
              {followups.map(prompt => (
                <Pressable key={prompt} accessibilityRole="button" style={s.followup}
                  onPress={() => { change(prompt); input.current?.focus(); }}>
                  <Text style={ui.label}>{prompt}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <Notice error>
            {voice.error || mediaError || chatError(send.error) || (!canFit ? 'Hãy rút gọn câu hỏi.' : attachment && videoId ? 'Gửi liên kết và nguyên liệu trong hai tin riêng.' : '')}
          </Notice>
          {cameraBlocked && mediaError && <Button title="Mở cài đặt máy ảnh" size="sm" variant="outline"
            onPress={() => Linking.openSettings().catch(() => setMediaError('Mở Cài đặt Android để cấp quyền máy ảnh.'))} />}
          {voice.denied && <Button title="Mở cài đặt micro" size="sm" variant="outline"
            onPress={() => Linking.openSettings().catch(() => setMediaError('Mở Cài đặt Android để cấp quyền micro.'))} />}
          {voice.listening && <View style={ui.between}>
            <Text accessibilityLiveRegion="polite" style={[ui.small, ui.fill]} numberOfLines={2}>
              {voice.preview || 'Đang nghe tiếng Việt…'}
            </Text>
            <Pressable accessibilityRole="button" onPress={voice.dictate} style={ui.linkBtn}>
              <Text style={ui.linkText}>Dừng nghe</Text>
            </Pressable>
          </View>}
          {photo && !scanResult && !processing && <View style={s.attachment}>
            <Image style={s.preview} source={{ uri: photo.uri }} />
            <Text style={[ui.label, ui.fill]}>Nhấn quét để xem nguyên liệu</Text>
            <IconButton label="Bỏ ảnh" icon={X} disabled={voice.listening} onPress={clearPhoto} />
          </View>}
          {(videoMode || videoId) && !photo && !busy && <View style={s.contextChip}>
            <Play size={16} color={c.primary} />
            <Text style={[ui.small, ui.fill]}>{videoId ? 'Tóm tắt công thức YouTube' : 'Dán liên kết video YouTube công khai'}</Text>
            {videoMode && <IconButton label="Thoát chế độ video" icon={X} size={38} onPress={() => setVideoMode(false)} />}
          </View>}

          {planId != null ? (
            <View style={s.contextChip}>
              <CalendarDays size={15} color={c.ink} strokeWidth={1.8} />
              <Pressable accessibilityRole="button" style={[ui.fill, s.contextLink]} onPress={() => {
                Keyboard.dismiss();
                navigation.navigate('PlannerTab', { planId, planDate: linkedDate });
              }}>
                <Text style={[ui.label, { color: c.ink }]}>Thực đơn đã gắn{linkedDate ? ' · ' + shortDate(linkedDate) : ''}</Text>
              </Pressable>
            </View>
          ) : null}

          {attachment ? (
            <View style={s.attachment}>
              <ScanLine size={17} color={c.terracotta} strokeWidth={1.9} />
              <View style={ui.fill}>
                <Text style={ui.label}>Nguyên liệu từ ảnh quét</Text>
                <Text style={ui.small} numberOfLines={1}>
                  {attachment.ingredients.join(', ')}
                </Text>
              </View>
              <IconButton
                label="Bỏ nguyên liệu đính kèm"
                icon={X}
                size={44}
                disabled={busy}
                onPress={() => setAttachments(previous => ({ ...previous, [key]: undefined }))}
              />
            </View>
          ) : null}

          <View style={s.inputRow}>
            <IconButton
              label="Gửi ảnh, video YouTube hoặc thực đơn"
              icon={Plus}
              size={44}
              tone="surface"
              disabled={busy || voice.listening || !!photo || !!attachment}
              onPress={() => { Keyboard.dismiss(); setTools(true); }}
            />
            <View style={s.inputShell}>
              <TextInput
                ref={input}
                accessibilityLabel="Tin nhắn gửi trợ lý"
                placeholder={voice.listening ? "Đang nghe…" : photo ? "Thêm câu hỏi…" : videoMode ? "Dán link YouTube…" : "Hỏi Veggie…"}
                placeholderTextColor={c.subtle}
                selectionColor={c.terracotta}
                maxLength={maxQuestion}
                editable={!busy && !voice.listening}
                multiline
                value={draft}
                onChangeText={change}
                style={s.input}
              />
            </View>
            {!videoMode && !scanResult && <IconButton
              label={voice.listening ? 'Dừng nghe' : 'Nhập bằng giọng nói'}
              icon={voice.listening ? CircleStop : Mic} size={44} tone={voice.listening ? 'soft' : 'plain'}
              disabled={busy || (!voice.listening && draft.length >= maxQuestion)} onPress={voice.dictate} />}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={photo ? "Quét ảnh" : "Gửi tin nhắn"}
              accessibilityState={{ busy, disabled: cannotSend }}
              disabled={cannotSend}
              onPress={submit}
              style={({ pressed }) => [s.send, (pressed || cannotSend) && s.sendMuted]}
            >
              {photo ? <ScanLine size={20} color={c.surfaceElevated} /> :
                <Send size={18} color={c.surfaceElevated} strokeWidth={2} />}
            </Pressable>
          </View>
        </View>
      </View>
      {tools && <Sheet subtle title="Thêm vào tin nhắn" visible close={() => setTools(false)}>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 10 }}>
        <Button title="Chụp ảnh" icon={Camera} variant="secondary" onPress={() => pickPhoto(true)} />
        <Button title="Chọn ảnh từ thư viện" icon={Images} variant="secondary" onPress={() => pickPhoto(false)} />
        <Button title="Tóm tắt YouTube" icon={Play} variant="secondary" onPress={chooseVideo} />
        <Button title="Chọn thực đơn để hỏi" icon={CalendarDays} variant="outline" onPress={() => { setTools(false); choosePlan(); }} />
        </ScrollView>
      </Sheet>}
      {showPlans && <Sheet subtle title="Chọn thực đơn" visible close={() => setShowPlans(false)}>
        <QueryState query={plans}>
          {listOf(plans.data).length ? (
            <FlatList style={s.planChoices} data={listOf(plans.data)} keyExtractor={item => String(item.id)}
              renderItem={({ item }) => <RowLink
                label={shortDate(item.startDate) + ' – ' + shortDate(item.endDate)}
                rightText={planDisplayStatus(item).label} onPress={() => startNew(item.id)} />} />
          ) : <Empty title="Chưa có thực đơn" icon={CalendarDays}>
            <Button title="Tạo thực đơn" onPress={() => { setShowPlans(false); openPlanner(); }} />
          </Empty>}
        </QueryState>
      </Sheet>}
    </Frame>
  );
}

function Message({ item, navigation, voice }) {
  const own = item.sender === 'user';
  const video = item.videoRecipe;
  const ready = video?.status === 'ready' && videoUrl(video.videoId) && (video.ingredients?.length || video.steps?.length);
  const cites = Array.isArray(item.citations) ? item.citations.filter(source => source?.title && !(ready && source.type === 'video')) : [];
  const [text, ingredients] = own ? String(item.content ?? '').split(scanFooter, 2) : [item.content];

  if (own) {
    const question = (
      <View style={[s.bubble, s.own]}>
        <Text selectable style={s.ownText}>{text}</Text>
        {ingredients ? (
          <View style={s.ownScanTag}>
            <ScanLine size={13} color={c.primary} />
            <Text style={s.ownAttachment}>{ingredients}</Text>
          </View>
        ) : null}
      </View>
    );
    return ingredients ? <SentPhoto item={item} navigation={navigation}>{question}</SentPhoto> : question;
  }

  return (
    <View style={[s.bubble, s.answer]}>
      <View style={s.botHeader}>
        <View style={s.botAvatar}>
          <Veggie size={26} />
        </View>
        <Text style={[s.botName, ui.fill]}>Veggie</Text>
        {voice && !!(text || ready) && <IconButton size={42} disabled={voice.listening}
          icon={voice.reading === item.id ? CircleStop : Volume2}
          label={voice.reading === item.id ? 'Dừng đọc' : 'Đọc câu trả lời'}
          onPress={() => voice.read(item.id, ready ? [video.title, video.summary, video.vegetarianNote,
            ...(video.allergyWarnings || []), ...(video.ingredients || []).map(row => [row.name, row.amount, row.substitute].filter(Boolean).join(' ')),
            ...(video.steps || []).map(step => step.text)].filter(Boolean).join('. ') : text)} />}
      </View>
      {ready ? <VideoAnswer video={video} /> : <Readable content={cites.length ? String(text).split(sourcesFooter, 1)[0] : text} />}
      {cites.length > 0 ? (
        <View style={s.sources}>
          <Text style={ui.eyebrow}>Nguồn trong VeggieAI</Text>
          {cites.map(source => {
            const route = source.type === 'recipe' && Number.isSafeInteger(source.id) && source.id > 0
              ? ['RecipePreview', { recipeId: source.id }, BookOpen]
              : source.type === 'nutrition' && validDate(source.date)
                ? ['Nutrition', { date: source.date }, CalendarDays]
                : source.type === 'profile' ? ['HealthProfile', undefined, HeartPulse]
                : source.type === 'saved' ? ['SavedRecipes', undefined, Bookmark]
                : source.type === 'plan' ? ['PlannerTab', source.id > 0 ? { planId: source.id, planDate: source.date } : undefined, CalendarDays]
                : null;
            if (!route) return <Text key={source.index} style={ui.small}>{source.title}</Text>;
            const [screen, params, Icon] = route;
            return (
              <Pressable
                key={source.index}
                accessibilityRole="button"
                onPress={() => navigation.navigate(screen, params)}
                style={({ pressed }) => [s.citeRow, pressed && { opacity: 0.72 }]}
              >
                <Icon size={17} color={c.primary} strokeWidth={1.8} />
                <Text style={[ui.label, ui.fill]}>
                  {source.title}
                </Text>
                <ArrowUpRight size={16} color={c.primary} />
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  quickTools: { flexDirection: 'row', gap: 8 },
  scanPhoto: { width: '65%', aspectRatio: 1.5, borderRadius: 16, alignSelf: 'flex-end' },
  preview: { width: 52, height: 52, borderRadius: 10 },
  headerActions: { flexDirection: 'row', gap: 6 },
  timeline: { ...ui.content, flexGrow: 1, paddingBottom: 16, gap: 14 },
  editorialIntro: {
    gap: 12,
    paddingTop: 4,
  },
  introBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, paddingLeft: 16, backgroundColor: c.primaryLight, borderRadius: r.xl },
  motifBadge: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.lime,
    borderRadius: r.pill,
  },
  contextLink: { minHeight: 44, justifyContent: 'center' },
  planChoices: { maxHeight: 440 },
  latest: { alignSelf: 'center', marginBottom: 6 },
  promptList: { paddingHorizontal: 12, borderWidth: 1, borderRadius: r.md, borderColor: c.line, backgroundColor: c.surfaceElevated },
  promptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingVertical: 10,
  },
  promptBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  promptLabel: { ...type.control, color: c.ink },
  historyList: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  bubble: { minWidth: 0, padding: 15, gap: 10, borderRadius: r.lg },
  own: {
    maxWidth: '90%',
    alignSelf: 'flex-end',
    backgroundColor: c.primaryLight,
    borderBottomRightRadius: 4,
  },
  ownText: {
    fontFamily: font.regular,
    color: c.ink,
    fontSize: 15,
    lineHeight: 22,
    includeFontPadding: false,
  },
  ownScanTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.lineStrong,
    paddingTop: 7,
  },
  ownAttachment: {
    flex: 1,
    fontFamily: font.medium,
    color: c.inkSoft,
    fontSize: 12.5,
    lineHeight: 18,
    includeFontPadding: false,
  },
  answer: {
    backgroundColor: c.surfaceElevated,
    borderBottomLeftRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
    ...sh.card,
  },
  botHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  botAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: c.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botName: {
    fontFamily: font.semi,
    fontSize: 14,
    color: c.ink,
    includeFontPadding: false,
  },
  sources: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
    paddingTop: 10,
    gap: 6,
  },
  citeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: r.sm,
    backgroundColor: c.primarySoft,
  },
  followups: { gap: 8 },
  followup: { backgroundColor: 'rgba(255,255,255,0.52)', borderColor: c.lineStrong,
    borderWidth: 1, borderRadius: 22, paddingHorizontal: 14, minHeight: 42, justifyContent: 'center' },
  thinkingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    borderRadius: r.lg,
    backgroundColor: c.surfaceElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  tray: {
    backgroundColor: c.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.lineStrong,
  },
  composer: {
    width: '100%',
    maxWidth: 660,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 8,
  },
  contextChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: r.pill,
    backgroundColor: c.surfaceMuted,
  },
  attachment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: r.md,
    backgroundColor: c.surfaceElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.lineStrong,
  },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  inputShell: {
    flex: 1,
    minHeight: 46,
    maxHeight: 112,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: c.lineStrong,
    backgroundColor: c.surfaceElevated,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  input: {
    fontFamily: font.regular,
    fontSize: 15,
    color: c.ink,
    paddingVertical: 9,
    maxHeight: 106,
    textAlignVertical: 'center',
    includeFontPadding: false,
    outlineStyle: 'none',
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.primary,
  },
  sendMuted: { opacity: 0.38 },
});
