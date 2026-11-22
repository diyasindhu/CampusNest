// Check-in panel with a live countdown. Shown on Booking details and the Home "next booking" card.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, useTheme } from 'react-native-paper';
import { CONFIG } from '../config';
import { Booking } from '../models';
import { CheckInError, checkIn, checkInDeadline, checkInState, formatCountdown } from '../services/checkInService';
import { RADIUS, SPACING, STATUS } from '../theme';
import { formatMin } from '../utils/time';

interface Props {
  booking: Booking;
  /** Only the person who booked gets the button; others just see the status. */
  canCheckIn: boolean;
  /** Called after a check-in, or when the timer runs out, so the screen reloads. */
  onChange: () => void;
  compact?: boolean;
}

const timeOf = (d: Date) => formatMin(d.getHours() * 60 + d.getMinutes());

export function CheckInCard({ booking, canCheckIn, onChange, compact }: Props) {
  const theme = useTheme();
  const [now, setNow] = useState(() => new Date());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = checkInState(booking, now);

  // Tick every second while the countdown matters.
  const ticking = state.kind === 'open' || state.kind === 'too_early';
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, [ticking]);

  // When the deadline passes, reload: the sweep releases the booking.
  const missed = state.kind === 'missed';
  useEffect(() => {
    if (missed) onChange();
  }, [missed, onChange]);

  const doCheckIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await checkIn(booking.id, booking.userId);
      onChange();
    } catch (e) {
      setError(e instanceof CheckInError ? e.message : 'Could not check in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (booking.status === 'released') {
    return (
      <Card style={[styles.card, { backgroundColor: STATUS.booked + '18' }]} mode="contained">
        <Card.Content>
          <Text variant="titleSmall" style={{ color: STATUS.booked, fontWeight: '700' }}>⏱️ Released: no check-in</Text>
          <Text variant="bodySmall" style={{ marginTop: 2 }}>
            Nobody checked in within {CONFIG.checkInGraceMin} minutes of the start, so the room was freed for others.
          </Text>
        </Card.Content>
      </Card>
    );
  }

  if (state.kind === 'checked_in') {
    return (
      <Card style={[styles.card, { backgroundColor: STATUS.available + '18' }]} mode="contained">
        <Card.Content>
          <Text variant="titleSmall" style={{ color: STATUS.available, fontWeight: '700' }}>✅ Checked in at {timeOf(state.at)}</Text>
          {!compact && <Text variant="bodySmall" style={{ marginTop: 2 }}>The room is yours until the booking ends.</Text>}
        </Card.Content>
      </Card>
    );
  }

  if (state.kind === 'too_early') {
    // Only worth showing once the booking is today and less than a few hours away.
    const msToOpen = state.opensAt.getTime() - now.getTime();
    if (compact && msToOpen > 3 * 3600_000) return null;
    return (
      <Card style={styles.card} mode="contained">
        <Card.Content>
          <Text variant="titleSmall" style={{ fontWeight: '700' }}>📍 Check-in opens at {timeOf(state.opensAt)}</Text>
          <Text variant="bodySmall" style={{ marginTop: 2, color: theme.colors.onSurfaceVariant }}>
            {msToOpen < 24 * 3600_000 ? `In ${formatCountdown(msToOpen)}. ` : ''}
            Check in between {timeOf(state.opensAt)} and {timeOf(checkInDeadline(booking))} or the room is released.
          </Text>
        </Card.Content>
      </Card>
    );
  }

  if (state.kind === 'open') {
    const windowMs = (CONFIG.checkInOpensMin + CONFIG.checkInGraceMin) * 60_000;
    const urgent = state.msLeft < 5 * 60_000;
    const color = urgent ? STATUS.booked : STATUS.soon;
    return (
      <Card style={[styles.card, { borderColor: color, borderWidth: 1.5 }]} mode="outlined">
        <Card.Content style={{ gap: 6 }}>
          <View style={styles.row}>
            <Text variant="titleSmall" style={{ fontWeight: '700', flex: 1 }}>📍 Check in now</Text>
            <Text variant="titleLarge" style={{ color, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
              {formatCountdown(state.msLeft)}
            </Text>
          </View>
          {/* Plain Views instead of Paper's ProgressBar, which renders far too tall on web. */}
          <View style={[styles.track, { backgroundColor: theme.colors.surfaceVariant }]}>
            <View style={[styles.fill, { width: `${Math.min(100, (state.msLeft / windowMs) * 100)}%`, backgroundColor: color }]} />
          </View>
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            Check in by {timeOf(state.deadline)} or the room will be released for others.
          </Text>
          {canCheckIn && (
            <Button mode="contained" icon="map-marker-check" onPress={doCheckIn} loading={busy} disabled={busy} buttonColor={STATUS.available} textColor="#FFFFFF">
              {"I'm here, check in"}
            </Button>
          )}
          {error && <Text variant="bodySmall" style={{ color: STATUS.booked }}>{error}</Text>}
        </Card.Content>
      </Card>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS, marginTop: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
});
