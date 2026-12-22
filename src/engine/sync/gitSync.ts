import { Buffer } from 'buffer';
import git from 'isomorphic-git';
import LightningFS from '@isomorphic-git/lightning-fs';
import type { BudgetDocument, GitSyncConfig } from '../../types/budget';
import {
  deserializeDocumentFromSync,
  mergeBudgetDocuments,
  serializeDocumentForSync,
} from '../../store/mergeEngine';
import { detectPlatform, getDesktopApiBase, NativeHttp } from './platform';

if (typeof globalThis !== 'undefined' && !(globalThis as unknown as { Buffer?: typeof Buffer }).Buffer) {
  (globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
}

export interface GitSyncResult {
  document: BudgetDocument;
  addedCount: number;
  updatedCount: number;
  pushed: boolean;
  message: string;
}

function createIsomorphicHttpClient(useNativePlugin: boolean) {
  return {
    async request({
      url,
      method = 'GET',
      headers = {},
      body,
    }: {
      url: string;
      method?: string;
      headers?: Record<string, string>;
      body?: AsyncIterableIterator<Uint8Array> | Uint8Array[];
    }) {
      let bodyBytes: Uint8Array | undefined;
      if (body) {
        const chunks: Uint8Array[] = [];
        let total = 0;
        for await (const chunk of body) {
          const u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
          chunks.push(u8);
          total += u8.length;
        }
        bodyBytes = new Uint8Array(total);
        let offset = 0;
        for (const c of chunks) {
          bodyBytes.set(c, offset);
          offset += c.length;
        }
      }

      if (useNativePlugin) {
        const bodyBase64 = bodyBytes && bodyBytes.length > 0 ? Buffer.from(bodyBytes).toString('base64') : undefined;
        const res = await NativeHttp.request({
          url,
          method,
          headers,
          bodyBase64,
        });
        const respBuf = res.bodyBase64 ? Buffer.from(res.bodyBase64, 'base64') : Buffer.alloc(0);
        const respU8 = new Uint8Array(respBuf.buffer, respBuf.byteOffset, respBuf.byteLength);
        return {
          url: res.url || url,
          method,
          statusCode: res.statusCode,
          statusMessage: res.statusMessage || '',
          headers: res.headers || {},
          body: (async function* () {
            if (respU8.length > 0) yield respU8;
          })(),
        };
      }

      const res = await fetch(url, {
        method,
        headers,
        body: bodyBytes ? (bodyBytes as unknown as BodyInit) : undefined,
      });
      const respHeaders: Record<string, string> = {};
      res.headers.forEach((v, k) => {
        respHeaders[k.toLowerCase()] = v;
      });
      const ab = await res.arrayBuffer();
      const respU8 = new Uint8Array(ab);
      return {
        url: res.url || url,
        method,
        statusCode: res.status,
        statusMessage: res.statusText,
        headers: respHeaders,
        body: (async function* () {
          if (respU8.length > 0) yield respU8;
        })(),
      };
    },
  };
}

export async function testGitConnection(config: GitSyncConfig): Promise<{ ok: boolean; message: string }> {
  if (!config.repoUrl.trim()) {
    return { ok: false, message: 'Repository URL is empty' };
  }
  const platform = detectPlatform();

  if (platform === 'linux') {
    const res = await fetch(`${getDesktopApiBase()}/api/git/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repoUrl: config.repoUrl.trim(),
        branch: config.branch.trim() || 'main',
        username: config.username.trim(),
        token: config.token.trim(),
      }),
    });
    const data = await res.json();
    return { ok: Boolean(data.ok), message: data.message || (data.ok ? 'Connected' : 'Failed') };
  }

  try {
    const http = createIsomorphicHttpClient(platform === 'android');
    const info = await git.getRemoteInfo({
      http,
      url: config.repoUrl.trim(),
      onAuth: () => ({
        username: config.username.trim() || 'git',
        password: config.token.trim(),
      }),
    });
    const branches = Object.keys(info.refs?.heads || {});
    return {
      ok: true,
      message: branches.length > 0 ? `Connected. Branches: ${branches.join(', ')}` : 'Connected (empty repository)',
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function syncWithGit(
  localDoc: BudgetDocument,
  config: GitSyncConfig,
  deviceId: string
): Promise<GitSyncResult> {
  if (!config.repoUrl.trim()) {
    throw new Error('Git repository URL is required');
  }
  const branch = config.branch.trim() || 'main';
  const filePath = config.filePath.trim() || 'akchadas-ledger.json';
  const platform = detectPlatform();

  if (platform === 'linux') {
    const pullRes = await fetch(`${getDesktopApiBase()}/api/git/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repoUrl: config.repoUrl.trim(),
        branch,
        username: config.username.trim(),
        token: config.token.trim(),
        filePath,
      }),
    });
    const pullData = await pullRes.json();
    if (!pullRes.ok || !pullData.ok) {
      throw new Error(pullData.message || 'Git pull failed');
    }

    let mergedDoc = localDoc;
    let addedCount = 0;
    let updatedCount = 0;

    if (pullData.content && typeof pullData.content === 'string' && pullData.content.trim().length > 0) {
      const remoteDoc = await deserializeDocumentFromSync(pullData.content, config.encryptionPassphrase);
      const merged = mergeBudgetDocuments(localDoc, remoteDoc, deviceId);
      mergedDoc = merged.document;
      addedCount = merged.addedCount;
      updatedCount = merged.updatedCount;
    }

    const contentToPush = await serializeDocumentForSync(mergedDoc, config.encryptionPassphrase);
    const pushRes = await fetch(`${getDesktopApiBase()}/api/git/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repoUrl: config.repoUrl.trim(),
        branch,
        username: config.username.trim(),
        token: config.token.trim(),
        authorName: config.authorName.trim() || 'akchadas',
        authorEmail: config.authorEmail.trim() || 'akchadas@local',
        filePath,
        content: contentToPush,
        commitMessage: `akchadas sync (${deviceId}) @ ${new Date().toISOString()}`,
      }),
    });
    const pushData = await pushRes.json();
    if (!pushRes.ok || !pushData.ok) {
      throw new Error(pushData.message || 'Git push failed');
    }

    return {
      document: mergedDoc,
      addedCount,
      updatedCount,
      pushed: Boolean(pushData.pushed),
      message: pushData.message || 'Synced with Git',
    };
  }

  const fs = new LightningFS('akchadas-git-fs');
  const pfs = fs.promises;
  const dir = '/repo';
  const http = createIsomorphicHttpClient(platform === 'android');
  const onAuth = () => ({
    username: config.username.trim() || 'git',
    password: config.token.trim(),
  });

  const cleanDir = async (path: string) => {
    try {
      const entries = await pfs.readdir(path);
      for (const entry of entries) {
        const full = `${path}/${entry}`;
        const stat = await pfs.lstat(full);
        if (stat.isDirectory()) {
          await cleanDir(full);
          await pfs.rmdir(full);
        } else {
          await pfs.unlink(full);
        }
      }
    } catch {
      // ignore missing
    }
  };
  await cleanDir(dir);
  try {
    await pfs.mkdir(dir);
  } catch {
    // exists
  }

  let remoteHadCommits = true;
  try {
    await git.clone({
      fs,
      http,
      dir,
      url: config.repoUrl.trim(),
      ref: branch,
      singleBranch: true,
      depth: 1,
      onAuth,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.toLowerCase().includes('empty') ||
      msg.toLowerCase().includes('not found') ||
      msg.toLowerCase().includes('could not find')
    ) {
      remoteHadCommits = false;
      await git.init({ fs, dir, defaultBranch: branch });
      await git.addRemote({ fs, dir, remote: 'origin', url: config.repoUrl.trim() });
    } else {
      throw err;
    }
  }

  let mergedDoc = localDoc;
  let addedCount = 0;
  let updatedCount = 0;

  if (remoteHadCommits) {
    try {
      const raw = (await pfs.readFile(`${dir}/${filePath}`, 'utf8')) as string;
      if (raw && raw.trim().length > 0) {
        const remoteDoc = await deserializeDocumentFromSync(raw, config.encryptionPassphrase);
        const merged = mergeBudgetDocuments(localDoc, remoteDoc, deviceId);
        mergedDoc = merged.document;
        addedCount = merged.addedCount;
        updatedCount = merged.updatedCount;
      }
    } catch {
      // missing file
    }
  }

  const contentToPush = await serializeDocumentForSync(mergedDoc, config.encryptionPassphrase);
  await pfs.writeFile(`${dir}/${filePath}`, contentToPush, 'utf8');
  await git.add({ fs, dir, filepath: filePath });

  await git.commit({
    fs,
    dir,
    author: {
      name: config.authorName.trim() || 'akchadas Android',
      email: config.authorEmail.trim() || 'akchadas@local',
    },
    message: `akchadas sync (${deviceId}) @ ${new Date().toISOString()}`,
  });

  await git.push({
    fs,
    http,
    dir,
    remote: 'origin',
    ref: branch,
    onAuth,
  });

  return {
    document: mergedDoc,
    addedCount,
    updatedCount,
    pushed: true,
    message: `Synced via Git (+${addedCount} new, ${updatedCount} updated)`,
  };
}
