import type { PlayerStats } from './types'

export const getBuildingCost = (basePrice: number, count: number) => {
  return Math.floor(basePrice * Math.pow(1.15, count))
}

// Přidáno Jádro (core)
export const calculateStability = (buildings: Record<string, number>) => {
  const ferm = buildings['fermentation_chamber'] || 0
  const orbital = buildings['orbital_hive'] || 0
  const core = buildings['core'] || 0
  
  let stability = 1.0 - (ferm * 0.02) - (orbital * 0.10) + (core * 0.15)
  return Math.max(0, stability)
}

export const calculateProduction = (buildings: Record<string, number>, stability: number) => {
  const ferm = buildings['fermentation_chamber'] || 0
  const orbital = buildings['orbital_hive'] || 0
  
  let baseProduction = (ferm * 0.5) + (orbital * 5.0)
  const multiplier = 0.5 + (0.5 * Math.min(stability, 2.0))
  
  return baseProduction * multiplier
}

export const calculateOfflineEarnings = (lastLogoutAt: string, productionPerSecond: number) => {
  const lastLogout = new Date(lastLogoutAt).getTime()
  const now = Date.now()
  const secondsPassed = Math.floor((now - lastLogout) / 1000)
  const maxOfflineSeconds = 8 * 60 * 60 // 8 hodin
  const effectiveSeconds = Math.min(Math.max(0, secondsPassed), maxOfflineSeconds)
  const earned = effectiveSeconds * productionPerSecond
  return { earned, effectiveSeconds }
}