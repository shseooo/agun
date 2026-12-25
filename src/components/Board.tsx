import type { CSSProperties } from "react";
import { HEX_CORNERS, parseKey, toKey, toPixel } from "@/game/hex";
import type { CellKey, Move, Owner } from "@/game/types";
import type { Battle, GameApi } from "@/game/run-types";
import { HexTile, Raider, Soldier } from "./Sprites";
import styles from "./Board.module.css";

const scaledPoints = (scale: number): string =>
  HEX_CORNERS.map((c) => `${c.x * scale},${c.y * scale}`).join(" ");

const DUST_OFFSETS: readonly { dx: number; dy: number; r: number }[] = [
  { dx: -18, dy: -6, r: 4.5 },
  { dx: -12, dy: -14, r: 5 },
  { dx: -5, dy: -18, r: 4 },
  { dx: 5, dy: -16, r: 5 },
  { dx: 12, dy: -12, r: 4.5 },
  { dx: 18, dy: -5, r: 4 },
  { dx: 0, dy: -20, r: 5.5 },
];

interface BoardProps {
  game: GameApi;
  battle: Battle;
}

export function Board({ game, battle }: BoardProps) {
  const cells = Object.keys(battle.board).sort((a, b) => {
    const [, ar] = parseKey(a);
    const [, br] = parseKey(b);
    const [aq] = parseKey(a);
    const [bq] = parseKey(b);
    return ar - br || aq - bq;
  });

  const pixels = new Map<CellKey, { x: number; y: number }>();
  for (const cell of cells) pixels.set(cell, toPixel(cell));
  const xs = cells.map((c) => pixels.get(c)!.x);
  const ys = cells.map((c) => pixels.get(c)!.y);
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs) : 0;
  const minY = ys.length ? Math.min(...ys) : 0;
  const maxY = ys.length ? Math.max(...ys) : 0;
  const viewBox = `${minX - 40} ${minY - 70} ${maxX - minX + 80} ${maxY - minY + 120}`;

  const targetByTo = new Map<string, Move>();
  for (const move of game.targets) targetByTo.set(move.to, move);

  const hopDelta =
    battle.phase === "moving" && battle.lastMove
      ? {
          dx: pixels.get(battle.lastMove.from)?.x ?? 0,
          dy: pixels.get(battle.lastMove.from)?.y ?? 0,
          toX: pixels.get(battle.lastMove.to)?.x ?? 0,
          toY: pixels.get(battle.lastMove.to)?.y ?? 0,
        }
      : null;

  return (
    <svg
      className={styles.board}
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid meet"
      role="group"
      aria-label="전장"
    >
      {/* Layer 1: tiles */}
      <g className={styles.noPointer}>
        {cells.map((cell) => {
          const p = pixels.get(cell)!;
          return (
            <g key={cell} transform={`translate(${p.x} ${p.y})`}>
              <HexTile owner={battle.board[cell]} />
            </g>
          );
        })}
      </g>

      {/* Layer 2: highlights */}
      <g className={styles.noPointer}>
        {game.targets.map((move) => {
          const p = pixels.get(move.to);
          if (!p) return null;
          return (
            <polygon
              key={move.to}
              transform={`translate(${p.x} ${p.y})`}
              points={scaledPoints(0.9)}
              fill={move.kind === "clone" ? "#7ed348" : "#ffd23c"}
              opacity={0.6}
              className={styles.pulse}
            />
          );
        })}
        {battle.selected && pixels.get(battle.selected) && (
          <polygon
            transform={`translate(${pixels.get(battle.selected)!.x} ${pixels.get(battle.selected)!.y})`}
            points={scaledPoints(1)}
            fill="none"
            stroke="#ffffff"
            strokeWidth={3}
          />
        )}
      </g>

      {/* Layer 3: units */}
      <g className={styles.noPointer}>
        {cells.map((cell) => {
          const owner: Owner | null = battle.board[cell];
          if (!owner) return null;
          const p = pixels.get(cell)!;
          const isHop = battle.phase === "moving" && battle.lastMove?.to === cell && hopDelta;
          const isPop = battle.burst.includes(cell);
          const isSelected = battle.selected === cell;
          const innerClass = isHop ? styles.hop : isPop ? styles.pop : isSelected ? styles.bounce : undefined;
          const innerStyle = isHop
            ? ({ "--dx": `${hopDelta!.dx - hopDelta!.toX}px`, "--dy": `${hopDelta!.dy - hopDelta!.toY}px` } as CSSProperties)
            : undefined;
          return (
            <g key={`${cell}-${owner}`} transform={`translate(${p.x} ${p.y + 8})`}>
              <g className={innerClass} style={innerStyle}>
                {owner === "player" ? <Soldier /> : <Raider />}
              </g>
            </g>
          );
        })}
      </g>

      {/* Layer 4: effects */}
      <g className={styles.noPointer}>
        <g>
          {battle.burst.map((cell) => {
            const p = pixels.get(cell);
            if (!p) return null;
            const color = battle.board[cell] === "enemy" ? "#8a4a2a" : "#55565e";
            return (
              <g key={`${battle.moveCount}-${battle.phase}-${cell}`} transform={`translate(${p.x} ${p.y})`}>
                {DUST_OFFSETS.map((o, i) => (
                  <circle
                    key={i}
                    cx={0}
                    cy={0}
                    r={o.r}
                    fill={color}
                    className={styles.dustCircle}
                    style={{ "--dx": `${o.dx}px`, "--dy": `${o.dy}px` } as CSSProperties}
                  />
                ))}
              </g>
            );
          })}
        </g>
        <g>
          {battle.blocked.map((cell) => {
            const p = pixels.get(cell);
            if (!p) return null;
            return (
              <polygon
                key={`${battle.moveCount}-${battle.phase}-${cell}`}
                transform={`translate(${p.x} ${p.y})`}
                points={scaledPoints(0.9)}
                fill="none"
                stroke="#bfe3ff"
                strokeWidth={3}
                className={styles.ring}
              />
            );
          })}
        </g>
      </g>

      {/* Layer 5: hit targets */}
      <g>
        {cells.map((cell) => {
          const [q, r] = parseKey(cell);
          const target = targetByTo.get(cell);
          const isOwn = battle.board[cell] === "player";
          const interactive = game.canAct && (isOwn || Boolean(target));
          const label = target
            ? `${target.kind === "clone" ? "복제" : "점프"} ${q},${r}`
            : `아군 ${q},${r}`;
          return (
            <polygon
              key={cell}
              data-cell={cell}
              transform={`translate(${pixels.get(cell)!.x} ${pixels.get(cell)!.y})`}
              points={scaledPoints(1)}
              className={interactive ? `${styles.hit} ${styles.hitActive}` : styles.hit}
              onClick={() => game.tap(cell)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  game.tap(cell);
                }
              }}
              {...(interactive ? { role: "button" as const, tabIndex: 0, "aria-label": label } : {})}
            />
          );
        })}
        {/* Extra hit rects over own units' bodies/heads, which overlap the two cells above. */}
        {game.canAct &&
          cells.map((cell) => {
            if (battle.board[cell] !== "player") return null;
            const [q, r] = parseKey(cell);
            if (targetByTo.has(toKey(q, r - 1)) || targetByTo.has(toKey(q + 1, r - 1))) return null;
            const p = pixels.get(cell)!;
            return (
              <rect
                key={`${cell}-body`}
                x={p.x - 15}
                y={p.y + 8 - 46}
                width={30}
                height={54}
                fill="transparent"
                aria-hidden="true"
                onClick={() => game.tap(cell)}
              />
            );
          })}
      </g>
    </svg>
  );
}
