import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  FlatList,
  Keyboard,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ArrowRight,
  ArrowDown,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  CalendarDays,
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
import { c, font, r, sh } from '../../styles/theme';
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

  const key = session ?? 'new';
  const draft = drafts[key] || '';
  const attachment = attachments[key];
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
    staleTime: Infinity,
  });

  const messages = useMemo(() => listOf(transcript.data).filter(
    message => message.sender === 'user' || !chatUnavailable(message.content)
  ), [transcript.data]);

  useEffect(() => {
    if (!route.params?.scanAttachment) return;
    const scan = route.params.scanAttachment;
    if (scan?.ingredients?.length) {
      setAttachments(previous => ({ ...previous, [key]: scan }));
      setDrafts(previous => previous[key]?.trim() ? previous
        : { ...previous, [key]: 'Gợi ý món chay từ các nguyên liệu này' });
    }
    setHistory(false);
    navigation.setParams({ scanAttachment: undefined });
  }, [route.params?.scanAttachment, key, navigation]);

  useEffect(() => {
    if (!history || !focused) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setHistory(false);
      return true;
    });
    return () => listener.remove();
  }, [history, focused]);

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
          if (!next) throw new Error('Câu hỏi đã được máy chủ nhận. Thử lại sau để tải câu trả lời.');
          if (next.sender === 'ai' && !chatUnavailable(next.content)) return { id, saved };
        }
      }

      const before = new Set(listOf(client.getQueryData(chatKey)).map(message => message.id));
      unsettled.current.set(id, { text, before });
      try {
        const reply = await chatService.sendMessage(id, text);
        if (!reply?.userMessage || chatUnavailable(reply.aiMessage?.content)) {
          throw new Error('Trợ lý chưa phản hồi. Bạn có thể gửi lại câu hỏi.');
        }
        return { id, reply };
      } catch (error) {
        if (error.status >= 400 && error.status < 500 && error.status !== 408) unsettled.current.delete(id);
        throw error;
      }
    },
    onSuccess: ({ id, reply, saved }) => {
      if (reply) {
        client.setQueryData(['chat', id], previous => [
          ...listOf(previous).filter(
            message => message.id !== reply.userMessage.id && message.id !== reply.aiMessage.id
          ),
          reply.userMessage,
          { ...reply.aiMessage, citations: reply.aiMessage.citations ?? reply.citations },
        ]);
      } else {
        client.setQueryData(['chat', id], saved);
      }
      unsettled.current.delete(id);
      if ((reply?.aiMessage?.content ?? saved?.at(-1)?.content ?? '').length > 650) {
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

  useEffect(() => {
    if (!route.params?.planId || send.isPending) return;
    startNew(route.params.planId, route.params.planDate, route.params.mealType);
    navigation.setParams({ planId: undefined, planDate: undefined, mealType: undefined });
  }, [route.params?.planId, route.params?.planDate, route.params?.mealType, send.isPending, navigation]);

  function startNew(nextPlanId = null, date = null, meal = null) {
    Keyboard.dismiss();
    send.reset();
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
    if (sending.current || !draft.trim() || !canFit || (session && transcript.data === undefined)) return;
    sending.current = true;
    atBottom.current = true;
    setReadAbove(false);
    send.mutate({ text: content, original: draft, scan: attachment, id: session, linkedPlan: planId });
  }

  if (history) {
    return (
      <Page title="Sổ tay hỏi đáp" back={() => setHistory(false)} tab>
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
                      : item.lastMessage.replace(/[*_#]/g, '').trim()
                  }
                  detail={formatPostDate(item.createdAt)}
                  onPress={() => {
                    send.reset();
                    atBottom.current = true;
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
  const choosePlan = () => {
    Keyboard.dismiss();
    setShowPlans(true);
  };
  const change = text => setDrafts(previous => ({ ...previous, [key]: text }));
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
      : recipeCount === 1 ? ['Món này nấu thế nào?', 'Chọn món ngẫu nhiên khác']
      : recipeCount > 1 ? ['Cách nấu món thứ 1'] : [];
  const alreadyVisible = last?.sender === 'user' && last.content === send.variables?.text;
  const cannotSend =
    send.isPending || !draft.trim() || !canFit || (!!session && transcript.data === undefined);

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
            disabled={send.isPending}
            onPress={() => {
              Keyboard.dismiss();
              setHistory(true);
            }}
          />
          <IconButton
            label="Cuộc trò chuyện mới"
            icon={Plus}
            tone="surface"
            disabled={send.isPending}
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
          session ? (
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
          ) : !send.isPending ? (
            <View style={s.editorialIntro}>
              <View style={s.introBanner}>
                <Text accessibilityRole="header" style={[ui.h2, ui.fill]}>Bạn muốn nấu gì?</Text>
                <View style={s.motifBadge}><Veggie size={64} greeting /></View>
              </View>

              <View style={[ui.card, { paddingVertical: 6, gap: 0 }]}>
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

              {/* Quiet Inline Kitchen Shortcuts (no 2x2 ChatGPT icon boxes) */}
              <View style={s.utilityRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={choosePlan}
                  style={({ pressed }) => [s.utilityLink, pressed && { opacity: 0.7 }]}
                >
                  <CalendarDays size={16} color={c.inkSoft} strokeWidth={1.8} />
                  <Text style={s.utilityText}>Gắn thực đơn</Text>
                </Pressable>
                <View style={s.utilityDot} />
                <Pressable
                  accessibilityRole="button"
                  onPress={openPlanner}
                  style={({ pressed }) => [s.utilityLink, pressed && { opacity: 0.7 }]}
                >
                  <CalendarDays size={16} color={c.inkSoft} strokeWidth={1.8} />
                  <Text style={s.utilityText}>Lên thực đơn</Text>
                </Pressable>
              </View>
            </View>
          ) : null
        }
        renderItem={({ item }) => <Message item={item} navigation={navigation} />}
        ListFooterComponent={
          send.isPending && !alreadyVisible ? (
            <View style={{ gap: 10 }}>
              <Message item={{ sender: 'user', content: send.variables?.text }} navigation={navigation} />
              <View style={s.thinkingBubble}>
                <Veggie size={40} working /><Pending label="Veggie đang đọc câu hỏi…" />
              </View>
            </View>
          ) : send.isPending ? (
            <View style={s.thinkingBubble}>
              <Pending label="Đang kiểm tra phản hồi…" />
            </View>
          ) : null
        }
      />
      {readAbove && messages.length > 0 && <Button title="Tin mới nhất" icon={ArrowDown} size="sm" variant="outline"
        style={s.latest} onPress={() => {
          atBottom.current = true;
          setReadAbove(false);
          list.current?.scrollToEnd({ animated: false });
        }} />}

      <View style={s.tray}>
        <View style={s.composer}>
          {!draft && !send.isPending && last?.sender === 'ai' && followups.length > 0 ? (
            <View style={s.followups}>
              {followups.map(prompt => (
                <Button key={prompt} title={prompt} size="sm" variant="secondary"
                  onPress={() => { change(prompt); input.current?.focus(); }} />
              ))}
            </View>
          ) : null}
          <Notice error>
            {send.error?.status === 429 ? (send.error.retryAfterSeconds > 0
              ? 'Thử lại sau ' + Math.ceil(send.error.retryAfterSeconds) + ' giây.'
              : 'Bạn gửi hơi nhanh. Thử lại sau ít phút.')
              : send.error?.message || (!canFit ? 'Câu hỏi hơi dài, hãy rút gọn để gửi kèm nguyên liệu.' : '')}
          </Notice>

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
                size={34}
                disabled={send.isPending}
                onPress={() => setAttachments(previous => ({ ...previous, [key]: undefined }))}
              />
            </View>
          ) : null}

          <View style={s.inputRow}>
            <IconButton
              label="Chọn thực đơn để hỏi"
              icon={CalendarDays}
              size={44}
              tone="surface"
              disabled={send.isPending}
              onPress={choosePlan}
            />
            <View style={s.inputShell}>
              <TextInput
                ref={input}
                accessibilityLabel="Tin nhắn gửi trợ lý"
                placeholder="Hỏi về món chay…"
                placeholderTextColor={c.subtle}
                selectionColor={c.terracotta}
                maxLength={maxQuestion}
                editable={!send.isPending}
                multiline
                value={draft}
                onChangeText={change}
                style={s.input}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gửi tin nhắn"
              accessibilityState={{ busy: send.isPending, disabled: cannotSend }}
              disabled={cannotSend}
              onPress={submit}
              style={({ pressed }) => [s.send, (pressed || cannotSend) && s.sendMuted]}
            >
              <Send size={18} color={c.surfaceElevated} strokeWidth={2} />
            </Pressable>
          </View>
        </View>
      </View>
      {showPlans && <Sheet title="Chọn thực đơn" visible close={() => setShowPlans(false)}>
        <QueryState query={plans}>
          {listOf(plans.data).length ? (
            <FlatList style={s.planChoices} data={listOf(plans.data)} keyExtractor={item => String(item.id)}
              renderItem={({ item }) => <RowLink
                label={shortDate(item.startDate) + ' – ' + shortDate(item.endDate)}
                rightText={planDisplayStatus(item).label} onPress={() => startNew(item.id)} />} />
          ) : <Empty title="Chưa có thực đơn" icon={CalendarDays}>
            <Button title="Tạo nhanh" onPress={() => { setShowPlans(false); openPlanner(); }} />
          </Empty>}
        </QueryState>
      </Sheet>}
    </Frame>
  );
}

function Message({ item, navigation }) {
  const own = item.sender === 'user';
  const cites = Array.isArray(item.citations) ? item.citations.filter(source => source?.title) : [];
  const [text, ingredients] = own ? String(item.content ?? '').split(scanFooter, 2) : [item.content];

  if (own) {
    return (
      <View style={[s.bubble, s.own]}>
        <Text style={s.ownText}>{text}</Text>
        {ingredients ? (
          <View style={s.ownScanTag}>
            <ScanLine size={13} color={c.primary} />
            <Text style={s.ownAttachment}>{ingredients}</Text>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[s.bubble, s.answer]}>
      <View style={s.botHeader}>
        <View style={s.botAvatar}>
          <Veggie size={26} />
        </View>
        <Text style={s.botName}>Veggie</Text>
      </View>
      <Readable content={cites.length ? String(text).split(sourcesFooter, 1)[0] : text} />
      {cites.length > 0 ? (
        <View style={s.sources}>
          <Text style={ui.eyebrow}>Nguồn trong VeggieAI</Text>
          {cites.map(source => {
            const route = source.type === 'recipe' && Number.isSafeInteger(source.id) && source.id > 0
              ? ['RecipeDetail', { recipeId: source.id }, BookOpen]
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
  promptLabel: {
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 22,
    color: c.ink,
    includeFontPadding: false,
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 12,
    paddingTop: 4,
  },
  utilityLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
  },
  utilityText: {
    fontFamily: font.medium,
    fontSize: 13,
    color: c.inkSoft,
    includeFontPadding: false,
  },
  utilityDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: c.lineStrong,
  },
  historyList: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  bubble: { minWidth: 0, padding: 15, gap: 10, borderRadius: r.lg },
  own: {
    maxWidth: '86%',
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
  followups: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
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
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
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
