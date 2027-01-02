import test from 'node:test';
import assert from 'node:assert/strict';
import { TIMER_PRESETS } from '../shared/types';
import {
  DEMO_SUSPECTS,
  GUIDE_FAQS,
  GUIDE_PHASES,
  GUIDE_ROLE_LIMIT_ROWS,
  GUIDE_ROLE_ORDER,
  GUIDE_ROLES,
  STRATEGY_BY_TEAM,
  resolveDemoNight,
  resolveDemoVote,
} from './guideData';

test('guide lists exact six real MafiaG roles with no invented roles', () => {
  assert.deepEqual(
    GUIDE_ROLES.map((r) => r.id),
    GUIDE_ROLE_ORDER
  );
  const ids = new Set(GUIDE_ROLES.map((r) => r.id));
  assert.equal(ids.size, 6);
  for (const invented of ['bodyguard', 'serial_killer', 'vigilante', 'mayor']) {
    assert.ok(!ids.has(invented as never), `Must not invent role: ${invented}`);
  }
  const godfather = GUIDE_ROLES.find((r) => r.id === 'godfather')!;
  assert.equal(godfather.investigationRead, 'Not Mafia');
  const mafia = GUIDE_ROLES.find((r) => r.id === 'mafia')!;
  assert.equal(mafia.investigationRead, 'Mafia');
  const jester = GUIDE_ROLES.find((r) => r.id === 'jester')!;
  assert.equal(jester.isOptional, true);
  assert.equal(jester.team, 'neutral');
});

test('guide phases cover all 8 GamePhase states and match TIMER_PRESETS accurately', () => {
  assert.equal(GUIDE_PHASES.length, 8);
  const night = GUIDE_PHASES.find((p) => p.id === 'night')!;
  assert.equal(night.durationSeconds('fast'), TIMER_PRESETS.fast.night);
  assert.equal(night.durationSeconds('normal'), TIMER_PRESETS.normal.night);
  assert.equal(night.durationSeconds('slow'), TIMER_PRESETS.slow.night);
  const discussion = GUIDE_PHASES.find((p) => p.id === 'discussion')!;
  assert.equal(discussion.durationSeconds('normal'), TIMER_PRESETS.normal.discussion);
  const voting = GUIDE_PHASES.find((p) => p.id === 'voting')!;
  assert.equal(voting.durationSeconds('slow'), TIMER_PRESETS.slow.voting);
  assert.equal(GUIDE_ROLE_LIMIT_ROWS.length, 5);
});

test('standalone demo round matches Godfather innocence, Mafia detection, and Jester vote rule', () => {
  assert.equal(DEMO_SUSPECTS.length, 4);

  const godfatherCheck = resolveDemoNight('viktor');
  assert.equal(godfatherCheck.label, 'Not Mafia');

  const mafiaCheck = resolveDemoNight('elena');
  assert.equal(mafiaCheck.label, 'Mafia');

  const jesterVote = resolveDemoVote('marco');
  assert.equal(jesterVote.jesterWon, true);
  assert.equal(jesterVote.mafiaCaught, false);
  assert.match(jesterVote.subline, /Main Match Continues/i);

  const mafiaVote = resolveDemoVote('elena');
  assert.equal(mafiaVote.mafiaCaught, true);
  assert.equal(mafiaVote.jesterWon, false);

  const skipVote = resolveDemoVote('skip');
  assert.equal(skipVote.type, 'skipped');
  assert.equal(skipVote.votedFor, null);

  const docVote = resolveDemoVote('nadia');
  assert.equal(docVote.mafiaCaught, false);
  assert.equal(docVote.jesterWon, false);
});

test('strategy tabs and FAQs match real game mechanics without fake progression claims', () => {
  assert.equal(STRATEGY_BY_TEAM.town.tips.length, 4);
  assert.equal(STRATEGY_BY_TEAM.mafia.tips.length, 4);
  assert.equal(STRATEGY_BY_TEAM.jester.tips.length, 4);
  assert.ok(GUIDE_FAQS.length >= 10);
  const joined = GUIDE_FAQS.map((f) => `${f.q} ${f.a}`).join(' ');
  assert.match(joined, /5 to 15 players/);
  assert.match(joined, /Google/);
  assert.match(joined, /LiveKit voice chat/);
  assert.match(joined, /Godfather reading as Not Mafia/);
});
