param([string]$TextPath,[string]$OutputPath,[string]$VoiceName,[int]$Rate = 0,[switch]$List)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$speaker = New-Object -ComObject SAPI.SpVoice
$voices = $speaker.GetVoices()
if ($List) {
 $result = @()
 for($i=0;$i -lt $voices.Count;$i++){ $v=$voices.Item($i);$result += @{name=$v.GetDescription();language=$v.GetAttribute('Language')} }
 ConvertTo-Json -InputObject $result -Compress
 exit 0
}
if($Rate -lt -4 -or $Rate -gt 4){ throw '语速必须在-4到4之间' }
$selected = $false
for($i=0;$i -lt $voices.Count;$i++){if($voices.Item($i).GetDescription() -eq $VoiceName){$speaker.Voice=$voices.Item($i);$selected=$true;break}}
if(-not $selected){throw '所选系统语音不可用，请重新选择'}
$stream=New-Object -ComObject SAPI.SpFileStream
$stream.Format.Type=22
$stream.Open($OutputPath,3,$false)
try {$speaker.AudioOutputStream=$stream;$speaker.Rate=$Rate;$text=[IO.File]::ReadAllText($TextPath,[Text.Encoding]::UTF8);$null=$speaker.Speak($text)} finally {$stream.Close()}
