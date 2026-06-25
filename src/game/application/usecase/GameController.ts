// Padrão Singleton: única fonte de verdade do estado e regras do jogo.
// A UI apenas chama métodos deste controller e escuta eventos do EventBus.
import { Plant } from "../../domain/entities/Plant";
import { Zombie } from "../../domain/entities/Zombie";
import { PLANT_SPECS, PlantFactory } from "../../domain/factory/PlantFactory";
import { ZOMBIE_SPECS, ZombieFactory } from "../../domain/factory/ZombieFactory";
import type { RankingRepository } from "../../domain/repository/RankingRepository";
import { LocalStorageRankingRepository } from "../../infrastructure/persistence/LocalStorageRankingRepository";
import { EventBus } from "../../infrastructure/events/EventBus";
import { COLS, ROWS, type PlantType, type ZombieType } from "../../domain/types";

export interface FallingSun {
  id: number;
  x: number; // 0..100 (%)
  spawnedAt: number;
  ttl: number;
}

export interface GameState {
  started: boolean;
  gameOver: boolean;
  player: string;
  sun: number;
  score: number;
  wave: number;
  plants: Plant[];
  zombies: Zombie[];
  fallingSuns: FallingSun[];
  turn: number;
}

let projectileId = 1;
let sunId = 1;

class GameControllerImpl {
  private state: GameState = this.fresh("");
  private ranking: RankingRepository = new LocalStorageRankingRepository();
  private sunTimer: ReturnType<typeof setInterval> | null = null;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  setRankingRepository(repo: RankingRepository) {
    this.ranking = repo;
  }
  getRanking(limit = 10) {
    return this.ranking.top(limit);
  }
  getState(): GameState {
    return this.state;
  }
  private fresh(player: string): GameState {
    return {
      started: false,
      gameOver: false,
      player,
      sun: 150,
      score: 0,
      wave: 0,
      plants: [],
      zombies: [],
      fallingSuns: [],
      turn: 0,
    };
  }
  private notify() {
    EventBus.emit("STATE_CHANGED", {});
  }

  start(player: string) {
    this.state = this.fresh(player || "Jogador");
    this.state.started = true;
    this.notify();
    this.startTimers();
  }
  reset() {
    this.stopTimers();
    this.state = this.fresh("");
    this.notify();
  }

  private startTimers() {
    this.stopTimers();
    // a cada 10s spawna 3 sóis caindo
    this.sunTimer = setInterval(() => {
      if (this.state.gameOver || !this.state.started) return;
      for (let i = 0; i < 3; i++) {
        this.state.fallingSuns.push({
          id: sunId++,
          x: 10 + Math.random() * 80,
          spawnedAt: Date.now(),
          ttl: 8000,
        });
      }
      this.notify();
    }, 10000);
    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      const before = this.state.fallingSuns.length;
      this.state.fallingSuns = this.state.fallingSuns.filter(
        (s) => now - s.spawnedAt < s.ttl,
      );
      // remover zumbis cuja animação dead terminou
      const beforeZ = this.state.zombies.length;
      this.state.zombies = this.state.zombies.filter(
        (z) => z.alive || (z.deadAt && now - z.deadAt < 1100),
      );
      // resetar shaking das plantas
      this.state.plants.forEach((p) => (p.shaking = false));
      if (
        before !== this.state.fallingSuns.length ||
        beforeZ !== this.state.zombies.length
      ) {
        this.notify();
      }
    }, 250);
  }
  private stopTimers() {
    if (this.sunTimer) clearInterval(this.sunTimer);
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    this.sunTimer = null;
    this.cleanupTimer = null;
  }

  collectFallingSun(id: number) {
    const idx = this.state.fallingSuns.findIndex((s) => s.id === id);
    if (idx < 0) return;
    this.state.fallingSuns.splice(idx, 1);
    this.addSun(50);
    EventBus.emit("SUN_COLLECTED", { amount: 50 });
    this.notify();
  }

  private addSun(n: number) {
    this.state.sun += n;
  }
  private addScore(n: number) {
    const prev = this.state.score;
    this.state.score += n;
    EventBus.emit("SCORE_UPDATED", { prevScore: prev, score: this.state.score });
  }

  canPlant(type: PlantType, row: number, col: number) {
    const spec = PLANT_SPECS[type];
    if (this.state.sun < spec.cost) return false;
    if (this.state.plants.some((p) => p.alive && p.row === row && p.col === col)) return false;
    return true;
  }

  placePlant(type: PlantType, row: number, col: number): boolean {
    if (!this.canPlant(type, row, col)) return false;
    const spec = PLANT_SPECS[type];
    const plant = PlantFactory.create(type, row, col);
    this.state.sun -= spec.cost;
    this.state.plants.push(plant);
    EventBus.emit("PLANT_PLACED", { plant, row, col });
    this.notify();
    return true;
  }

  spawnWave() {
    if (this.state.gameOver) return;
    this.state.wave += 1;
    const count = 2 + this.state.wave;
    const pool: ZombieType[] = ["NORMAL", "NORMAL", "CONE"];
    for (let i = 0; i < count; i++) {
      const type = pool[Math.floor(Math.random() * pool.length)];
      const row = Math.floor(Math.random() * ROWS);
      const z = ZombieFactory.create(type, row, COLS - 1);
      z.action = "walk";
      this.state.zombies.push(z);
    }
    EventBus.emit("WAVE_SPAWNED", { waveNum: this.state.wave, zombies: count });
    this.notify();
  }

  processTurn() {
    if (this.state.gameOver || !this.state.started) return;
    this.state.turn += 1;
    // 1) renda passiva
    this.addSun(10);

    const attackedCells: string[] = [];
    const damagedCells: string[] = [];

    // 2) plantas agem
    for (const plant of this.state.plants.filter((p) => p.alive)) {
      const rowZombies = this.state.zombies.filter(
        (z) => z.alive && z.row === plant.row,
      );
      plant.strategy.execute({
        plant,
        rowZombies,
        onDamage: (zombie, dmg) => {
          // projétil visual
          if (plant.type === "PEASHOOTER") {
            EventBus.emit("PROJECTILE", {
              fromRow: plant.row,
              fromCol: plant.col,
              toCol: zombie.col,
              id: projectileId++,
            });
          }
          zombie.takeDamage(dmg);
          attackedCells.push(`${zombie.row}-${zombie.col}`);
          damagedCells.push(`${zombie.row}-${zombie.col}`);
          if (!zombie.alive) {
            this.addScore(zombie.points);
            EventBus.emit("ZOMBIE_KILLED", { zombie, pts: zombie.points });
          }
        },
        onSun: (amount, row, col) => {
          this.addSun(amount);
          EventBus.emit("SUN_GENERATED", { row, col, amount });
        },
      });
    }

    // 3) zumbis avançam (se não há planta na próxima célula)
    for (const z of this.state.zombies.filter((x) => x.alive)) {
      const here = this.state.plants.find(
        (p) => p.alive && p.row === z.row && p.col === z.col,
      );
      if (here) {
        // morde
        z.action = "attack";
        here.takeDamage(z.biteDamage);
        damagedCells.push(`${here.row}-${here.col}`);
      } else {
        z.col -= z.speed;
        z.action = "walk";
        if (z.col < 0) {
          this.endGame();
        }
      }
    }

    // 4) remove plantas mortas
    this.state.plants = this.state.plants.filter((p) => p.alive);

    EventBus.emit("TURN_PROCESSED", { attackedCells, damagedCells });
    this.notify();
  }

  private endGame() {
    if (this.state.gameOver) return;
    this.state.gameOver = true;
    this.stopTimers();
    const entry = {
      player: this.state.player,
      score: this.state.score,
      wave: Math.max(0, this.state.wave - 1),
      date: new Date().toISOString(),
    };
    this.ranking.add(entry);
    EventBus.emit("GAME_OVER", {
      score: this.state.score,
      wave: entry.wave,
      player: this.state.player,
    });
  }
}

export const GameController = new GameControllerImpl();
export { PLANT_SPECS, ZOMBIE_SPECS };
