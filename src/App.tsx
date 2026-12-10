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

// --- IMPORTY OBRÁZKŮ ---
// Ujisti se, že soubory mají přesně tyto názvy a jsou ve složce src/assets
import iconChamber from './assets/icon-chamber.jpg'
import iconCore from './assets/icon-core.jpg'
import iconOrbital from './assets/icon-orbital.jpg'

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [stats, setStats] = useState<PlayerStats | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(true)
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

  // Načtení + offline progres
  useEffect(() => {
    if (!user) { setStats(null); return }
    loadPlayerStats(user.id).then((loadedStats: PlayerStats | null) => {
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

  // Herní smyčka
  useEffect(() => {
    if (!stats || !user) return
    const interval = setInterval(() => {
      setStats((prevStats: PlayerStats | null) => {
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
    const newStability = calculateStability(newBuildings)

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

  if (loading) return <div className="p-8 text-white">Načítám systémy...</div>

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="glass-panel p-8 rounded-xl w-96 shadow-2xl">
          <h1 className="text-3xl text-amber-500 mb-8 font-black tracking-widest text-center uppercase" style={{ textShadow: '0 0 15px rgba(245,158,11,0.5)' }}>Hive Protocol</h1>
          <input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full p-3 mb-4 rounded bg-black/50 text-white border border-gray-700 focus:outline-none focus:border-amber-500 transition-colors" />
          <input type="password" placeholder="Heslo" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full p-3 mb-4 rounded bg-black/50 text-white border border-gray-700 focus:outline-none focus:border-amber-500 transition-colors" />
          <button onClick={() => supabase.auth.signInWithPassword({email, password})} className="btn-bio w-full bg-amber-700 text-white p-3 rounded mb-3 font-bold hover:bg-amber-600">Přihlásit se</button>
          <button onClick={() => supabase.auth.signUp({email, password})} className="w-full bg-transparent border border-gray-600 text-gray-400 p-3 rounded hover:text-white hover:border-gray-400 transition-colors">Registrovat se</button>
        </div>
      </div>
    )
  }

  if (!stats) return <div className="p-8 text-white">Načítám staty...</div>

  const currentProduction = calculateProduction(stats.buildings, stats.stability)

  return (
    <div className="min-h-screen p-4 md:p-8 font-sans">
      
      {offlineEarnings && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass-panel p-8 rounded-xl max-w-md w-full border border-amber-500 shadow-[0_0_50px_rgba(245,158,11,0.2)] text-center">
            <h2 className="text-3xl text-amber-400 font-black mb-2 uppercase tracking-widest">Vítej zpět</h2>
            <p className="text-gray-400 mb-6">Tvůj organismus pracoval i v tvé nepřítomnosti.</p>
            <div className="text-5xl text-amber-300 font-black my-8 tabular-nums" style={{ textShadow: '0 0 20px rgba(245,158,11,0.5)' }}>+{Math.floor(offlineEarnings)}</div>
            <button onClick={() => setOfflineEarnings(null)} className="btn-bio w-full bg-amber-600 hover:bg-amber-500 text-black py-4 rounded-lg font-black tracking-widest">
              POKRAČOVAT
            </button>
          </div>
        </div>
      )}

      {/* HLAVIČKA */}
      <div className="glass-panel flex justify-between items-center p-4 mb-8 max-w-5xl mx-auto">
        <div className="flex items-center gap-4">
          <h1 className="text-2xl md:text-3xl text-amber-500 font-black tracking-widest uppercase" style={{ textShadow: '0 0 10px rgba(245,158,11,0.5)' }}>
            Hive Protocol
          </h1>
          <div className="px-3 py-1 bg-amber-900/30 border border-amber-700/50 rounded-full text-xs text-amber-300 font-bold">
            VĚK {stats.age}
          </div>
        </div>
        <div className="flex gap-4 items-center">
          <span className="text-sm text-gray-400 font-mono hidden md:inline">{user.email}</span>
          <button onClick={handleSignOut} className="text-sm bg-black/50 border border-gray-700 px-4 py-2 rounded-lg hover:border-amber-500 hover:text-amber-400 transition-colors">Odhlásit</button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
        
        {/* LEVÝ PANEL - ZDROJE */}
        <div className="md:col-span-1 space-y-4">
          <div className="glass-panel p-6 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/10 rounded-full blur-2xl -mr-10 -mt-10 pointer-events-none"></div>
            <div className="text-sm text-amber-500/80 uppercase tracking-widest mb-1 font-bold">Biomasa</div>
            <div className="text-5xl text-amber-400 font-black mb-1 tabular-nums" style={{ textShadow: '0 0 15px rgba(245,158,11,0.6)' }}>
              {Math.floor(stats.biomass)}
            </div>
            <div className="text-sm text-amber-300/60 mb-6 font-mono font-bold">
              +{currentProduction.toFixed(1)} B / sekunda
            </div>
            <button onClick={handleCollect} className="btn-bio w-full bg-gradient-to-b from-amber-600 to-amber-800 text-white font-black py-4 rounded-lg text-lg border border-amber-500/50">
              TĚŽIT BIOMASU (+{stats.age >= 2 ? 2 : 1})
            </button>
          </div>

          <div className="glass-panel p-6">
            <div className="flex justify-between items-end mb-2">
              <div className="text-sm text-blue-400 uppercase tracking-widest font-bold">Stabilita</div>
              <div className={`text-3xl font-bold tabular-nums ${stats.stability < 1.0 ? 'text-red-500 animate-pulse' : 'text-blue-300'}`} style={{ textShadow: stats.stability >= 1.0 ? '0 0 10px rgba(59,130,246,0.5)' : '0 0 10px rgba(239,68,68,0.8)' }}>
                {stats.stability.toFixed(2)}
              </div>
            </div>
            <div className="w-full bg-black/50 rounded-full h-2 mt-4 overflow-hidden border border-gray-800">
              <div className={`h-full transition-all duration-500 ${stats.stability < 1.0 ? 'bg-red-600' : 'bg-blue-500'}`} style={{ width: `${Math.min(100, (stats.stability / 2.0) * 100)}%` }}></div>
            </div>
          </div>
          
          <button onClick={handleReset} className="w-full text-xs text-red-500/40 hover:text-red-400 py-2 transition-colors font-mono uppercase tracking-widest">
            [ Smazat kolonii ]
          </button>
        </div>

        {/* PRAVÝ PANEL - BUDOVY */}
        <div className="md:col-span-2 space-y-4">
          <h2 className="text-xl text-gray-400 font-bold mb-4 uppercase tracking-widest border-b border-gray-800 pb-2">Dostupné struktury</h2>
          
          {/* Fermentační komora */}
          <div className="glass-panel p-4 flex gap-4 items-center hover:bg-black/80 transition-colors group">
            <div className="w-24 h-24 rounded-lg bg-black border border-gray-700 overflow-hidden shrink-0 relative">
               <img src={iconChamber} className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity" alt="Komora" />
            </div>
            <div className="flex-grow">
              <div className="text-lg font-bold text-amber-300">Fermentační komora</div>
              <div className="text-sm text-gray-400 mb-1">+0.5 B/s | <span className="text-red-400">-0.02 S</span></div>
              <div className="text-xs text-gray-500 font-mono">Postaveno: {stats.buildings['fermentation_chamber'] || 0}</div>
            </div>
            <button 
              onClick={() => handleBuild('fermentation_chamber', 10)}
              disabled={stats.biomass < getBuildingCost(10, stats.buildings['fermentation_chamber'] || 0)}
              className={`btn-bio px-6 py-3 rounded-lg font-bold min-w-[120px] ${stats.biomass >= getBuildingCost(10, stats.buildings['fermentation_chamber'] || 0) ? 'bg-green-900/80 border border-green-500/50 text-green-300 hover:bg-green-800' : 'bg-gray-800 border border-gray-700 text-gray-500 cursor-not-allowed'}`}
            >
              POSTAVIT <br/><span className="text-sm font-normal opacity-70">({getBuildingCost(10, stats.buildings['fermentation_chamber'] || 0)} B)</span>
            </button>
          </div>

          {/* Jádro */}
          <div className="glass-panel p-4 flex gap-4 items-center hover:bg-black/80 transition-colors group">
            <div className="w-24 h-24 rounded-lg bg-black border border-gray-700 overflow-hidden shrink-0 relative animate-bio-pulse">
               <img src={iconCore} className="w-full h-full object-cover" alt="Jádro" />
            </div>
            <div className="flex-grow">
              <div className="text-lg font-bold text-blue-300">Jádro</div>
              <div className="text-sm text-gray-400 mb-1"><span className="text-green-400">+0.15 S</span></div>
              <div className="text-xs text-gray-500 font-mono">Postaveno: {stats.buildings['core'] || 0}</div>
            </div>
            <button 
              onClick={() => handleBuild('core', 50)}
              disabled={stats.biomass < getBuildingCost(50, stats.buildings['core'] || 0)}
              className={`btn-bio px-6 py-3 rounded-lg font-bold min-w-[120px] ${stats.biomass >= getBuildingCost(50, stats.buildings['core'] || 0) ? 'bg-blue-900/80 border border-blue-500/50 text-blue-300 hover:bg-blue-800' : 'bg-gray-800 border border-gray-700 text-gray-500 cursor-not-allowed'}`}
            >
              POSTAVIT <br/><span className="text-sm font-normal opacity-70">({getBuildingCost(50, stats.buildings['core'] || 0)} B)</span>
            </button>
          </div>

          {/* VĚK 2 BUDOVY */}
          {stats.age >= 2 && (
            <div className="glass-panel p-4 flex gap-4 items-center hover:bg-black/80 transition-colors group border-purple-900/50 shadow-[0_0_20px_rgba(168,85,247,0.1)]">
              <div className="w-24 h-24 rounded-lg bg-black border border-purple-700 overflow-hidden shrink-0 relative animate-bio-pulse">
                 <img src={iconOrbital} className="w-full h-full object-cover" alt="Orbitální úl" />
              </div>
              <div className="flex-grow">
                <div className="text-lg font-bold text-purple-300">Orbitální úl</div>
                <div className="text-sm text-gray-400 mb-1">+5.0 B/s | <span className="text-red-400">-0.10 S</span></div>
                <div className="text-xs text-gray-500 font-mono">Postaveno: {stats.buildings['orbital_hive'] || 0}</div>
              </div>
              <button 
                onClick={() => handleBuild('orbital_hive', 500)}
                disabled={stats.biomass < getBuildingCost(500, stats.buildings['orbital_hive'] || 0)}
                className={`btn-bio px-6 py-3 rounded-lg font-bold min-w-[120px] ${stats.biomass >= getBuildingCost(500, stats.buildings['orbital_hive'] || 0) ? 'bg-purple-900/80 border border-purple-500/50 text-purple-300 hover:bg-purple-800' : 'bg-gray-800 border border-gray-700 text-gray-500 cursor-not-allowed'}`}
              >
                POSTAVIT <br/><span className="text-sm font-normal opacity-70">({getBuildingCost(500, stats.buildings['orbital_hive'] || 0)} B)</span>
              </button>
            </div>
          )}

          {/* EVOLUCE */}
          {stats.age === 1 && (
            <div className="glass-panel p-8 flex flex-col justify-center items-center mt-8 relative overflow-hidden">
              <div className="absolute inset-0 bg-amber-500/5 animate-pulse pointer-events-none"></div>
              <span className="text-gray-400 mb-4 uppercase tracking-widest text-sm text-center">K evoluci do Věku 2 potřebuješ 1000 B.</span>
              <button 
                onClick={handleAgeUp}
                disabled={stats.biomass < 1000}
                className={`btn-bio px-12 py-4 rounded-xl font-black text-xl tracking-widest transition-all ${stats.biomass >= 1000 ? 'bg-gradient-to-b from-amber-500 to-amber-700 text-black shadow-[0_0_30px_rgba(245,158,11,0.5)]' : 'bg-gray-800 border border-gray-700 text-gray-600 cursor-not-allowed'}`}
              >
                EVOLVOVAT
              </button>
            </div>
          )}
          
        </div>
      </div>
    </div>
  )
}

export default App