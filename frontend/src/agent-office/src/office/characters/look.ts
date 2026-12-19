/**
 * Deterministic visual identity for a character, derived from its agent key:
 * skin tone, hair style & color, pants, accessory. The shirt uses the agent color.
 */
import { hashString, mulberry32 } from '../util/random.ts';

export type HairStyle = 'short' | 'bun' | 'beanie' | 'cap' | 'curly' | 'long' | 'bald';
export type Accessory = 'none' | 'headset' | 'glasses';

export interface Look {
  skin: string;
  hair: HairStyle;
  hairColor: string;
  /** Hat color for beanie/cap. */
  hatColor: string;
  pants: string;
  shoes: string;
  accessory: Accessory;
  /** Slight per-character height variation. */
  height: number;
}

const SKINS = ['#f6d3b3', '#eab894', '#d39a6f', '#b07650', '#8a5a3b', '#f3c9a5', '#c58a63'];
const HAIR_COLORS = ['#2b2220', '#4a2f20', '#7a4a2a', '#b06a3b', '#d9b26a', '#1f1f2e', '#9ea3a8', '#c2563f'];
const HAIRS: HairStyle[] = ['short', 'bun', 'beanie', 'cap', 'curly', 'long', 'short', 'bald'];
const HATS = ['#3b403c', '#c7714d', '#4e7f78', '#dba744', '#5f7d64'];
const PANTS = ['#2f3a4a', '#3a3f3b', '#4a3f35', '#283238', '#5a4b3c', '#3d4a5c'];
const SHOES = ['#1d201e', '#f2f1ec', '#5f3f2b', '#2b2f2c'];
const ACCESSORIES: Accessory[] = ['headset', 'none', 'glasses', 'headset', 'none', 'glasses', 'none'];

export function lookFor(key: string): Look {
  const rng = mulberry32(hashString(key) ^ 0x9e3779b9);
  const pick = <T>(arr: readonly T[]) => arr[Math.floor(rng() * arr.length)];
  const hair = pick(HAIRS);
  let accessory = pick(ACCESSORIES);
  // caps/beanies + headsets clash visually; glasses are fine.
  if ((hair === 'beanie' || hair === 'cap') && accessory === 'headset') accessory = 'glasses';
  return {
    skin: pick(SKINS),
    hair,
    hairColor: pick(HAIR_COLORS),
    hatColor: pick(HATS),
    pants: pick(PANTS),
    shoes: pick(SHOES),
    accessory,
    height: 0.96 + rng() * 0.08,
  };
}
