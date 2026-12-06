// Your data (js/backup.js): whether the browser keeps your saves, and backup export and import.

import { backupFileName, isPersisted, loadMeta, makeBackup, readBackup, requestPersist, restoreBackup, saveMeta, summarize } from '../backup.js';
import { btn, coins, el, esc } from './dom.js';
import { ask } from './sheets.js';

// Whether the browser has promised to keep this site's data (navigator.storage.persisted).
let dataKept = false;
isPersisted().then((v) => { dataKept = v; });
// ask the browser not to clear this site's data, unless it already agreed
export function keepData() {
  if (!dataKept) requestPersist().then((v) => { dataKept = v; });
}

const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const summaryText = (s) => `${s.games} game${s.games === 1 ? '' : 's'}${s.coins === null ? '' : `, ${coins(s.coins)}`}${s.cards ? `, ${s.cards} card${s.cards === 1 ? '' : 's'} you typed in` : ''}${s.inProgress ? ', a game in progress' : ''}`;

// Save a backup file: the share sheet on phones (Files, AirDrop, Drive), a download elsewhere.
async function exportBackup() {
  const name = backupFileName();
  const blob = new Blob([JSON.stringify(makeBackup())], { type: 'application/json' });
  let shared = false;
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Lantern Mahjong backup' });
      shared = true;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return false; // closed the share sheet
  }
  if (!shared) {
    const url = URL.createObjectURL(blob);
    const a = el('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  saveMeta({ ...loadMeta(), lastExport: new Date().toISOString() });
  keepData();
  return true;
}

// Read a backup file and, once you confirm, replace everything saved here with it.
async function importBackup(file, status) {
  const res = readBackup(await file.text());
  if (res.error) { status.innerHTML = `<b class="neg">${esc(res.error)}</b>`; return; }
  const now = summarize(makeBackup().data);
  const ok = await ask({
    title: 'Replace your saved data?',
    body: `The backup from ${esc(fmtDate(res.backup.exported || Date.now()))} has ${esc(summaryText(res.summary))}. It replaces everything saved in this browser now (${esc(summaryText(now))}).`,
    ok: 'Replace', danger: true,
  });
  if (!ok) return;
  if (!restoreBackup(res.backup)) { status.innerHTML = '<b class="neg">This browser wouldn’t store the backup (it may be out of space). Nothing was changed.</b>'; return; }
  location.reload();
}

// The Your data section: whether the browser keeps your saves, the last backup, Export and Import.
export function dataControls(card) {
  const h = el('h3', 'set-head', 'Your data');
  h.appendChild(el('small', '', 'Back up your games, coins, cards and settings.'));
  card.appendChild(h);
  const meta = loadMeta();
  card.appendChild(el('p', 'sub data-note', dataKept
    ? 'Your browser has agreed to keep everything saved here. A backup still lets you move to another device.'
    : 'Everything is saved only in this browser, and browsers can clear it. Safari does this after 7 days without a visit. Export a backup to keep your data safe or to move it to another device. On iPhone and iPad, the Home Screen app keeps its own data, so export a backup here and import it there.'));
  const last = el('p', 'sub data-last', meta.lastExport ? `Last backup: ${esc(fmtDate(meta.lastExport))}` : 'You haven’t made a backup yet.');
  card.appendChild(last);
  const status = el('div', 'data-status');
  const file = el('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) importBackup(f, status); };
  const btns = el('div', 'sheet-btns data-btns');
  btns.appendChild(btn('Import backup', 'ghost', () => { status.innerHTML = ''; file.click(); }));
  btns.appendChild(btn('Export backup', '', async () => {
    status.innerHTML = '';
    if (await exportBackup()) {
      last.textContent = `Last backup: ${fmtDate(new Date().toISOString())}`;
    }
  }));
  card.appendChild(file);
  card.appendChild(btns);
  card.appendChild(status);
}
