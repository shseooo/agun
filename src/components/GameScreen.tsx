"use client";

import { useEffect, useState } from "react";
import { useGame } from "@/hooks/useGame";
import { FLOOR_COUNT } from "@/game/floors";
import { RELICS } from "@/game/relics";
import type { RelicId } from "@/game/types";
import { Board } from "./Board";
import { PwaSetup } from "./PwaSetup";
import { RelicIcon } from "./RelicIcon";
import { Raider, Soldier } from "./Sprites";
import styles from "./GameScreen.module.css";

export function GameScreen() {
  const game = useGame();
  const { run, best } = game;
  const [openRelic, setOpenRelic] = useState<RelicId | null>(null);

  useEffect(() => {
    if (!openRelic) return;
    const close = () => setOpenRelic(null);
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest("[data-relic-chip]")) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openRelic]);

  if (!run) {
    return (
      <main className={`${styles.root} ${styles.titleRoot}`}>
        <p className={styles.appName}>아군</p>
        <h1 className={styles.titleLettering}>생각보다 어렵다!</h1>
        <p className={styles.subtitle}>포위를 뚫고 8층까지 살아남으세요</p>
        <svg className={styles.showcase} viewBox="-76 -72 152 84" aria-hidden="true">
          <g transform="translate(-44 0)">
            <Raider />
          </g>
          <g transform="translate(0 0)">
            <Soldier />
          </g>
          <g transform="translate(44 0)">
            <Raider />
          </g>
        </svg>
        <ul className={styles.rules}>
          <li>초록 칸: 1칸 복제</li>
          <li>노란 칸: 2칸 점프</li>
          <li>도착한 칸 옆의 적은 모두 아군이 됩니다</li>
        </ul>
        <button type="button" className={styles.primaryButton} onClick={game.start}>
          출정
        </button>
        <PwaSetup />
        {best > 0 && <p className={styles.best}>최고 기록 {best}층</p>}
      </main>
    );
  }

  const battle = run.battle;
  const floor = battle.floor;
  const total = game.counts.player + game.counts.enemy + game.counts.empty;
  const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);

  const statusText =
    battle.phase === "over"
      ? ""
      : battle.notice
        ? battle.notice
        : battle.turn === "enemy" &&
            (battle.phase === "idle" || battle.phase === "moving" || battle.phase === "capturing")
          ? "적이 움직입니다"
          : battle.selected
            ? "초록은 복제, 노랑은 점프"
            : battle.phase === "idle"
              ? "움직일 병사를 고르세요"
              : "";

  const ownedRelics = (Object.entries(run.relics) as [RelicId, number | undefined][]).filter(
    ([, n]) => (n ?? 0) > 0,
  );
  const hasBanner = (run.relics.banner ?? 0) > 0;

  return (
    <main className={`${styles.root} ${styles.battleRoot}`}>
      <aside className={styles.side}>
      <header className={styles.header}>
        <div className={styles.floorTitle}>
          <span>
            {floor.index} / {FLOOR_COUNT}층
          </span>
          <span className={styles.floorName}>{floor.name}</span>
          {floor.boss && <span className={styles.bossBadge}>보스</span>}
        </div>
        <div className={styles.pips} aria-hidden="true">
          {Array.from({ length: FLOOR_COUNT }, (_, i) => {
            const n = i + 1;
            const state = n < floor.index ? styles.pipCleared : n === floor.index ? styles.pipCurrent : styles.pipUpcoming;
            const isBoss = n === 4 || n === 8;
            return <span key={n} className={`${styles.pip} ${state} ${isBoss ? styles.pipBoss : ""}`} />;
          })}
        </div>
        <div className={styles.scoreBar}>
          <span>아군 {game.counts.player}</span>
          <div className={styles.bar} aria-hidden="true">
            <span className={styles.segPlayer} style={{ width: `${pct(game.counts.player)}%` }} />
            <span className={styles.segEmpty} style={{ width: `${pct(game.counts.empty)}%` }} />
            <span className={styles.segEnemy} style={{ width: `${pct(game.counts.enemy)}%` }} />
          </div>
          <span>적군 {game.counts.enemy}</span>
        </div>
        <p className={styles.status} aria-live="polite">
          {statusText || "\u00A0"}
        </p>
      </header>

      <div className={styles.boardWrap}>
        <Board key={`${run.seed}-${floor.index}`} game={game} battle={battle} />
        {battle.phase === "over" && (
          <div className={styles.overlay}>
            {battle.outcome === "win" && run.offers.length > 0 ? (
              <>
                <h2 className={styles.overlayTitle}>YOU WIN</h2>
                <p className={styles.overlayText}>유물을 하나 고르세요</p>
                <div className={styles.offers}>
                  {run.offers.map((id: RelicId) => (
                    <button
                      key={id}
                      type="button"
                      className={styles.offerButton}
                      onClick={() => game.choose(id)}
                    >
                      <RelicIcon id={id} size={48} />
                      <strong>{RELICS[id].name}</strong>
                      <span>{RELICS[id].description}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : battle.outcome === "win" ? (
              <>
                <h2 className={styles.overlayTitle}>CLEAR!</h2>
                <p className={styles.overlayText}>포위를 완전히 뚫었습니다</p>
                <button type="button" className={styles.primaryButton} onClick={game.start}>
                  새 원정
                </button>
              </>
            ) : (
              <>
                <h2 className={styles.overlayTitle}>YOU LOSE</h2>
                <p className={styles.overlayText}>{floor.index}층에서 전멸</p>
                {hasBanner && (
                  <button type="button" className={styles.primaryButton} onClick={game.retry}>
                    깃발을 써서 다시 도전
                  </button>
                )}
                <button type="button" className={styles.primaryButton} onClick={game.start}>
                  새 원정
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <footer className={styles.footer}>
        <div className={styles.relics}>
          {ownedRelics.length === 0 ? (
            <span className={styles.noRelics}>유물 없음</span>
          ) : (
            ownedRelics.map(([id, n]) => (
              <button
                key={id}
                type="button"
                data-relic-chip
                className={styles.chip}
                aria-label={`${RELICS[id].name}${(n ?? 0) > 1 ? ` ${n}개` : ""}`}
                aria-expanded={openRelic === id}
                onClick={() => setOpenRelic((prev) => (prev === id ? null : id))}
              >
                <RelicIcon id={id} size={44} />
                {(n ?? 0) > 1 && <span className={styles.chipCount}>{n}</span>}
                {openRelic === id && (
                  <span className={styles.chipBubble} role="status">
                    <strong>{RELICS[id].name}</strong> {RELICS[id].description}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
        <button
          type="button"
          className={styles.smallButton}
          onClick={() => {
            if (window.confirm("이번 원정을 포기하고 새로 시작할까요?")) {
              game.start();
            }
          }}
        >
          포기
        </button>
      </footer>
      </aside>
    </main>
  );
}
