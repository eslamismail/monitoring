$mibs = @(
    "IP-MIB",
    "IF-MIB",
    "TCP-MIB",
    "UDP-MIB",
    "HOST-RESOURCES-MIB",
    "SNMPv2-MIB",
    "SNMPv2-SMI",
    "NOTIFICATION-LOG-MIB",
    "UCD-SNMP-MIB",
    "UCD-DEMO-MIB",
    "SNMP-TARGET-MIB",
    "NET-SNMP-AGENT-MIB",
    "DISMAN-EVENT-MIB",
    "SNMP-VIEW-BASED-ACM-MIB",
    "SNMP-COMMUNITY-MIB",
    "SNMP-FRAMEWORK-MIB",
    "SNMP-MPD-MIB",
    "SNMP-USER-BASED-SM-MIB",
    "SNMP-NOTIFICATION-MIB",
    "SNMPv2-TM",
    "SNMPv2-TC",
    "INET-ADDRESS-MIB",
    "IANAifType-MIB",
    "HCNUM-TC",
    "NET-SNMP-MIB"
)

# Ensure target directory exists - using standard Windows path structure that matches user logs
$targetDir = "c:\usr\share\snmp\mibs"
# Source for standard Net-SNMP MIBs
$baseUrl = "https://raw.githubusercontent.com/net-snmp/net-snmp/master/mibs"

# Create directory structure if needed
if (-not (Test-Path -Path $targetDir)) {
    Write-Host "Creating directory $targetDir..."
    New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
}

foreach ($mib in $mibs) {
    # Net-SNMP source files are .txt (e.g. IP-MIB.txt)
    $url = "$baseUrl/$mib.txt"
    $outputFile = "$targetDir\$mib.txt"
    
    Write-Host "Downloading $mib..."
    try {
        Invoke-WebRequest -Uri $url -OutFile $outputFile -UseBasicParsing
        Write-Host "Successfully downloaded $mib to $outputFile"
    }
    catch {
        Write-Warning "Failed to download $mib. Error: $_"
    }
}

Write-Host "Download complete."
Write-Host "NOTE: You may need to set the environment variable MIBDIRS to '$targetDir' if it is not already picked up."
