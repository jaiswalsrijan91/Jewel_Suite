!include "common.nsh"
!include "MUI2.nsh"
!include "extractAppPackage.nsh"

!ifndef INSTALL_REGISTRY_KEY
  !define INSTALL_REGISTRY_KEY "Software\${APP_GUID}"
!endif
!ifndef UNINSTALL_REGISTRY_KEY
  !define UNINSTALL_REGISTRY_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}"
!endif
!ifndef APP_EXECUTABLE_FILENAME
  !define APP_EXECUTABLE_FILENAME "${APP_FILENAME}.exe"
!endif
!ifndef UNINSTALL_FILENAME
  !define UNINSTALL_FILENAME "Uninstall ${PRODUCT_NAME}.exe"
!endif

RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\${APP_FILENAME}"
InstallDirRegKey HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"

!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
!define MUI_FINISHPAGE_RUN_TEXT "Launch ${PRODUCT_NAME}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro addLangs

Function .onInit
  SetRegView 64
  SetShellVarContext current
FunctionEnd

Function un.onInit
  SetRegView 64
  SetShellVarContext current
FunctionEnd

Section "Install"
  SetOutPath "$INSTDIR"
  InitPluginsDir

  ; If existing Jewel Suite data is found on this PC, ask at install time whether to wipe for a fresh NIL start or keep it
  ${IfNot} ${Silent}
    ${If} ${FileExists} "$LOCALAPPDATA\JewelSuite\*.*"
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 \
        "Existing Jewel Suite business data (database, bills, khata, stock) was found on this computer.$\r$\n$\r$\nDo you want to DELETE all old data and start completely FRESH (NIL)?$\r$\n$\r$\nClick YES to delete all old data (Fresh NIL Start).$\r$\nClick NO to keep existing data safe (Update / Reinstall)." \
        /SD IDNO IDNO skip_install_data_wipe
      RMDir /r "$LOCALAPPDATA\JewelSuite"
      RMDir /r "$APPDATA\jewel-suite-desktop"
      RMDir /r "$APPDATA\Jewel Suite ERP"
      skip_install_data_wipe:
    ${EndIf}
  ${EndIf}

  ; Extract bundled application files
  !insertmacro extractEmbeddedAppPackage

  ; Write standard NSIS uninstaller directly (single-pass build)
  WriteUninstaller "$INSTDIR\${UNINSTALL_FILENAME}"

  ; Register application in Add / Remove Programs (per-user)
  WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayName" "${UNINSTALL_DISPLAY_NAME}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "Publisher" "Jewel Suite Team"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "UninstallString" '"$INSTDIR\${UNINSTALL_FILENAME}"'
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" "NoRepair" 1

  ; Create Start Menu and Desktop shortcuts
  CreateShortcut "$SMPROGRAMS\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  CreateShortcut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
SectionEnd

Section "Uninstall"
  ; Remove shortcuts
  Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  Delete "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"

  ; Remove installed application binaries
  RMDir /r "$INSTDIR"

  ; Ask user whether to also permanently delete all business data (default: NO = safe)
  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 \
      "Do you also want to permanently delete all Jewel Suite business data (database, bills, khata, stock, backups & license)?$\r$\n$\r$\nClick YES for a complete clean reset (all data will be NIL on next install).$\r$\nClick NO to keep your business data safe." \
      /SD IDNO IDNO skip_data_delete
    RMDir /r "$LOCALAPPDATA\JewelSuite"
    RMDir /r "$APPDATA\jewel-suite-desktop"
    RMDir /r "$APPDATA\Jewel Suite ERP"
    skip_data_delete:
  ${EndIf}

  ; Clean registry entries
  DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
  DeleteRegKey HKCU "${INSTALL_REGISTRY_KEY}"
SectionEnd
