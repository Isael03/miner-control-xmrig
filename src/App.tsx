import React, { useState, useEffect, useRef } from 'react';
import { Play, Square, Settings, Terminal, Activity, Cpu, Thermometer, Database, X, Save } from 'lucide-react';
import { Command } from '@tauri-apps/plugin-shell';

import { invoke } from '@tauri-apps/api/core';

interface MiningConfig {
  wallet: string;
  pool: string;
  threads: number;
  maxTemp: number;
  xmrigPath: string;
  priority: number;
  workerName: string;
}

interface HardwareStats {
  cpuTemp: number;
  cpuLoad: number;
  memoryUsage: number;
}

const DEFAULT_CONFIG: MiningConfig = {
  wallet: '',
  pool: 'pool.supportxmr.com:443',
  threads: 3,
  maxTemp: 80,
  xmrigPath: './src/assets/xmrig/xmrig.exe',
  priority: 2,
  workerName: 'MiPC_Controlado'
};

async function loadConfig(): Promise<MiningConfig> {
  try {
    const data = await invoke<MiningConfig>('load_config');
    return data;
  } catch (e) {
    console.error("Error cargando config:", e);
    return DEFAULT_CONFIG;
  }
}

async function saveConfig(config: MiningConfig): Promise<void> {
  try {
    await invoke('save_config', { config });
    console.log("Config saved natively via Rust");
  } catch (e) {
    console.error("Error guardando config:", e);
  }
}

async function getHardwareStats(): Promise<HardwareStats> {
  try {
    return await invoke<HardwareStats>('get_hardware_stats');
  } catch(e) {
    console.error(e);
    return { cpuTemp: 0, cpuLoad: 0, memoryUsage: 0 };
  }
}

interface StatRowProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  color?: string;
}

const StatRow: React.FC<StatRowProps> = ({ icon, label, value, color }) => (
  <div style={{ 
    background: '#0f172a', 
    padding: '0.75rem 1rem', 
    borderRadius: '0.6rem', 
    display: 'flex', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    border: '1px solid #1e293b' 
  }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
      <span style={{ color: '#64748b', display: 'flex', alignItems: 'center' }}>{icon}</span>
      <span style={{ color: '#94a3b8', fontSize: '0.875rem' }}>{label}</span>
    </div>
    <span style={{ fontWeight: 'bold', color: color || '#f8fafc' }}>{value}</span>
  </div>
);

const App: React.FC = () => {
  const [isMining, setIsMining] = useState<boolean>(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [stats, setStats] = useState<HardwareStats>({ cpuTemp: 0, cpuLoad: 0, memoryUsage: 0 });
  const [config, setConfig] = useState<MiningConfig | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [elapsedTime, setElapsedTime] = useState<number>(0);
  const [hashrate, setHashrate] = useState<string>("0.0 H/s");
  
  const consoleRef = useRef<HTMLDivElement>(null);
  const childProcess = useRef<any>(null);
  const monitorInterval = useRef<any>(null);

  useEffect(() => {
    loadConfig().then((loadedConfig) => {
      setConfig(loadedConfig);
    });

    return () => {
      if (childProcess.current) {
        childProcess.current.kill();
      }
      if (monitorInterval.current) {
        clearInterval(monitorInterval.current);
      }
    };
  }, []);

  useEffect(() => {
    if (consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [logs]);

  useEffect(() => {
    let interval: any;
    if (isMining) {
      const startTime = Date.now();
      interval = setInterval(() => {
        setElapsedTime(Math.floor((Date.now() - startTime) / 1000));
      }, 1000);
      
      monitorInterval.current = setInterval(async () => {
        const newStats = await getHardwareStats();
        setStats(newStats);
        
        if (config && newStats.cpuTemp > config.maxTemp) {
          addLog(`CRITICAL: Temperatura excedida (${newStats.cpuTemp}°C). Deteniendo minería...`);
          stopMining();
        }
      }, 2000);
    } else {
      setElapsedTime(0);
      if (monitorInterval.current) {
        clearInterval(monitorInterval.current);
      }
    }
    return () => clearInterval(interval);
  }, [isMining, config]);

  const addLog = (log: string) => {
    setLogs((prev) => {
      const lines = log.split(/\r?\n/).filter(line => line.trim() !== '');
      
      lines.forEach(line => {
        if (line.includes("speed 10s/60s/15m")) {
          const speedSplit = line.split("speed 10s/60s/15m");
          if (speedSplit.length > 1 && speedSplit[1]) {
            const parts = speedSplit[1].trim().split(/\s+/);
            if (parts.length >= 4 && parts[0] !== 'n/a') {
              setHashrate(`${parts[0]} ${parts[3]}`);
            }
          }
        }
      });

      return [...prev, ...lines].slice(-100);
    });
  };

  const startMining = async () => {
    if (!config) return;
    saveConfig(config);
    
    setLogs([]);
    addLog("Iniciando minero...");
    
    try {
      const args = [
        '-o', config.pool,
        '-u', config.wallet,
        '-p', config.workerName || 'MiPC_Controlado',
        '--threads', config.threads.toString(),
        '--tls',
        '--cpu-priority', config.priority.toString()
      ];

      // Utilizar el identificador correcto según estemos en desarrollo o en producción
      const cmdId = import.meta.env.DEV ? 'xmrig-dev' : 'xmrig-prod'; 
      
      const cmd = Command.create(cmdId, args);
      
      cmd.on('close', data => {
        addLog(`Minero detenido con código ${data.code}`);
        setIsMining(false);
        setHashrate("0.0 H/s");
        childProcess.current = null;
      });

      cmd.on('error', error => addLog(`ERROR: ${error}`));
      
      cmd.stdout.on('data', line => addLog(line));
      cmd.stderr.on('data', line => addLog(`ERROR: ${line}`));
      
      const child = await cmd.spawn();
      childProcess.current = child;
      setIsMining(true);
      
      // Intentar setear prioridad si es posible usando powershell asincrono
      const priorityMap: Record<number, number> = {
        0: 64, // Low / Idle
        1: 16384, // Below Normal
        2: 32, // Normal
        3: 32768, // Above Normal
        4: 128, // High
        5: 256 // Realtime
      };
      const prio = priorityMap[config.priority] || 32;
      Command.create('powershell', ['-Command', `(Get-Process -Id ${child.pid}).PriorityClass = ${prio}`]).execute().catch(() => {});
      
    } catch (e: any) {
      console.error("Mining error:", e);
      const errorText = e instanceof Error ? e.message : (typeof e === 'string' ? e : JSON.stringify(e));
      addLog(`CRITICAL ERROR: ${errorText}`);
      setIsMining(false);
    }
  };

  const stopMining = async () => {
    if (childProcess.current) {
      // Intentar matar el proceso forzosamente desde el SO para evitar que se quede "zombie"
      Command.create('powershell', ['-Command', `Stop-Process -Id ${childProcess.current.pid} -Force`])
        .execute()
        .catch(() => {
          // Fallback a kill nativo de Tauri
          if (childProcess.current) childProcess.current.kill();
        });
        
      childProcess.current = null;
    }
    setIsMining(false);
    setHashrate("0.0 H/s");
  };

  const formatTime = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  const validateConfig = (cfg: MiningConfig): boolean => {
    if (!cfg.wallet || cfg.wallet.length < 95 || cfg.wallet.length > 106) {
      setErrorMsg('La billetera de Monero debe tener entre 95 y 106 caracteres.');
      return false;
    }
    if (!cfg.pool || !/^[a-zA-Z0-9.-]+:\d+$/.test(cfg.pool)) {
      setErrorMsg('El formato del pool es inválido. Debe ser host:puerto (ej. pool.supportxmr.com:443)');
      return false;
    }
    const maxCores = navigator.hardwareConcurrency || 4;
    if (!cfg.threads || cfg.threads <= 0 || cfg.threads > maxCores) {
      setErrorMsg(`El número de hilos debe ser mayor a 0 y menor o igual a ${maxCores} (núcleos disponibles).`);
      return false;
    }
    if (!cfg.workerName || cfg.workerName.trim() === '') {
      setErrorMsg('El nombre del worker no puede estar vacío.');
      return false;
    }
    setErrorMsg(null);
    return true;
  };

  const handleToggle = () => {
    if (!config) return;
    if (isMining) {
      stopMining();
    } else {
      if (!validateConfig(config)) {
        setIsSettingsOpen(true);
        return;
      }
      startMining();
    }
  };

  const saveConfiguration = async () => {
    if (config) {
      if (!validateConfig(config)) return;
      await saveConfig(config);
      setIsSettingsOpen(false);
    }
  };

  if (!config) return <div style={{ color: 'white', padding: '2rem' }}>Cargando configuración...</div>;

  return (
    <div className="dashboard">
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.875rem', letterSpacing: '-0.025em' }}>
            Miner Control
          </h1>
          <p style={{ margin: 0, color: '#64748b' }}>Dashboard de minería profesional</p>
          <p style={{ margin: '0.25rem 0 0 0', color: '#475569', fontSize: '0.75rem', fontStyle: 'italic' }}>
            * Wrapper para XMRig optimizado para la minería de Monero (XMR)
          </p>
        </div>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <button 
            className="btn" 
            style={{ background: '#1e293b', padding: '0.5rem 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            onClick={() => setIsSettingsOpen(true)}
          >
            <Settings size={18} /> Configuración
          </button>
          <div className={`status-badge ${isMining ? 'status-active' : 'status-idle'}`}>
            {isMining ? 'MINANDO' : 'DETENIDO'}
          </div>
        </div>
      </header>

      <div className="main-grid">
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem', color: '#3b82f6' }}>
            <Terminal size={18} />
            <span style={{ fontWeight: 600, fontSize: '0.875rem', textTransform: 'uppercase' }}>Consola de Eventos</span>
          </div>
          <div className="console" ref={consoleRef}>
            {logs.length === 0 ? (
              <div style={{ color: '#475569', textAlign: 'center', marginTop: '4rem' }}>Esperando actividad...</div>
            ) : (
              logs.map((log, i) => <div key={i} style={{ marginBottom: '2px' }}>{log}</div>)
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem', color: '#3b82f6' }}>
              <Activity size={18} />
              <span style={{ fontWeight: 600, fontSize: '0.875rem', textTransform: 'uppercase' }}>Acciones</span>
            </div>
            
            <button 
              className={`btn ${isMining ? 'btn-danger' : 'btn-primary'}`} 
              onClick={handleToggle}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.75rem', height: '3.5rem', fontSize: '1.1rem' }}
            >
              {isMining ? <><Square size={20} /> Detener Minero</> : <><Play size={20} /> Iniciar Minero</>}
            </button>
            
            {isMining && (
              <div style={{ marginTop: '1rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.9rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem' }}>
                <Activity size={16} color="#34d399" />
                <span>Tiempo minando: <strong style={{ color: '#f8fafc', fontFamily: 'monospace', fontSize: '1rem' }}>{formatTime(elapsedTime)}</strong></span>
              </div>
            )}
          </div>

          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem', color: '#3b82f6' }}>
              <Cpu size={18} />
              <span style={{ fontWeight: 600, fontSize: '0.875rem', textTransform: 'uppercase' }}>Hardware</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <StatRow 
                icon={<Thermometer size={14}/>} 
                label="CPU Temp" 
                value={`${stats.cpuTemp.toFixed(1)}°C`} 
                color={stats.cpuTemp > config.maxTemp - 10 ? '#f87171' : '#34d399'} 
              />
              <StatRow 
                icon={<Cpu size={14}/>} 
                label="CPU Load" 
                value={`${stats.cpuLoad.toFixed(1)}%`} 
              />
              <StatRow 
                icon={<Database size={14}/>} 
                label="RAM Usage" 
                value={`${stats.memoryUsage.toFixed(1)}%`} 
              />
              <StatRow 
                icon={<Activity size={14}/>} 
                label="Hashrate (10s)" 
                value={isMining ? hashrate : "0.0 H/s"} 
                color="#3b82f6"
              />
            </div>
            {stats.cpuTemp === 0 && (
              <p style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '1rem', fontStyle: 'italic', lineHeight: '1.2' }}>
                * Sensores térmicos no detectados. Ejecute como administrador.
              </p>
            )}
          </div>
        </div>
      </div>

      {isSettingsOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50
        }}>
          <div className="card modal-content" style={{ width: '100%', maxWidth: '500px', margin: '1rem', border: '1px solid #334155' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Settings size={20} color="#3b82f6" /> Configuración del Minero
              </h2>
              <button className="btn" style={{ background: 'transparent', padding: '0.5rem' }} onClick={() => setIsSettingsOpen(false)}>
                <X size={20} />
              </button>
            </div>
            
            {errorMsg && (
              <div style={{ background: 'rgba(248, 113, 113, 0.1)', color: '#f87171', padding: '0.75rem', borderRadius: '0.5rem', marginBottom: '1rem', fontSize: '0.875rem', border: '1px solid rgba(248, 113, 113, 0.2)' }}>
                {errorMsg}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group">
                <label>Nombre del Worker (Contraseña)</label>
                <input 
                  type="text" 
                  value={config.workerName} 
                  onChange={(e) => setConfig({...config, workerName: e.target.value})} 
                  placeholder="ej. MiPC_Controlado"
                />
              </div>

              <div className="form-group">
                <label>Pool de Minería</label>
                <input 
                  type="text" 
                  value={config.pool} 
                  onChange={(e) => setConfig({...config, pool: e.target.value})} 
                  placeholder="ej. pool.supportxmr.com:443"
                />
              </div>

              <div className="form-group">
                <label>Billetera (Wallet)</label>
                <input 
                  type="text" 
                  value={config.wallet} 
                  onChange={(e) => setConfig({...config, wallet: e.target.value})} 
                  placeholder="Tu dirección XMR"
                />
              </div>

              <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label>Hilos de CPU</label>
                  <input 
                    type="number" 
                    value={config.threads} 
                    onChange={(e) => setConfig({...config, threads: parseInt(e.target.value) || 1})} 
                    min="1"
                  />
                </div>
                <div className="form-group">
                  <label>Temp. Máxima (°C)</label>
                  <input 
                    type="number" 
                    value={config.maxTemp} 
                    onChange={(e) => setConfig({...config, maxTemp: parseInt(e.target.value) || 80})} 
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Prioridad del Proceso</label>
                <select 
                  value={config.priority} 
                  onChange={(e) => setConfig({...config, priority: parseInt(e.target.value)})}
                >
                  <option value={0}>Mínima (Idle)</option>
                  <option value={1}>Baja (Below Normal)</option>
                  <option value={2}>Normal</option>
                  <option value={3}>Media-Alta (Above Normal)</option>
                  <option value={4}>Alta (High)</option>
                  <option value={5}>Crítica (Realtime)</option>
                </select>
              </div>
            </div>

            <div style={{ marginTop: '2rem', display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
              <button className="btn" style={{ background: '#1e293b' }} onClick={() => setIsSettingsOpen(false)}>
                Cancelar
              </button>
              <button className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }} onClick={saveConfiguration}>
                <Save size={18} /> Guardar Cambios
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
