# Network Protocol Troubleshooting Guide

This guide clarifies common issues and requirements for WinRM and SNMP monitoring.

## WinRM (Windows Remote Management)

WinRM is the preferred protocol for deep Windows monitoring and forensic capture.

### Requirements
- **Ports**: 
  - `5985` (HTTP - Default)
  - `5986` (HTTPS)
- **Service Status**: WinRM service must be running (`delayed-auto start` recommended).
- **Firewall**: Must allow inbound traffic on the above ports.

### Common Issues
1. **Access Denied**: Ensure the user has "Remote Management" permissions or is a local Administrator.
2. **Connection Timeout**: Occurs if the host is unreachable or the firewall is dropping packets. Verify connectivity via `ping` or `telnet <ip> 5985`.
3. **SSL Errors**: If using HTTPS with self-signed certificates, ensure "Verify SSL" is disabled in device settings.
4. **QuickConfig**: Run `winrm quickconfig` on the target machine to initialize default listeners.
5. **TrustedHosts**: On the *monitoring server*, you may need to add the target to TrustedHosts:
   ```powershell
   Set-Item WSMan:\localhost\Client\TrustedHosts -Value '192.168.1.100' -Force
   ```

---

## SNMP (Simple Network Management Protocol)

SNMP is used for multi-platform monitoring (Linux, Switches, etc.).

### Requirements
- **Port**: `161` (UDP)
- **Service**: `snmpd` (Linux) or "SNMP Service" (Windows).

### Common Issues
1. **UDP Packet Loss**: Since SNMP uses UDP, packets can be dropped silently. Increase "Retries" if the network is unstable.
2. **Community String Mismatch**: For SNMP v1/v2c, the community string (e.g., `public`) must match exactly (case-sensitive).
3. **v3 Security Level**: Ensure Auth/Priv passwords and protocols (MD5/SHA/AES/DES) match exactly.
4. **Missing OIDs**: If certain metrics (like processes) don't appear, the device might not support the `Host-Resources-MIB` (OID `1.3.6.1.2.1.25`).
5. **Firewall**: Ensure UDP 161 is open. Unlike TCP, `telnet` cannot be used to test UDP ports; use `nmap -sU -p 161 <ip>`.

---

## Local Agent

The Local Agent provides the most stable performance for high-frequency polling.

### Requirements
- **Port**: `3001` (Default)
- **Token**: The `x-auth-token` must match between the agent `.env` and the backend device settings.

### Troubleshooting
1. **Logs**: Check agent logs for `Unauthorized` errors if the token is wrong.
2. **Firewall**: Port 3001 (TCP) must be open inbound on the target machine.
