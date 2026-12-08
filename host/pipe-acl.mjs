// SharedTabs. Copyright (C) 2026 Ahsan Nawazish. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: ADDITIONAL-TERMS.md (LICENSE.txt in the download)
// Node cannot set a security descriptor on a named pipe, so a short PowerShell step replaces it:
// full control for the current user, network logons denied, nobody else listed.
// On macOS the bridge listens on a Unix socket instead, in a new folder only the user can open.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SOCKET_ROOT, privateFolder } from './shared.mjs';

/** { address, cleanup }: a new, unguessable named pipe on Windows; a socket in a new private folder elsewhere. */
export function newAddress() {
  if (process.platform === 'win32') return { address: `\\\\.\\pipe\\hermes-chrome-${crypto.randomBytes(16).toString('hex')}`, cleanup() {} };
  const dir = fs.mkdtempSync(path.join(SOCKET_ROOT, 'sharedtabs-')); // always a new folder, made with mode 700
  return { address: path.join(dir, 'bridge.sock'), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

const SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$rights = [IO.Pipes.PipeAccessRights]'ReadWrite, ReadPermissions, ChangePermissions'
$p = New-Object IO.Pipes.NamedPipeClientStream('.', $env:HERMES_PIPE, $rights, [IO.Pipes.PipeOptions]::None, [Security.Principal.TokenImpersonationLevel]::Anonymous, [IO.HandleInheritability]::None)
$p.Connect(5000)
$me = [Security.Principal.WindowsIdentity]::GetCurrent().User
$net = New-Object Security.Principal.SecurityIdentifier('S-1-5-2')
$sec = New-Object IO.Pipes.PipeSecurity
$sec.SetAccessRuleProtection($true, $false)
$sec.AddAccessRule((New-Object IO.Pipes.PipeAccessRule($net, [IO.Pipes.PipeAccessRights]::FullControl, [Security.AccessControl.AccessControlType]::Deny)))
$sec.AddAccessRule((New-Object IO.Pipes.PipeAccessRule($me, [IO.Pipes.PipeAccessRights]::FullControl, [Security.AccessControl.AccessControlType]::Allow)))
$p.SetAccessControl($sec)
$check = @($p.GetAccessControl().GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) | Where-Object { $_.AccessControlType -eq 'Allow' })
if ($check.Count -ne 1 -or $check[0].IdentityReference.Value -ne $me.Value) { throw 'The access list was not applied' }
[Console]::Out.Write('LOCKED')
`;

export function lockPipeToCurrentUser(pipe) {
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(pipe, 0o600);
      if (!privateFolder(path.dirname(pipe))) throw new Error('the socket folder is open to other users');
      return Promise.resolve();
    } catch (e) { return Promise.reject(e); }
  }
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
    const child = spawn(PS, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      env: { ...process.env, HERMES_PIPE: pipe.replace('\\\\.\\pipe\\', '') },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => child.kill(), 20000);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', () => {
      clearTimeout(timer);
      if (out.trim() === 'LOCKED') resolve();
      else reject(new Error((err || out || 'PowerShell did not finish').slice(0, 400)));
    });
  });
}
