// Home card: pick a date, start time, duration and group size, then see which rooms are free.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, IconButton, SegmentedButtons, Text, useTheme } from 'react-native-paper';
import { CONFIG } from '../config';
import { RADIUS, SPACING } from '../theme';
import { addDays, formatDate, formatMin, nowMin, todayStr, weekdayOf } from '../utils/time';

const DURATIONS = [60, 120, 180];
const MAX_ATTENDEES = 200;

export function FindRoomCard() {
  const theme = useTheme();
  const today = todayStr();
  const dates = useMemo(() => [0, 1, 2, 3, 4, 5, 6].map((d) => addDays(today, d)), [today]);

  const [date, setDate] = useState(today);
  const [start, setStart] = useState<number | null>(null);
  const [duration, setDuration] = useState(60);
  const [attendees, setAttendees] = useState(4);

  // Hourly start times; on today, hide hours that have already started.
  const hours: number[] = [];
  const earliest = date === today ? nowMin() : 0;
  for (let m = CONFIG.dayStartMin; m < CONFIG.dayEndMin; m += 60) if (m >= earliest) hours.push(m);
  const startMin = start != null && hours.includes(start) ? start : hours[0] ?? null;
  const endMin = startMin != null ? Math.min(startMin + duration, CONFIG.dayEndMin) : null;

  const find = () => {
    if (startMin == null || endMin == null) return;
    router.push({ pathname: '/find', params: { date, start: String(startMin), end: String(endMin), attendees: String(attendees) } });
  };

  const setCount = (n: number) => setAttendees(Math.max(1, Math.min(MAX_ATTENDEES, n)));

  return (
    <Card style={styles.card} mode="elevated">
      <Card.Content>
        <Text variant="titleMedium" style={{ fontWeight: '700' }}>🔎 Find a free room</Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: SPACING.sm }}>
          {"Pick when and how many people. We'll show every room that's free."}
        </Text>

        <Text variant="labelMedium" style={styles.label}>Date</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {dates.map((d) => (
            <Chip key={d} compact selected={date === d} showSelectedOverlay onPress={() => setDate(d)}>
              {d === today || d === addDays(today, 1) ? formatDate(d, true) : `${weekdayOf(d)} ${d.slice(8)}`}
            </Chip>
          ))}
        </ScrollView>

        <Text variant="labelMedium" style={styles.label}>Start time</Text>
        {hours.length === 0 ? (
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>No more slots today. Pick another day.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {hours.map((m) => (
              <Chip key={m} compact selected={startMin === m} showSelectedOverlay onPress={() => setStart(m)}>{formatMin(m)}</Chip>
            ))}
          </ScrollView>
        )}

        <Text variant="labelMedium" style={styles.label}>Duration</Text>
        <SegmentedButtons
          value={String(duration)}
          onValueChange={(v) => setDuration(Number(v))}
          density="small"
          buttons={DURATIONS.map((d) => ({ value: String(d), label: d === 60 ? '1 hour' : `${d / 60} hours` }))}
        />

        <View style={styles.peopleRow}>
          <Text variant="labelMedium" style={{ flex: 1 }}>Number of people</Text>
          <IconButton icon="minus" mode="contained-tonal" size={18} onPress={() => setCount(attendees - 1)}
            disabled={attendees <= 1} accessibilityLabel="Fewer people" />
          <Text variant="titleMedium" style={styles.count}>{attendees}</Text>
          <IconButton icon="plus" mode="contained-tonal" size={18} onPress={() => setCount(attendees + 1)}
            onLongPress={() => setCount(attendees + 10)} accessibilityLabel="More people" />
        </View>

        <Button mode="contained" icon="magnify" onPress={find} disabled={startMin == null} style={{ marginTop: SPACING.sm }}>
          Find free rooms
        </Button>
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS, marginBottom: SPACING.md },
  label: { marginTop: SPACING.sm, marginBottom: 6 },
  row: { gap: 6 },
  peopleRow: { flexDirection: 'row', alignItems: 'center', marginTop: SPACING.sm },
  count: { minWidth: 32, textAlign: 'center', fontWeight: '700' },
});
