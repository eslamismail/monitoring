import got from 'got'
import Device from '#models/device'
import logger from '@adonisjs/core/services/logger'
import { inject } from '@adonisjs/core'
import WinrmService from './winrm_service.js'

@inject()
export default class WebserversService {
  constructor(private winrmService: WinrmService) {}

  private getAgentBaseUrl(device: Device): string {
    const protocol = device.agent_use_https ? 'https' : 'http'
    const port = device.agent_port || 3001
    return `${protocol}://${device.ip_address}:${port}`
  }

  async getWebservers(device: Device): Promise<any[]> {
    if (device.connection_type === 'local_agent') {
      if (!device.agent_token) return []
      try {
        const url = `${this.getAgentBaseUrl(device)}/webservers`
        const data = await got(url, {
          headers: { 'x-auth-token': device.agent_token },
          timeout: { request: 10000 },
          https: { rejectUnauthorized: false },
        }).json<any[]>()

        return data || []
      } catch (e: any) {
        logger.error(`Webservers agent metrics failed for device ${device.id}: ${e.message}`)
        return []
      }
    } else if (device.connection_type === 'winrm') {
      // Remote PowerShell script for Windows hosts
      const cmd = `
        $ErrorActionPreference = 'SilentlyContinue';
        $results = @();

        # 1. Check IIS
        $iis = Get-Service W3SVC;
        if ($iis) {
          $status = if ($iis.Status -eq 'Running') { 'running' } else { 'stopped' };
          $version = 'unknown';
          $reg = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\InetStp' -ErrorAction SilentlyContinue;
          if ($reg) { $version = $reg.VersionString };

          $w3wp = Get-Process -Name w3wp, inetinfo;
          $pids = @();
          $mem = 0;
          if ($w3wp) {
            foreach ($w in $w3wp) {
              $pids += $w.Id;
              $mem += $w.WorkingSet64 / 1MB;
            }
          }

          $ports = @();
          if ($pids.Count -gt 0) {
            $conns = Get-NetTCPConnection -State Listen;
            foreach ($c in $conns) {
              if ($pids -contains $c.OwningProcess) {
                $ports += $c.LocalPort;
              }
            }
          }
          if ($ports.Count -eq 0 -and $status -eq 'running') {
            $ports = @(80, 443);
          }

          # Bindings domains
          $domains = @();
          Import-Module WebAdministration -ErrorAction SilentlyContinue;
          $sites = Get-WebSite;
          if ($sites) {
            foreach ($site in $sites) {
              foreach ($b in $site.Bindings.Collection) {
                $parts = $b.bindingInformation.Split(':');
                if ($parts.Count -ge 3 -and $parts[2]) {
                  $domains += $parts[2].Trim();
                }
              }
            }
          }

          $results += [PSCustomObject]@{
            name = 'iis';
            displayName = 'IIS';
            status = $status;
            version = $version;
            ports = ($ports | Select-Object -Unique);
            pids = $pids;
            cpu = 0;
            memory = [Math]::Round($mem, 2);
            domains = ($domains | Select-Object -Unique);
          };
        }

        # 2. Check other servers (Nginx, Apache, Caddy)
        $servers = @(
          @{ name = 'nginx'; procs = @('nginx'); disp = 'Nginx'; defaultPorts = @(80, 443); ver = 'nginx -v' },
          @{ name = 'apache'; procs = @('httpd', 'apache2'); disp = 'Apache'; defaultPorts = @(80, 443); ver = 'httpd -v' },
          @{ name = 'caddy'; procs = @('caddy'); disp = 'Caddy'; defaultPorts = @(80, 443, 2019); ver = 'caddy version' }
        );

        foreach ($s in $servers) {
          $pList = Get-Process -Name $s.procs;
          $domains = @();
          if ($pList) {
            $pids = @();
            $mem = 0;
            foreach ($p in $pList) {
              $pids += $p.Id;
              $mem += $p.WorkingSet64 / 1MB;
            }

            $ports = @();
            if ($pids.Count -gt 0) {
              $conns = Get-NetTCPConnection -State Listen;
              foreach ($c in $conns) {
                if ($pids -contains $c.OwningProcess) {
                  $ports += $c.LocalPort;
                }
              }
            }
            if ($ports.Count -eq 0) { $ports = $s.defaultPorts };

            # Try to scan config files for domains
            $procPath = $pList[0].Path;
            if ($procPath) {
              if ($s.name -eq 'nginx') {
                $confPath = [System.IO.Path]::Combine([System.IO.Path]::GetDirectoryName($procPath), "conf", "nginx.conf");
                if (Test-Path $confPath) {
                  $content = Get-Content $confPath -Raw;
                  $matches = [regex]::Matches($content, 'server_name\\s+([^;]+);');
                  foreach ($m in $matches) {
                    $names = $m.Groups[1].Value.Trim().Split(" ", [System.StringSplitOptions]::RemoveEmptyEntries);
                    foreach ($n in $names) {
                      if ($n -and $n -ne '_' -and -not $n.StartsWith('$') -and $n -ne 'localhost') { $domains += $n; }
                    }
                  }
                }
              } elseif ($s.name -eq 'apache') {
                $baseDir = [System.IO.Path]::GetDirectoryName([System.IO.Path]::GetDirectoryName($procPath));
                $confPaths = @(
                  [System.IO.Path]::Combine($baseDir, "conf", "httpd.conf"),
                  [System.IO.Path]::Combine($baseDir, "conf", "extra", "httpd-vhosts.conf")
                );
                foreach ($confPath in $confPaths) {
                  if (Test-Path $confPath) {
                    $content = Get-Content $confPath -Raw;
                    $matches = [regex]::Matches($content, 'ServerName\\s+([^\\s\\r\\n]+)');
                    foreach ($m in $matches) {
                      $n = $m.Groups[1].Value.Trim();
                      if ($n -and $n -ne 'localhost' -and -not $n.StartsWith('*')) { $domains += $n; }
                    }
                    $matches = [regex]::Matches($content, 'ServerAlias\\s+([^\\r\\n]+)');
                    foreach ($m in $matches) {
                      $names = $m.Groups[1].Value.Trim().Split(" ", [System.StringSplitOptions]::RemoveEmptyEntries);
                      foreach ($n in $names) {
                        if ($n -and $n -ne 'localhost' -and -not $n.StartsWith('*')) { $domains += $n; }
                      }
                    }
                  }
                }
              } elseif ($s.name -eq 'caddy') {
                $confPath = [System.IO.Path]::Combine([System.IO.Path]::GetDirectoryName($procPath), "Caddyfile");
                if (Test-Path $confPath) {
                  $lines = Get-Content $confPath;
                  foreach ($line in $lines) {
                    $trimmed = $line.Trim();
                    if ($trimmed -and -not $trimmed.StartsWith('#') -and -not $trimmed.StartsWith('{') -and -not $trimmed.StartsWith('}')) {
                      $parts = $trimmed.Split('{')[0].Trim().Split(',');
                      foreach ($p in $parts) {
                        $domain = $p.Trim();
                        if ($domain -and $domain.Contains('.') -and -not $domain.Contains('/') -and -not $domain.Contains(' ') -and -not $domain.StartsWith(':')) {
                          $domains += $domain;
                        }
                      }
                    }
                  }
                }
              }
            }

            $results += [PSCustomObject]@{
              name = $s.name;
              displayName = $s.disp;
              status = 'running';
              version = 'unknown';
              ports = ($ports | Select-Object -Unique);
              pids = $pids;
              cpu = 0;
              memory = [Math]::Round($mem, 2);
              domains = ($domains | Select-Object -Unique);
            };
          } else {
            # Check if service is registered but stopped
            $svc = Get-Service -Name $s.name -ErrorAction SilentlyContinue;
            if ($svc) {
              $results += [PSCustomObject]@{
                name = $s.name;
                displayName = $s.disp;
                status = 'stopped';
                version = 'unknown';
                ports = $s.defaultPorts;
                pids = @();
                cpu = 0;
                memory = 0;
                domains = @();
              };
            }
          }
        }

        $results | ConvertTo-Json;
      `.trim()

      try {
        const raw = await this.winrmService.executeForensicQuery(device, cmd)
        if (typeof raw === 'string' && raw.trim()) {
          try {
            const parsed = JSON.parse(raw)
            return Array.isArray(parsed) ? parsed : [parsed]
          } catch {
            return []
          }
        }
        return Array.isArray(raw) ? raw : raw ? [raw] : []
      } catch (err: any) {
        logger.error(`Webservers WinRM query failed for device ${device.id}: ${err.message}`)
        return []
      }
    }

    return []
  }

  async executeAction(device: Device, name: string, action: string): Promise<boolean> {
    if (device.connection_type === 'local_agent') {
      if (!device.agent_token) return false
      try {
        const url = `${this.getAgentBaseUrl(device)}/webservers/${name}/${action}`
        const resp = await got.post(url, {
          headers: { 'x-auth-token': device.agent_token },
          https: { rejectUnauthorized: false },
        })
        return resp.statusCode >= 200 && resp.statusCode < 300
      } catch (e: any) {
        logger.error(`Failed to ${action} webserver ${name} via agent: ${e.message}`)
        return false
      }
    } else if (device.connection_type === 'winrm') {
      const commandMap: Record<string, string> = {
        start: 'Start',
        stop: 'Stop',
        restart: 'Restart',
      }
      const psAction = commandMap[action]
      let serviceName = ''
      if (name === 'iis') {
        serviceName = 'W3SVC'
      } else if (name === 'nginx') {
        serviceName = 'nginx'
      } else if (name === 'apache') {
        serviceName = 'Apache2.4'
      } else if (name === 'caddy') {
        serviceName = 'caddy'
      }

      if (!serviceName) return false

      try {
        const cmd = `powershell -Command "${psAction}-Service -Name ${serviceName} -Force"`
        await this.winrmService.executeForensicQuery(device, cmd)
        return true
      } catch (e: any) {
        if (name === 'apache') {
          try {
            const cmd = `powershell -Command "${psAction}-Service -Name httpd -Force"`
            await this.winrmService.executeForensicQuery(device, cmd)
            return true
          } catch (err) {
            logger.error(
              `WinRM service ${action} failed for Apache (tried Apache2.4 and httpd): ${e.message}`
            )
            return false
          }
        }
        logger.error(`WinRM service ${action} failed for ${serviceName}: ${e.message}`)
        return false
      }
    }

    return false
  }
}
