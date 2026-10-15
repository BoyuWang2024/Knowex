/** Network environment regressions for both local AI process runners. Tests
 * inject registry responses and never read or change the user's proxy settings. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLocalToolEnvironment, parseWindowsProxySettings, type LocalToolEnvironmentFactory } from './local-tool-environment'
import { SecureProcessRunner } from './secure-process-runner'
import { NodeLocalProcessRuntime } from '../agent/runtime/local-process-runtime'

const directories: string[] = []
afterEach(async () => { await Promise.all(directories.splice(0).map(dir => rm(dir, { recursive: true, force: true }))) })

describe('local tool network environment', () => {
  it('inherits an enabled Windows proxy while preserving the safe environment boundary', async () => {
    const read = vi.fn(async () => ({ enabled: true, server: '127.0.0.1:7897', bypass: '<local>;*.example.test;192.168.*' }))
    const source = { PATH: 'tools', OPENAI_API_KEY: 'secret', NODE_OPTIONS: '--require injected.js' }
    expect(await createLocalToolEnvironment(source, read)).toEqual({ PATH: 'tools', HTTP_PROXY: 'http://127.0.0.1:7897', HTTPS_PROXY: 'http://127.0.0.1:7897', NO_PROXY: 'localhost,127.0.0.1,::1,.example.test' })
    expect(source).toEqual({ PATH: 'tools', OPENAI_API_KEY: 'secret', NODE_OPTIONS: '--require injected.js' })
  })

  it.each([{ https_proxy: 'http://explicit:80' }, { ALL_PROXY: 'socks5://explicit:1080' }, { HTTPS_PROXY: '' }])('respects explicit environment routing, including an explicit empty value: %o', async source => {
    const read = vi.fn(async () => ({ enabled: true, server: 'system:80' }))
    expect(await createLocalToolEnvironment(source, read)).toEqual(source)
    expect(read).not.toHaveBeenCalled()
  })

  it('supports separate HTTP/HTTPS proxies and an explicit bypass override', async () => {
    expect(await createLocalToolEnvironment({ no_proxy: '' }, async () => ({ enabled: true, server: 'http=http://one:80;https=two:8080;socks=three:1080', bypass: '<local>' }))).toEqual({ HTTP_PROXY: 'http://one:80', HTTPS_PROXY: 'http://two:8080', no_proxy: '' })
  })

  it.each([undefined, { enabled: false, server: '127.0.0.1:7897' }, { enabled: true, server: 'socks=localhost:1080' }, { enabled: true, server: 'file:///tmp/proxy' }, { enabled: true, server: 'host:80\nINJECT=value' }])('ignores disabled, unsupported or malformed settings: %o', async settings => {
    expect(await createLocalToolEnvironment({ HOME: 'home' }, async () => settings)).toEqual({ HOME: 'home' })
  })

  it('falls back to the explicit safe environment if registry access fails', async () => {
    expect(await createLocalToolEnvironment({ HOME: 'home' }, async () => { throw new Error('registry unavailable') })).toEqual({ HOME: 'home' })
  })

  it('parses only the manual Windows settings and does not activate an old disabled proxy or PAC', () => {
    expect(parseWindowsProxySettings('HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings\r\n    ProxyEnable    REG_DWORD    0x1\r\n    ProxyServer    REG_SZ    http=one:80;https=two:443\r\n    ProxyOverride    REG_SZ    <local>;*.example.test\r\n')).toEqual({ enabled: true, server: 'http=one:80;https=two:443', bypass: '<local>;*.example.test' })
    expect(parseWindowsProxySettings('    ProxyEnable    REG_DWORD    0x0\n    ProxyServer    REG_SZ    old:80\n    AutoConfigURL    REG_SZ    https://example.test/proxy.pac')).toMatchObject({ enabled: false })
  })
})

describe.each(['secure', 'streaming'] as const)('%s process environment integration', kind => {
  async function run(environment: LocalToolEnvironmentFactory, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<string> {
    const cwd = await mkdtemp(join(tmpdir(), 'knowex-env-test-'))
    directories.push(cwd)
    const args = ['-e', 'process.stdout.write(process.env.HTTPS_PROXY || "missing")']
    if (kind === 'secure') return (await new SecureProcessRunner(environment).run({ executablePath: process.execPath, args, cwd, ...options })).stdout
    const child = await new NodeLocalProcessRuntime(environment).spawn(process.execPath, args, { cwd, ...options })
    return (await child.wait()).stdoutTail
  }

  it('passes the resolved route to the actual child', async () => {
    await expect(run(() => createLocalToolEnvironment({}, async () => ({ enabled: true, server: '127.0.0.1:7897' })))).resolves.toBe('http://127.0.0.1:7897')
  })

  it('does not launch after cancellation during environment discovery', async () => {
    const controller = new AbortController()
    await expect(run(async () => { controller.abort(); return {} }, { signal: controller.signal })).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
  })

  it('includes environment discovery in the request deadline', async () => {
    await expect(run(async () => { await new Promise(resolve => setTimeout(resolve, 35)); return {} }, { timeoutMs: 20 })).rejects.toMatchObject({ code: 'LOCAL_TOOL_TIMEOUT' })
  })
})
