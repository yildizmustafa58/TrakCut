# TrakCut 0.3.5 on a Windows PC behind Caddy

This guide runs the Node.js web server on a Windows 10/11 Pro PC as an NSSM service, with Caddy as a second service providing public HTTPS. The Electron desktop app is not used. The application version stays **0.3.5**; the scientific analysis and bundled catalog are unchanged. Use a reviewed source commit containing this guide; the original release tag predates these optional deployment settings and must not be moved.

```text
Internet -> Caddy on TCP 80/443 -> Node.js on 127.0.0.1:4173
```

The new settings are opt-in. Leaving `TRAKCUT_PUBLIC_HOSTS` and `TRAKCUT_TRUST_PROXY` unset preserves existing Host validation, origin handling, Cloudflare client-IP handling and startup output. Existing publication, citation and share-link URLs remain unchanged.

## 1. Arrange DNS and network access with institutional IT

IT must provide an approved public domain, its DNS A/AAAA records, and routing of inbound TCP **80 and 443** to this PC. An AAAA record must have working IPv6 routing; do not publish an unusable IPv6 address. IT must also approve the Windows host, service accounts and firewall configuration. Use an OS receiving applicable security updates under the institution's support arrangements.

Do not publish port **4173** through a router, institutional firewall or Windows Firewall. The Node service binds only to loopback. The services need outbound access for certificate issuance/renewal and live NCBI/Ensembl data retrieval. This setup assumes Caddy receives visitors directly; an additional CDN or proxy in front requires a separate IT-reviewed client-IP configuration.

Replace `your.domain.example` and the contact mailbox below with real approved values. They are placeholders, not an operational domain or mailbox.

## 2. Keep the PC awake and install prerequisites

Use an elevated PowerShell window on the server PC. Keep it connected to mains power. Disable automatic sleep while plugged in and disable hibernation:

```powershell
powercfg /change standby-timeout-ac 0
powercfg /hibernate off
```

These are documented [Microsoft powercfg options](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options). Coordinate restart and power-maintenance schedules with IT; the services start again after a Windows reboot.

Install **Node.js 24 LTS** for all users from [Node.js](https://nodejs.org/en/download), so `C:\Program Files\nodejs\node.exe` is available to the service. Obtain Windows builds of [NSSM](https://nssm.cc/download) and [Caddy](https://caddyserver.com/download) from their official sources and verify them according to the vendor/institution's process. The commands below assume:

```text
C:\Tools\nssm\nssm.exe
C:\Caddy\caddy.exe
C:\TrakCut\server.js
```

Place the complete reviewed source in `C:\TrakCut`, including `package.json`, `package-lock.json`, `server.js`, the interface files and the **entire assets directory**. Keep application binaries and source writable only by approved administrators. The Node service account needs read/execute access and write access to its cache/log directories; the Caddy service account needs write access to its data/config/log directories. Use stable, IT-approved service accounts, selected in NSSM's Log on settings before starting the services.

Check for an existing pilot/service using port 4173 before proceeding. Stop an existing TrakCut installation through its documented stop procedure; do not run two servers on that port.

```powershell
Set-Location -LiteralPath 'C:\TrakCut'
node --version
npm.cmd ci --omit=dev
New-Item -ItemType Directory -Path 'C:\TrakCut\logs' -Force | Out-Null
New-Item -ItemType Directory -Path 'C:\Caddy\logs','C:\Caddy\data','C:\Caddy\config' -Force | Out-Null
```

## 3. Install the TrakCut NSSM service

Run these commands in the elevated PowerShell window. Choose the actual domain and a maintained institutional NCBI contact mailbox:

```powershell
$TrakCutNssm = 'C:\Tools\nssm\nssm.exe'
$TrakCutDomain = 'your.domain.example'
$TrakCutNcbiEmail = 'trakcut@your-university.example'

& $TrakCutNssm install TrakCut 'C:\Program Files\nodejs\node.exe' 'C:\TrakCut\server.js'
& $TrakCutNssm set TrakCut AppDirectory 'C:\TrakCut'
& $TrakCutNssm set TrakCut Start SERVICE_AUTO_START
& $TrakCutNssm set TrakCut AppExit Default Restart
& $TrakCutNssm set TrakCut AppStdout 'C:\TrakCut\logs\server.out.log'
& $TrakCutNssm set TrakCut AppStderr 'C:\TrakCut\logs\server.err.log'
& $TrakCutNssm set TrakCut AppRotateFiles 1
& $TrakCutNssm set TrakCut AppRotateOnline 1
& $TrakCutNssm set TrakCut AppRotateBytes 10485760
& $TrakCutNssm set TrakCut AppEnvironmentExtra `
    'HOST=127.0.0.1' `
    'PORT=4173' `
    'TRAKCUT_REBASE_PINNED=1' `
    "TRAKCUT_PUBLIC_HOSTS=$TrakCutDomain" `
    'TRAKCUT_TRUST_PROXY=loopback' `
    "TRAKCUT_NCBI_EMAIL=$TrakCutNcbiEmail" `
    'TRAKCUT_TRUSTED_CLIENT_IP_HEADER='
```

NSSM's [command reference](https://nssm.cc/commands) describes `AppDirectory`, `AppEnvironmentExtra` and service controls. Supply all service environment entries together: setting `AppEnvironmentExtra` replaces that extra-environment list. The final blank entry clears the older Render-specific client-IP-header option for this Windows service; it does not alter the Render service.

Review the service account in NSSM, then start and check the local backend:

```powershell
& $TrakCutNssm edit TrakCut
& $TrakCutNssm start TrakCut
Invoke-RestMethod 'http://127.0.0.1:4173/api/health'
Invoke-RestMethod 'http://127.0.0.1:4173/api/app/info' |
    Select-Object version,rebasePinned
Get-Content -LiteralPath 'C:\TrakCut\logs\server.out.log' -Tail 10
```

Expect `ok: true` and `version: 0.3.5` from health; app info must report `version: 0.3.5` and `rebasePinned: true`. The startup log lists the accepted public hosts and reports `loopback proxy trust: on`. Invalid public-host entries generate warnings in the error log without echoing their raw contents.

### Optional host and proxy rules

- `TRAKCUT_PUBLIC_HOSTS` accepts comma-separated DNS hostnames. Entries are trimmed, lowercased and deduplicated. Use bare names, such as `one.university.example,two.university.example`, with no scheme, port, path or wildcard. Empty entries are ignored; malformed labels, underscores, local listener names and IP literals are ignored with a warning. Each accepted additional host is matched without any explicit port, including `:80` or `:443`.
- Public names use HTTPS origins. `localhost` and `127.0.0.1` retain their existing HTTP/listening-port rules. Forwarded Host/Proto headers never decide the accepted host or scheme.
- `TRAKCUT_TRUST_PROXY=loopback` trusts `X-Forwarded-For` only when the socket peer is `127.0.0.1`, `::1` or `::ffff:127.0.0.1`. Only the **right-most** entry is considered, and it must be an IP address. An absent/invalid final entry falls back to the socket; it never falls back to an earlier forwarded entry. Non-loopback peers cannot set their identity through XFF. IPv6 addresses still share a `/64` rate-limit bucket.
- With loopback trust enabled, that local-peer rule takes precedence over the older Cloudflare-header option. Outside that branch the existing Cloudflare logic is unchanged. Keep the backend on loopback and leave the old header option empty on this Windows service. Other local programs are also inside this loopback trust boundary.
- For an optional `/.well-known/security.txt`, configure the existing `TRAKCUT_PUBLIC_CONTACT` and `TRAKCUT_SECURITY_EXPIRES` settings as described in the root README. Its Canonical address uses the requested public HTTPS host. Without a valid contact and expiry it continues to return 404.

## 4. Configure Caddy and Windows Firewall

Copy [Caddyfile.example](Caddyfile.example) to `C:\Caddy\Caddyfile` and replace the hostname with the same real domain listed in `TRAKCUT_PUBLIC_HOSTS`:

```caddyfile
your.domain.example {
    reverse_proxy 127.0.0.1:4173
}
```

Keep the incoming Host header intact. Caddy's HTTP upstream [preserves Host and manages forwarding headers by default](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#defaults). Do not override XFF with an untrusted client-supplied value. [Automatic HTTPS](https://caddyserver.com/docs/automatic-https) obtains/renews certificates and redirects HTTP to HTTPS when the DNS and connectivity prerequisites are satisfied.

Allow inbound TCP 80/443 **for Caddy only**, with IT approval:

```powershell
New-NetFirewallRule -DisplayName 'TrakCut HTTPS - Caddy' `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort 80,443 `
    -Program 'C:\Caddy\caddy.exe' -Profile Any
```

Do not create an inbound Node.js/4173 rule or a router port-forward for 4173. IT must check that pre-existing broad rules do not expose another process and supply the institution's external DNS/routing/firewall rules; this Windows rule alone does not publish the domain.

Validate the Caddyfile and install the second NSSM service:

```powershell
& 'C:\Caddy\caddy.exe' validate --config 'C:\Caddy\Caddyfile' --adapter caddyfile
& $TrakCutNssm install Caddy 'C:\Caddy\caddy.exe' run --config 'C:\Caddy\Caddyfile' --adapter caddyfile
& $TrakCutNssm set Caddy AppDirectory 'C:\Caddy'
& $TrakCutNssm set Caddy Start SERVICE_AUTO_START
& $TrakCutNssm set Caddy AppExit Default Restart
& $TrakCutNssm set Caddy AppStdout 'C:\Caddy\logs\caddy.out.log'
& $TrakCutNssm set Caddy AppStderr 'C:\Caddy\logs\caddy.err.log'
& $TrakCutNssm set Caddy AppRotateFiles 1
& $TrakCutNssm set Caddy AppRotateOnline 1
& $TrakCutNssm set Caddy AppRotateBytes 10485760
& $TrakCutNssm set Caddy AppEnvironmentExtra 'XDG_DATA_HOME=C:\Caddy\data' 'XDG_CONFIG_HOME=C:\Caddy\config'
& $TrakCutNssm edit Caddy
& $TrakCutNssm start Caddy
```

Select the approved Caddy service account before starting it. The explicit [Caddy storage directories](https://caddyserver.com/docs/conventions#file-locations) keep certificate/configuration storage stable across service restarts. Preserve and protect `C:\Caddy\data` and `C:\Caddy\config`; certificate private keys must not be committed to Git or copied into the web source/assets directory.

## 5. Verify from the server and an external network

```powershell
$TrakCutDomain = 'your.domain.example'
Invoke-RestMethod "https://$TrakCutDomain/api/health"
Invoke-RestMethod "https://$TrakCutDomain/api/app/info" |
    Select-Object version,rebasePinned
Get-NetTCPConnection -State Listen -LocalPort 4173 |
    Select-Object LocalAddress,LocalPort
```

Again expect health `ok: true`, version **0.3.5**, and app info `rebasePinned: true`. The Node listener must be `127.0.0.1:4173`, not `0.0.0.0` or a public interface. Check the HTTPS certificate and HTTP-to-HTTPS redirect, load the interface/assets, and submit a normal rsID analysis from a browser. Health proves server reachability; it does not prove live NCBI/Ensembl availability or validate a scientific result. Test public reachability from outside the institution's network with IT.

For a 421 response, check the literal Host, the service's `TRAKCUT_PUBLIC_HOSTS` and the Caddyfile. For a 502, check whether Node is running and answering on 127.0.0.1:4173. For certificate errors, review Caddy's error log and IT's DNS/80/443 routing before changing application code.

## 6. Update and recover

Schedule a brief interruption. Record the deployed Git commit and keep a complete backup of the working source and dependency lockfile outside `C:\TrakCut`. Preserve NSSM's environment/service settings and the runtime `.cache` and `logs` directories, and keep Caddy's certificate storage intact.

```powershell
$TrakCutNssm = 'C:\Tools\nssm\nssm.exe'
& $TrakCutNssm stop TrakCut
```

Replace the application source and assets with the reviewed update. Do not replace logs/cache or Caddy's data with source-tree files. Then:

```powershell
Set-Location -LiteralPath 'C:\TrakCut'
npm.cmd ci --omit=dev
& $TrakCutNssm restart TrakCut
Invoke-RestMethod 'http://127.0.0.1:4173/api/health'
Invoke-RestMethod 'http://127.0.0.1:4173/api/app/info' |
    Select-Object version,rebasePinned
```

Check the public HTTPS endpoints again. If NSSM reports a stopped service instead of restarting it, use `nssm start TrakCut` and inspect the logs. If validation fails, stop TrakCut, restore the backed-up source/lockfile, run `npm.cmd ci --omit=dev`, and start it again. Caddy can remain running during a Node update; no certificate or Caddyfile change is needed when the domain stays the same. These operational changes do not create or move software tags/releases or alter the archived Zenodo record.
