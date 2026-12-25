import { parentPort } from "node:worker_threads";
import { chooseMoveWithSkill } from "../src/game/ai.ts";
import { generateFloor, mulberry32 } from "../src/game/floors.ts";
import { createBattle, reachOf, runReducer } from "../src/game/run.ts";
import type { Run } from "../src/game/run-types.ts";
import type { Floor } from "../src/game/types.ts";

interface WorkerJob {
  floor: number;
  seeds: number[];
  gamesPerMap: number;
}

function playOne(floor: Floor, rng: () => number): boolean {
  let state: Run = { seed: 1, relics: {}, battle: createBattle(floor, {}), offers: [] };
  for (let step = 0; step < 10000; step++) {
    const battle = state.battle;
    if (battle.phase === "over") return battle.outcome === "win";
    if (battle.phase === "idle") {
      const move = chooseMoveWithSkill(
        battle.board,
        battle.turn,
        battle.turn === "player" ? 1 : battle.floor.skill,
        reachOf({}),
        rng,
      );
      if (move === null) return false;
      const next = runReducer(state, { type: "move", move });
      if (next === null) return false;
      state = next;
    } else {
      const next = runReducer(state, { type: "advance" });
      if (next === null) return false;
      state = next;
    }
  }
  return false;
}

function winsForMap(floor: Floor, seed: number, gamesPerMap: number): number {
  let wins = 0;
  for (let game = 0; game < gamesPerMap; game++) {
    if (playOne(floor, mulberry32(seed * 10007 + game * 131 + 17))) wins++;
  }
  return wins;
}

if (parentPort !== null) {
  parentPort.on("message", (job: WorkerJob) => {
    const wins = job.seeds.map((seed) =>
      winsForMap(generateFloor(job.floor, seed, {}), seed, job.gamesPerMap),
    );
    parentPort?.postMessage({ floor: job.floor, wins });
  });
}
