$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$fixture = Join-Path $PSScriptRoot 'seed-local-withdrawal-funds.sql'

# Supabase CLI 3 targets the local database unless --remote is passed.
Push-Location -LiteralPath $repoRoot
try {
    npm.cmd exec --yes --package=supabase@3 -- supabase db query --file $fixture
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not seed withdrawal funds. Start the local LifeCycle Supabase stack and try again.'
    }
} finally {
    Pop-Location
}
