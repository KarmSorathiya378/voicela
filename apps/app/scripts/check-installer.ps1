# Run only on a fresh, disposable Windows runner.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_ACTIONS -ne 'true') {
  throw 'This smoke test installs the application on a disposable GitHub Windows runner.'
}
$installers = @(Get-ChildItem "$PSScriptRoot/../src-tauri/target/release/bundle/nsis" -Filter '*-setup.exe')
if ($installers.Count -ne 1) { throw "Expected one installer. Found $($installers.Count)." }
$setup = $installers[0]
$hash = (Get-FileHash $setup.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $($setup.Name)" | Set-Content -Path "$($setup.FullName).sha256" -Encoding ascii
Write-Host "$($setup.Name) $($setup.Length) bytes SHA-256 $hash"
$dest = Join-Path $env:RUNNER_TEMP 'VoicelaCheck'
$process = Start-Process -FilePath $setup.FullName -ArgumentList "/S /D=$dest" -PassThru
if (!$process.WaitForExit(180000) -or $process.ExitCode -ne 0) { throw "Installer failed $($process.ExitCode)" }
$runtime = Join-Path $dest 'whisper'
$manifest = Get-Content (Join-Path $runtime 'runtime.json') -Raw | ConvertFrom-Json
foreach ($file in $manifest.files.PSObject.Properties) {
  if ((Get-FileHash (Join-Path $runtime $file.Name)).Hash -ne $file.Value) { throw "Invalid $($file.Name)" }
}
if ((Get-FileHash (Join-Path $runtime 'ggml-small-q5_1.bin')).Hash -ne $manifest.modelHash) { throw 'Model integrity failure' }
$exe = @(Get-ChildItem $dest -File -Filter '*.exe' | Where-Object Name -NotMatch '^uninstall')
if ($exe.Count -ne 1) { throw "Expected a single desktop executable at $dest" }
$app = Start-Process -FilePath $exe[0].FullName -PassThru
try {
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    $app.Refresh()
    if ($app.HasExited) { throw "Voicela exited with $($app.ExitCode)" }
    if ($app.MainWindowHandle -ne 0 -and $app.Responding) { break }
  }
  if (!$app.MainWindowHandle -or !$app.Responding) { throw 'The installed desktop window did not respond.' }
  Write-Host "Launched $($app.MainWindowTitle)"
} finally {
  if (!$app.HasExited) { Stop-Process -Id $app.Id }
}
