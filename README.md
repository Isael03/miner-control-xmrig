# Miner Control (Tauri v2 Edition) 🚀

Una migración ligera y eficiente del proyecto original Miner Control de Electron a **Tauri v2**. Diseñado para controlar y monitorear el minero XMRig de forma profesional con el mínimo consumo de recursos.

**Nota de Compatibilidad:** Este proyecto ha sido desarrollado y probado exclusivamente en **Windows**. Utiliza comandos de PowerShell y rutas de sistema específicas de Windows para el monitoreo de hardware y la gestión de procesos.

## ✨ Características

-   **Arquitectura Ultra-Ligera:** Menos de 10MB de instalador y consumo de RAM mínimo comparado con la versión original en Electron [Link del Proyecto Original](https://github.com/Isael03/Miner-control-xmr).
-   **Monitoreo Nativo en Rust:** Lectura de CPU, RAM y temperatura mediante la librería `sysinfo` integrada directamente en el backend.
-   **Protección Térmica:** Apagado automático del minero si se excede la temperatura configurada.
-   **Persistencia Robusta:** Guardado de configuración nativa en JSON dentro de `AppData/Local/MinerControl`.
-   **Control Total:** Gestión de hilos de CPU, pools, billeteras y prioridad del proceso en el sistema operativo.
-   **Diseño:** Interfaz moderna y responsiva construida con React, Lucide Icons y CSS personalizado.

## 🛠️ Tecnologías

-   **Frontend:** React 19 + TypeScript + Vite
-   **Backend:** Rust (Tauri v2)
-   **Estilos:** Vanilla CSS
-   **Hardware Stats:** `sysinfo` (Rust) + WMI fallback

## 🚀 Inicio Rápido

1.  **Clonar el repositorio**
2.  **Instalar dependencias:**
    ```bash
    npm install
    ```
3.  **Configurar el binario:**
    Asegúrate de tener el ejecutable de XMRig en `src/assets/xmrig/xmrig.exe`.
4.  **Lanzar en desarrollo:**
    ```bash
    npm run tauri dev
    ```
5.  **Generar Instalador (MSI):**
    ```bash
    npm run tauri build
    ```

## 📂 Estructura del Proyecto

-   `/src`: Frontend en React y lógica de la UI.
-   `/src-tauri`: Backend en Rust, configuración de seguridad y capacidades.
-   `/src/assets/xmrig`: Ubicación requerida para los binarios del minero.

## 🛡️ Seguridad (Importante)

La aplicación utiliza el plugin `shell` de Tauri v2 con permisos granulares para ejecutar únicamente los procesos autorizados (`xmrig` y `powershell` para comandos de sistema).

## ⚠️ Advertencia de Antivirus (Falso Positivo)

**IMPORTANTE:** Debido a que el instalador incluye el binario de **XMRig (`xmrig.exe`)**, es muy probable que Windows Defender o cualquier otro antivirus lo detecte como una amenaza (troyano, minero no deseado, etc.).

- **¿Por qué ocurre esto?** Los motores de antivirus marcan automáticamente cualquier ejecutable de minería para proteger a los usuarios de software malicioso que mina sin su consentimiento.
- **Seguridad:** El binario incluido es la versión oficial de XMRig. Si descargas este proyecto desde su repositorio oficial, el aviso es un **falso positivo**.
- **Solución:** Para un funcionamiento correcto, deberás agregar la carpeta de instalación o el archivo `xmrig.exe` a la **lista de exclusiones** de tu antivirus.

---

**Advertencia:** Esta herramienta es una interfaz de gestión y no está afiliada oficialmente con el equipo de desarrollo de XMRig ni con el proyecto Monero.
---


Proyecto terminado.