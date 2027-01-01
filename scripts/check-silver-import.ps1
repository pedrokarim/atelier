# Contrôle en lecture seule des traces de l’ancien import.
# Un réglage détecté peut encore servir à une session en cours.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$settings = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
$proxy = $settings.AutoConfigURL -match '^http://127\.0\.0\.1:[0-9]{1,5}/spt\.pac(?:\?[0-9]+)?$'
$roots = @(Get-ChildItem Cert:\CurrentUser\Root | Where-Object {
    $_.Subject -match '^CN=Silver Palace Tracker import [a-f0-9]{8}$'
})
[pscustomobject]@{
    ImportProxyConfigured = [bool]$proxy
    ImportRootCount = $roots.Count
    ExpiredImportRootCount = @($roots | Where-Object { $_.NotAfter -lt (Get-Date) }).Count
}
if ($proxy -or $roots.Count) {
    Write-Warning "Fermez l’ancien import avant de refaire ce contrôle. Si une trace persiste, vérifiez les paramètres de proxy Windows et les certificats racines de votre compte."
}
