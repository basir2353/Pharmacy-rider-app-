import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../components/Icon';
import { useTheme } from '../context/ThemeContext';
import { useI18n } from '../context/I18nContext';
import { isTransportFailure, loadOrderMessages, postOrderMessage } from '../lib/api';
import type { AppStackParamList } from '../navigation/types';
import type { OrderMessage } from '../types';

type Props = NativeStackScreenProps<AppStackParamList, 'OrderChat'>;

export function OrderChatScreen({ route, navigation }: Props) {
  const { number } = route.params;
  const { colors } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<OrderMessage>>(null);
  const [messages, setMessages] = useState<OrderMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const uncertainRef = useRef(false);
  const inFlight = useRef(false);
  const sendingRef = useRef(false);
  const nearBottom = useRef(true);
  const revision = useRef(0);
  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const startedAtRevision = revision.current;
    try {
      const rows = await loadOrderMessages(number);
      if (startedAtRevision === revision.current) {
        setMessages([...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)));
        if (uncertainRef.current) {
          uncertainRef.current = false;
          setUncertain(false);
          setSendError('Conversation refreshed. Check the history before sending again.');
        }
      }
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load messages');
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [number]);
  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => clearInterval(timer);
  }, [load]));
  const send = async () => {
    if (!draft.trim() || sendingRef.current || uncertainRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setSendError('');
    try {
      const message = await postOrderMessage(number, draft.trim());
      revision.current += 1;
      nearBottom.current = true;
      setMessages((current) => current.some((row) => row.id === message.id) ? current : [...current, message]);
      setDraft('');
      void load();
    } catch (err) {
      if (isTransportFailure(err)) {
        revision.current += 1;
        uncertainRef.current = true;
        setUncertain(true);
      }
      setSendError(isTransportFailure(err)
        ? 'Delivery of this message is uncertain. Refresh the conversation before sending again.'
        : err instanceof Error ? err.message : 'Could not send message');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('chat.back')} onPress={() => navigation.goBack()} style={styles.back}>
          <Icon name="arrow-left" color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{t('chat.title')}</Text>
          <Text style={{ color: colors.textSecondary }}>{t('chat.order')} {number}</Text>
        </View>
      </View>
      {error ? <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.notice}>
        <Text style={{ color: colors.danger }}>{error} · {t('chat.retry')}</Text>
      </Pressable> : null}
      {loading ? <ActivityIndicator color={colors.primary} style={{ margin: 20 }} /> :
        <FlatList ref={list} data={messages} keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled" contentContainerStyle={styles.messages}
          onScroll={({ nativeEvent }) => {
            const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
            nearBottom.current = contentSize.height - layoutMeasurement.height - contentOffset.y < 80;
          }}
          scrollEventThrottle={100}
          onContentSizeChange={() => {
            if (nearBottom.current) list.current?.scrollToEnd({ animated: false });
          }}
          ListEmptyComponent={<Text style={{ color: colors.textSecondary }}>{t('chat.empty')}</Text>}
          renderItem={({ item }) => {
            const rider = item.senderRole.toLowerCase() === 'rider';
            const date = new Date(item.createdAt);
            return <View style={[styles.bubble, {
              alignSelf: rider ? 'flex-end' : 'flex-start',
              backgroundColor: rider ? colors.primarySoft : colors.surface,
              borderColor: colors.border,
            }]}>
              <Text style={[styles.sender, { color: colors.textSecondary }]}>{item.senderName}</Text>
              <Text style={{ color: colors.text, fontSize: 15 }}>{item.body}</Text>
              {!Number.isNaN(date.getTime()) ? <Text style={[styles.time, { color: colors.textSecondary }]}>{date.toLocaleString()}</Text> : null}
            </View>;
          }} />}
      <View style={[styles.composer, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 10) }]}>
        {sendError ? <Pressable accessibilityRole={uncertain ? 'button' : 'text'} onPress={uncertain ? () => void load() : undefined}>
          <Text style={{ color: colors.danger, marginBottom: 6 }}>{sendError}{uncertain ? ` · ${t('chat.retry')}` : ''}</Text>
        </Pressable> : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <TextInput accessibilityLabel={t('chat.write')} value={draft} onChangeText={setDraft} multiline
            placeholder={t('chat.write')} placeholderTextColor={colors.textMuted} editable={!sending}
            style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <Pressable accessibilityRole="button" accessibilityLabel={t('chat.send')} disabled={!draft.trim() || sending || uncertain}
            onPress={() => void send()} style={[styles.send, { backgroundColor: colors.primary, opacity: !draft.trim() || sending || uncertain ? 0.5 : 1 }]}>
            {sending ? <ActivityIndicator color="#fff" /> : <Icon name="paper-plane" color="#fff" />}
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', marginRight: 8 },
  title: { fontSize: 20, fontWeight: '700' },
  messages: { padding: 16, gap: 10 },
  bubble: { maxWidth: '85%', padding: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  sender: { fontSize: 12, fontWeight: '700', marginBottom: 4 },
  time: { fontSize: 10, marginTop: 5 },
  notice: { padding: 12 },
  composer: { padding: 10, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
  send: { width: 44, height: 44, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
});
