# Firebase Realtime Database Setup & Schema (Spark Free Plan)

Project: **`vyuha-fd566`**
Database URL: **`https://vyuha-fd566-default-rtdb.firebaseio.com`**

---

## 1. One-Time Console Setup (3 steps, ~2 minutes)

1. **Enable Google Sign-In:**
   - Firebase Console → **Authentication** → **Sign-in method** → **Google** → Toggle **Enable** → pick a support email → **Save**.
   - Check **Authentication → Settings → Authorized domains**: `localhost` is enabled by default; add your production domain (e.g., `your-app.vercel.app`) when deploying.
2. **Publish Security Rules (replaces temporary Test mode rules):**
   - Firebase Console → **Realtime Database** → **Rules**.
   - Paste the full contents of [`database.rules.json`](../database.rules.json) and click **Publish**.
3. **Add Web App Credentials to `web/.env.local`:**
   - Firebase Console → **Project Settings** (gear icon) → **General** → **Your apps** → click **`</>` (Web)** → register `vyuha-web`.
   - Copy `.env.example` into `web/.env.local` and fill in the 7 `NEXT_PUBLIC_FIREBASE_*` values.
   - Restart `npm run dev` in `web/`.

> **Never commit `web/.env.local`.** Both `.gitignore` and `web/.gitignore` exclude `.env.*` automatically.

---

## 2. Database Architecture (Flat, Shallow, Low-Bandwidth)

Unlike Firestore, Firebase Realtime Database downloads entire subtrees when read. Every top-level node is intentionally flat so clients only subscribe to what is on screen:

| Top-level path | Purpose | Access |
|---|---|---|
| `users/<uid>` | Profile, `bio`, `country`, `handle`, `joinedAt`, ratings (`bullet`/`blitz`/`rapid`), `peakRatings`, W/L/D stats (`bestStreak`), `botProgress/<botId>` (1–3 stars, best accuracy, wins), `coachPrefs`, `awards`, `activeGameId` | Read: signed-in · Write: owner |
| `userDirectory/<uid>` | Lightweight player directory (`displayName`, `handle`, `photoURL`, `country`, `rapid`, `blitz`, `bullet`) for friend search | Read: signed-in · Write: owner · Indexed by `handle`, `displayName`, `rapid` |
| `usernames/<handle>` | Unique lowercase handle → `uid` reservation | Read: signed-in · Write: claim if free / owner release |
| `presence/<uid>` | Live `online` flag via `onDisconnect()`, `status` (`idle`/`searching`/`playing`) | Read: signed-in · Write: owner |
| `friends/<uid>/<friendUid>` | Bidirectional accepted friend edges (`handle`, `displayName`, `photoURL`, `since`) | Read: signed-in · Write: owner or accepted friend request peer |
| `friendRequests/<toUid>/<fromUid>` | Incoming pending friend requests | Read: recipient/sender · Write: sender/recipient |
| `friendRequestsSent/<fromUid>/<toUid>` | Outgoing pending friend requests | Read: sender/recipient · Write: sender/recipient |
| `challenges/<toUid>/<challengeId>` | Direct friend game challenges (`inviteCode`, `gameId`, `baseSec`, `incSec`, `fromRating`, `status`) | Read: recipient/sender · Write: sender create / recipient update |
| `dmThreads/<threadId>` | Direct message thread metadata (`sortedUidA_sortedUidB`) | Read/Write: thread members only |
| `dmMessages/<threadId>/<msgId>` | Append-only DM messages (`<= 400` chars) | Read/Write: thread members only |
| `userInbox/<uid>/<threadId>` | Per-user DM inbox preview rows with `unread` counter and `lastAt` | Read: owner · Write: thread members · Indexed by `lastAt` |
| `notifications/<uid>/<notifId>` | Unified alerts (`friend_request`, `friend_accepted`, `challenge`, `dm`) with `read` flag | Read: owner · Write: owner or sender create · Indexed by `createdAt`, `read` |
| `ratingHistory/<uid>/<category>/<entryId>` | Rating progression curve points (`rating`, `delta`, `gameId`, `ts`) for profile charts | Read: signed-in · Write: owner · Indexed by `ts` |
| `matchmaking/<tcKey>/<uid>` | Quick-match queue partitioned by time control (`60+0`, `180+2`, `300+0`, `600+0`, `900+10`) | Indexed by `rating`, `createdAt`, `matchedGameId` |
| `games/<gameId>` | Live match state (`white`, `black`, `fen`, `turn`, `ply`, `whiteMs`, `blackMs`, `lastMoveAt`, `moves/<ply>`, draw/rematch/result) | Read/Write: seated players (or open waiting seat join) |
| `invites/<CODE>` | 6-char uppercase friend invite codes (`?game=<CODE>`) | Read: signed-in · Write: creator or single claim |
| `userGames/<uid>/<gameId>` | **Lightweight** game summary rows (`kind`: `online`/`friend`/`bot`/`coach`, `white`/`black` sides, `score`, `result`, `ratingBefore`/`After`/`Delta`, accuracies, `openingEco`/`openingName`, `tcKey`, `category`, `durationSec`, `starred`, `assistsUsed`, `coachId`) | Read: signed-in · Write: owner · Indexed by `dateMs`, `kind`, `category`, `starred` |
| `gameArchives/<uid>/<gameId>` | **Heavy** full replay payload (`startFen`, `finalFen`, `pgn`, `uciMoves`, `sanMoves`, cached WASM `review`) loaded on demand | Read: signed-in · Write: owner |
| `leaderboard/<category>/<uid>` | Public ranked leaderboard per category (`bullet`/`blitz`/`rapid`) | Read: **public** · Write: owner · Indexed by `rating` |
| `chat/<gameId>/<msgId>` | Real-time match chat isolated from `games/<gameId>` move listeners | Read/Write: seated players (`<= 240` chars, append-only) |

---

## 3. Clear Friend Lookup & Atomic Lifecycle

Anyone signed in can find **any other user** by:
1. **Exact Firebase User ID (`UID`)** → `O(1)` lookup on `userDirectory/<uid>` (falls back to `users/<uid>` for older accounts).
2. **Exact `@handle`** (with or without leading `@`) → `O(1)` lookup on `usernames/<handle>` → `userDirectory/<uid>`.
3. **Partial Display Name, Handle, or UID substring** → indexed scan on `userDirectory` (with `users` fallback).

Every friend transition executes as a **single atomic RTDB multi-path `update(ref(db), ...)`** against pre-write security rules — preventing one-way friendships or race-condition `PERMISSION_DENIED` errors:

```mermaid
flowchart LR
  S["Search (Name / @handle / UID)"] --> R{"Check state"}
  R -->|"Already friends"| F["Show Friends badge"]
  R -->|"They already requested you"| ACC["Auto-Accept atomically"]
  R -->|"None"| SEND["sendFriendRequest\n(atomic multi-path update)"]
  SEND --> FR["friendRequests/<to>/<from>\n+ friendRequestsSent/<from>/<to>\n+ notifications/<to>"]
  FR -->|"Accept"| ACC
  ACC --> EDGE["friends/<a>/<b> = true\nfriends/<b>/<a> = true\ndelete both request nodes\n+ friend_accepted notif"]
  FR -->|"Decline / Cancel"| DEL["Delete both request nodes\natomically"]
  EDGE -->|"Remove"| REM["Delete both friends nodes\natomically"]
```

---

## 4. Bandwidth & Fair-Play Notes (Spark Free Plan)

- **Split history/archives:** Profile lists only read shallow `userGames/<uid>` summary rows. Full PGN/UCI move lists and cached WASM Game Review JSON live in `gameArchives/<uid>/<gameId>` and load strictly when a player opens `Review`. Once reviewed, subsequent visits render instantaneously in `0ms`.
- **Synchronized clocks:** Clients subscribe to `.info/serverTimeOffset` so remaining time (`whiteMs` / `blackMs`) always subtracts elapsed server time (`Date.now() + offset - lastMoveAt`), eliminating skew between devices.
- **No-cheating UI guardrails:** During active online matches, `Hint`, `Undo`, and live `Why?` analysis are disabled; `Review` and `Why?` unlock automatically once the game finishes.
- **Spark plan trust boundary:** Security rules enforce authentication, turn ownership on `moves/<ply>`, single-claim invites, thread-member DM isolation, non-decreasing `ratingApplied`, and strict schema validation. For prize/tournament play with cryptographic server-side move validation and authoritative clocks, add a Blaze Cloud Function or lightweight Node API route calling `chess.js` before writing moves.
