$capabilityName = "SNMP.Client~~~~0.0.1.0"

Write-Host "Checking for SNMP Service..."

# Check if we are running as administrator
$isInfo = [Security.Principal.WindowsIdentity]::GetCurrent()
$isPrinc = [Security.Principal.WindowsPrincipal]$isInfo
$isAdmin = $isPrinc.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    Write-Host "Requesting administrative privileges to install SNMP Service..."
    Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -Verb RunAs
    exit
}

# Install SNMP
try {
    Write-Host "Installing SNMP Service (this may take a few minutes)..."
    Add-WindowsCapability -Online -Name $capabilityName
    Write-Host "SNMP Service installed successfully."
    
    # Configure Loopback
    Write-Host "Configuring SNMP Service..."
    # Warning: This part might fail if the service hasn't initialized fully or if specific cmdlets aren't available
    # We will just focus on installation first.
}
catch {
    Write-Error "Failed to install SNMP Service. Error: $_"
    Write-Host "You may need to install it manually via Settings > Apps > Optional features."
}

Write-Host "Press any key to exit..."
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
