$ErrorActionPreference = 'Stop'
if ($env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_ACTIONS -ne 'true') {
  throw 'Only run this on the clean Windows CI machine.'
}
$driver = Join-Path $env:RUNNER_TEMP 'ui-driver'
npm install --prefix $driver --no-audit --no-fund --ignore-scripts playwright-core@1.56.1
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$env:NODE_PATH = Join-Path $driver 'node_modules'
$exe = Get-ChildItem (Join-Path $env:RUNNER_TEMP 'VoicelaCheck') -File -Filter '*.exe' | Where-Object Name -NotMatch '^uninstall'
# This is scoped to the test process. No debugging flags are distributed with the app.
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9321 --remote-debugging-address=127.0.0.1'
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $env:RUNNER_TEMP 'ui-profile'
$app = Start-Process -FilePath $exe.FullName -PassThru
try {
  node "$PSScriptRoot/installed-ui.cjs"
  if ($LASTEXITCODE) { throw 'Installed UI checks failed.' }
} finally {
  if (!$app.HasExited) { Stop-Process -Id $app.Id }
}
