Option Explicit

Dim shell, fileSystem, projectDir, command

Set shell = CreateObject("WScript.Shell")
Set fileSystem = CreateObject("Scripting.FileSystemObject")
projectDir = fileSystem.GetParentFolderName(WScript.ScriptFullName)

shell.CurrentDirectory = projectDir
command = "cmd.exe /c npm run build && start """" /D """ & projectDir & """ """ & projectDir & "\node_modules\electron\dist\electron.exe"" ."
shell.Run command, 0, False
