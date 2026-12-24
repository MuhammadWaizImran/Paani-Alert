$ErrorActionPreference='Stop'
$java = Join-Path $PSScriptRoot '..\.local\jdk17.0.21_1\bin\java.exe'
$lib = Join-Path $PSScriptRoot '..\.local\gradle-8.11.1\lib'
if (!(Test-Path $java)) { $java = (Get-Command java.exe).Source }
if (!(Test-Path $lib)) { $lib = Join-Path $env:GRADLE_HOME 'lib' }
$classpath = (Get-ChildItem $lib -Filter 'kotlin*.jar' | ForEach-Object FullName) -join ';'
& $java '-Xmx384m' '-cp' "$lib\*" 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler' '-no-stdlib' '-no-reflect' '-cp' $classpath '-jvm-target' '17' '-d' '.local/core.jar' mobile-core/PaaniCore.kt mobile-core/CoreTest.kt
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $java '-Xmx128m' '-cp' ".local/core.jar;$classpath" 'pk.paanialert.core.CoreTestKt'
exit $LASTEXITCODE
