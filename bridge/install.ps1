# SharedTabs. Copyright (C) 2026 Ahsan Nawazish. SPDX-License-Identifier: AGPL-3.0-only.
# Installs the SharedTabs bridge on Windows. In PowerShell:
#   irm https://ahsan.live/sharedtabs/install.ps1 | iex
# It downloads the newest bridge, checks that it is signed by the makers of SharedTabs, puts it in
# %USERPROFILE%\SharedTabs (or $env:SHAREDTABS_DIR) and runs setup, which asks before connecting any agent.
# No administrator rights are used. Source: https://github.com/innoce9t/sharedtabs
# Everything runs inside one block, so a problem never closes the PowerShell window.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $From = '{{UPDATE_URL}}'
  $Key = '{{PUBLIC_KEY}}'
  $Dir = if ($env:SHAREDTABS_DIR) { $env:SHAREDTABS_DIR } else { Join-Path $env:USERPROFILE 'SharedTabs' }
  $Verify = @'
{{VERIFY}}
'@
  $Tmp = $null
  try {
    $node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $node) { throw 'Node.js 20 or newer is needed. Get it from https://nodejs.org (choose LTS), then open a new PowerShell window and run this again.' }
    $node = $node.Source
    & $node -e 'process.exit(parseInt(process.versions.node) >= 20 ? 0 : 1)'
    if ($LASTEXITCODE -ne 0) { throw "Node.js 20 or newer is needed (this is $(& $node --version)). Get it from https://nodejs.org, then run this again." }

    # With a console, setup asks which agents to connect. When an AI agent runs this, it prints one JSON object and connects nothing.
    $quiet = [Console]::IsInputRedirected -or [Console]::IsOutputRedirected
    $run = { param($script) if ($quiet) { & $node $script --json } else { & $node $script } }

    if (Test-Path -LiteralPath (Join-Path $Dir 'scripts\update.mjs')) {
      Write-Host "SharedTabs is already in $Dir, so this looks for an update instead."
      Push-Location -LiteralPath $Dir
      try { & $run 'scripts\update.mjs' } finally { Pop-Location }
      return
    }
    if ((Test-Path -LiteralPath $Dir) -and (Get-ChildItem -LiteralPath $Dir -Force | Select-Object -First 1)) {
      throw "$Dir already exists and is not a SharedTabs folder. Move it, or choose another folder: set `$env:SHAREDTABS_DIR first."
    }

    $Tmp = Join-Path ([IO.Path]::GetTempPath()) ("sharedtabs-" + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $Tmp | Out-Null
    $script = Join-Path $Tmp 'verify.mjs'
    [IO.File]::WriteAllText($script, $Verify, (New-Object Text.UTF8Encoding $false))
    $zip = Join-Path $Tmp 'bridge.zip'
    Write-Host "Downloading the SharedTabs bridge from $($From -replace '^https://', '') ..."
    & $node $script $From $Key $zip
    if ($LASTEXITCODE -ne 0) { return } # it has said why

    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    Expand-Archive -LiteralPath $zip -DestinationPath $Dir
    Write-Host "Installed in $Dir"
    Push-Location -LiteralPath $Dir
    try { & $run 'scripts\install.mjs' } finally { Pop-Location }
  } catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
  } finally {
    if ($Tmp) { Remove-Item -LiteralPath $Tmp -Recurse -Force -ErrorAction SilentlyContinue }
  }
}
