param([int]$ProcessId)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$all = [Windows.Automation.Condition]::TrueCondition
$mine = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ProcessIdProperty, $ProcessId)
$window = [Windows.Automation.AutomationElement]::RootElement.FindFirst('Children', $mine)
# The first look turns the tree of the page on, the second one reads it.
$null = $window.FindAll('Descendants', $all); Start-Sleep 3
foreach ($item in $window.FindAll('Descendants', $all)) {
  $kind = $item.Current.ControlType.ProgrammaticName -replace 'ControlType.', ''
  if ($kind -notin 'Slider', 'Button', 'RadioButton', 'CheckBox', 'Hyperlink', 'Group', 'Edit') { continue }
  if ($kind -eq 'Group' -and -not $item.Current.Name) { continue }
  $text = ''; $pattern = $null
  if ($item.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$pattern)) { $text = $pattern.Current.ToggleState }
  elseif ($item.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) { $text = $pattern.Current.Value }
  elseif ($item.TryGetCurrentPattern([Windows.Automation.RangeValuePattern]::Pattern, [ref]$pattern)) { $text = $pattern.Current.Value }
  "$kind | $($item.Current.Name) | $text"
}
