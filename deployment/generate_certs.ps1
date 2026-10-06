# AegisERP Self-Signed SSL Certificate Generator Helper
# Cross-platform: Uses OpenSSL if available, falls back to zero-dependency .NET Cryptography API
$ErrorActionPreference = "Stop"

$sslDir = Join-Path $PSScriptRoot "ssl"
if (-not (Test-Path $sslDir)) {
    New-Item -ItemType Directory -Path $sslDir -Force | Out-Null
}

$crtPath = Join-Path $sslDir "aegis.crt"
$keyPath = Join-Path $sslDir "aegis.key"

if ((Test-Path $crtPath) -and (Test-Path $keyPath)) {
    Write-Host ">>> SSL certificates already exist at: $sslDir" -ForegroundColor Green
    exit 0
}

if (Get-Command openssl -ErrorAction SilentlyContinue) {
    Write-Host ">>> Generating self-signed SSL certificates via OpenSSL..." -ForegroundColor Cyan
    & openssl req -x509 -nodes -days 365 -newkey rsa:2048 -keyout $keyPath -out $crtPath -subj "/CN=localhost"
    Write-Host ">>> SSL certificates generated successfully via OpenSSL." -ForegroundColor Green
} else {
    Write-Host ">>> OpenSSL not found. Initiating premium .NET Cryptographic cert generator..." -ForegroundColor Cyan
    try {
        $subject = New-Object System.Security.Cryptography.X509Certificates.X500DistinguishedName("CN=localhost")
        $rsa = [System.Security.Cryptography.RSA]::Create(2048)
        
        # Build certificate request
        # 1 = RSASignaturePadding.Pkcs1
        $req = New-Object System.Security.Cryptography.X509Certificates.CertificateRequest($subject, $rsa, [System.Security.Cryptography.HashAlgorithmName]::SHA256, [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
        
        # Add basic constraints & key usages
        $basicConstraint = New-Object System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension($false, $false, 0, $false)
        $req.CertificateExtensions.Add($basicConstraint)
        
        # 0x80 = DigitalSignature, 0x20 = KeyEncipherment
        $keyUsageFlags = [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::DigitalSignature -bor [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::KeyEncipherment
        $keyUsage = New-Object System.Security.Cryptography.X509Certificates.X509KeyUsageExtension($keyUsageFlags, $true)
        $req.CertificateExtensions.Add($keyUsage)
        
        # Generate self-signed instance
        $cert = $req.CreateSelfSigned([DateTimeOffset]::Now.AddDays(-1), [DateTimeOffset]::Now.AddDays(365))
        
        # Export private key to PEM standard
        $keyBytes = $rsa.ExportRSAPrivateKey()
        $keyBase64 = [Convert]::ToBase64String($keyBytes, [Base64FormattingOptions]::InsertLineBreaks)
        $keyPem = "-----BEGIN RSA PRIVATE KEY-----\r\n$keyBase64\r\n-----END RSA PRIVATE KEY-----"
        [System.IO.File]::WriteAllText($keyPath, $keyPem, [System.Text.Encoding]::ASCII)
        
        # Export certificate to PEM standard
        $certBytes = $cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert)
        $certBase64 = [Convert]::ToBase64String($certBytes, [Base64FormattingOptions]::InsertLineBreaks)
        $certPem = "-----BEGIN CERTIFICATE-----\r\n$certBase64\r\n-----END CERTIFICATE-----"
        [System.IO.File]::WriteAllText($crtPath, $certPem, [System.Text.Encoding]::ASCII)
        
        Write-Host ">>> SSL certificates successfully generated via .NET Cryptography." -ForegroundColor Green
    }
    catch {
        Write-Host ">>> ERROR: Failed to generate certificates via .NET context: $_" -ForegroundColor Red
        throw $_
    }
}
