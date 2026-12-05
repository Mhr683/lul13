$s = "$env:USERPROFILE\anokha-runtime\staging"
$env:JAVA_TOOL_OPTIONS = "-Djdk.net.unixdomain.tmpdir=C:\Users\KHANLA~1\ANOKHA~1\staging\t"
$env:JAVA_HOME = "$s\jdk\jdk-21.0.13.1+2"
$env:PATH = "$env:JAVA_HOME\bin;$env:USERPROFILE\anokha-runtime\node;$env:PATH"
Set-Location $s
& "$env:USERPROFILE\anokha-runtime\node\node.exe" "$s\tools\node_modules\firebase-tools\lib\bin\firebase.js" emulators:start --only "auth,firestore" --project demo-anokha-staging *> "$s\emulators.log"