// AI Room Assistant chat. Messages live in memory only; nothing is stored.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Chip, IconButton, Text, TextInput, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { askAssistant, ChatTurn, STARTER_PROMPTS } from '../src/ai/assistant';
import { isAIConfigured } from '../src/ai/gemini';
import { ParsedQuery } from '../src/ai/parseSearchQuery';
import { RoomCard } from '../src/components/RoomCard';
import { Room } from '../src/models';
import { SPACING } from '../src/theme';
import { formatRange } from '../src/utils/time';

interface Message extends ChatTurn {
  id: string;
  rooms?: Room[];
  search?: ParsedQuery | null;
  offline?: boolean;
}

const WELCOME: Message = {
  id: 'welcome',
  role: 'assistant',
  text: "Hi! I'm RoomBook AI. Tell me what you need, like how many people, when, and any equipment, and I'll find rooms that are actually free.",
};

export default function Assistant() {
  const theme = useTheme();
  const listRef = useRef<FlatList<Message>>(null);
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const lastSearch = useRef<ParsedQuery | null>(null);
  const nextId = useRef(1);

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busy) return;
    const userMsg: Message = { id: `u${nextId.current++}`, role: 'user', text };
    const history = messages.filter((m) => m.id !== 'welcome').map(({ role, text: t }) => ({ role, text: t }));
    setMessages((m) => [...m, userMsg]);
    setInput('');
    setBusy(true);
    const reply = await askAssistant(history, text, lastSearch.current);
    lastSearch.current = reply.search;
    setMessages((m) => [...m, { id: `a${nextId.current++}`, role: 'assistant', text: reply.text, rooms: reply.rooms, search: reply.search, offline: reply.offline }]);
    setBusy(false);
  };

  const book = (room: Room, search: ParsedQuery | null | undefined) => {
    if (search?.date && search.startMin != null && search.endMin != null) {
      router.push({
        pathname: '/booking/confirm',
        params: {
          roomId: room.id, date: search.date, start: String(search.startMin), end: String(search.endMin),
          purpose: search.purpose ?? '', attendees: search.minCapacity ? String(search.minCapacity) : '',
        },
      });
    } else {
      router.push(`/room/${room.id}/availability`);
    }
  };

  const renderItem = ({ item }: { item: Message }) => {
    const mine = item.role === 'user';
    const timed = item.search?.date && item.search.startMin != null && item.search.endMin != null;
    return (
      <View style={[styles.msgRow, mine && { justifyContent: 'flex-end' }]}>
        {!mine && <MaterialCommunityIcons name="robot-happy-outline" size={24} color={theme.colors.primary} style={{ marginTop: 6 }} />}
        <View style={{ maxWidth: '86%', flexShrink: 1 }}>
          <View style={[styles.bubble, mine
            ? { backgroundColor: theme.colors.primary, borderBottomRightRadius: 4 }
            : { backgroundColor: theme.colors.surfaceVariant, borderBottomLeftRadius: 4 }]}>
            <Text variant="bodyMedium" style={{ color: mine ? theme.colors.onPrimary : theme.colors.onSurface }}>{item.text}</Text>
          </View>
          {item.rooms?.map((r) => (
            <View key={r.id} style={{ marginTop: SPACING.sm }}>
              <RoomCard room={r} />
              <Button mode="contained-tonal" compact icon="calendar-check" style={{ marginTop: -6 }} onPress={() => book(r, item.search)}>
                {timed ? `Book ${formatRange(item.search!.startMin!, item.search!.endMin!)}` : 'Pick a time'}
              </Button>
            </View>
          ))}
          {item.offline && (
            <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}>
              Offline mode: understood without AI, availability checked live
            </Text>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={renderItem}
          contentContainerStyle={{ padding: SPACING.md, gap: SPACING.md }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListFooterComponent={
            <View>
              {busy && (
                <View style={styles.thinking}>
                  <ActivityIndicator size="small" />
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>Thinking…</Text>
                </View>
              )}
              {messages.length === 1 && (
                <View style={styles.starters}>
                  {STARTER_PROMPTS.map((p) => <Chip key={p} icon="lightning-bolt-outline" onPress={() => send(p)}>{p}</Chip>)}
                </View>
              )}
              {!isAIConfigured() && messages.length === 1 && (
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: SPACING.sm }}>
                  No Gemini key found, so the assistant runs in offline mode.
                </Text>
              )}
            </View>
          }
        />
        <View style={[styles.inputBar, { backgroundColor: theme.colors.surface, borderTopColor: theme.colors.outlineVariant }]}>
          <TextInput
            mode="outlined"
            dense
            placeholder="Ask for a room…"
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => send()}
            returnKeyType="send"
            style={{ flex: 1 }}
            outlineStyle={{ borderRadius: 24 }}
          />
          <IconButton icon="send" mode="contained" onPress={() => send()} disabled={busy || !input.trim()} accessibilityLabel="Send" />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  msgRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 30 },
  starters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: SPACING.sm },
  inputBar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SPACING.sm, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth },
});
