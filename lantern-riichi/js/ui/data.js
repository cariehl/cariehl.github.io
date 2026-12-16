// Your data (js/backup.js): whether the browser keeps your saves, backup export and import,
// and deleting everything.

import { backupFileName, deleteEverything, isPersisted, loadMeta, makeBackup, readBackup, requestPersist, restoreBackup, saveMeta, summarize } from '../backup.js';
import { btn, coins, el, esc } from './dom.js';
import { ask } from './sheets.js';
import { txt } from '../text.js';

// Whether the browser has promised to keep this site's data (navigator.storage.persisted).
let dataKept = false;
isPersisted().then((v) => { dataKept = v; });
// ask the browser not to clear this site's data, unless it already agreed
export function keepData() {
  if (!dataKept) requestPersist().then((v) => { dataKept = v; });
}

const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const summaryText = (s) => [txt('data.sum.games', { n: s.games }), s.coins === null ? null : coins(s.coins), s.cards ? txt('data.sum.cards', { n: s.cards }) : null, s.inProgress ? txt('data.sum.inProgress') : null].filter((x) => x !== null).join(', ');

// Save a backup file: the share sheet on phones (Files, AirDrop, Drive), a download elsewhere.
async function exportBackup() {
  const name = backupFileName();
  const blob = new Blob([JSON.stringify(makeBackup())], { type: 'application/json' });
  let shared = false;
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: txt('data.shareTitle') });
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
    title: txt('data.import.title'),
    body: txt('data.import.body', { date: esc(fmtDate(res.backup.exported || Date.now())), has: esc(summaryText(res.summary)), now: esc(summaryText(now)) }),
    ok: txt('data.import.ok'), danger: true,
  });
  if (!ok) return;
  if (!restoreBackup(res.backup)) { status.innerHTML = `<b class="neg">${txt('data.import.failed')}</b>`; return; }
  location.reload();
}

// What deleting would lose, in words, for the second confirmation.
function lossText() {
  const s = summarize(makeBackup().data);
  const parts = [];
  if (s.coins !== null) parts.push(txt('data.lose.coins', { coins: coins(s.coins) }));
  if (s.games) parts.push(txt('data.lose.games', { n: s.games }));
  if (s.cards) parts.push(txt('data.lose.cards', { n: s.cards }));
  if (s.inProgress) parts.push(txt('data.lose.inProgress'));
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ${txt('common.and')} ${parts[parts.length - 1]}` : parts[0];
  return list ? txt('data.lose', { list: esc(list) }) : txt('data.lose.default');
}

// Delete everything the game keeps in this browser after two confirmations, then reload so
// the game starts as if for the first time.
async function deleteData() {
  const first = await ask({
    title: txt('data.delete.title'),
    body: txt('data.delete.body'),
    ok: txt('data.delete.ok'), danger: true,
  });
  if (!first) return;
  const second = await ask({
    title: txt('data.delete.sureTitle'),
    body: txt('data.delete.sureBody', { loss: lossText() }),
    ok: txt('data.delete.sureOk'), cancel: txt('data.delete.keep'), danger: true,
  });
  if (!second) return;
  await deleteEverything();
  location.reload();
}

// The Your data section: whether the browser keeps your saves, the last backup, Export,
// Import and Delete my data.
export function dataControls(card) {
  const h = el('h3', 'set-head', txt('data.head'));
  h.appendChild(el('small', '', txt('data.headNote')));
  card.appendChild(h);
  const meta = loadMeta();
  card.appendChild(el('p', 'sub data-note', dataKept
    ? txt('data.kept')
    : txt('data.notKept')));
  const last = el('p', 'sub data-last', meta.lastExport ? txt('data.last', { date: esc(fmtDate(meta.lastExport)) }) : txt('data.never'));
  card.appendChild(last);
  const status = el('div', 'data-status');
  const file = el('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) importBackup(f, status); };
  const btns = el('div', 'sheet-btns data-btns');
  btns.appendChild(btn(txt('data.import'), 'ghost', () => { status.innerHTML = ''; file.click(); }));
  btns.appendChild(btn(txt('data.export'), '', async () => {
    status.innerHTML = '';
    if (await exportBackup()) {
      last.textContent = txt('data.last', { date: fmtDate(new Date().toISOString()) });
    }
  }));
  card.appendChild(file);
  card.appendChild(btns);
  card.appendChild(status);
  // on its own row under the backups, so it is not pressed by mistake for one of them
  const del = el('div', 'sheet-btns data-del-row');
  del.appendChild(btn(txt('data.deleteBtn'), 'danger data-delete', () => { status.innerHTML = ''; deleteData(); }));
  card.appendChild(del);
}
