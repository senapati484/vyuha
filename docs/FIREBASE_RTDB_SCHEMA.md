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
| `users/<uid>` | Profile, ratings (`bullet`/`blitz`/`rapid`), W/L/D stats, `activeGameId` | Read: signed-in · Write: owner |
| `usernames/<handle>` | Unique lowercase handle → `uid` reservation | Read: signed-in · Write: claim if free |
| `presence/<uid>` | Live `online` flag via `onDisconnect()`, `status` (`idle`/`searching`/`playing`) | Read: signed-in · Write: owner |
| `matchmaking/<tcKey>/<uid>` | Quick-match queue partitioned by time control (`60+0`, `180+2`, `300+0`, `600+0`, `900+10`) | Indexed by `rating`, `createdAt`, `matchedGameId` |
| `games/<gameId>` | Live match state (`white`, `black`, `fen`, `turn`, `ply`, `whiteMs`, `blackMs`, `lastMoveAt`, `moves/<ply>`, draw/rematch/result) | Read/Write: seated players (or open waiting seat join) |
| `invites/<CODE>` | 6-char uppercase friend invite codes (`?game=<CODE>`) | Read: signed-in · Write: creator or single claim |
| `userGames/<uid>/<gameId>` | Cloud game history (both **online** and **bot** matches) | Read: owner · Write: owner or match opponent · Indexed by `dateMs` |
| `leaderboard/<category>/<uid>` | Public ranked leaderboard per category (`bullet`/`blitz`/`rapid`) | Read: **public** · Write: owner · Indexed by `rating` |
| `chat/<gameId>/<msgId>` | Real-time match chat isolated from `games/<gameId>` move listeners | Read/Write: seated players (`<= 240` chars, append-only) |

---

## 3. Fair-Play & Clock Sync Notes (Spark Free Plan)

- **Synchronized clocks:** Clients subscribe to `.info/serverTimeOffset` so remaining time (`whiteMs` / `blackMs`) always subtracts elapsed server time (`Date.now() + offset - lastMoveAt`), eliminating skew between devices.
- **No-cheating UI guardrails:** During active online matches, `Hint`, `Undo`, and live `Why?` analysis are disabled; `Review` and `Why?` unlock automatically once the game finishes.
- **Spark plan trust boundary:** Security rules enforce authentication, turn ownership on `moves/<ply>`, single-claim invites, non-decreasing `ratingApplied`, and strict schema validation. For prize/tournament play with cryptographic server-side move validation and authoritative clocks, add a Blaze Cloud Function or lightweight Node API route calling `chess.js` before writing moves.
