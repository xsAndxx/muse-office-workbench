# Windows PowerShell 5.1. No keystrokes, clicks or clipboard access.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$element = [System.Windows.Automation.AutomationElement]
$tree = [System.Windows.Automation.TreeScope]
$types = [System.Windows.Automation.ControlType]
$value = [System.Windows.Automation.ValuePattern]::Pattern
$byBrowser = [System.Windows.Automation.PropertyCondition]::new($element::ClassNameProperty,'Chrome_WidgetWin_1')
$byDocument = [System.Windows.Automation.PropertyCondition]::new($element::ControlTypeProperty,$types::Document)
$byOut = [System.Windows.Automation.PropertyCondition]::new($element::NameProperty,'MuseOffice.Outbox.v1')
$byIn = [System.Windows.Automation.PropertyCondition]::new($element::NameProperty,'MuseOffice.Inbox.v1')
$utf = [Text.UTF8Encoding]::new($false)
$path = 'https://muse.ai/library/artifacts/guan-li-gong-zuo-tai'
function Get-DocumentUrl($doc) {
    $pattern = $null
    if ($doc.TryGetCurrentPattern($value,[ref]$pattern)) { return $pattern.Current.Value }
    return ''
}
function Get-OfficeChannel {
    $script:reason = 'window'
    $idle = $null
    $windows = $element::RootElement.FindAll($tree::Children,$byBrowser)
    foreach ($w in $windows) {
        if ($w.Current.Name -notmatch '^(Muse|(\(\d+\) )?\u7ba1\u7406\u5de5\u4f5c\u53f0( . Muse)?( - Google Chrome)?)$') { continue }
        if ((Get-Process -Id $w.Current.ProcessId).ProcessName -notin 'chrome','msedge') { continue }
        $script:reason = 'route'
        $page = $w.FindFirst($tree::Descendants,$byDocument)
        if (!$page) { continue }
        $url = Get-DocumentUrl $page
        if (($url -split '[?#]')[0].TrimEnd('/') -cne $path) { continue }
        $script:reason = 'frame'
        foreach ($frame in $page.FindAll($tree::Descendants,$byDocument)) {
            if (!(Get-DocumentUrl $frame).StartsWith('blob:https://muse.ai/')) { continue }
            $script:reason = 'fields'
            $out = $frame.FindFirst($tree::Descendants,$byOut)
            if (!$out -or $out.Current.ControlType -ne $types::Edit) { continue }
            $inbox = $frame.FindFirst($tree::Descendants,$byIn)
            if (!$inbox -or $inbox.Current.ControlType -ne $types::Edit) { continue }
            if ($out.Current.AutomationId -ne 'office-outbox' -or $inbox.Current.AutomationId -ne 'office-inbox') { continue }
            $script:reason = 'pattern'
            $reader = $out.GetCurrentPattern($value)
            $writer = $inbox.GetCurrentPattern($value)
            if (!$reader.Current.IsReadOnly -or $writer.Current.IsReadOnly) { continue }
            $candidate = @{Page=$page;Frame=$frame;Reader=$reader;Writer=$writer}
            if ($reader.Current.Value.Trim() -ne '[]') { return $candidate }
            if (!$idle) { $idle = $candidate }
        }
    }
    return $idle
}
# One request / response per line on private stdio. No listener and no task data in logs.
$channel = $null
$nextScan = [datetime]::MinValue
while ($null -ne ($line = [Console]::ReadLine())) {
    try {
        if (!$channel -or ($line -eq 'read' -and [datetime]::UtcNow -gt $nextScan)) {
            $channel = Get-OfficeChannel
            $nextScan = [datetime]::UtcNow.AddSeconds(6)
        }
        if (!$channel) { [Console]::WriteLine($reason); continue }
        $url = Get-DocumentUrl $channel.Page
        if (($url -split '[?#]')[0].TrimEnd('/') -cne $path -or !(Get-DocumentUrl $channel.Frame).StartsWith('blob:https://muse.ai/')) {
            $channel = $null
            [Console]::WriteLine('route')
            continue
        }
        $data = $channel.Reader.Current.Value
        if ($line -eq 'read') {
            if ($data.Length -gt 1000000) { [Console]::WriteLine('oversize'); continue }
            [Console]::WriteLine('data '+[Convert]::ToBase64String($utf.GetBytes($data)))
        } elseif ($line.StartsWith('write ')) {
            if ($channel.Writer.Current.Value.Length) { [Console]::WriteLine('busy'); continue }
            $packet = $utf.GetString([Convert]::FromBase64String($line.Substring(6)))
            $msg = ConvertFrom-Json -InputObject $packet
            if ($msg.status -ne 'online' -and !($msg.id -cin @((ConvertFrom-Json -InputObject $data) | ForEach-Object { $_.id }))) {
                [Console]::WriteLine('stale')
                continue
            }
            $channel.Writer.SetValue($packet)
            [Console]::WriteLine('sent')
        } else { [Console]::WriteLine('invalid') }
    } catch {
        $channel = $null
        [Console]::WriteLine('unavailable '+$_.InvocationInfo.ScriptLineNumber)
    }
}
