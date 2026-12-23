# Runs the Public Punch daily pipeline locally using your Indian IP.
# Put secrets in a gitignored .env file in the repo root (KEY=VALUE per line).
$ErrorActionPreference = "Stop"

Set-Location (Split-Path $PSScriptRoot -Parent)

$envFile = Join-Path (Get-Location) ".env"
if (Test-Path $envFile) {
  Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
      $key, $value = $line.Split("=", 2)
      [System.Environment]::SetEnvironmentVariable($key.Trim(), $value.Trim(), "Process")
    }
  }
}

npm run fetch
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm run render
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm run reel
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm run publish
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Persist seen_gos.json if updated
if (Test-Path "data/seen_gos.json") {
  git add data/seen_gos.json
  git diff --cached --quiet
  if ($LASTEXITCODE -ne 0) {
    git commit -m "chore: update data/seen_gos.json"
    git push
  }
}
