// Builds browser-specific copies of the extension into dist/<browser>/ and zips them.
// Usage: node build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const icons = { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' };
const sites = [
  'https://x.com/*',
  'https://twitter.com/*',
  'https://mobile.x.com/*',
  'https://mobile.twitter.com/*',
];

const base = {
  manifest_version: 3,
  name: 'GIF Saver for X',
  short_name: 'GIF Saver',
  version,
  description: 'Adds a save button to GIFs on X (Twitter). Download them as real .gif files or as the original MP4.',
  icons,
  permissions: ['storage'],
  host_permissions: [...sites, 'https://video.twimg.com/*'],
  content_scripts: [
    {
      matches: sites,
      js: ['gif-encoder.js', 'content.js'],
      css: ['content.css'],
      run_at: 'document_idle',
    },
  ],
  action: {
    default_title: 'GIF Saver for X',
    default_popup: 'popup.html',
    default_icon: { 16: icons[16], 32: icons[32], 48: icons[48] },
  },
};

const targets = {
  chrome: {
    ...base,
    background: { service_worker: 'background.js' },
    minimum_chrome_version: '110',
  },
  firefox: {
    ...base,
    background: { scripts: ['background.js'] },
    browser_specific_settings: {
      gecko: {
        id: 'gif-saver-for-x@example.com',
        strict_min_version: '128.0',
        data_collection_permissions: { required: ['none'] },
      },
    },
  },
  safari: {
    ...base,
    background: { service_worker: 'background.js' },
  },
};

fs.rmSync(dist, { recursive: true, force: true });
for (const [name, manifest] of Object.entries(targets)) {
  const out = path.join(dist, name);
  fs.cpSync(src, out, { recursive: true });
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const zip = path.join(dist, `gif-saver-for-x-${name}-${version}.zip`);
  execFileSync('zip', ['-qr', '-X', zip, '.'], { cwd: out });
  console.log(`built ${path.relative(root, out)}  ->  ${path.relative(root, zip)}`);
}
