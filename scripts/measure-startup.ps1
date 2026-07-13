param(
  [int]$Samples = 5,
  [int]$TimeoutSeconds = 15,
  [int]$IdleSeconds = 3,
  [string]$ExecutablePath = ''
)

$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$executable = if ($ExecutablePath) {
  (Resolve-Path -LiteralPath $ExecutablePath).Path
} else {
  Join-Path $workspace 'src-tauri\target\release\sortilune.exe'
}
if (-not (Test-Path -LiteralPath $executable -PathType Leaf)) {
  throw "Release executable not found: $executable"
}
if ($Samples -lt 1 -or $Samples -gt 20) {
  throw 'Samples must be between 1 and 20.'
}

$results = @()
for ($sample = 1; $sample -le $Samples; $sample += 1) {
  $watch = [Diagnostics.Stopwatch]::StartNew()
  $process = Start-Process -FilePath $executable -PassThru -WindowStyle Hidden
  try {
    $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
    $windowReady = $false
    while ([DateTime]::UtcNow -lt $deadline) {
      if ($process.HasExited) {
        throw "Sortilune exited before opening a window (exit code $($process.ExitCode))."
      }
      $process.Refresh()
      if ($process.MainWindowHandle -ne 0) {
        $windowReady = $true
        break
      }
      Start-Sleep -Milliseconds 20
    }
    $watch.Stop()
    if (-not $windowReady) {
      throw "Sortilune did not expose a main window within $TimeoutSeconds seconds."
    }
    Start-Sleep -Seconds $IdleSeconds
    $process.Refresh()
    $results += [pscustomobject]@{
      sample = $sample
      classification = if ($sample -eq 1) { 'first-in-series' } else { 'warm' }
      process_to_window_ms = [Math]::Round($watch.Elapsed.TotalMilliseconds, 2)
      working_set_bytes = $process.WorkingSet64
      private_memory_bytes = $process.PrivateMemorySize64
    }
  } finally {
    if (-not $process.HasExited) {
      Stop-Process -Id $process.Id -Force
      $process.WaitForExit()
    }
  }
}

$warm = @($results | Where-Object classification -eq 'warm')
$summary = [pscustomobject]@{
  schema = 'sortilune.startup-measurement'
  schema_version = 2
  measured_at_utc = [DateTime]::UtcNow.ToString('o')
  executable = $executable
  executable_bytes = (Get-Item -LiteralPath $executable).Length
  timeout_seconds = $TimeoutSeconds
  idle_seconds = $IdleSeconds
  samples = $results
  warm_process_to_window_average_ms = if ($warm.Count) { [Math]::Round(($warm.process_to_window_ms | Measure-Object -Average).Average, 2) } else { $null }
  warm_process_to_window_max_ms = if ($warm.Count) { [Math]::Round(($warm.process_to_window_ms | Measure-Object -Maximum).Maximum, 2) } else { $null }
  idle_working_set_average_bytes = [Math]::Round(($results.working_set_bytes | Measure-Object -Average).Average)
  idle_private_memory_average_bytes = [Math]::Round(($results.private_memory_bytes | Measure-Object -Average).Average)
  measurement_semantics = "Process start until MainWindowHandle became non-zero; memory sampled after $IdleSeconds idle seconds. This is not a visual-ready metric."
}

$summary | ConvertTo-Json -Depth 5
