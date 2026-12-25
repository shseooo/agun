import { Worker } from "node:worker_threads";

const FLOORS = [2, 3, 5];
const MAPS_PER_FLOOR = 60;
const GAMES_PER_MAP = 10;

interface GroupResult {
  floor: number;
  wins: number[];
}

function runWorker(floor: number, seeds: number[]): Promise<GroupResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./filter-check-worker.ts", import.meta.url));
    worker.once("message", (result: GroupResult) => {
      void worker.terminate();
      resolve(result);
    });
    worker.once("error", reject);
    worker.postMessage({ floor, seeds, gamesPerMap: GAMES_PER_MAP });
  });
}

async function runFloor(floor: number): Promise<GroupResult> {
  const seeds = Array.from({ length: MAPS_PER_FLOOR }, (_, i) => i + 1);
  const chunks: number[][] = [[], [], []];
  seeds.forEach((seed, index) => chunks[index % 3]?.push(seed));
  const parts = await Promise.all(chunks.map((chunk) => runWorker(floor, chunk)));
  return { floor, wins: parts.flatMap((part) => part.wins) };
}

function summarize(winsPerMap: number[]): { mean: number; sd: number; hopeless: number } {
  const n = winsPerMap.length;
  const rates = winsPerMap.map((wins) => wins / GAMES_PER_MAP);
  const mean = rates.reduce((sum, rate) => sum + rate, 0) / n;
  const observedVariance =
    n > 1 ? rates.reduce((sum, rate) => sum + (rate - mean) ** 2, 0) / (n - 1) : 0;
  const binomialNoise = rates.reduce((sum, rate) => sum + (rate * (1 - rate)) / GAMES_PER_MAP, 0) / n;
  const sd = Math.sqrt(Math.max(0, observedVariance - binomialNoise)) * 100;
  const hopeless = (100 * winsPerMap.filter((wins) => wins <= 1).length) / n;
  return { mean: mean * 100, sd, hopeless };
}

const requested = process.argv[2] === undefined ? FLOORS : [Number(process.argv[2])];
const results = await Promise.all(requested.map((floor) => runFloor(floor)));
for (const result of results) {
  const stats = summarize(result.wins);
  console.log(
    `floor ${result.floor}: mean ${stats.mean.toFixed(1)}% sd ${stats.sd.toFixed(1)}pp hopeless(<=1/${GAMES_PER_MAP}) ${stats.hopeless.toFixed(1)}%`,
  );
}
