import React, { useState, useEffect } from 'react';
import { ActivityIndicator, Image, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { ArrowUpRight, Play, X } from 'lucide-react-native';
import { Notice, ui } from '../../components/ui/Kit';
import { imgUrl } from '../../api/client';
import { c, r } from '../../styles/theme';
import { youtubeId } from '../ai/chatMedia.mjs';

function Clip({ url, height, fail }) {
  const player = useVideoPlayer(url, instance => instance.play());
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    function update({ status }) {
      if (status === 'error') fail(true);
      setLoading(status === 'loading' || status === 'idle');
    }
    const sub = player.addListener('statusChange', update);
    update(player);
    return () => sub.remove();
  }, [player, fail]);
  return <View style={{ height }}>
    <VideoView style={[s.cover, { height }]} player={player} nativeControls contentFit="contain" />
    {loading && <ActivityIndicator pointerEvents="none" style={StyleSheet.absoluteFill} />}
  </View>;
}

export function PostMedia({ value, video, height = 212 }) {
  const focused = useIsFocused();
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [ratio, setRatio] = useState(null);
  const [error, setError] = useState('');
  const url = imgUrl(value);
  useEffect(() => {
    if (!focused) { setPlaying(false); setExpanded(false); }
  }, [focused]);
  if (!url) return null;
  const youtube = youtubeId(url);
  const file = /\.(?:mp4|m4v|webm|mov|m3u8)(?:[?#]|$)/i.test(url);
  const isVideo = video || !!youtube || file;
  const inline = !youtube && (file || url.startsWith(imgUrl('/uploads/')));
  const open = () => {
    setError('');
    Linking.openURL(url).catch(() => setError('Không mở được liên kết trên thiết bị này.'));
  };
  if (failed) return <View style={{ gap: 8 }}>
    <Text style={ui.small}>{isVideo ? 'Chưa phát được video.' : 'Chưa tải được ảnh.'}</Text>
    <View style={ui.between}>
      <Pressable accessibilityRole="button" style={ui.linkBtn} onPress={() => { setError(''); setFailed(false); }}>
        <Text style={ui.linkText}>Thử lại</Text>
      </Pressable>
      <Pressable accessibilityRole="link" style={ui.linkBtn} onPress={open}>
        <Text style={ui.linkText}>Mở liên kết</Text>
      </Pressable>
    </View>
    <Notice error>{error}</Notice>
  </View>;
  if (isVideo) {
    if (playing && focused) return <Clip url={url} height={height} fail={setFailed} />;
    return <View>
      <Pressable accessibilityRole={inline ? 'button' : 'link'} style={[s.mediaCard, s.videoCard]}
        onPress={inline ? () => setPlaying(true) : open}>
        <Play size={20} color={c.peach} />
        <Text style={[ui.label, ui.fill, { color: '#fff' }]}>{inline ? 'Phát video' : youtube ? 'Xem trên YouTube' : 'Mở video'}</Text>
        {!inline && <ArrowUpRight size={18} color={c.peach} />}
      </Pressable>
      <Notice error>{error}</Notice>
    </View>;
  }
  const close = () => setExpanded(false);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Xem ảnh toàn màn hình" onPress={() => setExpanded(true)}>
      <Image source={{ uri: url }} resizeMode="contain" onError={() => setFailed(true)}
        onLoad={({ nativeEvent: { source } }) => {
          if (source?.width && source.height) setRatio(source.width / source.height);
        }}
        style={[s.cover, ratio ? { aspectRatio: ratio, maxHeight: height * 2, minHeight: 110 } : { height }]} />
    </Pressable>
    {expanded && <Modal transparent onRequestClose={close} animationType="fade">
      <Pressable accessibilityRole="button" accessibilityLabel="Đóng ảnh" onPress={close}
        style={{ flex: 1, backgroundColor: '#101510f7' }}>
        <Image source={{ uri: url }} resizeMode="contain" style={{ flex: 1 }} />
        <X color="#fff" style={{ position: 'absolute', right: 20, top: 48 }} />
      </Pressable>
    </Modal>}
  </>;
}

const s = StyleSheet.create({
  cover: {
    width: '100%',
    borderRadius: r.lg,
    backgroundColor: c.surfaceMuted,
  },
  mediaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: r.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.lineStrong,
    backgroundColor: c.surfaceElevated,
  },
  videoCard: {
    backgroundColor: c.ink,
    borderColor: c.ink,
  },
});
