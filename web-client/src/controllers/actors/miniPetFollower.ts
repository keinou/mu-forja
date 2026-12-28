import { loadGLTF } from '@/controllers/assets';
import { MonsterObject } from '@/controllers/actors/monsterObject';
import {
  monsterModelTypeOfNpc,
  monsterScaleOf,
  FALLBACK_MODEL_TYPE,
  FALLBACK_SCALE,
  monsterModelFile,
} from '@/controllers/actors/monsterModelTable';
import { Hero } from '@/modules/hero/state';
import type { World } from '@/ecs/world';

const POLL_MS = 6_000;
const PET_SCALE_FACTOR = 0.34;
const MIN_PET_SCALE = 0.18;
const MAX_PET_SCALE = 0.42;
const FOLLOW_DISTANCE = 1.6;
const FOLLOW_SIDE = 0.7;
const WALK_ACTION = 2; // MonsterActionType.Walk
const IDLE_ACTION = 0; // MonsterActionType.Stop1

type EquippedAllResponse = {
  equipped?: Array<{
    character?: string;
    monster_number?: number | null;
  }>;
};

type PetState = {
  currentNumber: number;
  pet: MonsterObject | null;
  petScale: number;
  loading: boolean;
  posX: number;
  posZ: number;
  yaw: number;
  placed: boolean;
};

let refreshHook: (() => void) | null = null;

/** Forces the follower to poll equipped pets on the next frame. */
export function requestMiniPetRefresh(): void {
  refreshHook?.();
}

export const MiniPetFollowerSystem = (world: World) => {
  const equippedByPlayer = new Map<string, number>();
  const pets = new Map<string, PetState>();
  let lastPoll = 0;
  let polling = false;

  const disposeState = (state: PetState) => {
    try {
      state.pet?.dispose();
    } catch {
      // Ignore disposal errors from a half-loaded model.
    }
    state.pet = null;
    state.placed = false;
  };

  const disposeAll = () => {
    for (const state of pets.values()) {
      disposeState(state);
    }
    pets.clear();
  };

  const loadPetFor = async (key: string, state: PetState, monsterNumber: number) => {
    if (state.loading) return;
    state.loading = true;
    try {
      const modelType = monsterModelTypeOfNpc(monsterNumber);
      const type = modelType >= 0 ? modelType : FALLBACK_MODEL_TYPE;
      const baseScale = monsterScaleOf(monsterNumber);
      const file = monsterModelFile(type);
      const next = new MonsterObject(world.scene);
      next.load(await loadGLTF(file, world));
      if (pets.get(key) !== state || state.currentNumber !== monsterNumber) {
        next.dispose();
        return;
      }
      disposeState(state);
      state.pet = next;
      const rawScale = (baseScale > 0 ? baseScale : FALLBACK_SCALE) * PET_SCALE_FACTOR;
      state.petScale = Math.min(MAX_PET_SCALE, Math.max(MIN_PET_SCALE, rawScale));
      state.pet.CurrentAction = IDLE_ACTION;
      state.placed = false;
    } catch (error) {
      console.warn('Mini pet model could not be loaded', monsterNumber, error);
      disposeState(state);
    } finally {
      state.loading = false;
    }
  };

  const pollAll = async () => {
    if (polling) return;
    polling = true;
    try {
      const url = `http://${window.location.hostname}:3001/api/pets/equipped?all=1`;
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as EquippedAllResponse;
      if (!Array.isArray(data.equipped)) return;
      equippedByPlayer.clear();
      for (const row of data.equipped) {
        const ch = typeof row.character === 'string' ? row.character.trim().toLowerCase() : '';
        const mn = typeof row.monster_number === 'number' ? row.monster_number : -1;
        if (ch && mn >= 0) {
          equippedByPlayer.set(ch, mn);
        }
      }
    } catch {
      // API unreachable: keep current pets and try again later.
    } finally {
      polling = false;
    }
  };

  refreshHook = () => {
    lastPoll = 0;
  };

  return {
    update: () => {
      try {
        const hero = world.playerEntity;
        if (!hero?.transform) {
          if (pets.size > 0) disposeAll();
          return;
        }

        const now = performance.now();
        if (now - lastPoll > POLL_MS) {
          lastPoll = now;
          void pollAll();
        }

        const activeKeys = new Set<string>();
        const players = world.playersQuery.entities;

        for (const entity of players) {
          if (!entity.transform) continue;
          const rawName = (entity.objectNameInWorld?.trim() || (entity.localPlayer ? Hero.name?.trim() : '') || '');
          if (!rawName) continue;
          const key = rawName.toLowerCase();
          const monsterNumber = equippedByPlayer.get(key);
          if (monsterNumber === undefined) continue;

          activeKeys.add(key);

          let state = pets.get(key);
          if (!state) {
            state = {
              currentNumber: monsterNumber,
              pet: null,
              petScale: 0.32,
              loading: false,
              posX: 0,
              posZ: 0,
              yaw: 0,
              placed: false,
            };
            pets.set(key, state);
            void loadPetFor(key, state, monsterNumber);
            continue;
          }

          if (state.currentNumber !== monsterNumber) {
            state.currentNumber = monsterNumber;
            void loadPetFor(key, state, monsterNumber);
            continue;
          }

          if (!state.pet) continue;

          const ownerPos = entity.transform.pos;
          const ownerYaw = entity.transform.visualRotY ?? entity.transform.rot.y ?? 0;
          const behindX = ownerPos.x - Math.sin(ownerYaw) * FOLLOW_DISTANCE + Math.cos(ownerYaw) * FOLLOW_SIDE;
          const behindZ = ownerPos.z - Math.cos(ownerYaw) * FOLLOW_DISTANCE - Math.sin(ownerYaw) * FOLLOW_SIDE;

          let stepDist = 0;
          const distToTarget = Math.hypot(behindX - state.posX, behindZ - state.posZ);
          if (!state.placed || distToTarget > 12) {
            state.posX = behindX;
            state.posZ = behindZ;
            state.placed = true;
          } else if (distToTarget > 0.08) {
            const stepX = (behindX - state.posX) * 0.1;
            const stepZ = (behindZ - state.posZ) * 0.1;
            state.posX += stepX;
            state.posZ += stepZ;
            stepDist = Math.hypot(stepX, stepZ);
            if (stepDist > 0.002) {
              state.yaw = Math.atan2(stepX, stepZ);
            }
          }

          const moving = stepDist > 0.008;
          state.pet.CurrentAction = moving ? WALK_ACTION : IDLE_ACTION;

          const ground = world.getTerrainHeight(state.posX, state.posZ);
          state.pet.updateLocation({ x: state.posX, y: ground, z: state.posZ }, state.petScale, { x: 0, y: state.yaw, z: 0 });
          state.pet.Update(world.gameTime);
        }

        for (const [key, state] of pets.entries()) {
          if (!activeKeys.has(key)) {
            disposeState(state);
            pets.delete(key);
          }
        }
      } catch (error) {
        console.warn('Mini pet follower skipped a frame', error);
      }
    },
  };
};
