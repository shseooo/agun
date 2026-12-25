"use client";

import { useCallback, useEffect, useMemo, useReducer, useSyncExternalStore } from "react";
import { chooseMoveWithSkill } from "@/game/ai";
import { countUnits, legalMovesFrom } from "@/game/engine";
import { phaseDelay, reachOf, runReducer } from "@/game/run";
import type { GameApi } from "@/game/run-types";
import type { RelicId } from "@/game/types";

const BEST_KEY = "hex-siege:best";

const bestListeners = new Set<() => void>();

function subscribeBest(onStoreChange: () => void): () => void {
  bestListeners.add(onStoreChange);
  return () => {
    bestListeners.delete(onStoreChange);
  };
}

function readBest(): number {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

function getBestServerSnapshot(): number {
  return 0;
}

function writeBest(value: number): void {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage failures are ignored.
  }
  for (const listener of [...bestListeners]) listener();
}

export function useGame(): GameApi {
  const [run, dispatch] = useReducer(runReducer, null);
  const best = useSyncExternalStore(subscribeBest, readBest, getBestServerSnapshot);

  const battle = run?.battle;

  useEffect(() => {
    if (battle === undefined) return;
    const delay = phaseDelay(battle);
    if (delay === null) return;
    const relics = run?.relics ?? {};
    const id = setTimeout(() => {
      if (battle.phase === "idle" && battle.turn === "enemy") {
        const move = chooseMoveWithSkill(
          battle.board,
          "enemy",
          battle.floor.skill,
          reachOf(relics),
        );
        if (move !== null) dispatch({ type: "move", move });
      } else {
        dispatch({ type: "advance" });
      }
    }, delay);
    return () => clearTimeout(id);
  }, [battle, run?.relics]);

  useEffect(() => {
    if (
      run !== null &&
      run.battle.phase === "over" &&
      run.battle.outcome === "win" &&
      run.battle.floor.index > best
    ) {
      writeBest(run.battle.floor.index);
    }
  }, [run, best]);

  const targets = useMemo(() => {
    if (run === null || run.battle.selected === null) return [];
    return legalMovesFrom(run.battle.board, run.battle.selected, reachOf(run.relics));
  }, [run]);

  const counts =
    run === null ? { player: 0, enemy: 0, empty: 0 } : countUnits(run.battle.board);
  const canAct = run !== null && run.battle.phase === "idle" && run.battle.turn === "player";

  const start = useCallback(() => {
    dispatch({ type: "start", seed: Math.floor(Math.random() * 2 ** 31) });
  }, []);
  const tap = useCallback((key: string) => dispatch({ type: "tap", key }), []);
  const choose = useCallback((relic: RelicId) => dispatch({ type: "choose", relic }), []);
  const retry = useCallback(() => dispatch({ type: "retry" }), []);

  return { run, targets, counts, canAct, best, start, tap, choose, retry };
}
