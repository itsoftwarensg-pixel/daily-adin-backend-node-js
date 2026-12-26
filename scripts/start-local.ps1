$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if (-not (Get-NetTCPConnection -State Listen -LocalPort 3306 -ErrorAction SilentlyContinue)) {
    $install = 'C:\Program Files\MariaDB 13.0'
    $config = Join-Path $install 'data\my.ini'
    if (-not (Test-Path -LiteralPath (Join-Path $install 'data\adin_bongo_db'))) {
        throw 'Existing Daily Adin database directory missing. Check MariaDB installation.'
    }
    New-Item -ItemType Directory -Path '.local' -Force | Out-Null
    $server = Start-Process -FilePath (Join-Path $install 'bin\mariadbd.exe') -ArgumentList @("--defaults-file=""$config""",'--bind-address=127.0.0.1','--console') -WindowStyle Hidden -RedirectStandardOutput '.local\db.out' -RedirectStandardError '.local\db.err' -PassThru
    for ($attempt=0; $attempt -lt 60; $attempt++) {
        if ($server.HasExited) { throw 'MariaDB stopped. Check .local\db.err' }
        if (Get-NetTCPConnection -State Listen -LocalPort 3306 -ErrorAction SilentlyContinue) { break }
        Start-Sleep -Milliseconds 500
    }
}
if (Get-NetTCPConnection -State Listen -LocalPort 4100,4125 -ErrorAction SilentlyContinue) {
    throw 'Local app port 4100 or 4125 is already in use. Check the running apps.'
}
npm.cmd run local -- --verify
exit $LASTEXITCODE
