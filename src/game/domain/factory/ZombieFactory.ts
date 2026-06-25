// Padrão Factory Method: cria zumbis a partir do tipo.
import { Zombie } from "../entities/Zombie";
import type { ZombieType } from "../types";

export interface ZombieSpec {
  type: ZombieType;
  name: string;
  emoji: string;
  hp: number;
  speed: number;
  bite: number;
  points: number;
}

export const ZOMBIE_SPECS: Record<ZombieType, ZombieSpec> = {
  NORMAL: { type: "NORMAL", name: "Normal Zombie", emoji: "🧟", hp: 100, speed: 1, bite: 10, points: 100 },
  CONE: { type: "CONE", name: "Cone Zombie", emoji: "🧟‍♂️", hp: 180, speed: 1, bite: 15, points: 200 },
};

export class ZombieFactory {
  static create(type: ZombieType, row: number, col: number): Zombie {
    const s = ZOMBIE_SPECS[type];
    return new Zombie(s.type, s.name, s.hp, s.speed, s.bite, s.points, row, col);
  }
}
