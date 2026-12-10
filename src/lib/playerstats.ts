import { supabase } from './supabase'
import type { PlayerStats } from './types'

export async function loadPlayerStats(userId: string): Promise<PlayerStats | null> {
  const { data, error } = await supabase
    .from('player_stats')
    .select('*')
    .eq('user_id', userId)
    .single()

  if (error) {
    console.error('Chyba při načítání statů:', error)
    return null
  }
  return data as PlayerStats
}

export async function updatePlayerStats(
  userId: string,
  updates: Partial<PlayerStats>
): Promise<boolean> {
  const { error } = await supabase
    .from('player_stats')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('user_id', userId)

  if (error) {
    console.error('Chyba při ukládání statů:', error)
    return false
  }
  return true
}