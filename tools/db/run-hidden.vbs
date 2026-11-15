' run-hidden.vbs <script.js> [args...] — runs a tools/db script with node and no console window.
' Used by the Project Flo scheduled tasks. Exits with the script's exit code.

Dim scriptDir : scriptDir = Left(WScript.ScriptFullName, InStrRev(WScript.ScriptFullName, "\"))
Dim repoDir : repoDir = Left(scriptDir, InStrRev(Left(scriptDir, Len(scriptDir) - 1), "\"))
repoDir = Left(repoDir, InStrRev(Left(repoDir, Len(repoDir) - 1), "\"))
Dim nodeExe : nodeExe = "C:\Program Files\nodejs\node.exe"

Dim cmd : cmd = """" & nodeExe & """ """ & scriptDir & WScript.Arguments(0) & """"
Dim i
For i = 1 To WScript.Arguments.Count - 1
    cmd = cmd & " " & WScript.Arguments(i)
Next

Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = repoDir
WScript.Quit shell.Run(cmd, 0, True)
