import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

const directory = 'dist';
const base = new URL(process.argv[2]);
if (!base.pathname.endsWith('/')) base.pathname += '/';

const files = (await readdir(directory, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => relative(directory, join(entry.parentPath, entry.name)));
if (!files.includes('index.html')) throw new Error('Missing dist/index.html');

await Promise.all(files.map(async file => {
  const expected = await readFile(join(directory, file));
  const url = new URL(file === 'index.html' ? './' : file.split('/').map(encodeURIComponent).join('/'), base);
  url.searchParams.set('deploy', process.env.GITHUB_SHA ?? Date.now().toString());

  for (let attempt = 1; attempt <= 7; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (!expected.equals(Buffer.from(await response.arrayBuffer()))) {
        throw new Error('Published content differs from the build');
      }
      return;
    } catch (error) {
      if (attempt === 7) throw new Error(`${file}: ${error.message}`, { cause: error });
      await pause(5000);
    }
  }
}));

console.log(`Verified ${files.length} published files at ${base.href}`);
