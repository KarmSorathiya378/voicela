$ErrorActionPreference = 'Stop'
if ($env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_ACTIONS -ne 'true') {
  throw 'Only run this on the clean Windows CI machine.'
}
$driver = Join-Path $env:RUNNER_TEMP 'ui-driver'
npm install --prefix $driver --no-audit --no-fund --ignore-scripts playwright-core@1.56.1
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$env:NODE_PATH = Join-Path $driver 'node_modules'
$exe = Get-ChildItem (Join-Path $env:RUNNER_TEMP 'VoicelaCheck') -File -Filter '*.exe' | Where-Object Name -NotMatch '^uninstall'
# Pass the test environment directly to the installed process, without ShellExecute.
$start = [Diagnostics.ProcessStartInfo]::new($exe.FullName)
$start.UseShellExecute = $false
$start.WorkingDirectory = $exe.DirectoryName
$start.Environment['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS'] = '--remote-debugging-port=9321'
$start.Environment['WEBVIEW2_USER_DATA_FOLDER'] = Join-Path $env:RUNNER_TEMP 'ui-profile'
$app = [Diagnostics.Process]::Start($start)
try {
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    $app.Refresh()
    if ($app.HasExited) { throw "Desktop exited with $($app.ExitCode) before UI testing" }
    if ($app.MainWindowHandle -and $app.Responding) { break }
  }
  Write-Host "UI session for $($exe.Name) - $($app.MainWindowTitle)"
  $webview = @(Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe' AND ParentProcessId = $($app.Id)")
  Write-Host "WebView2 processes $($webview.Count), UI driver requested $([bool]($webview.CommandLine -match 'remote-debugging-port=9321'))"
  node "$PSScriptRoot/installed-ui.cjs"
  if ($LASTEXITCODE) { throw 'Installed UI checks failed.' }
} finally {
  if (!$app.HasExited) { Stop-Process -Id $app.Id }
}
