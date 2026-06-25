import { useEffect, useState } from "react";
import { GameController, PLANT_SPECS } from "@/game/application/usecase/GameController";
import { COLS, ROWS, type PlantType } from "@/game/domain/types";
import { useGameState } from "./useGameState";
import { ZombieSprite } from "./ZombieSprite";
import { EventLog } from "./EventLog";
import { ArchitectureModal } from "./ArchitectureModal";
import { RankingModal } from "./RankingModal";
import { EventBus } from "@/game/infrastructure/events/EventBus";

const PLANT_ORDER: PlantType[] = ["PEASHOOTER", "SUNFLOWER", "WALLNUT"];

interface Projectile {
  id: number;
  row: number;
  fromCol: number;
  toCol: number;
}

export function GameScreen() {
  const state = useGameState();
  const [selected, setSelected] = useState<PlantType | null>(null);
  const [archOpen, setArchOpen] = useState(false);
  const [rankOpen, setRankOpen] = useState(false);
  const [overOpen, setOverOpen] = useState(false);
  const [projectiles, setProjectiles] = useState<Projectile[]>([]);
  const [flashes, setFlashes] = useState<Set<string>>(new Set());

  useEffect(() => {
    const offs = [
      EventBus.on("PROJECTILE", (e) => {
        const p: Projectile = { id: e.id, row: e.fromRow, fromCol: e.fromCol, toCol: e.toCol };
        setProjectiles((prev) => [...prev, p]);
        setTimeout(() => setProjectiles((prev) => prev.filter((x) => x.id !== p.id)), 360);
      }),
      EventBus.on("TURN_PROCESSED", (e) => {
        setFlashes(new Set(e.damagedCells));
        setTimeout(() => setFlashes(new Set()), 700);
      }),
      EventBus.on("GAME_OVER", () => setOverOpen(true)),
    ];
    return () => offs.forEach((o) => o());
  }, []);

  const handleCell = (row: number, col: number) => {
    if (!selected) return;
    const ok = GameController.placePlant(selected, row, col);
    if (ok) setSelected(null);
  };

  return (
    <div className="min-h-screen grass-bg text-emerald-50 p-4">
      {/* HUD */}
      <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-3 mb-3">
        <div className="font-arcade text-emerald-300 text-sm">PLANTS vs ZOMBIES</div>
        <div className="flex items-center gap-2 sm:gap-4 bg-black/50 border border-emerald-700/40 rounded-xl px-4 py-2 font-arcade text-[11px]">
          <span className="text-amber-300">☀️ {state.sun}</span>
          <span className="text-emerald-200">🌊 Onda {state.wave}</span>
          <span className="text-yellow-200">⭐ {state.score}</span>
          <span className="text-sky-200">👤 {state.player}</span>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setArchOpen(true)}
            className="bg-emerald-700/60 hover:bg-emerald-600 px-3 py-2 rounded-lg text-xs font-semibold border border-emerald-400/30"
          >
            🏗️ Arquitetura
          </button>
          <button
            onClick={() => setRankOpen(true)}
            className="bg-amber-700/60 hover:bg-amber-600 px-3 py-2 rounded-lg text-xs font-semibold border border-amber-400/30"
          >
            🏆 Ranking
          </button>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto grid grid-cols-[180px_1fr_300px] gap-4">
        {/* Painel esquerdo: cartas */}
        <div className="space-y-3">
          {PLANT_ORDER.map((t) => {
            const s = PLANT_SPECS[t];
            const enough = state.sun >= s.cost;
            const isSel = selected === t;
            return (
              <button
                key={t}
                onClick={() => setSelected(isSel ? null : t)}
                disabled={!enough}
                className={
                  "w-full text-left bg-gradient-to-b from-emerald-800/80 to-emerald-950/80 border-2 rounded-xl p-3 transition-all " +
                  (isSel
                    ? "border-amber-300 glow-card"
                    : enough
                      ? "border-emerald-500/50 hover:border-emerald-300"
                      : "border-zinc-700 opacity-50 cursor-not-allowed grayscale")
                }
              >
                <div className="flex items-center justify-between">
                  <div className="text-3xl">{s.emoji}</div>
                  <div className="text-amber-300 font-arcade text-[10px]">☀️ {s.cost}</div>
                </div>
                <div className="mt-1 font-arcade text-[10px] text-emerald-200">{s.name}</div>
                <div className="text-[10px] text-emerald-100/70 mt-1 leading-tight">
                  {s.description}
                </div>
              </button>
            );
          })}
          <div className="mt-4 space-y-2">
            <button
              onClick={() => GameController.processTurn()}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-arcade text-[10px] py-3 rounded-xl shadow-lg border border-emerald-300/40"
            >
              ⏩ AVANÇAR TURNO
            </button>
            <button
              onClick={() => GameController.spawnWave()}
              className="w-full bg-red-700 hover:bg-red-600 text-white font-arcade text-[10px] py-3 rounded-xl shadow-lg border border-red-300/30"
            >
              🌊 NOVA ONDA
            </button>
          </div>
        </div>

        {/* Tabuleiro */}
        <div className="relative">
          <div
            className="relative rounded-2xl overflow-hidden border-4 border-amber-900/60 shadow-2xl"
            style={{
              background: "linear-gradient(90deg,#8b5e2b,#5d3a16 6%,#3a7d44 6%,#3a7d44 100%)",
            }}
          >
            <div
              className="grid"
              style={{
                gridTemplateColumns: `repeat(${COLS}, minmax(0,1fr))`,
                gridTemplateRows: `repeat(${ROWS}, 110px)`,
              }}
            >
              {Array.from({ length: ROWS * COLS }).map((_, idx) => {
                const row = Math.floor(idx / COLS);
                const col = idx % COLS;
                const key = `${row}-${col}`;
                const plant = state.plants.find(
                  (p) => p.alive && p.row === row && p.col === col,
                );
                const zombiesHere = state.zombies.filter(
                  (z) => z.row === row && z.col === col,
                );
                const flash = flashes.has(key);
                const isProjRow = projectiles.some((p) => p.row === row);
                return (
                  <div
                    key={key}
                    onClick={() => handleCell(row, col)}
                    className={
                      "relative border border-emerald-900/30 cursor-pointer " +
                      (row % 2 === 0 ? "board-row-a" : "board-row-b") +
                      (selected && !plant ? " hover:bg-emerald-300/30" : "") +
                      (flash ? " flash-red" : "")
                    }
                  >
                    {plant && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div
                          className={
                            "text-5xl select-none plant-breathe " +
                            (plant.shaking ? "shake" : "")
                          }
                        >
                          {plant.emoji}
                        </div>
                        <HpBar hp={plant.hp} max={plant.maxHp} />
                      </div>
                    )}
                    {zombiesHere.map((z) => (
                      <div key={z.id} className="absolute inset-0">
                        <ZombieSprite action={z.action} />
                        {z.type === "CONE" && (
                          <div className="absolute top-1 left-1/2 -translate-x-1/2 text-2xl pointer-events-none">
                            🔶
                          </div>
                        )}
                        <HpBar hp={z.hp} max={z.maxHp} />
                      </div>
                    ))}
                    {/* projétil */}
                    {isProjRow &&
                      projectiles
                        .filter((p) => p.row === row && p.fromCol === col)
                        .map((p) => {
                          const dist = (p.toCol - p.fromCol) * 100;
                          return (
                            <div
                              key={p.id}
                              className="absolute top-1/2 left-1/2 w-3 h-3 rounded-full bg-lime-400 shadow shadow-lime-300 pea-fly"
                              style={
                                {
                                  ["--pea-dist" as never]: `${dist}%`,
                                } as React.CSSProperties
                              }
                            />
                          );
                        })}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sóis caindo */}
          <div className="pointer-events-none absolute inset-0">
            {state.fallingSuns.map((s) => (
              <button
                key={s.id}
                onClick={() => GameController.collectFallingSun(s.id)}
                className="pointer-events-auto absolute -top-6 text-4xl falling-sun hover:scale-125 transition-transform"
                style={{ left: `${s.x}%` }}
                aria-label="Coletar sol"
              >
                ☀️
              </button>
            ))}
          </div>
        </div>

        {/* Log direito */}
        <EventLog />
      </div>

      <ArchitectureModal open={archOpen} onClose={() => setArchOpen(false)} />
      <RankingModal open={rankOpen} onClose={() => setRankOpen(false)} />
      <GameOverModal
        open={overOpen}
        onRestart={() => {
          setOverOpen(false);
          GameController.reset();
        }}
      />
    </div>
  );
}

function HpBar({ hp, max }: { hp: number; max: number }) {
  const pct = Math.max(0, (hp / max) * 100);
  const color =
    pct > 60 ? "bg-emerald-400" : pct > 30 ? "bg-amber-400" : "bg-red-500";
  return (
    <div className="absolute bottom-1 left-1 right-1 h-1.5 bg-black/50 rounded-full overflow-hidden">
      <div className={"h-full transition-all " + color} style={{ width: `${pct}%` }} />
    </div>
  );
}

function GameOverModal({ open, onRestart }: { open: boolean; onRestart: () => void }) {
  const state = GameController.getState();
  const top = GameController.getRanking(5);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-gradient-to-b from-red-950 to-zinc-950 border border-red-500/40 rounded-2xl max-w-md w-full p-6 pop-in text-center">
        <div className="font-arcade text-red-400 text-lg mb-2">☠️ GAME OVER</div>
        <div className="text-emerald-100 text-sm mb-4">{state.player}</div>
        <div className="grid grid-cols-2 gap-3 mb-4">
          <Stat label="Pontuação" value={`${state.score}`} />
          <Stat label="Ondas" value={`${Math.max(0, state.wave - 1)}`} />
        </div>
        <div className="font-arcade text-amber-300 text-[10px] mb-2">TOP 5</div>
        <div className="space-y-1 mb-4 text-left">
          {top.map((r, i) => (
            <div
              key={i}
              className="flex justify-between text-xs bg-black/40 border border-amber-700/20 rounded px-2 py-1"
            >
              <span className="text-amber-200">
                {i + 1}º {r.player}
              </span>
              <span className="text-amber-300 font-bold">{r.score}</span>
            </div>
          ))}
        </div>
        <button
          onClick={onRestart}
          className="w-full bg-emerald-600 hover:bg-emerald-500 font-arcade text-xs py-3 rounded-xl"
        >
          🔄 JOGAR NOVAMENTE
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-black/40 border border-emerald-700/30 rounded-lg p-2">
      <div className="text-[10px] text-emerald-200/70 font-arcade">{label}</div>
      <div className="text-2xl font-bold text-emerald-200 mt-1">{value}</div>
    </div>
  );
}
