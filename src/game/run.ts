import { applyMove, countUnits, legalMoves, legalMovesFrom, opponent, resolveEnd } from "./engine.ts";
import { FLOOR_COUNT, generateFloor, mulberry32 } from "./floors.ts";
import { offerRelics } from "./relics.ts";
import type { Battle, Phase, Run, RunAction } from "./run-types.ts";
import type { Floor, Move, MoveOptions, Outcome, Owner, Reach, Relics } from "./types.ts";

export function reachOf(relics: Relics): Reach {
  return { player: (relics.boots ?? 0) > 0 ? 3 : 2, enemy: 2 };
}

export function createBattle(floor: Floor, relics: Relics): Battle {
  return {
    floor,
    board: floor.board,
    turn: "player",
    phase: "idle",
    selected: null,
    lastMove: null,
    moveCount: 0,
    burst: [],
    blocked: [],
    pending: null,
    outcome: null,
    shields: 2 * (relics.shield ?? 0),
    afterimages: 2 * (relics.afterimage ?? 0),
    enemySkips: relics.ambush ?? 0,
    notice: null,
  };
}

export function createRun(seed: number): Run {
  return {
    seed,
    relics: {},
    battle: createBattle(generateFloor(1, seed, {}), {}),
    offers: [],
  };
}

function withBattle(state: Run, battle: Battle): Run {
  return { ...state, battle };
}

function performMove(state: Run, move: Move): Run {
  const battle = state.battle;
  let notice: string | null = null;
  let afterimages = battle.afterimages;
  let shields = battle.shields;
  let options: MoveOptions = {};
  if (battle.turn === "player") {
    if (move.kind === "jump" && afterimages > 0) {
      options = { keepOrigin: true };
      afterimages -= 1;
      notice = "분신술!";
    }
  } else {
    options = { shields: battle.shields };
  }
  const result = applyMove(battle.board, move, options);
  if (battle.turn === "enemy") {
    shields = battle.shields - result.blocked.length;
    if (result.blocked.length > 0) notice = "방패병이 막아냈다!";
  }
  return withBattle(state, {
    ...battle,
    board: result.moved,
    phase: "moving",
    selected: null,
    lastMove: move,
    moveCount: battle.moveCount + 1,
    burst: [],
    blocked: [],
    pending: { captured: result.captured, blocked: result.blocked, board: result.board },
    notice,
    afterimages,
    shields,
  });
}

function finishWith(state: Run, battle: Battle, outcome: Outcome): Run {
  const offers =
    outcome === "win" && battle.floor.index < FLOOR_COUNT
      ? offerRelics(state.relics, mulberry32(state.seed + battle.floor.index * 104729))
      : [];
  return {
    ...state,
    battle: { ...battle, phase: "over", burst: [], blocked: [], pending: null, outcome },
    offers,
  };
}

function settle(state: Run): Run {
  const battle = state.battle;
  const reach = reachOf(state.relics);
  let next: Owner = opponent(battle.turn);
  let notice = battle.notice;
  let enemySkips = battle.enemySkips;
  const counts = countUnits(battle.board);
  if (counts.player > 0 && counts.enemy > 0) {
    if (
      battle.turn === "player" &&
      (state.relics.momentum ?? 0) > 0 &&
      battle.burst.length >= 4 &&
      legalMoves(battle.board, "player", reach).length > 0
    ) {
      next = "player";
      notice = "기세! 한 번 더";
    } else if (
      next === "enemy" &&
      battle.enemySkips > 0 &&
      legalMoves(battle.board, "player", reach).length > 0
    ) {
      next = "player";
      enemySkips -= 1;
      notice = "기습! 적이 멈칫했다";
    }
  }
  const end = resolveEnd(battle.board, next, reach);
  const updated: Battle = { ...battle, turn: next, notice, enemySkips };
  if (end === null && battle.moveCount < 150) {
    return withBattle(state, {
      ...updated,
      phase: "idle",
      burst: [],
      blocked: [],
      pending: null,
      selected: null,
    });
  }
  if (end === null) {
    return finishWith(state, updated, counts.player > counts.enemy ? "win" : "lose");
  }
  if (end.filled.length > 0) {
    return withBattle(state, {
      ...updated,
      phase: "filling",
      board: end.board,
      burst: end.filled,
      blocked: [],
      pending: null,
      outcome: end.outcome,
    });
  }
  return finishWith(state, updated, end.outcome);
}

export function runReducer(state: Run | null, action: RunAction): Run | null {
  if (action.type === "start") return createRun(action.seed);
  if (state === null) return state;

  const battle = state.battle;

  switch (action.type) {
    case "tap": {
      if (battle.phase !== "idle" || battle.turn !== "player") return state;
      const { key } = action;
      if (battle.selected === key) {
        return withBattle(state, { ...battle, selected: null });
      }
      if (battle.board[key] === "player") {
        return withBattle(state, { ...battle, selected: key });
      }
      if (battle.selected !== null) {
        const target = legalMovesFrom(battle.board, battle.selected, reachOf(state.relics)).find(
          (move) => move.to === key,
        );
        if (target) return performMove(state, target);
      }
      return battle.selected === null ? state : withBattle(state, { ...battle, selected: null });
    }

    case "move": {
      if (battle.phase !== "idle") return state;
      if (battle.board[action.move.from] !== battle.turn) return state;
      const legal = legalMovesFrom(battle.board, action.move.from, reachOf(state.relics)).find(
        (move) => move.to === action.move.to && move.kind === action.move.kind,
      );
      if (!legal) return state;
      return performMove(state, legal);
    }

    case "advance": {
      switch (battle.phase as Phase) {
        case "moving": {
          if (battle.pending === null) return state;
          const { pending } = battle;
          if (pending.captured.length > 0 || pending.blocked.length > 0) {
            return withBattle(state, {
              ...battle,
              board: pending.board,
              phase: "capturing",
              burst: pending.captured,
              blocked: pending.blocked,
              pending: null,
            });
          }
          return settle(
            withBattle(state, {
              ...battle,
              board: pending.board,
              pending: null,
              burst: [],
              blocked: [],
            }),
          );
        }
        case "capturing":
          return settle(state);
        case "filling":
          return battle.outcome === null ? state : finishWith(state, battle, battle.outcome);
        default:
          return state;
      }
    }

    case "choose": {
      if (battle.phase !== "over" || battle.outcome !== "win" || !state.offers.includes(action.relic)) {
        return state;
      }
      const relics: Relics = {
        ...state.relics,
        [action.relic]: (state.relics[action.relic] ?? 0) + 1,
      };
      return {
        ...state,
        relics,
        battle: createBattle(generateFloor(battle.floor.index + 1, state.seed, relics), relics),
        offers: [],
      };
    }

    case "retry": {
      if (battle.phase !== "over" || battle.outcome !== "lose" || (state.relics.banner ?? 0) <= 0) {
        return state;
      }
      const relics: Relics = { ...state.relics, banner: (state.relics.banner ?? 0) - 1 };
      const seed = state.seed + 1;
      return {
        ...state,
        seed,
        relics,
        battle: createBattle(generateFloor(battle.floor.index, seed, relics), relics),
        offers: [],
      };
    }
  }
}

export function phaseDelay(battle: Battle): number | null {
  switch (battle.phase) {
    case "moving":
      return 380;
    case "capturing":
      return 480;
    case "filling":
      return 1000;
    case "idle":
      return battle.turn === "enemy" ? 550 : null;
    default:
      return null;
  }
}
