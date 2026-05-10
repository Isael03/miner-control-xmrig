$source = "..\Miner-Control-ts\src\assets\xmrig"
$dest = "src\assets\xmrig"

if (Test-Path $source) {
    if (-not (Test-Path $dest)) {
        New-Item -ItemType Directory -Force -Path $dest
    }
    Copy-Item -Path "$source\*" -Destination $dest -Recurse -Force
    Write-Host "✅ Archivos copiados con éxito a $dest"
} else {
    Write-Host "❌ Error: No se encontró la carpeta original en $source"
    Write-Host "Por favor, asegúrate de que la carpeta 'Miner-Control-ts' esté en el mismo nivel que 'miner-control'."
}
