// gameGates.js — pure tier-gate decisions for Sky Guardian (ADR-0002, A4).
// gameMode.js calls these at selection time only (briefing tabs, debrief
// buttons): a running wave is never interrupted by a tier change. Kept apart
// from gameMode.js so `node --test` can load it (gameMode imports three.js).
import { tier, GATED } from "../tier.js";

const FREE_TIER_KEY = "cadet";

/** CADET always; PILOT/ACE only while the gamePilotAce gate is open. */
export function canSelectTier(key) {
  const k = String(key ?? "").toLowerCase();
  return k === FREE_TIER_KEY || !tier.gated(GATED.gamePilotAce);
}

/** Free plays CADET wave 1 only ("one free wave"); Full plays everything. */
export function canStartWave(key, waveIndex) {
  if (!tier.gated(GATED.gamePilotAce)) return true;
  return String(key ?? "").toLowerCase() === FREE_TIER_KEY && Number(waveIndex) === 1;
}

/** The persisted tier key if allowed, else the free tier. */
export function firstAllowedTier(key) {
  return canSelectTier(key) ? String(key).toLowerCase() : FREE_TIER_KEY;
}
