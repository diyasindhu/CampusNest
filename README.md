# CampusNest: Campus Space Booking

A React Native (Expo) app for finding and reserving classrooms, study rooms, seminar halls and labs.
It checks for time-slot conflicts, includes an admin mode, and has four AI features.
Mobile Computing lab project.

## Steps to run
Step 1: Clone the repository

Step 2: Navigate to the project folder
bash
cd CampusNest

Step 3: Install dependencies
bash
npm install

Step 4: Start the application
bash
npm start

Step 5: Open the application
Open the localhost URL displayed in the terminal.

Step 6: Login
Enter the demo credentials given below.

## Run it

Requirements: Node 20+ and the **Expo Go** app on your phone (Android or iOS).

```bash
npm install
cp .env.example .env        # then paste your Gemini key (optional, see below)
npx expo start              # scan the QR code with Expo Go
```

Phone and laptop must be on the same Wi-Fi. If they aren't, run `npx expo start --tunnel`.

### Run it on your laptop (browser, phone-sized)
1. `npx expo start`, then press **`w`**. The app opens at `http://localhost:8081`.
2. In Chrome or Edge press **F12**, then **Ctrl+Shift+M**, and pick a phone (e.g. iPhone 14 / Pixel 7) at the top.

The browser keeps its own data, separate from any phone. Booking reminders (notifications) don't fire on web; everything else works.
For SQLite in the browser, `metro.config.js` allows `.wasm` files and `app.json` sends the COOP/COEP headers that browsers require.

```bash
npm test            # Jest unit tests (conflict logic, IDs, slots, status, AI sanitisers, offline parser, ranking)
npm run typecheck   # TypeScript
```

### AI key (optional)
1. Get a free key at <https://aistudio.google.com/apikey>.
2. Put it in `.env` as `EXPO_PUBLIC_GEMINI_API_KEY=...`, then restart `npx expo start`.
3. The model name is in `src/config.ts` (`geminiModel`). Change it there if Google retires that model.

**Without a key the app still works.** Every AI feature falls back to a non-AI path, and Profile shows "Fallbacks in use".

## Accounts

Sign in with email + password, or tap **"New here? Create an account"** to sign up. New accounts are always **students**. Admin accounts (`@admin.ac`) can't be created from the app.

Team accounts seeded on first launch (not shown in the app; share them privately). They're listed in `src/db/demoAccounts.ts`:

| Name | Role | Email | Password |
|---|---|---|---|
| Diya | **Admin** | diya@admin.ac | roombook123 |
| Avani | Student | avani@college.edu | roombook123 |
| Aakshi | Student | aakshi@college.edu | roombook123 |
| Aakhila | Student | aakhila@college.edu | roombook123 |

Passwords are never stored. The app stores a random salt and `SHA-256(salt + password)` (expo-crypto). Sign-in gives the same error for "no such email" and "wrong password", so accounts can't be probed.

On first launch the app seeds 18 rooms and about 25 bookings spread over the past 2 weeks and the next 7 days.
There is no reset button in the app. Schema changes are applied by migrations in `src/db/database.ts`, which keep existing accounts and bookings. To get fresh demo data, clear Expo Go's app data (or the browser's site data for the web build).

## Features

**Student:** dashboard (**Find a free room** card, **AI Assistant** entry, greeting, quick access, next booking, available now, favourites) · Explore with text search, filter sheet and **AI Smart Search** · room details with today's timeline · month calendar with consecutive multi-slot selection · conflict-checked booking with **Smart Alternatives** · booking ID `RB-YYYYMMDD-NNN` · My Bookings (Upcoming / Completed / Cancelled) · cancel with confirm dialog · favourites · Activity stats with **AI Usage Insight** · local reminders · dark mode.

**Check-in & no-show release:** a booking has to be claimed at the room. Check-in opens **at the start time** (`CONFIG.checkInOpensMin = 0`) and stays open for **10 minutes** (`CONFIG.checkInGraceMin = 10`). For a 4:00–5:00 PM booking that means 4:00–4:10 PM. If nobody taps **"I'm here, check in"** in that window, the booking becomes a **No-show** and the room is **released**, so it shows as free and can be booked again straight away. Booking details and Home show a live countdown. A notification at the start time says "Time to check in". Admin dashboard shows *Checked in today* and *No-shows (7 days)*. Rules are pure functions in `src/services/checkInRules.ts`. The release runs as one SQL `UPDATE` (`releaseNoShows` in `bookingRepo.ts`) before every screen loads and inside the booking transaction.

**Find a free room:** on Home, pick a date, start time, duration (1–3 h) and number of people. The results screen lists every room that is free for that whole slot and seats the group, smallest fitting room first (`rankBySize` in `src/services/findService.ts`). **Book** goes straight to the confirm screen with the time filled in. If nothing is free, "1 hour earlier / later" shifts the slot.

**Admin:** dashboard (tiles, utilisation today, top 5 rooms this week, today's bookings) · room CRUD with validation · active/maintenance toggle (disabled rooms are hidden from students) · delete blocked when upcoming bookings exist ("Disable instead") · all bookings, filterable by date, room and status, with cancel.

### AI features
| Feature | Where | What the AI does | Fallback |
|---|---|---|---|
| Smart Search | Explore → "✨ Ask RoomBook" | Turns a sentence into filter JSON, which is validated and clamped by `sanitizeParsedQuery`. Results are filtered by **our** conflict logic. | Snackbar, then the manual filter sheet opens |
| Usage Insight | Profile → My activity | Writes 2–3 friendly sentences from **aggregated numbers only** (no names or emails) | Template sentence from the same stats |
| Smart Alternatives | After a booking conflict | Rule-based recommendation heuristic, no API call | n/a (offline by design) |
| Room Assistant (chat) | Home → "✨ Chat with RoomBook AI" | Multi-turn chat. Gemini gets the room catalogue (no user data) and the last few messages, writes a short reply and a search JSON (validated by `sanitizeAssistantJSON`). **Our** `findRooms` checks live availability, and the top 3 rooms appear with a Book button. Follow-ups like "make it 20 people" build on the previous search. | `localParse` (regex/keywords: group size, today/tomorrow/weekday, 3 pm / 2–4 pm / 13:00, room types, facilities). Still returns real free rooms, labelled "Offline mode" |

The AI only interprets or explains. It never decides whether a booking is valid.

## Architecture (for the viva)

```
app/ (screens: UI only, no SQL)
  ↓ hooks/      ViewModels: useRooms, useMyBookings, useFavorites, useStats, useAuth
  ↓ services/   business rules: bookingRules (pure), bookingService, slotService, statusService,
  ↓             alternativesService, statsService, notificationService
  ↓ repositories/  roomRepo, bookingRepo, userRepo, favoriteRepo (all SQL lives here)
  ↓ db/         expo-sqlite: schema, migrations, seed
src/ai/        gemini.ts (fetch + 8 s timeout + errors), parseSearchQuery.ts, usageInsight.ts, assistant.ts
```

Key points:
- **Conflict rule:** `aStart < bEnd && bStart < aEnd`. Back-to-back bookings (3–4 and 4–5) are allowed. See `src/services/bookingRules.ts`.
- **Transactional booking:** `createBooking()` runs validation, the room-conflict check, the same-user check and the insert inside a single `withExclusiveTransactionAsync`, so two writes can't take the same slot.
- **Times** are stored as minutes from midnight (15:00 → 900) and dates as `'YYYY-MM-DD'`, which keeps overlap checks simple integer comparisons.
- **Check-in / release:** stored status is `confirmed`, `cancelled` or `released` (no-show), plus `checked_in_at`. A no-show is released lazily: whenever data loads or someone books, so no background job is needed.
- **Derived status:** "Completed", "Upcoming" and "Starting soon" are computed from the clock and never stored.
- **Reminders:** a local notification is scheduled N minutes before the booking (15/30/60, set in Profile). Its id is kept in AsyncStorage so cancelling a booking also cancels the reminder.

## Manual test checklist
The spec's 14 test cases all map onto the demo data. Some quick ones:
- As **Kanika Debnath**, open **A-204 → Book now → tomorrow** and tap the red 3:00 PM slot. Khushi holds it, so "Try these instead" appears. The transactional check in `createBooking()` is the backstop if two people race for the same slot.
- As **Khushi**, book any other room tomorrow 3–4 PM. It's rejected with "You already have a booking at this time".
- Book 4–5 PM straight after a 3–4 PM booking. This is allowed (back-to-back).
- Profile → Send test reminder. The notification arrives in 10 s.
- As **Khushi**, open Home: today's seeded booking shows the check-in card. Tap **I'm here, check in**, and the badge turns *Checked in*. If you let the countdown hit zero instead, the booking becomes *No-show* and the room shows as free.
- Admin → Rooms → turn A-204 off. It disappears from student Explore, and its detail page shows a banner.
- Turn on airplane mode, then use Smart Search. You get the fallback snackbar and the filters open.

## Notes
- `.npmrc` sets `legacy-peer-deps=true` to get past a react-dom peer conflict from react-native-paper.
- Local notifications work in Expo Go. Remote push isn't used.
- The app targets Android and iOS through Expo Go. Web isn't supported, because exclusive SQLite transactions aren't available there.
