// Find a Room results: every room free for the chosen slot that seats the group, best fit first.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Button, Card, Text, useTheme } from 'react-native-paper';
import { RoomCard } from '../src/components/RoomCard';
import { EmptyState, ErrorState, SkeletonList } from '../src/components/States';
import { useFocusData } from '../src/hooks/useFocusData';
import { findRooms } from '../src/hooks/useRooms';
import { rankBySize, shiftWindow } from '../src/services/findService';
import { RADIUS, SPACING, STATUS } from '../src/theme';
import { formatDate, formatRange, nowMin, todayStr, weekdayOf } from '../src/utils/time';

export default function FindResults() {
  const theme = useTheme();
  const p = useLocalSearchParams<{ date: string; start: string; end: string; attendees: string }>();
  const date = p.date ?? todayStr();
  const startMin = Number(p.start);
  const endMin = Number(p.end);
  const attendees = Math.max(1, Number(p.attendees) || 1);

  const { data, loading, error, refreshing, refresh, reload } = useFocusData(
    async () => rankBySize(await findRooms({ date, startMin, endMin, minCapacity: attendees }), attendees),
    [date, startMin, endMin, attendees],
  );

  const rel = formatDate(date, true); // "Today" / "Tomorrow" / "25 Nov 2026"
  const when = `${rel === formatDate(date) ? weekdayOf(date) : rel}, ${formatDate(date)}`;
  const count = data?.length ?? 0;

  const shift = (delta: number) => {
    const w = shiftWindow(startMin, endMin, delta);
    if (!w) return;
    router.setParams({ start: String(w.startMin), end: String(w.endMin) });
  };
  const canEarlier = !!shiftWindow(startMin, endMin, -60) && !(date === todayStr() && startMin - 60 < nowMin());
  const canLater = !!shiftWindow(startMin, endMin, 60);

  const book = (roomId: string) =>
    router.push({
      pathname: '/booking/confirm',
      params: { roomId, date, start: String(startMin), end: String(endMin), attendees: String(attendees) },
    });

  const header = (
    <Card style={styles.summary} mode="contained">
      <Card.Content style={{ gap: 2 }}>
        <Text variant="titleMedium" style={{ fontWeight: '700' }}>{when}</Text>
        <Text variant="bodyLarge">{formatRange(startMin, endMin)} · 👥 {attendees} {attendees === 1 ? 'person' : 'people'}</Text>
        {!loading && (
          <Text variant="labelLarge" style={{ color: count ? STATUS.available : STATUS.booked, marginTop: 4 }}>
            {count} {count === 1 ? 'room' : 'rooms'} free · best fit first
          </Text>
        )}
      </Card.Content>
    </Card>
  );

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Free rooms' }} />
      <FlatList
        contentContainerStyle={{ padding: SPACING.md, paddingBottom: SPACING.xl }}
        data={loading ? [] : data ?? []}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        renderItem={({ item, index }) => (
          <View>
            {index === 0 && <Text variant="labelMedium" style={{ color: theme.colors.primary, marginBottom: 4 }}>⭐ Best fit for your group</Text>}
            <RoomCard room={item} />
            <Button mode="contained-tonal" icon="calendar-check" onPress={() => book(item.id)} style={styles.bookBtn}>
              Book {formatRange(startMin, endMin)}
            </Button>
          </View>
        )}
        ListEmptyComponent={
          loading ? <SkeletonList /> : error ? <ErrorState message={error} onRetry={reload} /> : (
            <View>
              <EmptyState icon="calendar-remove-outline" title="No room free for that slot"
                message={`Nothing that seats ${attendees} is free then. Try a nearby time.`} />
              <View style={styles.shiftRow}>
                <Button mode="outlined" icon="arrow-left" disabled={!canEarlier} onPress={() => shift(-60)}>1 hour earlier</Button>
                <Button mode="outlined" icon="arrow-right" contentStyle={{ flexDirection: 'row-reverse' }} disabled={!canLater} onPress={() => shift(60)}>1 hour later</Button>
              </View>
            </View>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { borderRadius: RADIUS, marginBottom: SPACING.md },
  bookBtn: { marginTop: -4, marginBottom: SPACING.md },
  shiftRow: { flexDirection: 'row', justifyContent: 'center', gap: SPACING.sm },
});
