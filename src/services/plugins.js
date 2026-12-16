const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../../config');

// Small plugin system: each plugin is a folder under the plugins directory
// with a manifest.json and an index.js exporting hook functions.
// Hooks: onDownloadComplete({ title, url, platform, file, media }),
// onSummary({ title, url, summary }). A manifest may carry a `signature`
// (HMAC-SHA256 of the index.js file with PLUGIN_SECRET); unsigned plugins
// load only when PLUGINS_ALLOW_UNSIGNED=1. Two built-in plugins ship in
// plugins/ (webhook notifier + organize-by-platform) and load the same way.
let loaded = [];
let loadError = '';

function pluginsDir() {
  if (config.pluginsDir) return config.pluginsDir;
  return path.join(process.cwd(), 'plugins');
}

function verifySignature(dir, manifest) {
  if (!manifest.signature) return false;
  if (!config.pluginSecret) return false;
  const indexFile = path.join(dir, 'index.js');
  if (!fs.existsSync(indexFile)) return false;
  const hmac = crypto.createHmac('sha256', config.pluginSecret);
  hmac.update(fs.readFileSync(indexFile));
  const expected = hmac.digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(manifest.signature)));
  } catch {
    return false;
  }
}

function loadPlugins() {
  loaded = [];
  loadError = '';
  const dir = pluginsDir();
  if (!fs.existsSync(dir)) return loaded;
  for (const name of fs.readdirSync(dir)) {
    const folder = path.join(dir, name);
    if (!fs.statSync(folder).isDirectory()) continue;
    const manifestPath = path.join(folder, 'manifest.json');
    const indexPath = path.join(folder, 'index.js');
    if (!fs.existsSync(manifestPath) || !fs.existsSync(indexPath)) continue;
    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      loadError += `Plugin ${name}: bad manifest. `;
      continue;
    }
    if (!manifest.name || !manifest.version) {
      loadError += `Plugin ${name}: manifest needs name + version. `;
      continue;
    }
    const signed = verifySignature(folder, manifest);
    // Plugins shipped in the repo's own plugins/ folder are part of the
    // reviewed codebase and load without a signature. A custom PLUGINS_DIR
    // is untrusted: there, unsigned plugins need PLUGINS_ALLOW_UNSIGNED=1
    // or a PLUGIN_SECRET signature.
    const isBuiltinDir = !config.pluginsDir;
    if (!signed && !isBuiltinDir && !config.pluginsAllowUnsigned) {
      loadError += `Plugin ${name}: unsigned — set PLUGINS_ALLOW_UNSIGNED=1 or sign it with PLUGIN_SECRET. `;
      continue;
    }
    try {
      delete require.cache[require.resolve(indexPath)];
      const mod = require(indexPath);
      loaded.push({ name: manifest.name, version: manifest.version, description: manifest.description || '', signed, hooks: mod || {} });
    } catch (err) {
      loadError += `Plugin ${name}: failed to load (${err.message}). `;
    }
  }
  return loaded;
}

async function runHook(hook, payload) {
  const results = [];
  for (const p of loaded) {
    const fn = p.hooks && typeof p.hooks[hook] === 'function' ? p.hooks[hook] : null;
    if (!fn) continue;
    try {
      const r = await fn(payload);
      results.push({ plugin: p.name, ok: true, result: r === undefined ? null : r });
    } catch (err) {
      results.push({ plugin: p.name, ok: false, error: err.message });
    }
  }
  return results;
}

function list() {
  return loaded.map(p => ({ name: p.name, version: p.version, description: p.description, signed: p.signed, hooks: Object.keys(p.hooks || {}).filter(k => typeof p.hooks[k] === 'function') }));
}

module.exports = { loadPlugins, runHook, list, pluginsDir, get loadError() { return loadError; } };
