import type { MafiaGameEngine, InternalGame } from './gameEngine.ts';
import { MAX_PLAYERS } from './gameEngine.ts';

function randomBotSuffix(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

const BOT_ROSTER = [
  { name: 'Vito', avatar: 0 },
  { name: 'Elena', avatar: 5 },
  { name: 'Marlowe', avatar: 2 },
  { name: 'Clara', avatar: 7 },
  { name: 'Silvio', avatar: 1 },
  { name: 'Nadia', avatar: 10 },
  { name: 'Dante', avatar: 3 },
  { name: 'Iris', avatar: 4 },
  { name: 'Bruno', avatar: 6 },
  { name: 'Lucia', avatar: 8 },
  { name: 'Gideon', avatar: 9 },
  { name: 'Maren', avatar: 11 },
  { name: 'Tomas', avatar: 2 },
  { name: 'Beatrice', avatar: 5 },
];

export class BotOrchestrator {
  private engine: MafiaGameEngine;
  private actedPhaseKey = new Map<string, string>();
  private chatPhaseKey = new Map<string, string>();

  constructor(engine: MafiaGameEngine) {
    this.engine = engine;
  }

  addBotsToRoom(roomId: string, count: number): number {
    const room = this.engine.rooms.get(roomId);
    if (!room || room.status !== 'lobby') return 0;

    const members = this.engine.roomMembers.get(roomId) ?? [];
    const existingNames = new Set(members.map((m) => m.username.toLowerCase()));
    let added = 0;

    for (let i = 0; i < count; i++) {
      if ((this.engine.roomMembers.get(roomId)?.length ?? 0) >= MAX_PLAYERS) break;
      const pick =
        BOT_ROSTER.find((b) => !existingNames.has(b.name.toLowerCase())) ?? {
          name: `Agent ${members.length + added + 1}`,
          avatar: (members.length + added) % 12,
        };
      existingNames.add(pick.name.toLowerCase());

      const botId = `bot-${randomBotSuffix()}`;
      this.engine.upsertProfile(botId, pick.name, pick.avatar, true);
      this.engine.joinRoom(botId, room.code);
      added++;
    }
    return added;
  }

  /**
   * Called on server tick (every 1s) to drive realistic bot actions during night,
   * discussion, and voting phases without bypassing any server validation.
   */
  tickBots(): void {
    const activeGameIds = new Set<string>();
    for (const game of this.engine.games.values()) {
      if (game.status !== 'playing') continue;
      activeGameIds.add(game.id);
      const phaseKey = `${game.id}:${game.day_number}:${game.phase}`;

      if (game.phase === 'night') {
        this.runBotNightActions(game, phaseKey);
      } else if (game.phase === 'discussion') {
        this.runBotDiscussion(game, phaseKey);
      } else if (game.phase === 'voting') {
        this.runBotVoting(game, phaseKey);
      }
    }

    if (this.actedPhaseKey.size > 0 || this.chatPhaseKey.size > 0) {
      for (const key of this.actedPhaseKey.keys()) {
        const gameId = key.slice(0, key.indexOf(':'));
        if (!activeGameIds.has(gameId)) {
          this.actedPhaseKey.delete(key);
        }
      }
      for (const key of this.chatPhaseKey.keys()) {
        const gameId = key.slice(0, key.indexOf(':'));
        if (!activeGameIds.has(gameId)) {
          this.chatPhaseKey.delete(key);
        }
      }
    }
  }

  private runBotNightActions(game: InternalGame, phaseKey: string): void {
    const aliveBots = game.players.filter((p) => p.is_alive && p.is_bot);
    for (const bot of aliveBots) {
      const actorKey = `${phaseKey}:${bot.user_id}`;
      if (this.actedPhaseKey.get(actorKey) === phaseKey) continue;

      const secret = game.roles[bot.user_id];
      if (!secret || secret.role === 'civilian' || secret.role === 'jester') {
        this.actedPhaseKey.set(actorKey, phaseKey);
        continue;
      }

      // Slight stagger so night feels alive when watching Mafia targets
      const alivePlayers = game.players.filter((p) => p.is_alive);

      try {
        if (secret.team === 'mafia') {
          const targets = alivePlayers.filter((p) => game.roles[p.user_id]?.team !== 'mafia');
          if (targets.length > 0) {
            // Coordinate with existing mafia kill vote if present
            const existingKill = Object.values(game.night_actions).find(
              (a) => a.day === game.day_number && a.action === 'kill'
            );
            const target =
              existingKill && targets.some((t) => t.user_id === existingKill.target_id)
                ? targets.find((t) => t.user_id === existingKill.target_id)!
                : targets[Math.floor(Math.random() * targets.length)];

            // Post brief Mafia whisper before submitting
            const mafiaChatKey = `${phaseKey}:mchat:${bot.user_id}`;
            if (!this.chatPhaseKey.has(mafiaChatKey)) {
              this.chatPhaseKey.set(mafiaChatKey, phaseKey);
              this.engine.sendMessage(
                game.id,
                bot.user_id,
                'mafia',
                `I say we move on ${target.username} tonight.`
              );
            }

            this.engine.submitNightAction(game.id, bot.user_id, 'kill', target.user_id);
          }
        } else if (secret.role === 'detective') {
          const alreadyChecked = new Set(
            game.private_results
              .filter((r) => r.user_id === bot.user_id)
              .map((r) => r.payload.target_user_id)
          );
          const unseen = alivePlayers.filter(
            (p) => p.user_id !== bot.user_id && !alreadyChecked.has(p.user_id)
          );
          const pool =
            unseen.length > 0
              ? unseen
              : alivePlayers.filter((p) => p.user_id !== bot.user_id);
          if (pool.length > 0) {
            const target = pool[Math.floor(Math.random() * pool.length)];
            this.engine.submitNightAction(game.id, bot.user_id, 'investigate', target.user_id);
          }
        } else if (secret.role === 'doctor') {
          const state = game.doctor_states[bot.user_id];
          const validTargets = alivePlayers.filter((p) => {
            if (p.user_id === bot.user_id) return false;
            if (state?.last_protected_id === p.user_id) return false;
            return true;
          });
          if (validTargets.length > 0) {
            const target = validTargets[Math.floor(Math.random() * validTargets.length)];
            this.engine.submitNightAction(game.id, bot.user_id, 'protect', target.user_id);
          }
        }
      } catch {
        // Ignore if phase already advanced mid-loop
      } finally {
        this.actedPhaseKey.set(actorKey, phaseKey);
      }

      if (game.phase !== 'night') break;
    }
  }

  private runBotDiscussion(game: InternalGame, phaseKey: string): void {
    if (this.chatPhaseKey.get(phaseKey) === 'done') return;

    const aliveBots = game.players.filter((p) => p.is_alive && p.is_bot);
    if (aliveBots.length === 0) {
      this.chatPhaseKey.set(phaseKey, 'done');
      return;
    }

    // Pick 2 bots to speak during discussion
    const speakers = aliveBots.slice(0, Math.min(2, aliveBots.length));
    const alivePlayers = game.players.filter((p) => p.is_alive);
    const lastNight = [...game.events]
      .reverse()
      .find((e) => e.type === 'night_result' && e.day === game.day_number);
    const nightDiedId =
      lastNight && 'died_user_id' in lastNight.payload
        ? lastNight.payload.died_user_id
        : null;

    for (const bot of speakers) {
      const botSecret = game.roles[bot.user_id];
      const knownMafiaResult =
        botSecret?.role === 'detective'
          ? game.private_results.find(
              (r) =>
                r.user_id === bot.user_id &&
                r.payload.result === 'mafia' &&
                alivePlayers.some((p) => p.user_id === r.payload.target_user_id)
            )
          : null;

      let line = '';
      if (knownMafiaResult) {
        const suspect = game.players.find(
          (p) => p.user_id === knownMafiaResult.payload.target_user_id
        );
        line = suspect
          ? `Listen closely—my lead points directly at ${suspect.username}. We should vote them out.`
          : 'Stay sharp, someone here is hiding blood on their hands.';
      } else {
        const others = alivePlayers.filter((p) => p.user_id !== bot.user_id);
        const suspect = others[Math.floor(Math.random() * others.length)];
        const templates = nightDiedId
          ? [
              `That was a cold hit last night. ${suspect?.username ?? 'Someone'} has been awfully quiet.`,
              `We cannot afford a wasted vote today. Who noticed ${suspect?.username ?? 'anything'} acting strange?`,
              `Keep your heads clear—the Mafia wants us turning on each other.`,
            ]
          : [
              `Nobody fell last night. Either the Doctor made a brilliant save or the shadows hesitated.`,
              `A quiet morning doesn't mean we're safe. I'm watching ${suspect?.username ?? 'the room'} closely.`,
            ];
        line = templates[Math.floor(Math.random() * templates.length)];
      }

      try {
        this.engine.sendMessage(game.id, bot.user_id, 'day', line);
      } catch {
        // Ignore
      }
    }

    this.chatPhaseKey.set(phaseKey, 'done');
  }

  private runBotVoting(game: InternalGame, phaseKey: string): void {
    const aliveBots = game.players.filter((p) => p.is_alive && p.is_bot);
    const alivePlayers = game.players.filter((p) => p.is_alive);

    for (const bot of aliveBots) {
      const actorKey = `${phaseKey}:${bot.user_id}`;
      if (this.actedPhaseKey.get(actorKey) === phaseKey) continue;

      const secret = game.roles[bot.user_id];
      let targetId: string | null = null;

      // Detective votes for confirmed Mafia if alive
      if (secret?.role === 'detective') {
        const found = game.private_results.find(
          (r) =>
            r.user_id === bot.user_id &&
            r.payload.result === 'mafia' &&
            alivePlayers.some((p) => p.user_id === r.payload.target_user_id)
        );
        if (found) targetId = found.payload.target_user_id;
      }

      if (!targetId) {
        const candidates = alivePlayers.filter((p) => {
          if (p.user_id === bot.user_id) return false;
          if (secret?.team === 'mafia' && game.roles[p.user_id]?.team === 'mafia') {
            return false;
          }
          return true;
        });

        if (candidates.length > 0 && Math.random() > 0.15) {
          targetId = candidates[Math.floor(Math.random() * candidates.length)].user_id;
        } else {
          targetId = null; // Skip
        }
      }

      try {
        this.engine.castVote(game.id, bot.user_id, targetId);
      } catch {
        // Ignore if voting already resolved
      } finally {
        this.actedPhaseKey.set(actorKey, phaseKey);
      }

      if (game.phase !== 'voting') break;
    }
  }
}
