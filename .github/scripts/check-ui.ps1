# Launch from Windows PowerShell on a fresh runner, after installing Voicela.
param([Parameter(Mandatory)][int]$AppProcess)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_ACTIONS -ne 'true') { throw 'Requires Windows CI' }
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms,System.Drawing
$checks = Join-Path $env:RUNNER_TEMP 'ui-checks'
[void](New-Item $checks -ItemType Directory -Force)
$root = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$prop = [System.Windows.Automation.PropertyCondition]
$process = Get-Process -Id $AppProcess
$main = $root::FromHandle($process.MainWindowHandle)
$window = $main
function Save-View([string]$name) {
  Start-Sleep -Milliseconds 550
  $r = $window.Current.BoundingRectangle
  $bitmap = [System.Drawing.Bitmap]::new([int]$r.Width,[int]$r.Height)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.CopyFromScreen([int]$r.Left,[int]$r.Top,0,0,$bitmap.Size)
    $bitmap.Save((Join-Path $checks "$name.png"),[System.Drawing.Imaging.ImageFormat]::Png)
  } catch { Write-Warning "Screen capture unavailable: $_" } finally { $graphics.Dispose(); $bitmap.Dispose() }
}
function Find-Item([string]$name, [switch]$Interactive) {
  $condition = $prop::new($root::NameProperty,$name)
  if ($Interactive) {
    # A switch and its visible label can share a name.
    $condition = [System.Windows.Automation.AndCondition]::new(
      $condition,$prop::new($root::IsKeyboardFocusableProperty,$true))
  }
  for ($i=0; $i -lt 35; $i++) {
    $item = $window.FindFirst($scope::Descendants,$condition)
    if ($item) { return $item }
    Start-Sleep -Milliseconds 250
  }
  $available = $window.FindAll($scope::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
  Write-Host (($available | ForEach-Object { $_.Current.Name } | Where-Object { $_ }) -join ' / ')
  throw "Voicela did not expose $name in the Windows accessibility tree."
}
function Press-Button([string]$name) {
  Write-Host "Activating $name"
  $item = Find-Item $name -Interactive
  $item.SetFocus()
  Start-Sleep -Milliseconds 200
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Milliseconds 600
}
function Enter-Request([string]$request) {
  $item = Find-Item 'Panel request' -Interactive
  # The form remounts after approval or cancellation. Wait for WebView2 to
  # transfer keyboard focus before sending any keys to the active application.
  for ($i = 0; $i -lt 10; $i++) {
    $item.SetFocus()
    Start-Sleep -Milliseconds 200
    if ($item.Current.HasKeyboardFocus) { break }
  }
  if (!$item.Current.HasKeyboardFocus) { throw 'Panel request did not receive keyboard focus.' }
  [System.Windows.Forms.SendKeys]::SendWait($request)
  Start-Sleep -Milliseconds 300
  $value = $item.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
  if ($value.Current.Value -cne $request) { throw 'The text in the request box did not match the typed command.' }
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Milliseconds 600
}
try {
  Start-Sleep -Seconds 2
  Save-View 'setup'
  Press-Button 'Continue'
  [void](Find-Item 'Choose your language')
  Press-Button 'Continue'
  [void](Find-Item 'What can I help with?')
  foreach ($tool in 'File search','Notes') {
    $item = Find-Item $tool -Interactive
    $item.SetFocus()
    Start-Sleep -Milliseconds 200
    [System.Windows.Forms.SendKeys]::SendWait(' ')
    Start-Sleep -Milliseconds 400
  }
  Press-Button 'Continue'
  [void](Find-Item 'Try your voice')
  Press-Button 'Finish setup'
  Save-View 'dashboard'
  $desktop = [System.Windows.Forms.Screen]::FromHandle($process.MainWindowHandle).WorkingArea
  $bounds = $main.Current.BoundingRectangle
  Write-Host "Desktop work area $desktop, dashboard bounds $bounds"
  if ($bounds.Left -lt $desktop.Left -or $bounds.Right -gt $desktop.Right -or
      $bounds.Top -lt $desktop.Top -or $bounds.Bottom -gt $desktop.Bottom) {
    throw 'The dashboard extends outside the usable desktop area.'
  }
  Press-Button 'Open panel'
  Start-Sleep -Seconds 1
  $condition = $prop::new($root::ProcessIdProperty,$AppProcess)
  $windows = $root::RootElement.FindAll($scope::Children,$condition)
  Write-Host (($windows | ForEach-Object { $_.Current.Name }) -join ', ')
  $window = $windows | Where-Object { $_.Current.NativeWindowHandle -ne $main.Current.NativeWindowHandle -and $_.Current.BoundingRectangle.Width -ge 340 } | Select-Object -First 1
  if (!$window) { throw 'Panel did not open' }
  [void](Find-Item 'Panel request' -Interactive)
  $openSize = $window.Current.BoundingRectangle
  Save-View 'panel'
  Press-Button 'Agent'
  $compactSize = $window.Current.BoundingRectangle
  if ($compactSize.Width -ge $openSize.Width -or $compactSize.Height -ge $openSize.Height) {
    throw 'The collapsed panel did not release desktop space.'
  }
  Save-View 'compact'
  Press-Button 'Agent'
  [void](Find-Item 'Panel request' -Interactive)
  $restored = $window.Current.BoundingRectangle
  if ($restored.Width -ne $openSize.Width -or $restored.Left -ne $openSize.Left) {
    throw 'The panel moved or failed to return to its original width.'
  }
  Write-Host "Panel shrank from $($openSize.Width)x$($openSize.Height) to $($compactSize.Width)x$($compactSize.Height) and reopened."
  Enter-Request 'Create note Trip: Pack my camera'
  Press-Button 'Run plan'
  [void](Find-Item 'Save note on this device?')
  Save-View 'approval'
  Press-Button 'Approve'
  [void](Find-Item "Note saved in Voicela's local activity history.")
  Enter-Request 'Create note Skip: Never save'
  Press-Button 'Run plan'
  Press-Button 'Cancel'
  [void](Find-Item 'Remaining steps cancelled. Earlier returned results stay in the audit trail.')
  Enter-Request 'Draft message to Maya saying I will be there at five'
  [void](Find-Item 'Preview only')
  Save-View 'message'
  Press-Button 'Cancel'
  $directory = Join-Path $env:USERPROFILE 'Documents'
  [void](New-Item -ItemType Directory $directory -Force)
  'Packing list' | Set-Content (Join-Path $directory 'voicela-checklist.txt') -Encoding ASCII -NoNewline
  Enter-Request 'Find voicela-checklist.txt'
  Press-Button 'Run plan'
  [void](Find-Item 'Matching files')
  # Chromium exposes the row as one accessible button with name, size and date.
  $rows = $window.FindAll($scope::Descendants,$prop::new($root::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button))
  $match = $rows | Where-Object { $_.Current.Name -match '^voicela-checklist[.]txt 12 B .+' }
  if (!$match) { throw 'File name, size or modification date missing from the result row.' }
  Save-View 'files'
  Press-Button 'Hide voice panel'
  $window = $main
  Press-Button 'History'
  [void](Find-Item 'Pack my camera')
  Save-View 'history'
  Write-Host 'Verified setup, file search, preview, note approval, cancellation and history using Windows UI Automation.'
} catch {
  if ($window) { Save-View 'failure' }
  throw
}
