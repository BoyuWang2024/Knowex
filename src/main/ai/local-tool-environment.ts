/** Shared environment boundary for both local CLI runners. Inherit existing
 * network routing without passing service credentials or changing OS settings.
 * Explicit process proxy variables win over Windows' enabled manual proxy. */
import { execFile } from 'node:child_process'
import { join } from 'node:path'

export interface WindowsProxySettings {
  enabled: boolean
  server?: string
  bypass?: string
}

export type LocalToolEnvironmentFactory = (source?: NodeJS.ProcessEnv) => NodeJS.ProcessEnv | Promise<NodeJS.ProcessEnv>
type ProxyReader = () => Promise<WindowsProxySettings | undefined>
const routingKeys = ['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy']

/** The allowlist retains local login locations and user-selected TLS/proxy
 * configuration, but excludes provider API keys and arbitrary runtime hooks. */
export function createSafeProcessEnv(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const allowed = [
    'PATH', 'Path', 'PATHEXT', 'SYSTEMROOT', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP',
    'USERPROFILE', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMDATA', 'COMSPEC',
    ...routingKeys, 'NO_PROXY', 'no_proxy', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS'
  ]
  const env: NodeJS.ProcessEnv = {}
  for (const key of allowed) {
    // An explicit empty value is an override, not permission to invent a route.
    if (source[key] !== undefined) env[key] = source[key]
  }
  return env
}

export async function createLocalToolEnvironment(source: NodeJS.ProcessEnv = process.env, readProxy: ProxyReader = readWindowsSystemProxy): Promise<NodeJS.ProcessEnv> {
  const env = createSafeProcessEnv(source)
  if (routingKeys.some(key => source[key] !== undefined)) return env
  const settings = await readProxy().catch(() => undefined)
  if (!settings?.enabled || !settings.server) return env

  const server = settings.server.trim()
  if (server.includes('=')) {
    for (const entry of server.split(';')) {
      const match = /^(http|https)=(.+)$/i.exec(entry.trim())
      if (!match) continue
      const proxy = normalizeProxy(match[2])
      if (proxy) env[`${match[1].toUpperCase()}_PROXY`] = proxy
    }
  } else {
    const proxy = normalizeProxy(server)
    if (proxy) env.HTTP_PROXY = env.HTTPS_PROXY = proxy
  }
  if ((env.HTTP_PROXY || env.HTTPS_PROXY) && env.NO_PROXY === undefined && env.no_proxy === undefined) {
    const bypass = normalizeBypass(settings.bypass)
    if (bypass) env.NO_PROXY = bypass
  }
  return env
}

/** Registry access is bounded, read-only and shell-free. PAC scripts and SOCKS
 * registry entries are deliberately not interpreted as HTTP proxies. */
async function readWindowsSystemProxy(): Promise<WindowsProxySettings | undefined> {
  if (process.platform !== 'win32') return undefined
  const executable = join(process.env.SystemRoot ?? process.env.SYSTEMROOT ?? 'C:\\Windows', 'System32', 'reg.exe')
  return new Promise(resolve => {
    execFile(executable, ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], {
      windowsHide: true, timeout: 2_000, maxBuffer: 64_000, encoding: 'utf8', env: createSafeProcessEnv()
    }, (error, stdout) => resolve(error ? undefined : parseWindowsProxySettings(stdout)))
  })
}

export function parseWindowsProxySettings(output: string): WindowsProxySettings {
  const read = (name: string, type: string): string | undefined => new RegExp(`^\\s+${name}\\s+${type}\\s+([^\\r\\n]+)`, 'm').exec(output)?.[1].trim()
  return {
    enabled: Number(read('ProxyEnable', 'REG_DWORD')) === 1,
    server: read('ProxyServer', 'REG_SZ'),
    bypass: read('ProxyOverride', 'REG_SZ')
  }
}

function normalizeProxy(value: string): string | undefined {
  if (!value || /[\s\u0000]/.test(value)) return undefined
  const candidate = value.includes('://') ? value : `http://${value}`
  try {
    const url = new URL(candidate)
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.pathname !== '/' || url.search || url.hash) return undefined
    return candidate.replace(/\/$/, '')
  } catch { return undefined }
}

function normalizeBypass(value?: string): string {
  // NO_PROXY cannot express all WinINet wildcard rules. Convert exact hosts,
  // domain suffixes and loopback; explicit NO_PROXY remains authoritative.
  const hosts = (value ?? '').split(';').flatMap(entry => {
    const host = entry.trim()
    if (host.toLowerCase() === '<local>') return ['localhost', '127.0.0.1', '::1']
    if (/^\*\.[a-z0-9.-]+$/i.test(host)) return [host.slice(1)]
    return /^[a-z0-9.:[\]-]+$/i.test(host) ? [host] : []
  })
  return [...new Set(hosts)].join(',')
}
