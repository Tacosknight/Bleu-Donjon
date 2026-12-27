'use strict';
// Écritures sûres : jamais de fichier à moitié écrit sous son nom définitif.
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Windows refuse de synchroniser un dossier : le renommage y reste atomique, sans cette garantie de plus. */
async function syncDir(fs, dir) {
  let handle;
  try {
    handle = await fs.open(dir, 'r');
    await handle.sync();
  } catch (error) {
    if (!['EPERM', 'EISDIR', 'EINVAL', 'EACCES', 'ENOTSUP', 'EBADF'].includes(error.code)) throw error;
  } finally { await handle?.close(); }
}

/** Un antivirus ou un indexeur peut tenir le fichier un court instant sous Windows. */
async function rename(fs, from, to) {
  for (let attempt = 0; ; attempt++) {
    try { return await fs.rename(from, to); }
    catch (error) {
      if (attempt >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      await wait(20 * 2 ** attempt);
    }
  }
}

async function writeExclusive(fs, file, content) {
  let handle, created = false;
  try {
    handle = await fs.open(file, 'wx', 0o600);
    created = true;
    await handle.writeFile(content);
    await handle.sync();
    await handle.close();
    handle = null;
  } catch (error) {
    if (handle) await handle.close().catch(() => {});
    if (created) await fs.unlink(file).catch(() => {});
    throw error;
  }
}

async function replaceFile(fs, file, content) {
  const temp = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);
  await writeExclusive(fs, temp, content);
  try { await rename(fs, temp, file); }
  catch (error) { await fs.unlink(temp).catch(() => {}); throw error; }
  await syncDir(fs, path.dirname(file));
}

module.exports = { syncDir, rename, writeExclusive, replaceFile };
