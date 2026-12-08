import { execFile } from 'node:child_process'
import dns from 'node:dns/promises'
import fs from 'node:fs'
import https from 'node:https'
import path from 'node:path'
import tls from 'node:tls'
import { promisify } from 'node:util'
import { app } from 'electron'
import forge from 'node-forge'

import {
  AUTO_RESPONDER_HOSTS,
  resolvePublicIPv4,
} from '../../services/config/epic-bypass-agent'

import { MainWindow } from '../startup/windows/main'
import { WorldInfoManager } from './world-info'
import {
  buildModifiedWorldInfo,
  type WorldInfoModifierConfig,
} from './world-info-modifier'

const execFileAsync = promisify(execFile)

const TARGET_PATH = 'world/info'
const CA_COMMON_NAME = 'Aerial Launcher Local CA'
const HOSTS_MARKER = '# aerial-launcher-auto-responder'
const HOSTS_FILE = 'C:\\Windows\\System32\\drivers\\etc\\hosts'

/** Time the user has to answer the UAC prompt */
const ELEVATION_TIMEOUT_MS = 90_000
/** Time the elevated agent has to apply a change */
const AGENT_APPLY_TIMEOUT_MS = 15_000

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Elevated PowerShell "agent", started once per launcher session (one UAC
 * prompt) and kept alive so the proxy can be turned on and off again
 * without asking for permission each time.
 *
 * - Installs the local CA in the machine Root store (no extra dialogs).
 * - Watches a control file: "on" adds the Epic hosts to the hosts file
 *   (127.0.0.1), "off" removes them. Writes the applied state to a status
 *   file so the launcher can confirm it.
 * - When the control file is deleted (launcher closing) or the launcher
 *   process dies, removes the hosts entries and the CA, then exits.
 */
function buildAgentScript({
  controlFile,
  statusFile,
  pidFile,
  certFile,
  launcherPid,
}: {
  controlFile: string
  statusFile: string
  pidFile: string
  certFile: string
  launcherPid: number
}) {
  const quote = (value: string) => `'${value.replace(/'/g, "''")}'`
  const entries = AUTO_RESPONDER_HOSTS.map((host) =>
    quote(`127.0.0.1 ${host} ${HOSTS_MARKER}`),
  ).join(',')

  return `
$ErrorActionPreference = 'SilentlyContinue'
$control = ${quote(controlFile)}
$status = ${quote(statusFile)}
$pidFile = ${quote(pidFile)}
$cert = ${quote(certFile)}
$launcherPid = ${launcherPid}
$hosts = Join-Path $env:SystemRoot 'System32\\drivers\\etc\\hosts'
$marker = ${quote(HOSTS_MARKER)}
$entries = @(${entries})

function Get-HostLines {
  try { return @([IO.File]::ReadAllLines($hosts)) } catch { return @() }
}
function Set-HostLines($lines) {
  for ($i = 0; $i -lt 20; $i++) {
    try { [IO.File]::WriteAllLines($hosts, [string[]]$lines); return } catch { Start-Sleep -Milliseconds 250 }
  }
}
function Remove-Entries {
  $kept = @(Get-HostLines | Where-Object { $_ -notlike "*$marker*" })
  Set-HostLines $kept
  ipconfig /flushdns | Out-Null
}
function Add-Entries {
  $kept = @(Get-HostLines | Where-Object { $_ -notlike "*$marker*" })
  Set-HostLines ($kept + $entries)
  ipconfig /flushdns | Out-Null
}
function Write-Status($value) {
  try { [IO.File]::WriteAllText($status, $value) } catch {}
}

try { [IO.File]::WriteAllText($pidFile, "$PID") } catch {}
if (Test-Path -LiteralPath $cert) { certutil -addstore -f Root $cert | Out-Null }

$applied = ''
while ((Test-Path -LiteralPath $control) -and (Get-Process -Id $launcherPid)) {
  $want = ''
  try { $want = ([IO.File]::ReadAllText($control)).Trim() } catch {}
  if ($want -and $want -ne $applied) {
    if ($want -eq 'on') { Add-Entries } else { Remove-Entries }
    $applied = $want
    Write-Status $want
  }
  Start-Sleep -Milliseconds 250
}

Remove-Entries
certutil -delstore Root ${quote(CA_COMMON_NAME)} | Out-Null
Remove-Item -LiteralPath $status, $pidFile -Force
`
}

export interface AutoResponderStatus {
  running: boolean
  config: WorldInfoModifierConfig
  hasWorldInfo: boolean
  interceptedRequests: number
  totalRequests: number
  caInstalled: boolean
  error: string | null
}

export class AutoResponder {
  private static tlsServer: https.Server | null = null
  private static leftoversChecked = false

  private static rawWorldInfo: unknown = null
  private static activePayload = ''
  private static config: WorldInfoModifierConfig = {
    dev: false,
    noMods: false,
    dupeLobby: false,
    isolation: false,
    isolationGuid: '',
  }

  private static interceptedRequests = 0
  private static totalRequests = 0
  private static caInstalled = false
  private static caCert: forge.pki.Certificate | null = null
  private static caKey: forge.pki.rsa.PrivateKey | null = null
  private static sniCache = new Map<string, tls.SecureContext>()

  private static getCertDir() {
    const dir = path.join(app.getPath('userData'), 'auto-responder-certs')
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    return dir
  }

  private static emitStatus(error: string | null = null) {
    MainWindow.instance?.webContents.send('auto-responder:status', {
      running: this.tlsServer !== null,
      config: { ...this.config },
      hasWorldInfo: this.rawWorldInfo !== null,
      interceptedRequests: this.interceptedRequests,
      totalRequests: this.totalRequests,
      caInstalled: this.caInstalled,
      error,
    } satisfies AutoResponderStatus)
  }

  public static getStatus(): AutoResponderStatus {
    return {
      running: this.tlsServer !== null,
      config: { ...this.config },
      hasWorldInfo: this.rawWorldInfo !== null,
      interceptedRequests: this.interceptedRequests,
      totalRequests: this.totalRequests,
      caInstalled: this.caInstalled,
      error: null,
    }
  }
  
  private static async ensureRawWorldInfo() {
    if (this.rawWorldInfo) return
    const data = await WorldInfoManager.request()
    if (
      !data ||
      !Array.isArray((data as any).theaters) ||
      (data as any).theaters.length === 0
    ) {
      throw new Error(
        'Could not fetch world-info from Epic Games. Make sure you have an account logged in.',
      )
    }
  this.rawWorldInfo = data
  }

private static getAgentPaths() {
    const dir = path.join(app.getPath('userData'), 'auto-responder')

    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }

    return {
      controlFile: path.join(dir, 'agent.control'),
      statusFile: path.join(dir, 'agent.status'),
      pidFile: path.join(dir, 'agent.pid'),
      certFile: path.join(this.getCertDir(), 'aerial-ca.crt'),
    }
  }

  private static readFileTrim(file: string) {
    try {
      return fs.readFileSync(file, 'utf8').trim()
    } catch {
      return null
    }
  }

  /**
   * The agent is alive when its PID file points to a running process.
   * process.kill(pid, 0) on an elevated process from a normal one throws
   * EPERM, which still means "exists".
   */
  private static isAgentAlive() {
    const { controlFile, pidFile } = this.getAgentPaths()
    const pid = Number(this.readFileTrim(pidFile))

    if (!pid || !fs.existsSync(controlFile)) {
      return false
    }

    try {
      process.kill(pid, 0)
      return true
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'EPERM'
    }
  }

  private static async waitForAgentStatus(expected: string, timeoutMs: number) {
    const { statusFile } = this.getAgentPaths()
    const deadline = Date.now() + timeoutMs

    while (Date.now() < deadline) {
      if (this.readFileTrim(statusFile) === expected) {
        return true
      }

      await delay(200)
    }

    return false
  }

  /**
   * Starts the elevated agent if it is not running. This is the only place
   * that shows the UAC prompt (once per launcher session).
   */
  private static async ensureAgent() {
    if (this.isAgentAlive()) {
      return
    }

    const paths = this.getAgentPaths()

    for (const file of [paths.statusFile, paths.pidFile]) {
      try {
        fs.rmSync(file, { force: true })
      } catch {
        //
      }
    }

    fs.writeFileSync(paths.controlFile, 'off', 'utf8')

    const encoded = Buffer.from(
      buildAgentScript({ ...paths, launcherPid: process.pid }),
      'utf16le',
    ).toString('base64')

    try {
      // Start-Process -Verb RunAs shows the UAC prompt and returns once the
      // user accepts it; if the user cancels it fails and we exit with 1
      await execFileAsync(
        'powershell',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `try { Start-Process -FilePath 'powershell' -Verb RunAs -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${encoded}' -ErrorAction Stop; exit 0 } catch { exit 1 }`,
        ],
        { windowsHide: true, timeout: ELEVATION_TIMEOUT_MS },
      )
    } catch {
      try {
        fs.rmSync(paths.controlFile, { force: true })
      } catch {
        //
      }

      throw new Error(
        'Administrator permission was not granted. Accept the Windows prompt to enable the Auto Responder.',
      )
    }

    const ready = await this.waitForAgentStatus('off', AGENT_APPLY_TIMEOUT_MS)

    if (!ready) {
      throw new Error(
        'The elevated helper process did not start. Check that your antivirus is not blocking PowerShell.',
      )
    }
  }

  /**
   * Tells the agent to add ("on") or remove ("off") the hosts entries and
   * waits until it confirms. No UAC prompt: the agent is already elevated.
   */
  private static async setHostsRedirect(enable: boolean) {
    const { controlFile } = this.getAgentPaths()
    const want = enable ? 'on' : 'off'

    fs.writeFileSync(controlFile, want, 'utf8')

    const applied = await this.waitForAgentStatus(want, AGENT_APPLY_TIMEOUT_MS)

    if (!applied) {
      throw new Error(`Could not ${enable ? 'add' : 'remove'} the hosts file entries.`)
    }
  }

  /**
   * True when the system resolver (what the game uses) sends the Epic
   * hosts to this machine, i.e. the redirect is really active.
   */
  private static async isRedirectEffective() {
    try {
      const { address } = await dns.lookup(AUTO_RESPONDER_HOSTS[0], {
        family: 4,
      })

      return address === '127.0.0.1'
    } catch {
      return false
    }
  }

  private static async isCaInstalled() {
    try {
      await execFileAsync('certutil', ['-store', 'Root', CA_COMMON_NAME], {
        windowsHide: true,
      })

      return true
    } catch {
      return false
    }
  }

  private static hasLeftoverHostsEntries() {
    try {
      return fs.readFileSync(HOSTS_FILE, 'utf8').includes(HOSTS_MARKER)
    } catch {
      return false
    }
  }

  /**
   * If Windows was shut down with the proxy on, the agent may not have had
   * time to clean up and the hosts file still redirects Epic to 127.0.0.1,
   * which breaks the game. Called once when the launcher starts: it shows
   * the UAC prompt ONLY in that case.
   */
  public static async cleanupLeftovers() {
    if (this.leftoversChecked) {
      return
    }

    this.leftoversChecked = true

    if (this.tlsServer || !this.hasLeftoverHostsEntries()) {
      return
    }

    console.warn('[AutoResponder] Leftover hosts entries found; cleaning up...')

    try {
      await this.ensureAgent()
      await this.setHostsRedirect(false)
      // Close the agent right away: nothing else to do this session
      this.closeAgent()
    } catch (error) {
      console.error('[AutoResponder] Cleanup failed:', (error as Error).message)
      this.emitStatus(
        'The hosts file still redirects Epic to this PC from a previous session. Turn the Auto Responder on and off to clean it.',
      )
    }
  }

  /**
   * Deleting the control file makes the agent remove the hosts entries and
   * the CA, then exit.
   */
  private static closeAgent() {
    const { controlFile } = this.getAgentPaths()

    try {
      fs.rmSync(controlFile, { force: true })
    } catch {
      //
    }
  }

  private static rebuildPayload() {
    if (!this.rawWorldInfo) return
    const modified = buildModifiedWorldInfo(this.rawWorldInfo, this.config)
    this.activePayload = JSON.stringify(modified)
  }

  public static async updateConfig(newConfig: Partial<WorldInfoModifierConfig>) {
    this.config = { ...this.config, ...newConfig }

    // Si se activa Dupe Lobby, desactivar el resto
    if (newConfig.dupeLobby === true) {
      this.config.dev = false
      this.config.noMods = false
      this.config.isolation = false
    } else if (
      newConfig.dev === true ||
      newConfig.noMods === true ||
      newConfig.isolation === true
    ) {
      this.config.dupeLobby = false
    }

    try {
      if (this.rawWorldInfo) {
        // Si Isolation está activado pero aún no se ha presionado "Isolate" con GUID, no fallar
        if (!this.config.isolation || this.config.isolationGuid.trim()) {
          this.rebuildPayload()
        }
      }
      this.emitStatus(null)
    } catch (err) {
      this.emitStatus((err as Error).message)
    }

    return this.getStatus()
  }

public static async isolateMission(guid: string) {
    try {
      await this.ensureRawWorldInfo()
      this.config = {
        ...this.config,
        dupeLobby: false,
        isolation: true,
        isolationGuid: guid.trim(),
      }
      this.rebuildPayload()
      this.emitStatus(null)
      return { ...this.getStatus(), error: null }
    } catch (err) {
      const message = (err as Error).message
      this.emitStatus(message)
      return { ...this.getStatus(), error: message }
    }
  }

  public static async refreshWorldInfo() {
    try {
      this.rawWorldInfo = null
      await this.ensureRawWorldInfo()
      this.rebuildPayload()
      this.emitStatus(null)
    } catch (err) {
      this.emitStatus((err as Error).message)
    }
    return this.getStatus()
  }

  private static async ensureCA() {
    const dir = this.getCertDir()
    const certFile = path.join(dir, 'aerial-ca.crt')
    const keyFile = path.join(dir, 'aerial-ca.key')

    let certPem = ''
    let keyPem = ''

    if (fs.existsSync(certFile) && fs.existsSync(keyFile)) {
      certPem = fs.readFileSync(certFile, 'utf8')
      keyPem = fs.readFileSync(keyFile, 'utf8')
    } else {
      const keys = forge.pki.rsa.generateKeyPair(2048)
      const cert = forge.pki.createCertificate()
      cert.publicKey = keys.publicKey
      cert.serialNumber = '01'
      cert.validity.notBefore = new Date()
      cert.validity.notAfter = new Date()
      cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 10)

      const attrs = [{ name: 'commonName', value: 'Aerial Launcher Local CA' }]
      cert.setSubject(attrs)
      cert.setIssuer(attrs)
      cert.setExtensions([
        { name: 'basicConstraints', cA: true },
        { name: 'keyUsage', keyCertSign: true, digitalSignature: true },
      ])
      cert.sign(keys.privateKey, forge.md.sha256.create())

      certPem = forge.pki.certificateToPem(cert)
      keyPem = forge.pki.privateKeyToPem(keys.privateKey)

      fs.writeFileSync(certFile, certPem, 'utf8')
      fs.writeFileSync(keyFile, keyPem, 'utf8')
    }

    this.caCert = forge.pki.certificateFromPem(certPem)
    this.caKey = forge.pki.privateKeyFromPem(keyPem)
  }

  private static getSecureContextForHost(hostname: string): tls.SecureContext {
    const cached = this.sniCache.get(hostname)
    if (cached) return cached

    const keys = forge.pki.rsa.generateKeyPair(2048)
    const cert = forge.pki.createCertificate()
    cert.publicKey = keys.publicKey
    cert.serialNumber = String(Date.now() + Math.floor(Math.random() * 1000))
    cert.validity.notBefore = new Date()
    cert.validity.notAfter = new Date()
    cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 2)

    cert.setSubject([{ name: 'commonName', value: hostname }])
    cert.setIssuer(this.caCert!.subject.attributes)
    cert.setExtensions([
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [{ type: 2, value: hostname }],
      },
    ])
    cert.sign(this.caKey!, forge.md.sha256.create())

    const ctx = tls.createSecureContext({
      key: forge.pki.privateKeyToPem(keys.privateKey),
      cert: forge.pki.certificateToPem(cert),
    })

    this.sniCache.set(hostname, ctx)
    return ctx
  }

  private static resolveRealIp(hostname: string): Promise<string> {
    // Public DNS, never the hosts file (that would point back to us)
    return resolvePublicIPv4(hostname)
  }

  public static async start() {
    if (this.tlsServer) return this.getStatus()

    try {
      // Fetch world/info before redirecting the game to the proxy
      await this.ensureRawWorldInfo()
      this.rebuildPayload()

      await this.ensureCA()
      this.interceptedRequests = 0
      this.totalRequests = 0

      const defaultCtx = this.getSecureContextForHost('fngw-mcp-gc-livefn.ol.epicgames.com')
      this.tlsServer = https.createServer(
        {
          SNICallback: (servername, cb) => {
            try {
              cb(null, this.getSecureContextForHost(servername || 'fngw-mcp-gc-livefn.ol.epicgames.com'))
            } catch (err) {
              cb(err as Error)
            }
          },
          secureContext: defaultCtx,
        } as https.ServerOptions,
        async (req, res) => {
          this.totalRequests++
          const hostHeader = (req.headers.host || '').split(':')[0]

          if (req.url && req.url.includes(TARGET_PATH) && this.activePayload) {
            this.interceptedRequests++
            this.emitStatus()

            res.writeHead(200, {
              'Content-Type': 'application/json; charset=utf-8',
              'Content-Length': Buffer.byteLength(this.activePayload),
            })
            res.end(this.activePayload)
            return
          }

          this.emitStatus()

          try {
            const realIp = await this.resolveRealIp(hostHeader)
            const proxyReq = https.request(
              {
                host: realIp,
                port: 443,
                servername: hostHeader,
                path: req.url,
                method: req.method,
                headers: { ...req.headers, host: hostHeader },
              },
              (proxyRes) => {
                res.writeHead(proxyRes.statusCode || 200, proxyRes.headers)
                proxyRes.pipe(res)
              },
            )
            proxyReq.on('error', () => {
              if (!res.headersSent) res.writeHead(502)
              res.end()
            })
            req.pipe(proxyReq)
          } catch {
            if (!res.headersSent) res.writeHead(502)
            res.end()
          }
        },
      )

      await new Promise<void>((resolve, reject) => {
        this.tlsServer!.listen(443, '127.0.0.1', () => resolve())
        this.tlsServer!.on('error', reject)
      })

      // One UAC prompt per launcher session, then the redirect itself
      await this.ensureAgent()
      await this.setHostsRedirect(true)

      this.caInstalled = await this.isCaInstalled()

      if (!(await this.isRedirectEffective())) {
        throw new Error(
          'The hosts file was updated but Windows still resolves Epic to its real servers. Check that no VPN, security software or DNS-over-HTTPS setting overrides the hosts file.',
        )
      }

      if (!this.caInstalled) {
        throw new Error('The local certificate could not be installed in Windows.')
      }

      this.emitStatus(null)
    } catch (err) {
      await this.stop()
      const code = (err as NodeJS.ErrnoException).code
      const msg =
        code === 'EADDRINUSE'
          ? 'Port 443 is already in use by another program (another proxy, Fiddler, a local web server...). Close it and try again.'
          : (err as Error).message
      this.emitStatus(msg)
    }

    return this.getStatus()
  }

  public static async stop() {
    // Remove the redirect first so the game goes back to Epic directly,
    // then close the proxy. No UAC prompt: the agent stays alive.
    if (this.isAgentAlive()) {
      try {
        await this.setHostsRedirect(false)
      } catch (err) {
        this.emitStatus((err as Error).message)
      }
    }

    if (this.tlsServer) {
      this.tlsServer.close()
      this.tlsServer = null
    }

    this.emitStatus(null)
    return this.getStatus()
  }

  /**
   * Launcher closing: stop the proxy and let the agent clean up (hosts
   * entries + CA) and exit.
   */
  public static stopSync() {
    if (this.tlsServer) {
      try {
        this.tlsServer.close()
      } catch {
        //
      }
      this.tlsServer = null
    }

    this.closeAgent()
  }
}
