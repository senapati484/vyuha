// Original, lightweight contextual bot banter tailored to Vyuha's Elo tiers.
// Zero LLM calls, zero latency, zero third-party copy.

export type BotMoment =
  | "start"
  | "bot_capture_big"
  | "player_capture_big"
  | "bot_check"
  | "player_check"
  | "castle"
  | "promote"
  | "bot_winning"
  | "bot_losing"
  | "bot_won"
  | "player_won"
  | "draw";

type Tier = "beginner" | "club" | "sharp" | "master";

function tierForElo(elo: number): Tier {
  if (elo < 900) return "beginner";
  if (elo < 1600) return "club";
  if (elo < 2100) return "sharp";
  return "master";
}

const LINES: Record<Tier, Record<BotMoment, string[]>> = {
  beginner: {
    start: ["Hey! Ready to have some fun?", "Let's play! I'll try not to hang my queen."],
    bot_capture_big: ["Ooh, shiny! I'll take that.", "Whoa, didn't expect to win that piece!"],
    player_capture_big: ["Oops! My bad, nice grab.", "Well, that piece is gone. Onward!"],
    bot_check: ["Check! Did you see that coming?", "Check! Hope I calculated this right."],
    player_check: ["Yikes, check! Let me run away.", "Ooh, good check!"],
    castle: ["Tucking the king away nice and cozy."],
    promote: ["Pawn leveled up!", "New queen on the board!"],
    bot_winning: ["Hey, I think I'm actually doing okay!"],
    bot_losing: ["You're way sharper than I thought!"],
    bot_won: ["Wait, I won?! Great game, rematch?"],
    player_won: ["Good game! You really outplayed me."],
    draw: ["A draw! I'll definitely take that."],
  },
  club: {
    start: ["Good luck — let's see what opening you pick.", "Ready for a solid game."],
    bot_capture_big: ["Hard to turn down material there.", "Thank you — I'll happily trade up."],
    player_capture_big: ["Sharp eye! I missed that one.", "Ouch, nice tactic."],
    bot_check: ["Check — watch the king position.", "Putting a little pressure on your king."],
    player_check: ["Good check. Let me find the safest reply."],
    castle: ["King safety first."],
    promote: ["Promoting just in time."],
    bot_winning: ["Feels like I have a comfortable edge here."],
    bot_losing: ["You've got the initiative. I need to defend."],
    bot_won: ["Well played! Want to review the turning points?"],
    player_won: ["Nice win! Check the review to see your accuracy."],
    draw: ["Honors even. Ready for another?"],
  },
  sharp: {
    start: ["Let's test our calculation.", "No free pawns today."],
    bot_capture_big: ["Loose pieces rarely survive.", "Precision wins material."],
    player_capture_big: ["Well spotted — I overlooked a line.", "Respect. That was clean."],
    bot_check: ["Check. Every tempo counts.", "Careful — your king is exposed."],
    player_check: ["Interesting check. Adjusting."],
    castle: ["Connecting the rooks."],
    promote: ["Passed pawn converted."],
    bot_winning: ["The position is opening up nicely."],
    bot_losing: ["You found the right counterplay."],
    bot_won: ["Good game. Let's inspect the tactics in Review."],
    player_won: ["Strong finish. Well earned."],
    draw: ["Solid defense. Half a point each."],
  },
  master: {
    start: ["Play your best line.", "Shall we begin?"],
    bot_capture_big: ["That concession decides the imbalance."],
    player_capture_big: ["Accurate. I misread that resource."],
    bot_check: ["Check.", "The king safety fails here."],
    player_check: ["A forcing reply."],
    castle: ["Standard consolidation."],
    promote: ["Endgame converted."],
    bot_winning: ["The advantage looks decisive."],
    bot_losing: ["You are out-calculating me here."],
    bot_won: ["Good game. Run Review to study the critical ply."],
    player_won: ["Impressive calculation. Well played."],
    draw: ["A clean balance. Draw."],
  },
};

export function pickBotLine(elo: number, moment: BotMoment, seed = 0): string {
  const pool = LINES[tierForElo(elo)][moment];
  return pool[Math.abs(seed) % pool.length];
}
