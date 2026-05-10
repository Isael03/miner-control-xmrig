use tauri::State;
use std::sync::Mutex;
use sysinfo::{System, MemoryRefreshKind, CpuRefreshKind, RefreshKind};
use serde::{Serialize, Deserialize};
use std::process::Command;
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareStats {
    cpu_temp: f32,
    cpu_load: f32,
    memory_usage: f32,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MiningConfig {
    wallet: String,
    pool: String,
    threads: u32,
    max_temp: f32,
    xmrig_path: String,
    priority: u32,
    worker_name: String,
}

impl Default for MiningConfig {
    fn default() -> Self {
        Self {
            wallet: "".to_string(),
            pool: "pool.supportxmr.com:443".to_string(),
            threads: 3,
            max_temp: 80.0,
            xmrig_path: "./src/assets/xmrig/xmrig.exe".to_string(),
            priority: 2,
            worker_name: "MiPC_Controlado".to_string(),
        }
    }
}

pub struct SysState(Mutex<System>);

#[tauri::command]
fn get_hardware_stats(state: State<'_, SysState>) -> HardwareStats {
    let mut sys = state.0.lock().unwrap();
    sys.refresh_cpu_usage();
    sys.refresh_memory();
    
    let cpus = sys.cpus();
    let cpu_load = if !cpus.is_empty() {
        cpus.iter().map(|c| c.cpu_usage()).sum::<f32>() / cpus.len() as f32
    } else {
        0.0
    };
    
    let total_mem = sys.total_memory();
    let used_mem = sys.used_memory();
    let memory_usage = if total_mem > 0 {
        (used_mem as f32 / total_mem as f32) * 100.0
    } else {
        0.0
    };

    let cpu_temp = {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            match Command::new("powershell")
                .creation_flags(CREATE_NO_WINDOW)
                .args(["-NoProfile", "-Command", "(Get-CimInstance -Namespace root\\wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue).CurrentTemperature"])
                .output() {
                    Ok(output) => {
                        let stdout = String::from_utf8_lossy(&output.stdout);
                        if let Ok(raw_temp) = stdout.trim().parse::<f32>() {
                            (raw_temp / 10.0) - 273.15
                        } else {
                            0.0
                        }
                    },
                    Err(_) => 0.0
                }
        }
        #[cfg(not(target_os = "windows"))]
        {
            0.0
        }
    };

    HardwareStats {
        cpu_temp,
        cpu_load,
        memory_usage,
    }
}

fn get_config_path(app_handle: &tauri::AppHandle) -> PathBuf {
    let mut path = app_handle.path().local_data_dir().unwrap_or_else(|_| std::env::current_dir().unwrap());
    path.push("MinerControl");
    fs::create_dir_all(&path).unwrap_or(());
    path.push("config.json");
    path
}

#[tauri::command]
fn load_config(app_handle: tauri::AppHandle) -> MiningConfig {
    let path = get_config_path(&app_handle);
    if let Ok(data) = fs::read_to_string(path) {
        serde_json::from_str(&data).unwrap_or_default()
    } else {
        MiningConfig::default()
    }
}

#[tauri::command]
fn save_config(app_handle: tauri::AppHandle, config: MiningConfig) {
    let path = get_config_path(&app_handle);
    if let Ok(data) = serde_json::to_string_pretty(&config) {
        let _ = fs::write(path, data);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let sys = System::new_with_specifics(
        RefreshKind::new()
            .with_cpu(CpuRefreshKind::everything())
            .with_memory(MemoryRefreshKind::everything()),
    );

    tauri::Builder::default()
        .manage(SysState(Mutex::new(sys)))
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![get_hardware_stats, load_config, save_config])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
