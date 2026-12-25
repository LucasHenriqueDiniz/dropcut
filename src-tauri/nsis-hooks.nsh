; ffmpeg.exe and ffprobe.exe are 100 MB each and almost the same inside. With the
; usual 8 MB of memory the compressor has forgotten the first when it reaches the
; second. With 128 MB it stores what they share once, and the installer is half
; the size.
SetCompressorDictSize 128

!macro NSIS_HOOK_POSTINSTALL
  ; The app writes the right-click menu itself (src-tauri/src/context_menu.rs),
  ; because the sizes, the language and whether to have it at all belong to the
  ; user. It opens no window for this. Without it the menu would only be there
  ; after the app is opened once, which someone who only uses the menu never does.
  ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --refresh-menu'
!macroend

; Removes every right-click entry DropCut ever made, under any file type.
; The list of sizes belongs to the user, so it cannot be written down here: a
; fixed list left behind the entries of every size it did not know.
Function un.RemoveContextMenu
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  StrCpy $0 0
  next_type:
    EnumRegKey $1 HKCU "Software\Classes\SystemFileAssociations" $0
    StrCmp $1 "" finished
    IntOp $0 $0 + 1
    StrCpy $2 0
    StrCpy $5 0
  next_entry:
    EnumRegKey $3 HKCU "Software\Classes\SystemFileAssociations\$1\shell" $2
    StrCmp $3 "" tidy_type
    StrCpy $4 $3 16
    StrCmp $4 "DropCut.Compress" remove_entry
    StrCmp $3 "DropCut.OpenEditor" remove_entry
    StrCpy $4 $3 11
    StrCmp $4 "ClipShrink." remove_entry
    IntOp $2 $2 + 1
    Goto next_entry
  remove_entry:
    ; Removing one moves the next into its place, so the position stays. Only a
    ; key that refuses to go is stepped over, or this would never end.
    StrCpy $5 1
    ClearErrors
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\$1\shell\$3"
    IfErrors 0 next_entry
    IntOp $2 $2 + 1
    Goto next_entry
  tidy_type:
    ; The folders around the entries go too, when DropCut had something in them
    ; and nobody else does. /ifempty looks at folders alone, so a value of another
    ; program has to be looked for first: no value at all is what sets the error.
    StrCmp $5 1 0 next_type
    ClearErrors
    EnumRegValue $4 HKCU "Software\Classes\SystemFileAssociations\$1\shell" 0
    IfErrors 0 next_type
    DeleteRegKey /ifempty HKCU "Software\Classes\SystemFileAssociations\$1\shell"
    ClearErrors
    EnumRegValue $4 HKCU "Software\Classes\SystemFileAssociations\$1" 0
    IfErrors 0 next_type
    ClearErrors
    DeleteRegKey /ifempty HKCU "Software\Classes\SystemFileAssociations\$1"
    IfErrors next_type
    ; It left, and the next file type took its place.
    IntOp $0 $0 - 1
    Goto next_type
  finished:
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
FunctionEnd

!macro NSIS_HOOK_POSTUNINSTALL
  ; An update runs this too, to take the old version away. The menu would then
  ; be missing until the next time the app is opened.
  ${If} $UpdateMode <> 1
    Call un.RemoveContextMenu
  ${EndIf}

  ; Only the temporary files are cleaned here. Presets, settings and history live
  ; in $APPDATA\com.dropcut.desktop and are deleted by Tauri's own uninstall
  ; section, which correctly honours the "delete application data" checkbox and
  ; skips deletion during an update. Removing them here would wipe user data on
  ; every upgrade, because this hook runs unguarded.
  RMDir /r "$TEMP\dropcut-thumbnails"
  ; The empty file that makes exports from the right-click menu take turns.
  Delete "$TEMP\dropcut-export.lock"

  ; Tauri has just deleted the application data, if that was asked for. A window
  ; that was open a moment ago may still hold its files then, and they would
  ; stay behind without a word: up to ten more seconds for them to let go.
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    Push $R9
    ${For} $R9 1 20
      ${IfNot} ${FileExists} "$LOCALAPPDATA\${BUNDLEID}\*.*"
        ${ExitFor}
      ${EndIf}
      Sleep 500
      RMDir /r "$LOCALAPPDATA\${BUNDLEID}"
    ${Next}
    Pop $R9
  ${EndIf}
!macroend
