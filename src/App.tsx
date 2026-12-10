import { useEffect, useState, useRef } from 'react'
import { supabase } from './lib/supabase'
import { loadPlayerStats, updatePlayerStats } from './lib/playerStats'
import { 
  getBuildingCost, 
  calculateStability, 
  calculateProduction, 
  calculateOfflineEarnings 
} from './lib/gameLogic'
import type { User } from '@supabase/supabase-js'
import type { PlayerStats } from './lib/types'

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [stats, setStats] = useState<PlayerStats | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [offlineEarnings, setOfflineEarnings] = useState<number | null>(null)
  
  const lastSaveRef = useRef<number>(Date.now())

  // Auth
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      setLoading(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })
    return () => subscription.unsubscribe()
  }, [])

  // Načtení + offline progres
  useEffect(() => {
    if (!user) { setStats(null); return }
    loadPlayerStats(user.id).then((loadedStats) => {
      if (loadedStats) {
        const prod = calculateProduction(loadedStats.buildings, loadedStats.stability)
        const { earned, effectiveSeconds } = calculateOfflineEarnings(loadedStats.last_logout_at, prod)
        
        if (earned > 0 && effectiveSeconds > 60) {
          setOfflineEarnings(earned)
          const newStats = {
            ...loadedStats,
            biomass: loadedStats.biomass + earned,
            total_biomass_earned: loadedStats.total_biomass_earned + earned
          }
          setStats(newStats)
          saveStatsToDB(newStats)
        } else {
          setStats(loadedStats)
        }
      }
    })
  }, [user])

  const saveStatsToDB = async (currentStats: PlayerStats) => {
    if (!user) return
    await updatePlayerStats(user.id, {
      biomass: currentStats.biomass,
      stability: currentStats.stability,
      total_biomass_earned: currentStats.total_biomass_earned,
      age: currentStats.age,
      buildings: currentStats.buildings,
      last_logout_at: new Date().toISOString()
    })
    lastSaveRef.current = Date.now()
  }

  // Herní smyčka
  useEffect(() => {
    if (!stats || !user) return
    const interval = setInterval(() => {
      setStats((prevStats) => {
        if (!prevStats) return prevStats
        const production = calculateProduction(prevStats.buildings, prevStats.stability)
        const newStats = {
          ...prevStats,
          biomass: prevStats.biomass + production,
          total_biomass_earned: prevStats.total_biomass_earned + production
        }
        if (Date.now() - lastSaveRef.current > 10000) saveStatsToDB(newStats)
        return newStats
      })
    }, 1000)
    return () => clearInterval(interval)
  }, [stats?.user_id, user])

  // Uložení před zavřením
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (stats && user) {
         supabase.from('player_stats').update({ biomass: stats.biomass, last_logout_at: new Date().toISOString() }).eq('user_id', user.id)
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [stats, user])

  // Akce
  const handleCollect = () => {
    if (!stats) return
    const bonus = stats.age >= 2 ? 2 : 1
    const newStats = { ...stats, biomass: stats.biomass + bonus, total_biomass_earned: stats.total_biomass_earned + bonus }
    setStats(newStats)
    saveStatsToDB(newStats)
  }

  const handleBuild = (type: string, baseCost: number) => {
    if (!stats) return
    const currentCount = stats.buildings[type] || 0
    const cost = getBuildingCost(baseCost, currentCount)
    if (stats.biomass < cost) return

    const newBuildings = { ...stats.buildings, [type]: currentCount + 1 }
    const newStability = calculateStability(newBuildings) // Automatický přepočet

    const newStats = { ...stats, biomass: stats.biomass - cost, buildings: newBuildings, stability: newStability }
    setStats(newStats)
    saveStatsToDB(newStats)
  }

  const handleAgeUp = () => {
    if (!stats || stats.biomass < 1000) return
    const newStats = { ...stats, age: 2 }
    setStats(newStats)
    saveStatsToDB(newStats)
  }

  const handleReset = async () => {
    if (!stats || !user) return
    if (window.confirm("Opravdu chceš smazat celou kolonii a začít znovu?")) {
      const resetStats = {
        ...stats,
        biomass: 0,
        total_biomass_earned: 0,
        stability: 1.0,
        age: 1,
        buildings: {}
      }
      setStats(resetStats)
      await saveStatsToDB(resetStats)
    }
  }

  const handleSignOut = async () => {
    if (stats) await saveStatsToDB(stats)
    await supabase.auth.signOut()
  }

  if (loading) return <div className="p-8 text-white">Načítám...</div>

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-900">
        <div className="bg-gray-800 p-8 rounded-lg w-96 shadow-xl border border-gray-700">
          <h1 className="text-2xl text-amber-400 mb-6 font-bold tracking-wider">Hive Protocol</h1>
          <input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full p-2 mb-3 rounded bg-gray-700 text-white border border-gray-600 focus:outline-none focus:border-amber-500" />
          <input type="password" placeholder="Heslo" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full p-2 mb-3 rounded bg-gray-700 text-white border border-gray-600 focus:outline-none focus:border-amber-500" />
          {error && <p className="text-red-400 text-sm mb-3">{error}</p>}
          <button onClick={() => supabase.auth.signInWithPassword({email, password})} className="w-full bg-amber-600 text-white p-2 rounded mb-2 hover:bg-amber-500 transition-colors">Přihlásit se</button>
          <button onClick={() => supabase.auth.signUp({email, password})} className="w-full bg-gray-600 text-white p-2 rounded hover:bg-gray-500 transition-colors">Registrovat se</button>
        </div>
      </div>
    )
  }

  if (!stats) return <div className="p-8 text-white">Načítám staty...</div>

  const currentProduction = calculateProduction(stats.buildings, stats.stability)

  return (
    <div className="min-h-screen bg-gray-900 p-4 md:p-8 text-white font-sans">
      
      {/* MODÁLNÍ OKNO PRO OFFLINE VÝNOS */}
      {offlineEarnings && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 p-8 rounded-lg max-w-md w-full border border-amber-500 shadow-2xl text-center">
            <h2 className="text-2xl text-amber-400 font-bold mb-4">Vítej zpět!</h2>
            <p className="text-gray-300 mb-2">Tvůj organismus pracoval i v tvé nepřítomnosti.</p>
            <div className="text-3xl text-amber-300 font-bold my-6">+{Math.floor(offlineEarnings)} B</div>
            <button onClick={() => setOfflineEarnings(null)} className="w-full bg-amber-600 hover:bg-amber-500 text-white py-3 rounded-lg font-bold transition-colors">
              Pokračovat
            </button>
          </div>
        </div>
      )}

      <div className="flex justify-between items-center mb-8 bg-gray-800 p-4 rounded-lg shadow-lg border border-gray-700">
        <h1 className="text-2xl text-amber-400 font-bold tracking-wider">
          Hive Protocol <span className="text-sm text-gray-400 ml-2 bg-gray-900 px-2 py-1 rounded">Věk {stats.age}</span>
        </h1>
        <div className="flex gap-4 items-center">
          <span className="text-sm text-gray-400 hidden md:inline">{user.email}</span>
          <button onClick={handleSignOut} className="text-sm bg-gray-700 px-3 py-1 rounded hover:bg-gray-600 transition">Odhlásit</button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
        
        {/* LEVÝ PANEL - ZDROJE */}
        <div className="md:col-span-1 space-y-4">
          <div className="bg-gray-800 p-6 rounded-lg border border-gray-700 shadow-lg relative overflow-hidden">
            <div className="text-sm text-gray-400 mb-1">Biomasa (B)</div>
            <div className="text-4xl text-amber-400 font-bold mb-1 tabular-nums">
              {Math.floor(stats.biomass)}
            </div>
            <div className="text-sm text-green-400 mb-4 font-mono">
              +{currentProduction.toFixed(1)} / sekunda
            </div>
            <button onClick={handleCollect} className="w-full bg-amber-600 hover:bg-amber-500 text-white font-bold py-4 px-4 rounded-lg text-lg transition-colors active:scale-95 shadow-md">
              Sběr biomasy (+{stats.age >= 2 ? 2 : 1})
            </button>
          </div>

          <div className="bg-gray-800 p-6 rounded-lg border border-gray-700 shadow-lg">
            <div className="flex justify-between items-center mb-1">
              <div className="text-sm text-gray-400">Stabilita (S)</div>
              {stats.stability < 1.0 && <span className="text-xs text-red-400 font-bold animate-pulse">Nízká produkce!</span>}
            </div>
            <div className={`text-2xl font-bold tabular-nums ${stats.stability < 1.0 ? 'text-red-400' : 'text-green-400'}`}>
              {stats.stability.toFixed(2)}
            </div>
          </div>
          
          <button onClick={handleReset} className="w-full text-xs text-red-400/50 hover:text-red-400 py-2 transition-colors">
            Resetovat postup
          </button>
        </div>

        {/* PRAVÝ PANEL - BUDOVY */}
        <div className="md:col-span-2 space-y-4">
          <h2 className="text-xl text-gray-300 font-bold mb-2">Stavby</h2>
          
          {/* Fermentační komora */}
          <div className="bg-gray-800 p-6 rounded-lg border border-gray-700 shadow-lg flex justify-between items-center">
            <div>
              <div className="text-lg font-bold text-amber-300">Fermentační komora</div>
              <div className="text-sm text-gray-400">+0.5 B/s | -0.02 S</div>
              <div className="mt-1 text-white font-bold">Postaveno: {stats.buildings['fermentation_chamber'] || 0}</div>
            </div>
            <button 
              onClick={() => handleBuild('fermentation_chamber', 10)}
              disabled={stats.biomass < getBuildingCost(10, stats.buildings['fermentation_chamber'] || 0)}
              className={`px-6 py-3 rounded-lg font-bold transition-all shadow-md ${stats.biomass >= getBuildingCost(10, stats.buildings['fermentation_chamber'] || 0) ? 'bg-green-600 hover:bg-green-500 text-white active:scale-95' : 'bg-gray-700 text-gray-500 cursor-not-allowed'}`}
            >
              Postavit <br/><span className="text-sm font-normal">({getBuildingCost(10, stats.buildings['fermentation_chamber'] || 0)} B)</span>
            </button>
          </div>

          {/* Jádro */}
          <div className="bg-gray-800 p-6 rounded-lg border border-gray-700 shadow-lg flex justify-between items-center">
            <div>
              <div className="text-lg font-bold text-blue-300">Jádro</div>
              <div className="text-sm text-gray-400">+0.15 S</div>
              <div className="mt-1 text-white font-bold">Postaveno: {stats.buildings['core'] || 0}</div>
            </div>
            <button 
              onClick={() => handleBuild('core', 50)}
              disabled={stats.biomass < getBuildingCost(50, stats.buildings['core'] || 0)}
              className={`px-6 py-3 rounded-lg font-bold transition-all shadow-md ${stats.biomass >= getBuildingCost(50, stats.buildings['core'] || 0) ? 'bg-blue-600 hover:bg-blue-500 text-white active:scale-95' : 'bg-gray-700 text-gray-500 cursor-not-allowed'}`}
            >
              Postavit <br/><span className="text-sm font-normal">({getBuildingCost(50, stats.buildings['core'] || 0)} B)</span>
            </button>
          </div>

          {/* VĚK 2 BUDOVY */}
          {stats.age >= 2 && (
            <div className="bg-gray-800 p-6 rounded-lg border border-gray-700 shadow-lg flex justify-between items-center">
              <div>
                <div className="text-lg font-bold text-purple-300">Orbitální úl</div>
                <div className="text-sm text-gray-400">+5.0 B/s | -0.10 S</div>
                <div className="mt-1 text-white font-bold">Postaveno: {stats.buildings['orbital_hive'] || 0}</div>
              </div>
              <button 
                onClick={() => handleBuild('orbital_hive', 500)}
                disabled={stats.biomass < getBuildingCost(500, stats.buildings['orbital_hive'] || 0)}
                className={`px-6 py-3 rounded-lg font-bold transition-all shadow-md ${stats.biomass >= getBuildingCost(500, stats.buildings['orbital_hive'] || 0) ? 'bg-purple-600 hover:bg-purple-500 text-white active:scale-95' : 'bg-gray-700 text-gray-500 cursor-not-allowed'}`}
              >
                Postavit <br/><span className="text-sm font-normal">({getBuildingCost(500, stats.buildings['orbital_hive'] || 0)} B)</span>
              </button>
            </div>
          )}

          {/* EVOLUCE */}
          {stats.age === 1 && (
            <div className="bg-gray-800/50 p-6 rounded-lg border border-amber-500/30 border-dashed flex flex-col justify-center items-center h-32 mt-8 transition-all hover:bg-gray-800/80">
              <span className="text-gray-400 mb-2">Dosažení Věku 2 vyžaduje 1000 B.</span>
              <button 
                onClick={handleAgeUp}
                disabled={stats.biomass < 1000}
                className={`px-8 py-3 rounded-lg font-bold text-lg transition-all shadow-lg ${stats.biomass >= 1000 ? 'bg-amber-500 hover:bg-amber-400 text-gray-900 animate-bounce' : 'bg-gray-700 text-gray-500 cursor-not-allowed'}`}
              >
                EVOLVOVAT DO VĚKU 2
              </button>
            </div>
          )}
          
        </div>
      </div>
    </div>
  )
}

export default App