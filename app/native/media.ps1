# Spindle media session helper (Windows 10 1809+ / 11, Windows PowerShell 5.1).
# Prints one JSON line per 500 ms describing the system's current media session (Spotify, Apple Music, browsers, ...), and
# reads commands from stdin, one per line: playpause | next track | previous track | seek:<seconds>.
# Uses only the built-in GlobalSystemMediaTransportControls API: no compilation, no downloads.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$type) {
  $t = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result
}
[void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 4)); [Console]::Out.Flush() }

try {
  $mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch { Emit @{ type = 'error'; message = "media session unavailable: $($_.Exception.Message)" }; exit 1 }

$stdin = [Console]::OpenStandardInput(); $buf = New-Object byte[] 512; $pending = $stdin.ReadAsync($buf, 0, $buf.Length); $line = ''
$lastKey = ''; $art = $null

function Cover($props) {
  try {
    $ref = $props.Thumbnail; if ($null -eq $ref) { return $null }
    $s = Await ($ref.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($s); $ms = New-Object System.IO.MemoryStream; $net.CopyTo($ms)
    if ($ms.Length -eq 0 -or $ms.Length -gt 4000000) { return $null }
    "data:$($s.ContentType);base64," + [Convert]::ToBase64String($ms.ToArray())
  } catch { $null }
}

while ($true) {
  try {
    $s = $mgr.GetCurrentSession()
    # commands first, so a button press is not held up by the next poll
    if ($pending.IsCompleted) {
      $n = $pending.Result; if ($n -le 0) { exit 0 }                       # stdin closed: Spindle quit
      $line += [System.Text.Encoding]::UTF8.GetString($buf, 0, $n); $pending = $stdin.ReadAsync($buf, 0, $buf.Length)
      while ($line.Contains("`n")) {
        $i = $line.IndexOf("`n"); $cmd = $line.Substring(0, $i).Trim(); $line = $line.Substring($i + 1)
        if ($null -ne $s) {
          if ($cmd -eq 'playpause') { [void](Await ($s.TryTogglePlayPauseAsync()) ([bool])) }
          elseif ($cmd -eq 'next track') { [void](Await ($s.TrySkipNextAsync()) ([bool])) }
          elseif ($cmd -eq 'previous track') { [void](Await ($s.TrySkipPreviousAsync()) ([bool])) }
          elseif ($cmd -match '^seek:(\d+(\.\d+)?)$') { [void](Await ($s.TryChangePlaybackPositionAsync([long]([double]$Matches[1] * 10000000))) ([bool])) }
        }
      }
    }
    if ($null -eq $s) { Emit @{ type = 'none' } }
    else {
      $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $tl = $s.GetTimelineProperties(); $pb = $s.GetPlaybackInfo()
      $key = "$($s.SourceAppUserModelId)|$($p.Title)|$($p.Artist)"
      if ($key -ne $lastKey) { $lastKey = $key; $art = Cover $p }          # the cover is read once per song, not every poll
      $o = @{ type = 'track'; app = $s.SourceAppUserModelId; title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle
              status = [int]$pb.PlaybackStatus; position = $tl.Position.TotalSeconds; start = $tl.StartTime.TotalSeconds; end = $tl.EndTime.TotalSeconds
              updated = ([DateTimeOffset]$tl.LastUpdatedTime).ToUnixTimeMilliseconds(); art = $art
              canPause = [bool]$pb.Controls.IsPauseEnabled; canNext = [bool]$pb.Controls.IsNextEnabled; canPrev = [bool]$pb.Controls.IsPreviousEnabled; canSeek = [bool]$pb.Controls.IsPlaybackPositionEnabled }
      Emit $o
    }
  } catch { Emit @{ type = 'error'; message = $_.Exception.Message } }
  Start-Sleep -Milliseconds 500
}
