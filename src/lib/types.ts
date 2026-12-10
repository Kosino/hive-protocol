export interface PlayerStats {
  user_id: string
  biomass: number
  stability: number
  total_biomass_earned: number
  age: number
  buildings: Record<string, number>
  last_logout_at: string
  created_at: string
  updated_at: string
}