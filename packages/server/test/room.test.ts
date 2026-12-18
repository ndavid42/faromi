import { describe, expect, it } from 'vitest';
import { type ServerMsg, DEFAULT_SETTINGS } from '@faromi/engine';
import { type Conn, Room } from '../src/room.js';

/** A connection that only remembers what it was sent. */
function conn(): Conn & { msgs: ServerMsg[] } {
  const msgs: ServerMsg[] = [];
  return { msgs, send: (m) => msgs.push(m) };
}

/** A table of two people and a bot whose match has just ended. */
function finished(ranked = false) {
  const room = new Room(
    'ABCD',
    [
      { kind: 'human', name: 'A', token: 'ta' },
      { kind: 'human', name: 'B', token: 'tb' },
      { kind: 'bot', name: 'Bence', bot: 'bence' },
    ],
    DEFAULT_SETTINGS,
    { botDelay: 1000000, onChange: () => {} },
  );
  room.ranked = ranked;
  const a = conn();
  const b = conn();
  room.attach(0, a);
  room.attach(1, b);
  room.start(0);
  room.game = { ...room.game!, phase: 'matchOver' };
  room.recorded = true;
  return { room, a, b };
}

const lastLobby = (c: { msgs: ServerMsg[] }) => [...c.msgs].reverse().find((m) => m.t === 'lobby') as Extract<ServerMsg, { t: 'lobby' }>;

describe('rematch', () => {
  it('starts a new match once both players ask', () => {
    const { room, a, b } = finished();
    expect(room.wantRematch(0, true)).toBeNull();
    expect(room.game!.phase).toBe('matchOver');
    expect(lastLobby(b).lobby.rematch).toEqual([0]);
    room.wantRematch(1, true);
    expect(room.game!.phase).not.toBe('matchOver');
    expect(room.game!.round).toBe(1);
    expect(room.match).toBe(2);
    expect(room.recorded).toBe(false);
    expect(lastLobby(a).lobby.match).toBe(2);
    expect(lastLobby(a).lobby.rematch).toEqual([]);
    room.dispose();
  });

  it('can be taken back, and is refused before the end', () => {
    const { room } = finished();
    room.wantRematch(0, true);
    room.wantRematch(0, false);
    room.wantRematch(1, true);
    expect(room.game!.phase).toBe('matchOver');
    room.game = { ...room.game!, phase: 'play' };
    expect(room.wantRematch(0, true)).toBe('The match is not over yet.');
    room.dispose();
  });

  it('gives the seat of a player who left to a bot at a private table', () => {
    const { room } = finished();
    room.wantRematch(0, true);
    room.leave(1);
    expect(room.game!.phase).not.toBe('matchOver');
    expect(room.seats[1]!.kind).toBe('bot');
    expect(room.seatOfToken('tb')).toBe(-1);
    room.dispose();
  });

  it('needs everyone again at a ranked table', () => {
    const { room } = finished(true);
    room.wantRematch(0, true);
    room.leave(1);
    expect(room.game!.phase).toBe('matchOver');
    room.dispose();
  });
});

describe('reactions', () => {
  it('reaches everyone, from the list only, and not too often', () => {
    const { room, a, b } = finished();
    expect(room.react(0, '👍', 10000)).toBe(true);
    expect(b.msgs.at(-1)).toEqual({ t: 'reaction', seat: 0, emoji: '👍' });
    expect(a.msgs.at(-1)).toEqual({ t: 'reaction', seat: 0, emoji: '👍' });
    expect(room.react(0, '😂', 10500)).toBe(false);
    expect(room.react(0, '<b>', 20000)).toBe(false);
    expect(room.react(1, '😂', 10500)).toBe(true);
    room.dispose();
  });
});
