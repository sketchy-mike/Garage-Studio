// Garage Studio: the app's own interface. A dashboard with a sidebar over the engine's local API
// (docs/API.md): open a save from this PC or the PS5, edit it section by section, then save and send it back.
// Sections this interface doesn't have yet open in the classic editor (classic.html), which shares the open save.
'use strict';
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
  const nf = new Intl.NumberFormat('en-US');
  const money = v => '$' + nf.format(v ?? 0);
  const ERR = window.PLE_ERRORS || {};
  const ART = window.SG_ART || {vehicles: {}};
  const DESK = () => window.pywebview && window.pywebview.api;
  const AUTOSAVE = 'sdimg_sce_sdmemory';
  // the pages of ple/more.js (Predatuh: the classic editor's tools ported over), which plug in here
  const MORE = () => window.PLE_MORE || {};

  // what each job stage means, and the stages of each kind of job in order
  const STAGE = {
    starting: 'Starting', pair_waiting_console: 'Waiting for the PS5', pair_reading: 'Reading the pairing request', paired: 'Paired',
    connecting: 'Connecting to your PS5', key_retry: 'The key service was slow, trying again', need_power: 'Press the PS5 power button',
    key_rate_wait: 'GarlicSaves is busy, waiting a moment', key_gate: 'Waiting for GarlicSaves before the PS5 step', reading_list: 'Reading the save list', choose_account: 'Choose the PS5 account',
    downloading: 'Downloading your saves', decrypting: 'Decrypting your saves', ready: 'Your saves are ready to edit',
    patching: 'Applying your edits', encrypting: 'Encrypting the edited save', importing: 'Getting the save ready',
    repacking: 'Re-packing the save', local_saved: 'Saved on this PC', recover_check: 'Checking the file',
    ready_to_upload: 'Saved, ready to download', preparing: 'Preparing the transfer', resigning: 'Signing for the other account',
    resign_check: 'Checking the copy', waiting_receipts: 'Waiting for the last files', waiting_console: 'Waiting for Data Transfer on the PS5',
    console_connected: 'PS5 connected, keep the app open', transferring: 'Sending your save', uploaded: 'Your save is back on the PS5',
    enc_preparing: 'Preparing the save', enc_checking: 'Checking the encrypted save', enc_exported: 'Encrypted, ready to download',
    key_queue_wait: 'Waiting in the GarlicSaves queue', line_wait: 'Waiting in line for GarlicSaves', pair_key_retry: 'Select Save Garage Pairing on the PS5 again',
    send_ready: 'Your save is ready to send', enc_decrypting: 'Decrypting your save', enc_opened: 'Your save is ready to edit'};
  const STAGES = {pair: ['pair_waiting_console', 'pair_reading', 'paired'], download: ['connecting', 'need_power', 'reading_list', 'downloading', 'decrypting', 'ready'],
    patch: ['patching', 'encrypting', 'importing', 'ready_to_upload'], upload: ['preparing', 'waiting_console', 'console_connected', 'transferring', 'uploaded'],
    restore: ['starting'], recover: ['recover_check', 'encrypting', 'importing', 'ready_to_upload'],
    'enc-export': ['enc_preparing', 'encrypting', 'enc_checking', 'enc_exported'], 'send-prep': ['encrypting', 'preparing', 'send_ready'],
    'enc-open': ['enc_decrypting', 'enc_checking', 'enc_opened']};
  const STAGE_AT = {key_retry: 'connecting', key_rate_wait: 'connecting', key_queue_wait: 'connecting', key_gate: 'connecting', pair_key_retry: 'pair_waiting_console', choose_account: 'reading_list', resigning: 'preparing', resign_check: 'preparing', waiting_receipts: 'transferring', local_saved: 'ready_to_upload'};
  // what to do on the PS5 while a stage waits for it
  const STAGE_HELP = {
    pair_waiting_console: 'On the PS5 open Settings → System → System Software → Data Transfer within 5 minutes, and pick this PC. (Your PS5 lists it as “Save Garage Pairing”.)',
    need_power: 'When the PS5 asks, press its power button once (a short press).',
    waiting_console: 'First delete GTA VI’s saved data on the PS5 (it can’t receive a save it already has). Then open Settings → System → System Software → Data Transfer on the PS5 and pick this PC (listed as “Save Garage”).',
    console_connected: 'The PS5 is connected. Keep this app open until it says your save is back.',
    choose_account: 'More than one PS5 account has a GTA VI save. Pick the one you play on.',
    pair_key_retry: 'On the PS5, select Save Garage Pairing again. This app keeps listening.',
    key_queue_wait: 'GarlicSaves has a queue right now. This waits its turn (up to 30 minutes); Cancel stops it. Don’t delete anything on the PS5 while it waits.'};
  const MONEY_NAME = x => ({bank: 'Bank account', pending: 'BuckMe pending deposits', savings: 'Family Savings', stash: 'Bed stash', cash: 'Cash, ' + (x.inv === 0 ? 'Lucia' : 'Jason')})[x.kind] || x.kind;
  const MONEY_HELP = x => ({bank: `The bank's own money boxes hold up to ${money(x.max)} at this point in the story. Shops can spend all of it.`,
    savings: `Up to ${money(x.max)}.`, stash: `Cash in the safehouse bed stash, up to ${money(x.max)}. Experimental.`,
    pending: `Deposits BuckMe pays in bit by bit, up to ${money(x.max)}. Experimental.`, cash: `Up to ${money(x.max)}, the size of the wallet.`})[x.kind] || '';
  const WHO = inv => inv === 0 ? 'Lucia' : inv === 1 ? 'Jason' : 'Inventory ' + inv;
  const WHO_TONE = inv => inv === 0 ? 'purple' : 'cyan';

  // ---- state
  let ST = null;
  const S = {route: 'home', file: null, garage: {}, garageWait: {}, sel: null, consoles: null, finding: false, ip: '',
    lib: null, backups: null, backupSlots: {}, history: null, upd: null, info: null, addQ: '', jobSeen: 0, busy: false, lastJob: null,
    donors: null, donorsWait: false, cp: {from: null, to: null, minus: 'auto', also: null, rare: 10}};

  async function api(path, opts = {}) {
    const o = {method: opts.method || (opts.raw || opts.body !== undefined ? 'POST' : 'GET'), headers: {}};
    if (opts.raw) { o.body = opts.raw; o.headers['Content-Type'] = 'application/octet-stream'; }
    else if (o.method === 'POST') { o.body = JSON.stringify(opts.body ?? {}); o.headers['Content-Type'] = 'application/json'; }
    const r = await fetch(path, o);
    let j = null;
    try { j = await r.json(); } catch { /* not JSON */ }
    if (!r.ok) { const e = new Error(j?.detail || j?.error || `HTTP ${r.status}`); e.code = j?.error; e.detail = j?.detail; e.status = r.status; throw e; }
    return j;
  }
  // a detail the engine wrote out for the player says more than the code's stock line (Predatuh: enc_no_export's reasons)
  const errText = e => (e?.code === 'enc_no_export' && e?.detail && e.detail.length > 30 ? e.detail : null) || (e?.code && (ERR[e.code] || XBOX_ERR[e.code])) || e?.detail || e?.message || String(e);
  // XBOX (1.2.0): the classic Xbox page's own error lines (ui/xbox-download.js, LotteWS's Xbox cloud workflow, GPL v3)
  const XBOX_ERR = {
    xbox_windows_required:'Xbox cloud saves need Windows and the Xbox app.',
    xbox_game_missing:'Garage Studio hasn’t checked an Xbox account for GTA VI yet. On Home choose Check my Xbox account, then Use this account.',
    xbox_game_not_played:'GTA VI isn’t in this Xbox account’s game history, and its cloud has no GTA VI saves. Check that the Xbox app is signed in to the account you play GTA VI on, then choose Check Xbox account again. Downloads you already made stay on this PC.',
    xbox_not_connected:'Confirm your Xbox account first.',
    xbox_no_download:'Download Xbox saves first.',
    xbox_no_story_saves:'No editable GTA VI story saves were found in this download.',
    xbox_save_file_missing:'One of this download’s save files is missing from your computer, so that save couldn’t be opened. Nothing was sent, and no save was changed. Download your Xbox saves again, then try again. If it keeps happening, check whether your antivirus is removing files from the download.',
    xbox_keys_missing:'Download the format keys before opening or sending a story save.',
    xbox_only_story_saves:'Only recognised GTA VI story saves can be sent from this editor.',
    xbox_slot_mismatch:'A save in the editable folder belongs to another slot. Use Open a save from this computer instead: it makes the save fit the slot you choose.',
    xbox_no_such_slot:'That slot isn’t in this download any more. Download Xbox saves again.',
    xbox_no_such_save:'Choose a save from the file first.',
    xbox_no_restore:'There is no verified pre-upload backup to restore.',
    xbox_no_such_backup:'That backup isn’t on this PC any more. Its list is read again now: choose the saves again.',
    xbox_backup_other_account:'That backup is of another Xbox account. Sign in with that account to put its saves back.',
    xbox_readback_failed:'Cloud readback verification failed.',
    xbox_no_changes:'Nothing to send yet: you haven’t changed anything in this download. Open the editor, make your edits, choose Save edits to this save, then Send to Xbox.',
    xbox_sent_already:'Nothing new to send: your Xbox has these edits already. Start GTA VI on the Xbox to load them, or make more edits first.',
    xbox_confirm_needed:'Confirm the send first.',
    xbox_cloud_failed:'The Xbox cloud step failed. Check that the Xbox app is signed in, close and reopen Garage Studio, then try again. If it fails again, restart the PC. Show details says what went wrong.',
    xbox_folder_failed:'The backup directory could not be selected.',
    xbox_open_folder_failed:'Garage Studio couldn’t open the download folder. Download your Xbox saves again, then try again.',
    xbox_app_not_found:'Windows couldn’t find the Xbox app for your Windows account. Install or update the Xbox app and Gaming Services from the Microsoft Store, restart the PC, open the Xbox app once and sign in, then try again.',
    xbox_app_missing:'The Xbox app isn’t installed for your Windows account. Install it from the Microsoft Store, open it once and sign in, then try again.',
    xbox_helper_failed:'The Xbox app is installed, but Garage Studio’s helper couldn’t start inside it. Security software or a Windows policy most likely blocked it. Allow Garage Studio in your antivirus or security app, or start Garage Studio once with Run as administrator, then try again.',
    xbox_gaming_services:'The Xbox app’s sign-in parts are missing or out of date. Update the Xbox app and Gaming Services in the Microsoft Store, restart the PC, then try again.',
    xbox_signed_out:'No account is signed in to the Xbox app. Open the Xbox app, sign in with the account that plays GTA VI, then try again.',
    xbox_account_changed:'The Xbox app is now signed in to a different account. Go back to Sign in and start again.',
    xbox_broker_timeout:'The Xbox app didn’t answer in time. Open the Xbox app, check that you’re signed in, then try again.',
    xbox_broker_failed:'The Xbox app couldn’t sign you in for Garage Studio. Open the Xbox app, sign out and back in, then try again.',
    xbox_profile_check_failed:'The Xbox app is signed in, but Xbox Live didn’t accept its sign-in for Garage Studio. Open the Xbox app, sign out, sign back in with the account that plays GTA VI, check that Windows sets the time automatically, restart the PC, then try again. If it still fails, Xbox Live may be having problems: wait an hour, then try again.',
    xbox_broker_closed:'The link to the Xbox app on this PC kept stopping, even when Garage Studio started it again. Open the Xbox app, check that you’re signed in, then try again.',
    xbox_signin_expired:'The Xbox app’s sign-in ran out, and it didn’t give a new one when Garage Studio asked. Open the Xbox app, sign out and back in, then try again.',
    xbox_cloud_denied:'Xbox cloud storage refused this account. Check that it’s the account that owns and plays GTA VI, then sign in again.',
    xbox_cloud_not_found:'Xbox cloud storage has no GTA VI saves for this account yet. On your Xbox, start GTA VI while online and save once, go to Home and wait a minute, then choose Check Xbox account again. Downloads you already made stay on this PC.',
    xbox_cloud_changed:'The cloud save changed after you downloaded it. Download it again, redo your edits, then send.',
    xbox_save_not_in_cloud:'This save isn’t in your Xbox cloud any more: it may have been deleted on the Xbox, or this download is older than your saves there. Nothing was sent, and no save was changed. Download your Xbox saves again, make your edits on the new download, then send.',
    xbox_save_ambiguous:'Xbox cloud storage lists this save more than once, so Garage Studio can’t tell which one your Xbox uses. Nothing was sent, and no save was changed. Close GTA VI on your Xbox, wait a few minutes, download your Xbox saves again, then send.',
    xbox_service_busy:'Xbox cloud storage is busy or down right now. Wait a few minutes, then try again.',
    xbox_network:'Garage Studio couldn’t open a connection to Xbox cloud storage from this computer, even after trying again. Check that this computer is online, turn off a VPN or proxy, allow Garage Studio in your firewall or antivirus, then try again.',
    xbox_connection_dropped:'The connection to Xbox cloud storage kept breaking off part way, even on a new connection each time. Wait a minute, then try again.',
    xbox_cloud_locked:'Another device is using this save right now. Close GTA VI on your Xbox (and any PC running it). If it stays locked, start GTA VI once on the Xbox and quit it properly, send to another slot, or wait 10 minutes, then send again.',
    xbox_cloud_timeout:'Xbox cloud storage didn’t answer in time. Wait a minute, use a cable or a stronger Wi-Fi signal if you can, then try again.',
    xbox_windows_arm:'The Xbox app’s sign-in didn’t start for Garage Studio on this Windows on ARM PC. Install the latest Windows updates, update the Xbox app and Gaming Services in the Microsoft Store, restart the PC, then try again. If it still fails, use a PC with an Intel or AMD processor.'
  }

  function toast(msg, tone = 'cyan', ms = 4500) {
    for (const o of [...($('#toast')?.children || [])]) if (o.textContent === msg) o.remove();
    const t = document.createElement('div');
    t.className = 't ' + tone; t.textContent = msg; $('#toast').append(t);
    setTimeout(() => t.remove(), ms);
  }
  async function act(fn, okMsg) {
    try { const r = await fn(); if (okMsg) toast(okMsg, 'green'); await poll(); return r; }
    catch (e) { toast(errText(e), 'red', 8000); await poll(); return null; }
  }

  // ---- edits not saved yet: per save file, kept in this browser storage for the open download
  const DKEY = () => 'ple-draft:' + (ST?.draftSession || ST?.selectionId || 'none');
  let DRAFT = {};
  function loadDraft() { try { DRAFT = JSON.parse(localStorage.getItem(DKEY()) || '{}') || {}; } catch { DRAFT = {}; } countEdits(true); }
  function saveDraft() { try { localStorage.setItem(DKEY(), JSON.stringify(DRAFT)); } catch { /* storage off */ } countEdits(); }
  // BUILDS MADE (1.2.1, Dec 14, Tanner: "everytime someone edits a car at all count it as a build. they dont have to be
  // uploaded or saved to a game"): the first edit of each car (Tuning, Mod shop, Garage: parts, upgrades, plates, phone
  // names; cars being added and Build mode too) counts once in this run of the app, with only its model, for the owner's
  // Admin page (engine community.count_build; nothing when counting is off in Settings). Edits restored from an earlier
  // run were counted then: loadDraft marks them without sending.
  const COUNTED = new Set();
  function countEdits(seed) {
    for (const [file, d] of Object.entries(DRAFT)) {
      const g = d?.garage; if (!g) continue;
      const keys = new Set(['swap', 'mods', 'upgrades', 'parts', 'plates', 'names', 'bp', 'finish', 'owners', 'specs', 'sirens', 'cond'].flatMap(k => Object.keys(g[k] || {})));
      for (const k of keys) {
        const id = file + '|' + k;
        if (COUNTED.has(id)) continue;
        if (seed) { COUNTED.add(id); continue; }
        const v = carOf(file, k);
        if (!v) continue;                     // its car isn't read yet: counted on a later edit
        COUNTED.add(id);
        api('/api/community/count-build', {body: {model: v.label || ''}}).catch(() => {});
      }
    }
  }
  function draft(file) {
    const d = DRAFT[file] ||= {};
    d.money ||= {}; d.ammo ||= {}; d.items ||= {}; d.outfitEditor ||= {}; d.removeClothing ||= {}; d.naked ||= []; d.x ||= {};
    d.garage ||= {}; const g = d.garage;
    g.add ||= []; g.plates ||= {}; g.upgrades ||= {}; g.mods ||= {}; g.untrack ||= {}; g.parts ||= {}; g.own ||= {}; g.swap ||= {}; g.reset ||= {}; g.shared ||= []; g.names ||= {}; g.force ||= {};
    g.bp ||= {}; g.finish ||= {}; g.owners ||= {}; g.specs ||= {}; g.sirens ||= {}; g.cond ||= {}; g.trunks ||= {};   // 1.2.2 car extras
    return d;
  }
  // Every save rebuilds the save from the download with the WHOLE list of edits (engine: patch applies to the original),
  // so the list stays after saving; _saved remembers what was saved last, and only a difference counts as unsaved.
  const plainDraft = file => { const d = draft(file); const {_saved, _savedDraft, ...rest} = d; return JSON.parse(JSON.stringify(rest)); };
  const sigOf = file => JSON.stringify((({slot, selectionId, ...e}) => e)(patchBody(file)));
  const EMPTY_SIG = '{}';
  function isDirty(file) { const d = DRAFT[file]; if (!d) return false; return sigOf(file) !== (d._saved ?? EMPTY_SIG); }
  function draftCount(file) {
    const d = DRAFT[file]; if (!d) return 0;
    const g = d.garage || {};
    return Object.keys(d.money || {}).length + Object.keys(d.ammo || {}).length + (d.removeClothing?.all?.length || 0) + (d.naked?.length || 0) + Object.values(d.outfitEditor || {}).reduce((a, x) => a + Object.keys(x?.slots || {}).length, 0) + (g.add || []).length + (g.shared || []).length + Object.keys(g.names || {}).length + Object.keys(g.plates || {}).length + Object.keys(g.own || {}).length + Object.keys(g.reset || {}).length + Object.values(g.swap || {}).reduce((a, x) => a + Object.keys(x).length, 0)
      + Object.values(g.upgrades || {}).reduce((n, a) => n + a.length, 0) + Object.values(g.mods || {}).reduce((n, m) => n + Object.keys(m).length, 0)
      + Object.keys(g.untrack || {}).length + Object.values(g.parts || {}).reduce((n, x) => n + (x.add || []).length, 0) + cxCount(g)
      + (MORE().count ? MORE().count(d.x || {}) : 0);
  }
  const totalDraft = () => (ST?.slots || []).reduce((n, s) => n + (isDirty(s.file) ? Math.max(1, draftCount(s.file)) : 0), 0);
  function clearDraft(file) { delete DRAFT[file]; saveDraft(); }

  // ---- the open save
  const slots = () => ST?.slots || [];
  // BUILD MODE (Dec 12): with no save open the Cars pages work on cars picked to build, kept as My Builds (no save written)
  const CAR_ROUTES = ['garage', 'mods', 'tune', 'addcar', 'showroom'];
  const WB_SLOT = {file: '__workbench__', subtitle: 'Build mode (no save open)', workbench: true};
  const slot = () => slots().find(s => s.file === S.file) || slots()[0] || (!slots().length && CAR_ROUTES.includes(S.route) ? WB_SLOT : null);
  const hasSave = () => slots().length > 0;
  const jobRunning = () => ST?.job?.status === 'running';
  const slotName = s => s ? (s.subtitle || (s.file === AUTOSAVE ? 'Autosave' : s.file.replace('sdimg_SAVEDATA', ''))) : '';

  // ---- polling
  let lastSel = null, pollTimer = null;
  async function poll() {
    try { ST = await api('/api/state'); }
    catch (e) { if (e.status === 403) { $('#view').innerHTML = '<div class="page"><h1 class="sign neon red">Closed</h1><p class="lead">Start the app again.</p></div>'; } return; }
    if (ST.selectionId !== lastSel) {                  // something else is open: its drafts, a fresh garage
      lastSel = ST.selectionId; loadDraft(); S.garage = {}; S.garageWait = {};
      if (!slots().some(s => s.file === S.file)) S.file = slots()[0]?.file || null;
    }
    const j = ST.job;
    if (S.jobSeen === 0 && j) S.jobSeen = j.status === 'running' ? -1 : j.id;   // a job that ended before this page opened: no message
    if (j && j.id !== S.jobSeen && j.status !== 'running' && j.status !== 'idle') {   // a job just ended
      S.jobSeen = j.id;
      if (j.status === 'done' && j.kind === 'patch' && S.lastJob?.kind === 'patch') { const d = draft(S.lastJob.file); d._saved = S.lastJob.sig; d._savedDraft = S.lastJob.snap; saveDraft(); toast('Edits saved.', 'green'); }
      if (j.status === 'done' && j.kind === 'restore') { DRAFT = {}; saveDraft(); toast('The originals are back.', 'green'); }
      if (j.status === 'done' && j.kind === 'download') { S.garage = {};
        if (S.ret) { S.ret.useOld = false; S.ret.dl = null; loadLists().then(() => { if (S.ret) S.ret.dl = (S.history?.sessions || [])[0] || null; });
          location.hash = '#/save'; toast('Your saves are downloaded. Now choose the save your file replaces.', 'green', 9000); }
        else toast('Your saves are downloaded and ready to edit.', 'green'); }
      if (j.status === 'done' && j.kind === 'upload') { S.sendDeleted = false; toast('Your save is back on the PS5.', 'green', 9000); }
      if (j.status === 'done' && j.kind === 'recover' && S.ret) { S.ret = null; S.retTo = null; S.garage = {}; toast('Your file is in that save now. Send it back to the PS5 below.', 'green', 9000); }
      if (j.status === 'error') toast(GS_SIDE.includes(j.error?.code) ? 'GarlicSaves isn’t working right now. It isn’t you or the app: more on the page.' : errText(j.error), 'red', 9000);
    }
    render();
  }
  function startPolling() { clearInterval(pollTimer); pollTimer = setInterval(poll, 1000); }

  // ---- routing
  // GARAGE FIRST (Dec 11): the car pages come first, with their own icons; the rest of the save under "Your save"
  const ROUTES = [
    ['home','Home','cyan',false], ['tutorial','Help','cyan',false],
    ['garage','My garages','cyan',true], ['addcar','Vehicle catalog','cyan',true],
    ['mods','Customization studio','cyan',true], ['tune','Wheel & suspension tuning','cyan',true],
    ['parts','Copy parts','cyan',true], ['garagex','Garage management','cyan',true],
    ['showroom','Showroom','cyan',true], ['save','Save to console','cyan',true]];
  // DISCORD (Dec 15): the editor's Discord server, under Home in the left menu and on the pop-ups when the app opens
  const DISCORD_URL = 'https://discord.gg/JvdXExeV5';
  const discordBtn = (label = 'Join the Discord', cls = 'btn small') => `<button class="${cls}" data-act="open" data-url="${DISCORD_URL}">${label}</button>`;
  const NAV_ICON = {home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
    discord: '<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/>',
    opensave: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1"/><path d="M3 7v11a2 2 0 0 0 2 2h13l3-9H7l-3 9"/>',
    tutorial: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.6"/><path d="M12 16.8v.2"/>',
    garage: '<path d="M3 21V9l9-5 9 5v12"/><path d="M6 21v-8h12v8"/><path d="M6 16.5h12"/>',
    mods: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
    tune: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    addcar: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    showroom: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    parts: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    garagex: '<path d="M3 16v-3l2.2-5.2A2 2 0 0 1 7 6.5h10a2 2 0 0 1 1.8 1.3L21 13v3"/><path d="M3 16h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>',
    post: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 20h16"/>',
    save: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>'};
  const navSvg = (id, z) => `<svg aria-hidden="true" width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${NAV_ICON[id] || ''}</svg>`;
  function route() { const r = (location.hash.replace(/^#\/?/, '') || 'home').split('/')[0]; return r; }
  window.addEventListener('hashchange', () => { S.route = route(); render(true); });

  // ---- rendering
  let lastHtml = '', lastRoute = null;
  const SCROLLERS = '.parts, .mx-parts, .mini-row, .wd-rows, .cars, .list, .modal-body, .mo-list, .mx-slots, .mx-browser';
  function render(force) {
    if (!ST) return;
    renderSide(); renderTop();
    const r = S.route;
    if (!ROUTES.some(x => x[0] === r) && !['settings','credits'].includes(r)) { location.hash = '#/home'; return; }
    const needSave = ROUTES.find(x => x[0] === r)?.[3];
    const views = {home: viewHome, overview: viewOverview, money: viewMoney, ammo: viewAmmo, garage: viewGarage, addcar: viewAddCar, mods: viewMods, tune: viewTune, parts: viewParts, wardrobe: viewWardrobe, tools: viewTools,
      save: viewSave, settings: viewSettings, credits: viewCredits, admin: viewAdmin, tutorial: viewTutorial, showroom: () => viewAddCar({showroom: true}), ...(MORE().views || {})};
    const html = (needSave && !hasSave() && !CAR_ROUTES.includes(r)) ? viewNoSave() : (needSave && r !== 'save' && hasSave() && waitingDecrypt(slot())) ? viewDecrypting(slot()) : (views[r] || viewHome)();
    if (r === 'save' && ST) sendAuto();
    const v = $('#view');
    // keep what the user is typing: only replace the page when it changed and no field in it has focus with an edit
    if (force || html !== lastHtml) {
      const a = document.activeElement;
      if (!force && a && v.contains(a) && a.matches('input, select') && a.dataset.keep !== undefined) return;
      // the page keeps its place (and so do the lists that scroll on their own, such as the parts lists) unless it's a
      // different page: a tick, a pick or a save no longer jumps to the top
      const newPage = S.route !== lastRoute; lastRoute = S.route;
      const y = v.scrollTop, inner = newPage ? [] : [...v.querySelectorAll(SCROLLERS)].map(e => [e.scrollTop, e.scrollLeft]);
      v.innerHTML = html; lastHtml = html; v.scrollTop = newPage ? 0 : y;
      if (!newPage) [...v.querySelectorAll(SCROLLERS)].forEach((e, i) => { if (inner[i]) { e.scrollTop = inner[i][0]; e.scrollLeft = inner[i][1]; } });
      m3Attach();
      M3S?.observePics?.(v);
      if (a?.id && !force) { const n = document.getElementById(a.id); if (n) { n.focus(); if (n.setSelectionRange && a.selectionStart != null) try { n.setSelectionRange(a.selectionStart, a.selectionEnd); } catch {} } }
    }
  }
  function renderSide() {
    const on = S.route;
    const nav = ROUTES.map(([id, label, tone, need]) => {
      const count = id === 'save' ? totalDraft() : 0, ic = NAV_ICON[id];
      const after = id === 'tutorial' ? `<a class="nav-link green carnav side-open" role="button" tabindex="0" data-act="side-open" title="Open a decrypted save file (SARC0001…SARC0010 or memory.dat)"><span class="nic">${navSvg('opensave', 20)}</span>Open save</a>` : '';
      return `${id === 'garage' ? '<div class="nav-title">Cars</div>' : id === 'overview' ? '<div class="nav-title">Your save</div>' : ''}<a class="nav-link ${tone}${ic ? ' carnav' : ''}${on === id ? ' on' : ''}${need && !hasSave() && !CAR_ROUTES.includes(id) ? ' off' : ''}" href="#/${id}">${ic ? `<span class="nic">${navSvg(id, 20)}</span>` : '<span class="dot"></span>'}${label}${count ? `<span class="count">${count}</span>` : ''}</a>${after}`;
    }).join('');
    if ($('#nav').innerHTML !== nav) $('#nav').innerHTML = nav;
    // DEV COPY (Dec 13): the project folder run next to the copy installed from GitHub; its own sign under BETA
    if (ST?.devCopy && !$('#dev-sign')) { $('.logo')?.insertAdjacentHTML('beforeend', '<span class="dev-sign" id="dev-sign" title="Your project folder, run from source with its own data folder">DEV COPY</span>'); document.title = '[DEV] ' + document.title.replace(/^\[DEV\] /, ''); }
    // ADMIN (Dec 12): the owner's Admin page (admin key saved on this PC) or a mod's Mod tools (mod key)
    const staff = S.cs?.admin ? 'Admin' : S.cs?.mod ? 'Mod tools' : '';
    let al = $('#admin-link');
    if (staff && !al) { $('.side-foot')?.insertAdjacentHTML('afterbegin', '<a class="nav-link small" href="#/admin" data-nav="admin" id="admin-link"><span class="dot"></span><span class="lbl"></span></a>'); al = $('#admin-link'); }
    if (al) { al.hidden = !staff; const l = al.querySelector('.lbl'); if (l.textContent !== staff) l.textContent = staff; }
    $$('.side-foot .nav-link').forEach(a => a.classList.toggle('on', a.dataset.nav === on));
    $$('.side-foot .nav-link').forEach(a => a.classList.add(a.dataset.nav === 'settings' ? 'yellow' : a.dataset.nav === 'admin' ? 'pink' : 'purple'));
    const ver = `<button class="link small" data-act="news" title="What’s new in this version">v${esc(ST.appVersion || '1.0.0')}</button>${S.code?.running === 'folder' ? ' · live' : ''}${S.code ? ' <button class="link small" data-act="c-restart" title="Restart the app and load code changes">↻ Restart</button>' : ''}`;
    if ($('#ver').innerHTML !== ver) $('#ver').innerHTML = ver;
  }
  function renderTop() {
    gsWant(false);
    const s = slot(), g = ST.garlic || {}, c = ST.console, gl = gsLight();
    const pick = slots().length > 1 ? `<select id="slotpick" data-keep aria-label="Save">${slots().map(x => `<option value="${esc(x.file)}"${x.file === s?.file ? ' selected' : ''}>${esc(slotName(x))}${draftCount(x.file) ? ' •' : ''}</option>`).join('')}</select>`
      : s ? `<b>${esc(slotName(s))}</b>` : '<span class="muted">No save open</span>';
    const n = totalDraft();
    const html = `<div class="save"><span class="save-label">Save</span>${pick}${ST.xboxCloudSession ? '<span class="badge green">From your Xbox</span>' : ST.localEdit ? '<span class="badge yellow">File on this PC</span>' : ''}</div>
      <div class="chips">
        ${n ? `<a class="chip hot" href="#/save"><span class="lamp"></span>${n} unsaved edit${n === 1 ? '' : 's'}</a>` : ''}
        ${ST.readyToUpload ? '<a class="chip warn" href="#/save"><span class="lamp"></span>Ready to download</a>' : ''}
        ${jobRunning() ? `<span class="chip warn"><span class="spin"></span>${esc(STAGE[ST.job.stage] || 'Working')}</span>` : ''}
        ${plat() === 'xbox' ? `<a class="chip ${xc().connected ? 'ok' : xc().identity ? 'warn' : ''}" href="#/home" title="Your Xbox account (Home)"><span class="lamp"></span>${xc().identity?.gamertag ? 'Xbox: ' + esc(xc().identity.gamertag) : 'Xbox: not signed in'}</a>`
        : `<span class="chip ${c ? 'ok' : ''}"><span class="lamp"></span>${c ? esc(c.name || 'PS5') + ' · ' + esc(c.host) : 'No PS5'}</span>
        <span class="chip ${g.signedIn ? (g.refused ? 'bad' : 'ok') : ''}"><span class="lamp"></span>${g.signedIn ? (g.username ? 'Signed in: ' + esc(g.username) : 'Signed in') : 'Not signed in'}</span>
        <button class="chip gs-chip ${gl.tone}" data-act="gs-details" title="GarlicSaves right now: click for details"><span class="lamp"></span>GarlicSaves: ${esc(gl.word)}</button>`}
        <button class="chip theme-chip" data-act="theme-open" title="Change how the app looks"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.9 1.8-1.8 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7.5" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/></svg>Theme</button>
      </div>`;
    if ($('#top').innerHTML !== html && !(document.activeElement?.id === 'slotpick')) $('#top').innerHTML = html;
  }

  // ---- GARLICSAVES RIGHT NOW (Dec 14, Tanner: when a download won't decrypt or a send-back fails because GarlicSaves is
  // down, say it isn't the player or the app and there's nothing to do until it's back; and a GarlicSaves light that says
  // whether its queue is open). From the engine's /api/garlic/stats (engine/garlicstats.py: GarlicSaves' public stats,
  // kept 30 s, backed off after a failure). Asked every 30 s while a GarlicSaves job runs, a GarlicSaves problem is on
  // screen or the details are open, else every 3 minutes, and only while the window shows. As in Save Garage, GarlicSaves'
  // paid queue is never counted or offered here, and for an account with Priority a closed free queue isn't the reason.
  const GS = {data: null, fail: false, at: 0, busy: false, hot: 0};
  const GS_HOT = 30000, GS_IDLE = 180000, GS_FRESH = 240;      // ms, ms, s (an answer older than that isn't "right now")
  // the errors that come from GarlicSaves' side (its servers, its queue, its key service, its decrypts and encrypts)
  const GS_SIDE = ['garlic_unreachable', 'garlic_unavailable', 'garlic_queue_cap', 'garlic_rate_limited', 'garlic_result_pending',
    'key_timeout', 'key_service_busy', 'key_queue_cap', 'key_rate_limited', 'key_gate_cap', 'send_keys_late', 'resign_failed',
    'signin_unreachable', 'signin_unavailable', 'decrypt_failed', 'decrypt_bad', 'decrypt_bad_backup', 'enc_decrypt_failed',
    'enc_decrypt_bad', 'enc_decrypt_bad_backup'];
  const GS_DECRYPT = ['decrypt_failed', 'decrypt_bad', 'decrypt_bad_backup', 'enc_decrypt_failed', 'enc_decrypt_bad', 'enc_decrypt_bad_backup'];
  // the job stages that wait on GarlicSaves
  const GS_STAGES = ['key_retry', 'key_rate_wait', 'key_gate', 'key_queue_wait', 'line_wait', 'decrypting', 'encrypting', 'preparing', 'resigning', 'resign_check', 'enc_decrypting'];
  const gsJob = () => jobRunning() && GS_STAGES.includes(ST.job.stage);
  const gsHot = () => { GS.hot = Date.now() + 600000; };
  function gsWant(force) {
    const now = Date.now();
    if (GS.busy || (document.hidden && !force)) return;
    if (!force && now - GS.at < (now < GS.hot || gsJob() || $('#modal .gs-box') ? GS_HOT : GS_IDLE)) return;
    GS.busy = true; GS.at = now;
    api('/api/garlic/stats').then(d => { GS.fail = d?.ok !== true; GS.data = GS.fail ? null : {...d, got: Date.now()}; }, () => { /* the engine itself: no news */ })
      .finally(() => { GS.busy = false; if (!ST) return; if ($('#modal .gs-box')) gsModal(); renderTop(); render(); });
  }
  const gsAge = d => (d.age || 0) + (d.got ? (Date.now() - d.got) / 1000 : 0);
  const gsNow = () => GS.data && gsAge(GS.data) <= GS_FRESH ? GS.data : null;
  const gsPrio = () => ST?.garlic?.priority === true;
  const gsShut = d => !!d && (d.closed === true || d.cooldown === true);
  const gsReopen = d => { const left = gsShut(d) && Number.isFinite(d.reopenIn) && d.reopenIn > 0 ? d.reopenIn - gsAge(d) : 0; return left > 0 ? (left < 60 ? 'under a minute' : `about ${Math.ceil(left / 60)} min`) : ''; };
  const gsWeak = d => !!d && [d.decryptRate, d.encryptRate].some(r => Number.isFinite(r) && r < 50);
  // the light: tone (ok / warn / bad / '' for not known yet) and its words
  function gsLight() {
    const d = gsNow();
    if (!d) return GS.fail ? {tone: 'bad', word: 'not answering'} : {tone: '', word: 'checking…'};
    if (d.workers === 0) return {tone: 'bad', word: 'down'};
    if (gsShut(d)) return gsPrio() ? {tone: 'warn', word: 'very busy'} : {tone: 'warn', word: d.closed ? 'queue closed' : 'queue paused'};
    if (gsWeak(d)) return {tone: 'warn', word: 'having trouble'};
    return {tone: 'ok', word: d.closed === false ? 'queue open' : 'up'};
  }
  // "GarlicSaves right now: free queue open · 12 waiting · 21 workers online" ('' when there's nothing to say)
  function gsLine() {
    const d = gsNow();
    if (!d) return GS.fail ? 'GarlicSaves right now: not answering' : '';
    if (d.workers === 0) return 'GarlicSaves right now: no workers online';
    const mine = gsPrio() && gsShut(d), when = gsReopen(d);
    const items = [mine ? 'very busy, your account’s Priority still applies' : d.closed ? 'free queue closed' : d.cooldown ? 'free queue paused' : d.closed === false ? 'free queue open' : '',
      Number.isFinite(d.freeQueued) && !mine ? `${nf.format(d.freeQueued)} waiting` : '',
      d.workers === 1 ? '1 worker online' : Number.isFinite(d.workers) ? `${nf.format(d.workers)} workers online` : '',
      when && !mine ? `reopens in ${when}` : ''].filter(Boolean);
    return items.length ? 'GarlicSaves right now: ' + items.join(' · ') : '';
  }
  const gsLive = () => { const l = gsLine(), t = gsLight().tone; return l ? `<div class="gs-live ${t}"><span class="lamp"></span>${esc(l)}</div>` : ''; };
  // a GarlicSaves error: what happened, said plainly. '' for errors that aren't GarlicSaves' side. retry: a Try again button
  // what: what GarlicSaves couldn't do ('decrypt your saves'), from the job's kind (GS_WHAT)
  const GS_WHAT = {download: 'decrypt your saves', 'enc-open': 'decrypt your save', 'send-prep': 'encrypt your save for the PS5', patch: 'encrypt your edited save',
    recover: 'encrypt your file', 'enc-export': 'encrypt your save', upload: 'send your save back'};
  function gsBlame(e, retry = '', what = '') {
    const code = e?.code;
    if (!GS_SIDE.includes(code)) return '';
    gsHot(); gsWant(false);
    const d = gsNow(), dec = GS_DECRYPT.includes(code), when = gsReopen(d);
    const NOT_YOU = 'This isn’t you or the app.', SAFE = 'Your PS5, your network and Garage Studio are fine, and your saves are safe on this PC.';
    const WAIT = 'There’s nothing else you or the app can do until GarlicSaves is back up. Keep an eye on the GarlicSaves light at the top: when it turns green, try again.';
    what = ['key_timeout', 'key_service_busy', 'key_queue_cap', 'key_rate_limited', 'key_gate_cap', 'send_keys_late'].includes(code) ? 'give the PS5 its transfer keys' : what || (dec ? 'decrypt your saves' : 'finish this');
    let tone = 'red', title, why;
    if (d && d.workers === 0) {
      title = 'GarlicSaves is down right now';
      why = `${NOT_YOU} GarlicSaves, the service this app (and Save Garage) uses to decrypt and encrypt PS5 saves, has no workers online, so it can’t ${what}. ${SAFE} ${WAIT}`;
    } else if (d && gsShut(d) && !gsPrio()) {
      tone = 'yellow'; title = `GarlicSaves’ queue is ${d.closed ? 'closed' : 'paused'} right now`;
      why = `${NOT_YOU} GarlicSaves is up, but its free queue isn’t taking new jobs${when ? ` (it reopens in ${when})` : ''}, so it couldn’t ${what}. ${SAFE} There’s nothing else you or the app can do until the queue opens again. Keep an eye on the GarlicSaves light at the top: when it says the queue is open, try again.`;
    } else if (!d && GS.fail) {
      title = 'GarlicSaves isn’t answering';
      why = `Garage Studio can’t reach GarlicSaves at all. If websites open on this PC, GarlicSaves is down: it isn’t you or the app. Your PS5 and your saves are fine: they stay safe on this PC. ${WAIT}`;
    } else if (d && gsWeak(d)) {
      title = 'GarlicSaves is having trouble right now';
      why = `${NOT_YOU} GarlicSaves is up, but many of its jobs are failing right now${Number.isFinite(d.decryptRate) ? ` (${d.decryptRate}% of decrypts and ${Number.isFinite(d.encryptRate) ? d.encryptRate + '% of encrypts' : 'some encrypts'} work)` : ''}. ${SAFE} Wait a while, then try again.`;
    } else if (d) {
      tone = 'yellow'; title = dec ? 'GarlicSaves couldn’t decrypt it' : 'GarlicSaves had a problem with this';
      why = dec ? 'GarlicSaves is up right now, so this was most likely a short problem on its side. Wait a few minutes, then try again. If the same save fails again, make a new manual save in GTA VI and download again.'
        : `GarlicSaves is up right now, so this was most likely a short problem on its side, not you or the app. ${SAFE} Wait a minute, then try again.`;
    } else {
      title = 'GarlicSaves didn’t get this done';
      why = `${NOT_YOU} The problem is on GarlicSaves’ side. ${SAFE} Checking GarlicSaves now…`;
    }
    return `<div class="note ${tone} gs-blame"><div class="gs-title"><b>${esc(title)}</b></div><p>${esc(why)}</p>${gsLive()}
      <details><summary class="muted small">What GarlicSaves said</summary><p class="muted small" style="margin:6px 0 0">${esc(errText(e))}${code ? ` (${esc(code)})` : ''}</p></details>
      <div class="row" style="margin-top:8px">${retry}<button class="btn small" data-act="gs-details">GarlicSaves status</button></div></div>`;
  }
  // the light's details
  function gsModal() {
    const d = gsNow(), L = gsLight(), when = gsReopen(d);
    const head = !d ? (GS.fail ? 'GarlicSaves isn’t answering. If websites open on this PC, GarlicSaves is down; downloads can’t be decrypted and edits can’t be sent back until it’s back.' : 'Checking GarlicSaves…')
      : d.workers === 0 ? 'GarlicSaves is down: no workers are online, so downloads can’t be decrypted and edits can’t be sent back until it’s back.'
      : gsShut(d) && !gsPrio() ? `GarlicSaves is up, but its free queue is ${d.closed ? 'closed' : 'paused'}${when ? ` (it reopens in ${when})` : ''}: new decrypts, encrypts and transfer keys wait until it opens.`
      : gsShut(d) ? 'GarlicSaves is very busy. Your account’s Priority still applies.'
      : gsWeak(d) ? 'GarlicSaves is up, but many of its jobs are failing right now.'
      : 'GarlicSaves is up and its queue is open: downloads, edits and send-backs should go through.';
    const row = (k, v) => v === '' || v == null ? '' : `<li><div class="grow"><div class="s">${esc(k)}</div></div><div class="t">${esc(String(v))}</div></li>`;
    const rows = !d ? '' : `<ul class="list gs-rows">${row('Free queue', d.closed === true ? `closed${when ? `, reopens in ${when}` : ''}` : d.cooldown ? `paused${when ? `, reopens in ${when}` : ''}` : d.closed === false ? 'open' : 'not known')}
      ${gsPrio() && gsShut(d) ? '' : row('Waiting in the free queue', Number.isFinite(d.freeQueued) ? nf.format(d.freeQueued) : '')}${row('Workers online', Number.isFinite(d.workers) ? nf.format(d.workers) : '')}
      ${row('Decrypts working', Number.isFinite(d.decryptRate) ? d.decryptRate + '%' : '')}${row('Encrypts working', Number.isFinite(d.encryptRate) ? d.encryptRate + '%' : '')}</ul>`;
    const age = d ? Math.round(gsAge(d)) : null;
    modal(`<div class="box tube ${L.tone === 'ok' ? 'green' : L.tone === 'warn' ? 'yellow' : L.tone === 'bad' ? 'red' : 'cyan'} gs-box" style="width:min(560px,94vw)">
      <h2 class="neon ${L.tone === 'ok' ? 'green' : L.tone === 'warn' ? 'yellow' : L.tone === 'bad' ? 'red' : 'cyan'} soft" style="margin-top:0">GarlicSaves right now</h2>
      <p>${esc(head)}</p>${rows}
      <p class="muted small" style="margin-top:12px">GarlicSaves is the service that decrypts your PS5 saves so they can be edited, then encrypts and signs them again and gives the PS5 its transfer keys. This app and Save Garage both use it. When it’s down or its queue is closed, that’s on GarlicSaves’ side: your PS5, your network and this app are fine, and your saves stay safe on this PC.</p>
      <p class="muted small">${age != null ? `From GarlicSaves ${age < 60 ? 'just now' : `${Math.round(age / 60)} min ago`}.` : ''} The light checks again every few minutes, and every 30 seconds while a GarlicSaves job runs.</p>
      <div class="row" style="margin-top:12px"><button class="btn small primary lit" data-act="gs-refresh" ${GS.busy ? 'disabled' : ''}>${GS.busy ? '<span class="spin"></span> Checking…' : 'Check now'}</button><button class="btn small" data-act="modal-close">Close</button></div></div>`);
  }

  // ---- shared pieces
  function jobBox(kinds) {
    const j = ST.job;
    if (!j || j.status === 'idle' || (kinds && !kinds.includes(j.kind))) return '';
    const list = STAGES[j.kind] || [];
    const at = j.stage === 'line_wait' ? (j.kind === 'upload' ? 'waiting_console' : 'connecting') : STAGE_AT[j.stage] || j.stage, idx = list.indexOf(at);
    const steps = list.map((st, i) => `<span class="step ${j.status === 'done' || i < idx ? 'done' : i === idx && j.status === 'running' ? 'now' : ''}">${esc(STAGE[st] || st)}</span>`).join('');
    const p = j.progress, pct = p && p.total ? Math.round(100 * p.files / p.total) : null;
    const help = j.status === 'running' && STAGE_HELP[j.stage];
    // Dec 13 (Tanner: "its saying 0 saves"): the engine never sends a count, so every button said "0 saves" though each
    // account listed has GTA VI saves. Now: when each account last saved (newest marked), the GTA VI copy when the PS5 has
    // more than one, and the title goes with the choice (an account with two copies otherwise downloaded nothing)
    const accounts = j.stage === 'choose_account' && Array.isArray(j.accounts) ? accountPick(j.accounts) : '';
    // which edit the engine refused and why (job.error.part / field), so a refusal names the page to fix (Predatuh)
    const PART_PAGE = {garage: 'Garage / Copy parts / Garage extras', completion: '100% completion', world: 'Lucia & Jason / World / Teleport', items: 'Wardrobe extras', outfitEditor: 'Wardrobe', equip: 'Wardrobe', naked: 'Wardrobe', guns: 'Weapons & gear', stats: 'Stats', raw: 'Save data'};
    const where = j.error?.part ? `<div class="muted small" style="margin-top:6px">Refused in: <b>${esc(j.error.part)}</b>${PART_PAGE[String(j.error.part).split('.')[0]] ? ` (${esc(PART_PAGE[String(j.error.part).split('.')[0]])})` : ''}${j.error.field ? ` · ${esc(j.error.field)}` : ''}</div>` : '';
    const err = j.status === 'error' ? gsBlame(j.error, '', GS_WHAT[j.kind]) || `<div class="note red"><b>That didn’t work.</b> ${esc(errText(j.error))}${j.error?.code ? ` <span class="muted small">(${esc(j.error.code)})</span>` : ''}${where}</div>${modErrHtml(j.error)}` : '';
    const wait = j.wait ? `<span class="muted small">Trying again in ${nf.format(j.wait)} s</span>` : '';
    return `<div class="job card tube ${j.status === 'error' ? 'red' : j.status === 'done' ? 'green' : 'pink'}">
      <div class="row"><h3 style="margin:0">${j.status === 'running' ? '<span class="spin"></span> ' : ''}${esc(STAGE[j.stage] || XBOX_STAGE[j.stage] || (j.status === 'done' ? 'Done' : XBOX_WORK[j.kind] || 'Working'))}</h3>${wait}
        ${j.status === 'running' ? '<button class="btn danger small" data-act="cancel" style="margin-left:auto">Cancel</button>' : ''}</div>
      ${steps ? `<div class="steps">${steps}</div>` : ''}
      ${pct != null ? `<div class="bar"><i style="width:${pct}%"></i></div><div class="muted small">${nf.format(p.files)} of ${nf.format(p.total)} files</div>` : ''}
      ${help ? `<div class="note cyan">${esc(help)}</div>` : ''}${j.status === 'running' && GS_STAGES.includes(j.stage) ? gsLive() : ''}${accounts}${err}
      ${j.log?.length ? `<details><summary class="muted small">Details</summary><pre class="log">${esc(j.log.slice(-60).map(e => typeof e === 'string' ? e : `${e.t ? new Date(e.t * 1000).toLocaleTimeString() + '  ' : ''}${e.m ?? ''}`).join('\n'))}</pre></details>` : ''}
    </div>`;
  }
  const viewNoSave = () => `<div class="page"><h1 class="sign neon purple">No save open</h1>
    <p class="lead">Open a save first: from a file on this PC, or download your saves from the PS5.</p>
    <div><a class="btn primary lit" href="#/home">Go to Home</a></div></div>`;
  const pageHead = (title, tone, lead) => `<div><h1 class="sign neon ${tone}">${esc(title)}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}</div>`;

  const ACCT_REGION = {americas: 'Americas', europe: 'Europe & Australia', japan: 'Japan', asia: 'Asia', korea: 'Korea'};
  function accountPick(list) {
    const several = new Set(list.map(a => a.title)).size > 1;
    const when = a => Date.parse(a.savedAt || '') || 0, newest = Math.max(0, ...list.map(when));
    return `<p class="small" style="margin:10px 0 6px">Each account here has GTA VI saves on this PS5. Your edits go back to the one you pick.</p>
      <div class="row acct-row">${list.map(a => { const t = when(a); return `<button class="btn primary acct-btn" data-act="account" data-id="${esc(a.id)}" data-title="${esc(a.title || '')}">
        <b>${esc(a.name || a.id)}</b><span class="acct-sub">${t ? `Last saved ${esc(new Date(t).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}))}` : 'GTA VI saves'}${t && t === newest && list.length > 1 ? ' · <span class="acct-new">newest</span>' : ''}</span>
        ${several ? `<span class="acct-sub">GTA VI ${esc(a.title || '')} · ${esc(ACCT_REGION[a.region] || 'store region not known')}</span>` : ''}</button>`; }).join('')}</div>
      ${several ? '<p class="muted small">This PS5 has GTA VI from more than one PlayStation Store region; each copy keeps its own saves.</p>' : ''}`;
  }

  // ================================================================ HOME
  function viewHome() {
    loadCs();                                   // the PS5 / Xbox choice is kept in community.json (1.2.0)
    const s = slot(), g = ST.garlic || {}, sign = g.signin || {}, c = ST.console;
    const cont = s ? `<div class="card tube green"><h2 class="neon green soft">Pick up where you left off</h2>
        <p class="sub">${esc(slotName(s))}${slots().length > 1 ? ` and ${slots().length - 1} more` : ''}${ST.xboxCloudSession ? ' · from your Xbox' : ST.localEdit ? ' · a file on this PC' : ' · from your PS5'}</p>
        <div class="row"><a class="btn go lit" href="#/overview">Open the editor</a>${ST.xboxCloudSession ? '<a class="btn small" href="#/save">Send to Xbox</a>' : ST.localEdit ? '<button class="btn small" data-act="local-close">Close this file</button>' : ''}</div></div>` : '';
    // the PS5: four lamps, each with its one action
    const lamp = (ok, label) => `<span class="badge ${ok ? 'green' : 'purple'}">${ok ? '●' : '○'} ${label}</span>`;
    const consoles = S.consoles ? (S.consoles.length ? `<ul class="list">${S.consoles.map(x => `<li><div class="grow"><div class="t">${esc(x.name || 'PS5')}</div><div class="s">${esc(x.host)}</div></div><button class="btn small primary" data-act="console" data-host="${esc(x.host)}">Use this PS5</button></li>`).join('')}</ul>`
      : '<p class="empty">No PS5 answered. Make sure it’s on (or in rest mode with network on) and on the same network, or type its IP address.</p>') : '';
    const signin = sign.status === 'waiting' ? `<div class="note pink"><b>Sign in on GarlicSaves with this code:</b>
        <ol class="small" style="margin:8px 0;padding-left:18px">
          <li>Open <b>this exact page</b> (not the GarlicSaves home page): <a href="${esc(sign.link)}" target="_blank" rel="noopener noreferrer" style="word-break:break-all">${esc(sign.link)}</a>
            <button class="btn small" data-act="copy" data-text="${esc(sign.link)}">Copy link</button></li>
          <li>Sign in to your GarlicSaves account there if it asks.</li>
          <li>Type this code where it asks for one, and approve:</li></ol>
        <div class="row"><span class="code-box tube pink neon">${esc(sign.code)}</span><button class="btn small" data-act="copy" data-text="${esc(sign.code)}">Copy code</button>
          <a class="btn primary lit" href="${esc(sign.link)}" target="_blank" rel="noopener noreferrer">Open GarlicSaves</a><button class="btn small" data-act="signin-cancel">Cancel</button></div>
        <div class="muted small" style="margin-top:6px">${sign.expiresIn ? `The code works for ${Math.ceil(sign.expiresIn / 60)} more minutes.` : ''} This app carries on by itself once you’ve approved it.</div></div>`
      : sign.status === 'starting' ? '<p class="muted"><span class="spin"></span> Asking GarlicSaves for a code…</p>'
      : sign.status === 'error' ? `<div class="note red"><b>Sign-in failed:</b> ${esc(sign.error)}</div>` : '';
    const busy = jobRunning();
    const ps5 = `<div class="card tube cyan">
      <h2 class="neon cyan soft">Get saves from your PS5</h2>
      <p class="sub">Your PS5 sends its GTA VI saves here with its own Data Transfer. GarlicSaves decrypts them so they can be edited, and Save & download sends them back the same way.</p>
      <div class="row">${lamp(!!c, 'PS5 found')}${lamp(g.signedIn && !g.refused, 'Signed in')}${lamp(ST.paired, 'Paired')}${lamp(ST.hasSession && !ST.localEdit, 'Saves downloaded')}</div>
      <hr class="tube-line" style="margin:14px 0">
      <div class="stack">
        <div><div class="stat-label">1 · Your PS5</div>
          <div class="row" style="margin-top:6px">${c ? `<b>${esc(c.name || 'PS5')}</b><span class="muted">${esc(c.host)}${c.firmware ? ' · firmware ' + esc(c.firmware) : ''}</span>` : ''}
            <button class="btn small ${c ? '' : 'primary lit'}" data-act="discover" ${S.finding || busy ? 'disabled' : ''}>${S.finding ? '<span class="spin"></span> Looking…' : c ? 'Find again' : 'Find my PS5'}</button>
            <input type="text" id="ip" data-keep placeholder="or its IP, e.g. 192.168.1.50" value="${esc(S.ip)}" style="width:210px"><button class="btn small" data-act="ip" ${busy ? 'disabled' : ''}>Use this IP</button></div>
          ${consoles}</div>
        <div><div class="stat-label">2 · GarlicSaves</div>
          <div class="row" style="margin-top:6px">${g.signedIn ? `<span>Signed in${g.username ? ' as <b>' + esc(g.username) + '</b>' : ''}</span>${g.refused ? '<span class="badge red">Refused, sign in again</span>' : ''}<button class="btn small" data-act="signout" ${busy ? 'disabled' : ''}>Sign out</button>` : ''}
            ${!g.signedIn || g.refused ? `<button class="btn small primary lit" data-act="signin" ${sign.status === 'waiting' || sign.status === 'starting' ? 'disabled' : ''}>Sign in to GarlicSaves</button>` : ''}</div>${signin}</div>
        <div><div class="stat-label">3 · Pair (once per PS5 and firmware)</div>
          <div class="row" style="margin-top:6px">${ST.paired ? '<span>Paired</span><button class="btn small" data-act="unpair">Forget pairing</button>' : `<button class="btn small ${c && g.signedIn ? 'primary lit' : ''}" data-act="pair" ${!c || !g.signedIn || busy ? 'disabled' : ''}>Start pairing</button>`}</div></div>
        <div><div class="stat-label">4 · Download</div>
          <div class="row" style="margin-top:6px"><button class="btn ${ST.paired ? 'go lit' : ''}" data-act="download" ${!ST.paired || !g.signedIn || busy ? 'disabled' : ''}>Download my saves</button></div></div>
      </div>
      ${jobBox(['pair', 'download'])}
    </div>`;
    // this PC
    const lib = S.lib?.files || [];
    const libList = lib.length ? `<ul class="list">${lib.slice(0, 8).map(f => `<li><div class="grow"><div class="t">${esc(f.name)}</div><div class="s">Edited ${esc(when(f.modified))}${f.platform ? ' · from ' + esc(f.platform) : ''}</div></div><button class="btn small" data-act="reopen" data-id="${esc(f.id)}" ${busy ? 'disabled' : ''}>Open</button></li>`).join('')}</ul>` : '<p class="empty">No files edited on this PC yet.</p>';
    const dl = c ? (S.history?.sessions || []) : (S.backups?.backups || []);
    const dlList = dl.length ? `<ul class="list">${dl.slice(0, 8).map(id => {
        const date = id.includes('/') ? id.split('/')[1] : id;
        const sent = (c ? S.history?.sent : S.backups?.sent)?.includes(date);
        const sub = !c ? S.backupSlots[id] : null;
        return `<li style="flex-wrap:wrap"><div class="grow"><div class="t">Download from ${esc(fmtDate(date))}</div><div class="s">${sent ? 'Sent back to the PS5 before' : 'Not sent back yet'}</div></div>
          ${c ? `<button class="btn small" data-act="history" data-id="${esc(id)}" ${busy ? 'disabled' : ''}>Open</button>` : `<button class="btn small" data-act="backup-slots" data-id="${esc(id)}">Show saves</button>`}
          ${sub ? `<div style="flex-basis:100%" class="row">${Object.entries(sub.slots || {}).map(([n, t]) => `<button class="btn small cyan" data-act="backup-open" data-id="${esc(id)}" data-name="${esc(n)}">${esc(t || n)}</button>`).join('') || '<span class="empty">No readable saves.</span>'}</div>` : ''}</li>`;
      }).join('')}</ul>` : '<p class="empty">No downloads on this PC yet.</p>';
    const pc = `<div class="card tube purple">
      <h2 class="neon purple soft">Saves on this PC</h2>
      <label class="drop" id="drop"><input type="file" id="file" hidden>
        <span class="neon pink" style="font: 400 22px var(--f-neon)">Open a decrypted save file</span>
        <span class="muted small">SARC0001…SARC0010 or memory.dat (the Autosave). Click, or drop it here.</span></label>
      <h3 style="margin-top:18px">Edited on this PC</h3>${libList}
      <h3 style="margin-top:18px">Earlier PS5 downloads</h3>${dlList}
    </div>`;
    const platRow = `<div class="plat-row"><span class="stat-label">My console</span><div class="tn-segs">
        <button class="tn-seg${plat() === 'ps5' ? ' on' : ''}" data-act="plat" data-p="ps5">PS5</button><button class="tn-seg${plat() === 'xbox' ? ' on' : ''}" data-act="plat" data-p="xbox">Xbox</button></div></div>`;
    const consoleCard = plat() === 'xbox' ? xboxCard() : ps5;
    if (s && hasSave()) return `<div class="page">${retWait()}${garageHome(s)}
      <h2 class="neon purple soft" style="margin:26px 0 0">Saves</h2>${platRow}
      <div class="grid two">${consoleCard}${pc}</div></div>`;
    return `<div class="page">
      <section class="hero tube pink"><span class="beta-sign big flicker-b" title="Beta: still in testing">BETA</span><span class="sign neon cyan" style="font-size:32px">Garage Studio</span>
        <p class="lead" style="margin-top:10px">Customize your GTA VI vehicles and manage your garages. Then send them back to your ${plat() === 'xbox' ? 'Xbox' : 'PS5'} from Save & download.</p></section>
      ${retWait()}${cont}${platRow}
      <div class="grid two">${consoleCard}${pc}</div>
    </div>`;
  }
  // ================================================================ XBOX (1.2.0, Dec 14, Tanner: "add it to dev and let me see how
  // it looks make it as seamless smooth and easy as possible"). The engine's Xbox cloud transfer (engine/xbox_cloud, by
  // LotteWS, Save Garage pull request #120, GPL v3; EXPERIMENTAL, Windows only, tested on Xbox by players) in the neon
  // app: Home's PS5 / Xbox switch (community.json platform), then three steps: sign in with the Xbox app and use that
  // account (/api/xbox-cloud/app, signin, confirm: the account that gets written is always confirmed by a click), Get my
  // Xbox saves (download, then editor with fetchKeys: one click, then Overview), edit as usual. Save & download sends
  // them back (patch the unsaved edits, then upload {confirmed:true}: a fresh backup first, only the edited saves
  // written, read back to check), with Restore backup. The rarer tools (Restore an older save, a save from a file into
  // a slot, the key file by hand) stay on the classic page.
  const XBOX_WORK = {'xbox-signin': 'Checking your Xbox account', 'xbox-confirm': 'Connecting to your GTA VI cloud saves', 'xbox-download': 'Downloading your Xbox saves',
    'xbox-editor': 'Opening your saves in the editor', 'xbox-upload': 'Sending to your Xbox', 'xbox-restore': 'Putting your backup back', 'xbox-putback': 'Putting saves back', 'xbox-backup': 'Saving a backup copy', 'xbox-leave': 'Closing the Xbox saves'};
  const XBOX_STAGE = {xbox_signing_in: 'Checking your Xbox account', xbox_account_ready: 'Account found', xbox_connecting: 'Connecting to your GTA VI cloud saves', xbox_connected: 'Connected',
    xbox_downloading: 'Downloading your Xbox saves', xbox_downloaded: 'Downloaded', xbox_editor_ready: 'Open in the editor', xbox_uploading: 'Sending to your Xbox',
    xbox_uploaded: 'Sent and checked', xbox_restored: 'Backup put back and checked', xbox_lock_wait: 'Waiting: another device is using this save'};
  const XBOX_JOBS = Object.keys(XBOX_WORK);
  const xc = () => ST.xboxCloud || {};
  const plat = () => (S.plat || S.cs?.platform || (ST.xboxCloudSession ? 'xbox' : 'ps5')) === 'xbox' ? 'xbox' : 'ps5';
  const xbAck = () => !!(S.xbAck ?? S.cs?.xboxAck);
  const xbBusy = () => jobRunning() || !!S.xbWork;
  const xbWhen = iso => { const t = Date.parse(iso || ''); return t ? new Date(t).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : ''; };
  async function platSet(p) {
    S.plat = p; render(true);
    // back to the PS5 with Xbox saves open in the editor: the engine puts the PlayStation editor back (classic page's rule)
    if (p === 'ps5' && ST.xboxCloudSession && !jobRunning()) api('/api/xbox-cloud/leave', {body: {}}).then(poll).catch(() => {});
    try { S.cs = await api('/api/community/settings', {body: {platform: p}}); } catch { /* kept for this run */ }
  }
  // a job started here, waited for to its end; throws the job's error
  async function xbJob(action, body = {}) {
    const r = await api('/api/xbox-cloud/' + action, {body});
    if (!r?.job) return r;
    for (;;) {
      await new Promise(res => setTimeout(res, 400));
      await poll();
      const j = ST.job || {};
      if (j.id !== r.job) throw new Error('Another task started. Check its result before trying again.');
      if (j.status === 'running') continue;
      if (j.status !== 'done') { const e = new Error(errText(j.error)); e.code = j.error?.code; e.detail = j.error?.detail; throw e; }
      return j;
    }
  }
  async function xbRun(label, fn) {
    if (xbBusy()) return;
    S.xbWork = label; S.xbErr = null; render(true);
    try { await fn(); } catch (e) { S.xbErr = {code: e.code, text: errText(e)}; } finally { S.xbWork = null; await poll(); render(true); }
  }
  // Get my Xbox saves: a fresh download, then open every story save in the editor (the key file comes with it the first
  // time), then the editor
  const xbGet = () => xbRun('Getting your Xbox saves', async () => {
    await xbJob('download');
    if (!(xc().saves || []).length) { const e = new Error(XBOX_ERR.xbox_no_story_saves); e.code = 'xbox_no_story_saves'; throw e; }
    await xbJob('editor', {fetchKeys: true});
    toast('Your Xbox saves are open. Edit them, then Save & download → Send to Xbox.', 'green', 7000);
    location.hash = '#/overview';
  });
  const xbOpen = () => xbRun('Opening your saves in the editor', async () => { await xbJob('editor', {fetchKeys: true}); location.hash = '#/overview'; });
  function xbSaves(list) {
    if (!list?.length) return '';
    return `<ul class="list xb-saves">${list.map(x => `<li><div class="grow"><div class="t">${esc(x.title || x.slot)}${x.percent != null ? ` <span class="muted">(${esc(x.percent)}%)</span>` : ''}</div>
      <div class="s">${esc(x.slot || '')}${x.savedAt ? ' · saved ' + esc(xbWhen(x.savedAt)) : ''}${x.replaced ? ' · replaced with ' + esc(x.replaced.title || x.replaced.from || 'another save') : ''}</div></div></li>`).join('')}</ul>`;
  }
  function xbProblem() {
    const e = S.xbErr;
    if (!e) return '';
    return `<div class="note red" style="margin-top:12px"><b>That didn’t work.</b> ${esc(e.text)}${e.code ? ` <span class="muted small">(${esc(e.code)})</span>` : ''}
      ${['xbox_cloud_failed', 'xbox_helper_failed', 'xbox_app_not_found'].includes(e.code) ? '<div class="row" style="margin-top:8px"><button class="btn small" data-act="xb-app">Open the Xbox app</button></div>' : ''}</div>`;
  }
  function xboxCard() {
    const c = xc(), busy = xbBusy(), who = c.identity?.gamertag || '';
    const step = !c.identity ? 1 : !c.connected ? 2 : !c.batch ? 3 : 4;
    const lamp = (ok, label) => `<span class="badge ${ok ? 'green' : 'purple'}">${ok ? '●' : '○'} ${label}</span>`;
    const head = `<h2 class="neon green soft">Get saves from your Xbox</h2>
      <p class="sub">Your GTA VI saves come straight from your Xbox cloud saves, through the Xbox app on this PC. Your Xbox doesn’t need to be connected to this computer.</p>`;
    if (c.supported === false) return `<div class="card tube green">${head}
      <div class="note yellow"><b>Xbox saves need Windows and the Xbox app.</b> Open Garage Studio on a Windows PC with the Xbox app, signed in to the account you play GTA VI on.</div></div>`;
    if (!xbAck()) return `<div class="card tube green">${head}
      <div class="note yellow small" style="margin-top:4px"><b>Before you start</b><ul style="margin:6px 0 0 18px;padding:0">
        <li>It’s experimental: players use it on Xbox Series X and S, but Microsoft doesn’t offer it to apps like this one, so it may stop working at any time.</li>
        <li>It uses the Xbox app’s own sign-in. No password is asked for or kept, and only GTA VI’s cloud saves are read.</li>
        <li>Sending back replaces your GTA VI cloud saves. A fresh backup is downloaded first, and Restore backup puts it back.</li>
        <li>Close GTA VI on your Xbox and let it finish syncing before you download or send.</li></ul></div>
      <label class="check" style="margin-top:12px"><input type="checkbox" data-act="xb-ack"> I understand it’s experimental</label></div>`;
    const s1 = `<div><div class="stat-label">1 · Your Xbox account</div>
        ${!c.identity ? `<p class="muted small" style="margin:6px 0">Sign in to the Xbox app on this PC with the account you play GTA VI on, then check it here.</p>
          <div class="row"><button class="btn small" data-act="xb-app" ${busy ? 'disabled' : ''}>Open the Xbox app</button><button class="btn primary lit" data-act="xb-signin" ${busy ? 'disabled' : ''}>Check my Xbox account</button></div>`
        : `<div class="row" style="margin-top:6px"><span class="xb-who">${c.connected ? '✓ ' : ''}<b>${esc(who || 'Xbox account')}</b></span>
          ${!c.connected ? `${(c.games || []).length > 1 ? `<select id="xb-game" data-keep>${c.games.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select>` : ''}
            <button class="btn go lit" data-act="xb-confirm" ${busy || !(c.games || []).length ? 'disabled' : ''}>Use this account</button>` : ''}
          <button class="btn small" data-act="xb-signin" ${busy ? 'disabled' : ''}>${c.connected ? 'Switch account' : 'Check again'}</button><button class="btn small" data-act="xb-app" ${busy ? 'disabled' : ''}>Open the Xbox app</button></div>
          ${!c.connected && !(c.games || []).length ? `<p class="muted small">${esc(XBOX_ERR.xbox_game_missing)}</p>` : !c.connected && c.games[0]?.inHistory === false ? '<p class="muted small">GTA VI isn’t in this account’s game history (Xbox privacy settings can hide it). Use this account looks for its GTA VI cloud saves anyway.</p>' : ''}`}</div>`;
    const s2 = `<div><div class="stat-label">2 · Your saves</div>
        ${c.connected ? `<div class="row" style="margin-top:6px"><button class="btn go lit" data-act="xb-get" ${busy ? 'disabled' : ''}>${c.batch ? 'Get my Xbox saves again' : 'Get my Xbox saves'}</button>
          ${c.batch && !c.editorActive ? `<button class="btn small" data-act="xb-open" ${busy ? 'disabled' : ''}>Open the last download</button>` : ''}${c.editorActive ? '<a class="btn small" href="#/overview">Open the editor</a>' : ''}</div>
          <p class="muted small">${c.batch ? `${c.restored ? 'Last download, kept on this PC. Get them again if you played since.' : 'Downloaded.'} One click downloads them fresh and opens them in the editor.` : 'One click downloads them and opens them in the editor.'}</p>`
        : c.batch ? `<p class="muted small" style="margin:6px 0">Your last download is on this PC. Use your account above to get them fresh or send edits back.</p>` : '<p class="muted small" style="margin:6px 0">After step 1.</p>'}
        ${xbSaves(c.saves)}</div>`;
    const s3 = `<div><div class="stat-label">3 · Edit, then send back</div>
        <p class="muted small" style="margin:6px 0">Edit in the Garage, Tuning, Money and the rest, then <b>Save & download → Send to Xbox</b>.</p>
        ${c.editorActive ? '<div class="row"><a class="btn small primary lit" href="#/save">Send to Xbox</a></div>' : ''}</div>`;
    return `<div class="card tube green">${head}
      <div class="row">${lamp(!!c.identity, 'Xbox app signed in')}${lamp(c.connected, 'Account in use')}${lamp(!!c.batch, 'Saves downloaded')}${lamp(c.editorActive, 'In the editor')}</div>
      <hr class="tube-line" style="margin:14px 0">
      <div class="stack">${s1}${s2}${s3}</div>
      ${S.xbWork ? `<div class="note cyan" style="margin-top:12px"><span class="spin"></span> <b>${esc(S.xbWork)}…</b></div>` : ''}
      ${xbProblem()}${jobBox(XBOX_JOBS)}
      <details style="margin-top:12px"><summary class="muted small">More Xbox tools</summary>
        <p class="muted small" style="margin:6px 0">Restore an older save, put a save file from this PC into one of your Xbox slots, save a backup copy, or load the key file by hand: on the classic Xbox page.</p>
        <div class="row"><button class="btn small" data-act="xb-folder" ${c.batch ? '' : 'disabled'}>Open the download folder</button><a class="btn small" href="classic.html">Classic Xbox page</a></div></details>
    </div>`;
  }
  // Save & download with Xbox saves open: Send to Xbox
  function xboxSendCard(busy) {
    const c = xc(), t = c.transfer, j = ST.job || {};
    const sending = (S.xbWork && /Send|backup/i.test(S.xbWork)) || (j.status === 'running' && /^xbox-(upload|restore|putback)$/.test(j.kind || ''));
    const dirty = slots().some(x => isDirty(x.file));
    const nothing = !dirty && !c.pending ? (c.sent ? XBOX_ERR.xbox_sent_already : XBOX_ERR.xbox_no_changes) : '';
    const done = !sending && t?.status === 'verified' ? `<div class="note green"><b>${t.restore ? 'Backup put back and checked.' : 'Sent and checked.'}</b> ${t.restore ? 'The cloud has your saves from before the send.' : 'The cloud has your edited saves.'} Start GTA VI on your Xbox to load them.${t.restore ? '' : ' The % in the game’s save list only changes when the game saves again.'}</div>` : '';
    return `<div class="card tube green"><h2 class="neon green soft">Send it back to your Xbox</h2>
      <p class="sub">${c.identity?.gamertag ? `To <b>${esc(c.identity.gamertag)}</b>’s GTA VI cloud saves. ` : ''}Your unsaved edits are saved first. Then a fresh backup of the cloud is kept, only the saves you edited are replaced, and they’re read back to check them.</p>
      <div class="note yellow small"><b>Close GTA VI on your Xbox first</b> and let it finish syncing. Sending makes Microsoft close the game if it’s still running, and anything not saved there is lost.</div>
      ${done}${nothing && !sending && !done ? `<p class="muted small" style="margin-top:10px">${esc(nothing)}</p>` : ''}
      <div class="row" style="margin-top:12px"><button class="btn go lit" data-act="xb-send" ${busy || sending || !!nothing ? 'disabled' : ''}>Send to Xbox</button>
        ${c.canRestore ? `<button class="btn small" data-act="xb-restore" ${busy || sending ? 'disabled' : ''}>Restore backup</button>` : ''}
        <a class="btn small" href="#/home">Xbox account and saves</a></div>
      ${S.xbWork ? `<div class="note cyan" style="margin-top:12px"><span class="spin"></span> <b>${esc(S.xbWork)}…</b></div>` : ''}${xbProblem()}${jobBox(XBOX_JOBS)}</div>`;
  }
  async function xbSend(restore) {
    if (xbBusy()) return;
    const yes = await ask(restore ? 'Put your backup back on your Xbox?' : 'Send to your Xbox?',
      `<p>${restore ? 'The saves from before your last send go back to your GTA VI cloud saves.' : 'Your edited saves replace those saves in your GTA VI cloud saves.'} A fresh backup is kept first.</p>
       <p class="note yellow small"><b>Close GTA VI on your Xbox first.</b> Sending makes Microsoft close the game if it’s running, and anything not saved there is lost.</p>`,
      [['yes', restore ? 'Put it back' : 'Send to Xbox']]);
    if (!yes) return;
    await xbRun(restore ? 'Putting your backup back' : 'Sending to your Xbox', async () => {
      if (!restore) for (const x of slots()) if (isDirty(x.file)) {     // the unsaved edits first, as Save these edits does
        const bad = wheelProblems(x.file);
        if (bad.length) { const e = new Error(`Not sent: these cars would be left without a wheel part. Pick a rim or tire for them first. ${bad.join(' · ')}`); throw e; }
        S.lastJob = {kind: 'patch', file: x.file, sig: sigOf(x.file), snap: plainDraft(x.file)};
        const r = await api('/api/patch', {body: patchBody(x.file)});
        if (r?.job) for (;;) { await new Promise(res => setTimeout(res, 400)); await poll(); const j = ST.job || {}; if (j.id !== r.job || j.status === 'running') continue; if (j.status !== 'done') { const e = new Error(errText(j.error)); e.code = j.error?.code; throw e; } break; }
      }
      await xbJob(restore ? 'restore' : 'upload', {confirmed: true});
      toast(restore ? 'Your backup is back on your Xbox.' : 'Sent to your Xbox. Start GTA VI there to load it.', 'green', 7000);
    });
  }
  // NEON GARAGE (Dec 11): the home page with a save open. The car things are the big tiles; every garage is a card of
  // its cars, and a car opens in the Mod shop.
  function homePic(G, v) {
    const C = S.cpics, k = C?.models?.[v.model];
    if (k) return `style="background-image:url('${esc(C.dir + k)}-320.webp')"`;
    return carPic(G, v.model);
  }
  function garageHome(s) {
    const G = S.garage[s.file];
    if (!G) loadGarage(s.file);
    loadCarpics(); loadFavs();
    const cars = G?.vehicles || [], free = G?.freeSpots ?? 0, n = totalDraft();
    const tile = (href, act, tone, icon, title, sub, big) => `<a class="gh-tile ${tone}${big ? ' big' : ''}" href="${href}" ${act ? `data-act="${act}"` : ''}><span class="gh-ic">${navSvg(icon, big ? 48 : 36)}</span>${big && hero ? `<span class="gh-hero" ${homePic(G, hero)}></span>` : ''}<span class="gh-tx"><b>${title}</b><span>${sub}</span></span></a>`;
    const small = (href, act, tone, icon, title) => `<a class="gh-mini ${tone}" href="${href}" ${act ? `data-act="${act}"` : ''}>${navSvg(icon, 22)}<span>${title}</span></a>`;
    const garaged = cars.filter(v => v.key && v.where === 'garage'), hero = garaged.find(v => isFav('cars', carFavKey(v))) || garaged[0];
    const tiles = `<section class="gh-tiles" aria-label="Start">
      ${tile('#/mods', '', 'pink', 'mods', 'Mod a car', 'Wheels, ride height, stance, bumpers, lights, chrome. See it in 3D first.', true)}
      ${tile('#/tune', '', 'cyan', 'tune', 'Tune a car', 'Forza-style sliders: wheel size, offset, camber, ride height, engine.')}
      ${tile('#/addcar', '', 'cyan', 'addcar', 'Add a car', G ? `${nf.format(free)} free garage spot${free === 1 ? '' : 's'}` : 'Any car in the game')}
      ${tile('#/showroom', '', 'yellow', 'showroom', 'Showroom', 'Your builds and the community’s')}
      ${tile('#/showroom', 'post-build', 'green', 'post', 'Post a build', 'Share a car of yours with every player')}
      ${tile('#/garage', '', 'purple', 'garage', 'Garage', 'Plates, phone names, upgrades, favorites')}</section>
      <div class="gh-minis">${small('#/parts', '', 'pink', 'parts', 'Copy parts')}${small('#/garagex', '', 'cyan', 'garagex', 'Garage extras')}${small('#/garage', 'home-favs', 'pink', 'showroom', '♥ Favorite cars')}${small('#/showroom', 'mb-import', 'yellow', 'post', 'Import a build code')}</div>`;
    let garages = '';
    if (!G) garages = '<p class="muted"><span class="spin"></span> Reading the garage…</p>';
    else {
      const by = new Map(), spotsOf = new Map();
      for (const sp of G.spots || []) if (!sp.ambient && !sp.experimental) spotsOf.set(sp.label, (spotsOf.get(sp.label) || 0) + 1);
      for (const v of cars) { const sp = (G.spots || []).find(x => x.id === v.spotId), k = sp && !sp.ambient ? sp.label : v.where === 'garage' ? 'Outside spots' : 'Stored and other'; if (!by.has(k)) by.set(k, []); by.get(k).push(v); }
      const card = v => { const fav = isFav('cars', carFavKey(v)), nm = v.appName || v.label;
        return `<button class="gcar" data-act="home-car" data-key="${esc(v.key || '')}" data-id="${esc(v.key || v.guid)}"><span class="pic" ${homePic(G, v)}></span><b>${esc(nm)}${fav ? ' <span class="favm">♥</span>' : ''}</b><span class="muted small">${esc(nm !== v.label ? v.label : spotText(G, v))}</span>${v.plate ? `<span class="plate">${esc(v.plate)}</span>` : ''}</button>`; };
      garages = [...by.entries()].sort((x, y) => (['Outside spots', 'Stored and other'].indexOf(x[0]) - ['Outside spots', 'Stored and other'].indexOf(y[0])) || 0).map(([name, vs]) => { const total = spotsOf.get(name), freeHere = Math.max(0, (total || 0) - vs.length);
        return `<div class="gar"><div class="gar-h"><b>${esc(name)}</b><span class="muted small">${total ? `${vs.length} of ${total} spot${total === 1 ? '' : 's'}` : `${vs.length} car${vs.length === 1 ? '' : 's'}`}</span></div>
          <div class="gcars">${vs.map(card).join('')}${freeHere ? `<a class="gcar free" href="#/addcar"><span class="pic">+</span><b>Free spot</b><span class="muted small">Add a car or a build here</span></a>` : ''}</div></div>`; }).join('');
    }
    return `<header class="gh-h"><div><div class="gh-k">${esc(slotName(s))}${G ? ` · ${nf.format(cars.length)} car${cars.length === 1 ? '' : 's'}` : ''}</div><h1 class="gh-t">Your Garage</h1></div>
        <div class="row">${n ? `<a class="chip hot" href="#/save"><span class="lamp"></span>${n} unsaved edit${n === 1 ? '' : 's'}</a>` : ''}<a class="btn go lit" href="#/save">Save &amp; download</a></div></header>
      ${(() => { const T = cars.filter(v => v.key && v.trackerKind && (v.trackerEdit || v.trackerExp)), d = draft(s.file).garage; if (!T.length) return '';
        const all = T.every(v => d.untrack[v.key]);
        return `<div class="card tube yellow" style="margin:0 0 12px;padding:12px 14px"><div class="row" style="justify-content:space-between;align-items:center;gap:10px">
          <span><b>${T.length} car${T.length === 1 ? ' has' : 's have'} a tracker:</b> ${esc(T.map(v => v.appName || v.label).join(', '))}. Mod shops won’t let ${T.length === 1 ? 'it' : 'them'} in. Saving takes ${T.length === 1 ? 'it' : 'them'} out.</span>
          ${all ? '<span class="badge green">will come out on save</span>' : `<button class="btn small go" data-act="untrack-all">Take ${T.length === 1 ? 'it' : 'them'} out</button>`}</div></div>`; })()}
      ${tiles}
      <div class="row" style="align-items:baseline;margin-top:6px"><h2 class="neon cyan soft" style="margin:0">Garages</h2><span class="muted small">Click a car to mod it.</span></div>
      <div class="gars">${garages}</div>`;
  }
  const when = t => { if (!t) return ''; const d = new Date(typeof t === 'number' ? t * 1000 : t); return isNaN(d) ? String(t) : d.toLocaleString(); };
  const fmtDate = d => { const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/.exec(d || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).toLocaleString() : d; };
  async function loadLists() {
    try { S.lib = await api('/api/local-library'); } catch { S.lib = {files: []}; }
    try { if (ST?.console) S.history = await api('/api/local-history'); else S.backups = await api('/api/offline-backups'); } catch { /* none */ }
    render();
  }
  async function openFile(file) {
    if (!file) return;
    const m = /SARC\d{4}|memory\.dat/i.exec(file.name);
    let name = m ? (m[0].toLowerCase() === 'memory.dat' ? 'memory.dat' : m[0].toUpperCase()) : null;
    if (!name) {
      name = await ask(`Which save is “${esc(file.name)}”?`, '<p class="muted">The game names its saves SARC0001 to SARC0010, and the Autosave memory.dat.</p>',
        [...Array(10)].map((_, i) => ['SARC' + String(i + 1).padStart(4, '0'), 'SARC' + String(i + 1).padStart(4, '0')]).concat([['memory.dat', 'Autosave (memory.dat)']]));
      if (!name) return;
    }
    if (ST.localEdit) await api('/api/local-close', {body: {selectionId: ST.selectionId}}).catch(() => {});
    await act(() => api('/api/local-open?name=' + encodeURIComponent(name), {raw: file}), 'Save opened.');
    S.file = null; location.hash = '#/overview';
  }

  // ================================================================ OVERVIEW
  function viewOverview() {
    const s = slot();
    const items = (s.items || []).filter(x => x.kind !== 'other');
    const cash = items.reduce((n, x) => n + (x.value || 0), 0);
    const G = S.garage[s.file]; if (!G) loadGarage(s.file);
    const cars = G?.vehicles?.length ?? null;
    const tile = (label, val, tone, href) => `<a class="card tube ${tone}" href="${href}" style="text-decoration:none;color:inherit"><div class="stat-label">${label}</div><div class="big neon ${tone}">${val}</div></a>`;
    const changes = (s.changes || []);
    return `<div class="page">${pageHead(slotName(s), 'purple', `${s.file === AUTOSAVE ? 'The Autosave' : 'A manual save'}${s.savedAt ? ` · written by the PS5 ${esc(when(s.savedAt))}` : ''} · ${nf.format(Math.round((s.size || 0) / 1024))} KB${s.sizeLimit ? ` of ${nf.format(Math.round(s.sizeLimit / 1024))} KB` : ''}`)}
      <div class="grid">${tile('Money in this save', money(cash), 'green', '#/money')}${tile('Ammo types', nf.format((s.ammo || []).length), 'orange', '#/ammo')}
        ${tile('Vehicles', cars == null ? '…' : nf.format(cars), 'cyan', '#/garage')}${tile('Unsaved edits', nf.format(draftCount(s.file)), 'yellow', '#/save')}</div>
      ${changes.length ? `<div class="card tube green"><h3>Saved changes in this save</h3><ul class="list">${changes.map(c => `<li><div class="grow">${esc(changeText(c))}</div></li>`).join('')}</ul></div>` : ''}
      <div class="card"><h3>What you can do here</h3><div class="tools">
        ${[['money', 'Money', 'Bank, cash, Family Savings', 'green'], ['ammo', 'Ammo', 'Fill every ammo type', 'orange'], ['garage', 'Garage', 'Plates, upgrades, mods, add cars', 'cyan'], ['parts', 'Copy parts', 'Lifts, blacked-out glass, special builds', 'pink'], ['tools', 'More tools', 'Wardrobe, 100%, world, teleport…', 'yellow']]
          .map(([r, n, d, t]) => `<a class="card tube ${t} tool" href="#/${r}"><span class="tool-name neon ${t} soft">${n}</span><span class="muted small">${d}</span></a>`).join('')}</div></div>
    </div>`;
  }
  const CHANGE_KIND = {bank: 'Bank account', cash: 'Cash', savings: 'Family Savings', stash: 'Bed stash', pending: 'BuckMe pending deposits'};
  const changeText = c => CHANGE_KIND[c.kind] && !c.label ? `${CHANGE_KIND[c.kind]}: ${money(c.from)} → ${money(c.to)}` : c.label ? `${c.label}${c.from != null ? `: ${fmtV(c.from)} → ${fmtV(c.to)}` : ''}` : `${c.kind || c.what || 'Change'}${c.from != null ? `: ${fmtV(c.from)} → ${fmtV(c.to)}` : ''}`;
  const fmtV = v => typeof v === 'number' ? nf.format(v) : String(v ?? '');

  // ================================================================ MONEY
  function viewMoney() {
    const s = slot(), d = draft(s.file);
    const items = (s.items || []).filter(x => x.kind !== 'other');
    const rows = items.map(x => {
      const key = `${x.inv}:${x.idx}`, dr = d.money[key], now = dr ? dr.newValue : x.value;
      const top = dr?.stacks ? x.maxStacks : x.max;
      const tone = x.kind === 'cash' ? WHO_TONE(x.inv) : 'green';
      const stacks = (x.kind === 'bank' || x.kind === 'pending') && x.maxStacks > x.max
        ? `<label class="check small" style="grid-column:1/-1"><input type="checkbox" data-act="stacks" data-key="${key}" ${dr?.stacks ? 'checked' : ''}> Allow more than ${money(x.max)}, up to ${money(x.maxStacks)} <span class="badge yellow">experimental</span></label>` : '';
      return `<div class="field ${tone}${dr ? ' edited' : ''}"><div><div class="name neon ${tone} soft">${esc(MONEY_NAME(x))}${x.experimental ? ' <span class="badge yellow">experimental</span>' : ''}</div>
          <div class="now">Now ${money(x.value)}${dr ? ` → <b style="color:var(--yellow-core)">${money(dr.newValue)}</b>` : ''}</div></div>
        <div class="ctl"><input type="number" id="m-${key.replace(':', '-')}" data-keep data-money="${key}" min="0" max="${top}" step="1" value="${now}" class="${dr ? 'changed' : ''}">
          <button class="btn small" data-act="money-max" data-key="${key}">Max</button>${dr ? `<button class="btn small danger" data-act="money-undo" data-key="${key}">Undo</button>` : ''}</div>
        <div class="help">${esc(MONEY_HELP(x))}</div>${stacks}</div>`;
    }).join('');
    return `<div class="page">${pageHead('Money', 'green', 'Change what each account and wallet holds. Nothing is written until you save on <a href="#/save">Save & download</a>.')}
      <div class="row"><button class="btn go" data-act="money-all-max">Max everything</button><span class="muted small">Leaves the experimental accounts alone.</span></div>
      <div class="stack">${rows || '<p class="empty">This save has no money the editor can change.</p>'}</div></div>`;
  }
  function setMoney(key, val, stacks) {
    const s = slot(), d = draft(s.file), x = (s.items || []).find(i => `${i.inv}:${i.idx}` === key);
    if (!x) return;
    const st = stacks ?? d.money[key]?.stacks ?? false;
    const top = st ? x.maxStacks : x.max;
    val = Math.max(0, Math.min(top, Math.floor(Number(val) || 0)));
    if (val === x.value && !st) delete d.money[key];
    else d.money[key] = {inv: x.inv, idx: x.idx, value: x.value, newValue: val, ...(x.kind === 'bank' || x.kind === 'pending' ? {stacks: st} : {})};
    saveDraft();
  }

  // ================================================================ AMMO
  function viewAmmo() {
    const s = slot(), d = draft(s.file);
    const by = {};
    for (const x of s.ammo || []) (by[x.inv] ||= []).push(x);
    const groups = Object.entries(by).map(([inv, list]) => `<div class="card tube ${WHO_TONE(+inv)}"><div class="row"><h2 class="neon ${WHO_TONE(+inv)} soft" style="margin:0">${WHO(+inv)}</h2>
        <button class="btn small go" data-act="ammo-fill" data-inv="${inv}" style="margin-left:auto">Fill all</button></div><div class="stack" style="margin-top:12px">
      ${list.map(x => { const key = `${x.inv}:${x.idx}`, dr = d.ammo[key], now = dr ? dr.newValue : x.value, full = x.full ?? x.max;
        return `<div class="field${dr ? ' edited' : ''}"><div><div class="name">${esc(x.label || x.type)}</div><div class="now">Now ${nf.format(x.value)}${x.full != null ? ` · a full load is ${nf.format(x.full)}` : ''}</div></div>
          <div class="ctl"><input type="number" id="a-${key.replace(':', '-')}" data-keep data-ammo="${key}" min="0" max="${x.max}" value="${now}" class="${dr ? 'changed' : ''}"><button class="btn small" data-act="ammo-set" data-key="${key}" data-v="${full}">Full</button></div></div>`; }).join('')}
      </div></div>`).join('');
    return `<div class="page">${pageHead('Ammo', 'orange', 'Ammo the characters carry, up to a full load (a PS5 cuts anything larger back to it).')}${groups || '<p class="empty">This save has no ammo the editor can change.</p>'}</div>`;
  }
  function setAmmo(key, val) {
    const s = slot(), d = draft(s.file), x = (s.ammo || []).find(i => `${i.inv}:${i.idx}` === key);
    if (!x) return;
    val = Math.max(0, Math.min(x.max, Math.floor(Number(val) || 0)));
    if (val === x.value) delete d.ammo[key]; else d.ammo[key] = {inv: x.inv, idx: x.idx, value: x.value, newValue: val};
    saveDraft();
  }

  // ================================================================ GARAGE
  async function loadGarage(file, again) {
    if (!file || (S.garage[file] && !again) || S.garageWait[file]) return;
    S.garageWait[file] = true;
    try { S.garage[file] = await api('/api/garage?file=' + encodeURIComponent(file)); }
    catch (e) { S.garage[file] = {problem: errText(e), vehicles: []}; }
    S.garageWait[file] = false; render();
  }
  const catIndex = G => { if (!G._cat) G._cat = new Map((G.catalogue || []).map(c => [c.model, c])); return G._cat; };
  function carPic(G, model) {
    const c = model && catIndex(G).get(model), a = c && ART.vehicles?.[c.name];
    return a ? `style="background-image:url('art/vehicles/${esc(a[1])}')"` : '';
  }
  const spotText = (G, v) => { const sp = (G.spots || []).find(x => x.id === v.spotId); return sp ? `${sp.label} · spot ${sp.index + 1}` : ({garage: 'In a garage', storage: 'Stored', impound: 'Impounded', exclusive: 'Edition car'})[v.where] || v.where; };
  function viewGarage() {
    if (slot()?.workbench) return viewWorkbench();
    const s = slot(), G = S.garage[s.file];
    if (!S.donors) loadDonors();                  // the stock builds: Reset car to stock
    if (!G) { loadGarage(s.file); return `<div class="page">${pageHead('Garage', 'cyan')}<p class="muted"><span class="spin"></span> Reading the garage…</p></div>`; }
    if (G.problem) return `<div class="page">${pageHead('Garage', 'cyan')}<div class="note red"><b>The garage can’t be read in this save.</b> ${esc(G.problem)}</div></div>`;
    const d = draft(s.file).garage;
    loadFavs();
    const sel = (G.vehicles || []).find(v => (v.key || v.guid) === S.sel);
    const favN = (G.vehicles || []).filter(v => isFav('cars', carFavKey(v))).length;
    if (S.gFav && !favN) S.gFav = false;
    const plan = planSpots(G, d), pend = pendingCars(s.file), spotOf = id => (G.spots || []).find(x => x.id === id);
    const inG = v => { const f = S.gGarage || ''; if (!f) return true; const sp = spotOf(v.spotId);
      return f === 'outside' ? !!sp?.ambient : f === 'other' ? !sp : sp?.property === f && !sp.ambient; };
    const cards = (G.vehicles || []).filter(v => (!S.gFav || isFav('cars', carFavKey(v))) && inG(v)).map(v => {
      const id = v.key || v.guid, edited = d.plates[v.key] || d.upgrades[v.key]?.length || Object.keys(d.mods[v.key] || {}).length || d.untrack[v.key] || ['bp', 'finish', 'owners', 'specs', 'sirens', 'cond'].some(k => v.key in (d[k] || {})) || d.trunks?.[v.guid];
      const tunable = v.key && v.partsEdit;
      return `<div class="car ${v.policeLook ? 'purple' : 'cyan'}${S.sel === id ? ' sel' : ''}" data-act="car" data-id="${esc(id)}" role="button" tabindex="0">
        <div class="pic" ${carPic(G, v.model)}>${carPic(G, v.model) ? '' : 'NO PHOTO'}</div>
        <div class="nm">${esc(v.label)}</div><div class="meta">${esc(spotText(G, v))}</div>
        <div class="tags">${isFav('cars', carFavKey(v)) ? '<span class="badge pink" title="Favorite">♥</span>' : ''}${v.plate ? `<span class="plate">${esc(v.plate)}</span>` : ''}${v.trackerKind ? '<span class="badge orange">tracker</span>' : ''}${v.tagged ? '<span class="badge red">red tag</span>' : ''}${edited ? '<span class="badge yellow">edited</span>' : ''}</div>
        ${tunable ? `<div class="car-go"><button class="btn small primary" data-act="go-car" data-to="mods" data-key="${esc(v.key)}">Mod shop</button><button class="btn small" data-act="go-car" data-to="tune" data-key="${esc(v.key)}">Tuning</button></div>` : ''}</div>`;
    }).join('');
    // CARS YOU PICKED (Dec 12): where each goes, and Tune it right away (no saving first)
    const pendCard = c => { const i = +c.pick.slice(1), where = c.replaces ? `In place of your ${esc(carOf(s.file, c.replaces)?.label || 'car')}` : c.spotId ? `Goes in ${esc(spotName(G, c.spotId))}` : c.standout ? 'Goes in the spot you picked' : '<span class="red-t">No free garage spot</span>';
      const tuned = Object.keys(d.swap[c.key] || {}).length + (d.upgrades[c.key]?.length || 0);
      return `<div class="car ghost ${c.build ? 'pink' : 'green'}"><div class="pic" ${carPic(G, c.model)}></div><div class="nm">${c.build ? '★ ' : ''}${esc(c.appName || c.label)}</div>
        <div class="meta">${where} · not in the save yet</div>${tuned ? `<div class="tags"><span class="badge cyan">${tuned} tuning change${tuned === 1 ? '' : 's'}</span></div>` : ''}
        <div class="row"><button class="btn small primary lit" data-act="tn-open" data-key="${esc(c.key)}">Tune it</button><button class="btn small danger" data-act="${c.build ? 'ac-undo' : 'add-undo'}" data-id="${esc(c.pick)}" data-i="${i}">Don’t add</button></div></div>`; };
    const adds = pend.filter(c => { const f = S.gGarage || ''; if (!f) return true; const sp = spotOf(c.spotId); return f === 'other' ? !sp : sp?.property === f; }).map(pendCard).join('');
    const sharedCards = '';
    // YOUR GARAGES (Dec 12): every garage you own and what's in it (with your picks where they'll go); outside parking apart
    const props = (G.properties || []).filter(pr => pr.owned && (G.spots || []).some(sp => sp.property === pr.id && !sp.ambient));
    const tile = pr => { const sps = (G.spots || []).filter(sp => sp.property === pr.id && !sp.ambient), ids = new Set(sps.map(x => x.id));
      const cars = (G.vehicles || []).filter(v => ids.has(v.spotId)), newHere = pend.filter(c => ids.has(c.spotId)), used = cars.length + newHere.length, free = Math.max(0, sps.length - used);
      return `<button class="gtile${S.gGarage === pr.id ? ' on' : ''}" data-act="g-garage" data-id="${esc(pr.id)}"><b>${esc(pr.label)}</b>
        <span class="muted small">${free ? `${free} of ${sps.length} free` : 'Full'}${pr.kind && pr.kind !== 'garage' ? ' · ' + esc({safehouse: 'Safehouse', story: 'Story safehouse', edition: 'Edition garage', unavailable: 'Never on sale'}[pr.kind] || pr.kind) : ''}${newHere.length ? ` · <span class="green-t">${newHere.length} new</span>` : ''}</span>
        <span class="gbar"><i style="width:${Math.round(100 * cars.length / sps.length)}%"></i><i class="n" style="width:${Math.round(100 * newHere.length / sps.length)}%"></i></span>
        <span class="gcars">${[...cars.map(v => esc(v.appName || v.label)), ...newHere.map(c => `<span class="green-t">+ ${esc(c.appName || c.label)}</span>`)].join(' · ') || '<span class="muted">empty</span>'}</span></button>`; };
    const outside = (G.vehicles || []).filter(v => spotOf(v.spotId)?.ambient), other = (G.vehicles || []).filter(v => !spotOf(v.spotId));
    const freeOut = (G.spots || []).filter(sp => sp.ambient && sp.free).length, indoorLeft = Math.max(0, (G.freeSpots || 0) - pend.filter(c => c.spotId).length);
    const garagesCard = `<div class="card tube cyan"><div class="row"><h2 class="neon cyan soft" style="margin:0">Your garages</h2><span class="muted small">${nf.format(indoorLeft)} free garage spot${indoorLeft === 1 ? '' : 's'} left${pend.length ? ' after your picks' : ''}</span></div>
      <div class="gtiles"><button class="gtile${!S.gGarage ? ' on' : ''}" data-act="g-garage" data-id=""><b>All garages</b><span class="muted small">${nf.format((G.vehicles || []).length)} vehicles${pend.length ? ` · <span class="green-t">${pend.length} new</span>` : ''}</span></button>
        ${props.map(tile).join('')}
        ${outside.length ? `<button class="gtile warn${S.gGarage === 'outside' ? ' on' : ''}" data-act="g-garage" data-id="outside"><b>Outside parking</b><span class="small red-t">${outside.length} car${outside.length === 1 ? '' : 's'} parked outside</span><span class="gcars">${outside.map(v => esc(v.appName || v.label)).join(' · ')}</span></button>` : ''}
        ${other.length ? `<button class="gtile${S.gGarage === 'other' ? ' on' : ''}" data-act="g-garage" data-id="other"><b>Not in a garage</b><span class="muted small">${other.length} vehicle${other.length === 1 ? '' : 's'} (stored, the phone, the world)</span></button>` : ''}</div>
      ${parkWarn(G, indoorLeft, freeOut, outside)}</div>`;
    return `<div class="page">${pageHead('Garage', 'cyan', `${nf.format((G.vehicles || []).length)} vehicles · ${nf.format(G.freeSpots ?? 0)} free garage spots. Pick a car to change its plate, upgrades and parts.`)}
      <div class="row"><a class="btn primary lit" href="#/addcar">Add a car</a>${G.freeSpots ? '' : '<span class="muted small">No free garage spot: buy a garage in the game, or replace a car with a build.</span>'}
        ${favN ? `<div class="acsubs" style="margin:0 0 0 auto"><button class="acsub${S.gFav ? '' : ' on'}" data-act="g-fav" data-on="">All cars</button><button class="acsub${S.gFav ? ' on' : ''}" data-act="g-fav" data-on="1">♥ Favorites <span>${favN}</span></button></div>` : ''}</div>
      ${garagesCard}
      ${looseCard(G, d)}
      ${sel ? carDetail(G, sel, d) : ''}
      <div class="cars">${adds}${sharedCards}${cards || '<p class="empty">No vehicles in this save.</p>'}</div></div>`;
  }
  // OUTSIDE PARKING (Dec 12): this app never puts a car there (the engine refuses it too, parking_blocked). Cars parked
  // outside a safehouse can crash the game when they spawn, and ScooterBrothers can't deliver them.
  function parkWarn(G, indoorLeft, freeOut, outside = []) {
    const parts = [];
    if (indoorLeft <= 0 && freeOut > 0) parts.push(`<b>The only free spots left are outside parking.</b> This app doesn’t put cars there: a car parked outside a safehouse can crash the game when it spawns, and ScooterBrothers can’t deliver it. <b>To fix it:</b> free a spot inside a garage (sell or remove a car), buy another garage in the game, or put a build in place of a car you have.`);
    if (outside.length) parts.push(`<b>${outside.length === 1 ? 'A car is' : outside.length + ' cars are'} parked outside</b> (${outside.map(v => esc(v.appName || v.label)).join(', ')}): ${outside.length === 1 ? 'it' : 'they'} can crash the game when ${outside.length === 1 ? 'it spawns' : 'they spawn'}. Move ${outside.length === 1 ? 'it' : 'them'} into a garage spot from the car’s page here, or in the game.`);
    return parts.length ? `<div class="note red park-warn">${parts.join('<br>')}</div>` : '';
  }
  // FAVORITES (Dec 11): a garage car is known by its model and plate, so it stays a favorite across saves and edits
  const carFavKey = v => `${v.model}:${String(v.plate || '').replace(/\s+/g, ' ').trim() || String(v.key || '').slice(0, 40)}`.replace(/[^A-Za-z0-9:_ .-]/g, '');
  // MAKE IT YOURS for a car the save holds but no garage has: the one you drove last, that the game won't park or register
  function looseCard(G, d) {
    const L = (G.looseRecords || []).filter(x => x.cloneable);
    if (!L.length) return '';
    const spotLabel = id => { const sp = (G.spots || []).find(x => x.id === id); return sp ? `${sp.label}, spot ${sp.index + 1}` : id; };
    const free = (G.spots || []).filter(x => x.free && !x.experimental);
    const taken = (G.vehicles || []).filter(v => v.spotId && v.where === 'garage' && v.key);
    return `<div class="card tube pink"><h2 class="neon pink soft">Cars you drove but don’t own</h2>
      <p class="sub">The save remembers these, but no garage has them: like a car the game won’t let you park or register. You can put your own copy of one in a garage spot: same parts and plate, written like a car you bought. <span class="badge yellow">experimental · untested on a PS5</span></p>
      ${L.map(x => { const o = d.own[x.key];
        return `<div class="row" style="align-items:center;gap:12px;margin-top:10px"><div class="pic" style="width:120px;height:68px" ${carPic(G, x.model)}></div>
          <div class="grow"><div class="t"><b>${esc(x.label)}</b> ${x.plate ? `<span class="plate">${esc(x.plate)}</span>` : ''}</div><div class="muted small">${nf.format(x.partWords.length)} parts${x.tag !== 'garage_seen' ? ' · the game never parks this model in a garage itself, so this is a real experiment' : ''}</div></div>
          ${o ? `<span class="badge green">goes in ${esc(spotLabel(o.spot))}${o.replace ? ` in place of your ${esc((G.vehicles || []).find(v => v.key === o.replace)?.label || 'car')}` : ''} when you save</span><button class="btn small" data-act="own-undo" data-key="${esc(x.key)}">Undo</button>`
            : `<select id="own-${esc(x.key)}" data-keep>${free.map(sp => `<option value="${esc(sp.id)}|">${esc(spotLabel(sp.id))} (free)</option>`).join('')}${taken.map(v => `<option value="${esc(v.spotId)}|${esc(v.key)}">Replace your ${esc(v.label)} (${esc(spotLabel(v.spotId))})</option>`).join('')}</select>
              <button class="btn primary lit" data-act="own-loose" data-key="${esc(x.key)}" data-model="${esc(x.model)}" data-label="${esc(x.label)}" ${free.length || taken.length ? '' : 'disabled'}>Make it mine</button>`}</div>`; }).join('')}
      <p class="muted small" style="margin-top:10px">Picking “Replace” takes that car out of the save to free its spot. If the game won’t keep the copy, put the originals back with Undo all saved edits, or load your older save.</p></div>`;
  }
  // PHONE NAME (Predatuh): the name the phone's vehicle app shows, two words from the game's own lists
  function phoneName(G, v, d) {
    if (!v.key || v.where !== 'garage' || !(G.appNames || []).length) return '';
    const cur = d.names?.[v.key] || v.nameWords || ['00000000', '00000000'], L = G.appNames;
    const sel = which => `<select data-act="car-name" data-key="${esc(v.key)}" data-which="${which}"><option value="00000000">${which ? '(no second word)' : '(no first word)'}</option>
      <optgroup label="First words">${L.filter(n => n.list === 'first').map(n => `<option value="${n.hash}" ${cur[which] === n.hash ? 'selected' : ''}>${esc(n.text)}</option>`).join('')}</optgroup>
      <optgroup label="Last words">${L.filter(n => n.list === 'last').map(n => `<option value="${n.hash}" ${cur[which] === n.hash ? 'selected' : ''}>${esc(n.text)}</option>`).join('')}</optgroup></select>`;
    const txt = cur.map(h => L.find(n => n.hash === h)?.text).filter(Boolean).join(' ');
    return `<div class="card"><h3>Phone name <span class="badge yellow">experimental</span></h3><div class="row">${sel(0)}${sel(1)}<span class="badge cyan">“${esc(txt || v.label)}”</span>
      ${d.names?.[v.key] ? `<button class="btn small danger" data-act="car-name-undo" data-key="${esc(v.key)}">Undo</button>` : ''}</div>
      <p class="muted small" style="margin:8px 0 0">What the phone’s vehicle app calls this car. The app has no text box: a name is two words from the game’s own lists (either word can be empty).</p></div>`;
  }
  function carDetail(G, v, d) {
    const key = v.key;
    const plate = v.plateEdit ? `<div class="card"><h3>Plate</h3><div class="row"><span class="plate">${esc(v.plate || 'none')}</span>
        <input type="text" id="plate" data-keep maxlength="8" placeholder="e.g. PRE DAT" value="${esc(d.plates[key]?.to || '')}" style="width:150px;text-transform:uppercase">
        <button class="btn small primary" data-act="plate" data-key="${esc(key)}">Set plate</button>${d.plates[key] ? `<button class="btn small danger" data-act="plate-undo" data-key="${esc(key)}">Undo</button>` : ''}</div>
        <p class="muted small" style="margin:8px 0 0">Up to 3 letters or numbers, a space, up to 3 more (the state emblem sits in the middle).${v.plateTested === false ? ' Not tested on a PS5 for this car yet.' : ''}</p></div>` : '';
    const ups = v.upgradeEdit && v.upgrades ? `<div class="card"><h3>Performance</h3><div class="row">${(G.upgrades?.items || []).map(u => {
        const have = v.upgrades.installed?.includes(u.id), can = v.upgrades.canAdd?.includes(u.id), on = (d.upgrades[key] || []).includes(u.id);
        return `<label class="check"><input type="checkbox" data-act="upgrade" data-key="${esc(key)}" data-up="${u.id}" ${have || on ? 'checked' : ''} ${have || !can ? 'disabled' : ''}> ${esc(u.label)}${have ? ' <span class="muted small">(fitted)</span>' : ''}</label>`; }).join('')}</div>
        <p class="muted small" style="margin:8px 0 0">${esc(G.upgrades?.why || '')}</p></div>` : '';
    const tracker = v.trackerKind ? `<div class="card"><h3>Tracker</h3>${v.trackerEdit ? `<label class="check"><input type="checkbox" data-act="untrack" data-key="${esc(key)}" ${d.untrack[key] ? 'checked' : ''}> Take the ${esc(v.trackerKind)} tracker out (a mod shop can refuse a car that has one; tested on a PS5)</label>` : `<p class="muted">It has a ${esc(v.trackerKind)} tracker that can’t be taken out here (${esc(v.trackerWhy || 'layout')}).</p>`}</div>` : '';
    const slotsOf = G.mods?.models?.[v.model] || [];
    if (v.modEdit && slotsOf.length && !M3S && !M3W) m3Load();
    const mods = v.modEdit && slotsOf.length ? `<div class="card"><h3>Body parts, wheels and shop options <span class="badge yellow">experimental</span></h3>
        <p class="muted small" style="margin:-4px 0 12px">What this car has in each of the mod shop’s slots, with a picture of the part. Pick one to change it in Mod shop, where every option shows its 3D picture.</p>
        ${[[true, ''], [false, 'Shop options: finishes, plates, colours, upgrades']].map(([want3d, head]) => { const L = slotsOf.filter(sl => !!M3S?.ready?.()?.slotByName?.[sl.slot]?.parts?.some(p => p.pieces) === want3d); if (!L.length) return '';
          return `${head ? `<div class="mo-sec" style="margin:14px 0 8px">${head}</div>` : ''}<div class="slotpics${want3d ? '' : ' flat'}">${L.map(sl => {
          const cur = v.mods?.slots?.[sl.slot], sw = Object.values(d.swap[key] || {}).find(x => x.slot === sl.slot && !x.rearOf);
          const part = sw ? sw.part : sl.slot in (d.mods[key] || {}) ? d.mods[key][sl.slot] : cur?.part ?? null, edited = !!sw || sl.slot in (d.mods[key] || {});
          const pic = !want3d ? '' : part && M3S?.picModel?.(part, v.model) ? mxPic(part, v.model) : '<span class="mxp-pic empty"></span>';
          return `<button class="slotpic${edited ? ' edited' : ''}" data-act="mx-goto" data-key="${esc(key)}" data-slot="${esc(sl.slot)}" ${cur?.locked ? 'title="Locked for the shop edit on this car"' : ''}>${pic}<span class="sl">${esc(sl.label)}</span><b>${esc(part ? (sl.slot === 'wheel_rim_size' ? `Size ${sizeNum(part)}` : shopName(part) || part) : sl.nullable ? 'Stock (nothing)' : 'Stock')}</b>${edited ? '<span class="badge yellow">changed</span>' : ''}</button>`;
        }).join('')}</div>`; }).join('')}</div>` : v.modWhy && v.modWhy !== 'no_slots' ? `<div class="card"><h3>Body parts</h3><p class="muted">Parts can’t be changed on this car (${esc(({not_parked: 'it isn’t parked in a garage spot', no_record: 'it has no parts record yet: drive it once in the game and save', shared: 'its record is shared', street_record: 'it was last saved on the street'})[v.modWhy] || v.modWhy)}).</p></div>` : '';
    const parts = (v.installedParts || []).length ? `<details class="card"><summary class="stat-label" style="cursor:pointer">Shop parts this car has bought (its save rows)</summary><ul class="list" style="margin-top:10px">${v.installedParts.map(p => `<li>${esc(typeof p === 'string' ? p : (p.label || p.slot))}</li>`).join('')}</ul></details>` : '';
    return `<div class="card tube cyan detail"><div class="row"><h2 class="neon cyan soft" style="margin:0">${esc(v.label)}</h2><span class="muted">${esc(spotText(G, v))}</span><button class="btn small" data-act="car" data-id="" style="margin-left:auto">Close</button></div>
      ${key && v.partsEdit ? `<div class="car-big-go"><button class="btn primary lit" data-act="go-car" data-to="mods" data-key="${esc(key)}"><b>Mod shop</b><span>rims, body parts, paint finish, carbon, armor, plates</span></button><button class="btn lit" data-act="go-car" data-to="tune" data-key="${esc(key)}"><b>Tuning</b><span>lift, stance, wheel size, engine, handling</span></button></div>` : ''}
      ${v.cloneable ? `<div class="card tube ${d.own[key] ? 'green' : 'pink'}"><h3>Make it yours <span class="badge yellow">experimental · untested on a PS5</span></h3>
        <p class="muted small" style="margin:-4px 0 10px">For a car you found in the world and can’t register: swaps it for your own copy in the same spot. Same model, every part (lift, wheels, tint, the lot) and the same plate, written the way the game writes a car you bought. Any tracker comes out. Shop parts it had bought show as stock in the Mod shop.</p>
        ${d.own[key] ? `<div class="row"><span class="badge green">will be made yours when you save</span><button class="btn small" data-act="own-undo" data-key="${esc(key)}">Undo</button></div>`
          : `<button class="btn primary lit" data-act="own" data-key="${esc(key)}" data-model="${esc(v.model)}" data-spot="${esc(v.spotId || '')}" ${v.spotId ? '' : 'disabled'}>Make this ${esc(v.label)} mine</button>`}</div>` : ''}
      ${v.partsEdit ? `<div class="card"><h3>Reset to stock <span class="badge yellow">experimental</span></h3><p class="muted small" style="margin:-4px 0 10px">Every part back to a stock ${esc(v.label)}: copied parts, swaps, mod-shop parts and upgrades off. The plate stays.</p>
        ${d.reset?.[key] ? `<div class="row"><span class="badge green">resets when you save</span><button class="btn small" data-act="reset-undo" data-key="${esc(key)}">Undo</button></div>` : `<button class="btn small danger" data-act="car-reset" data-key="${esc(key)}" ${stockOf(v.model) ? '' : 'disabled'}>Reset car to stock</button>`}</div>` : ''}
      ${v.key && v.where === 'garage' ? `<div class="card"><div class="row"><h3 style="margin:0">My Builds</h3><button class="btn small" data-act="car-fav" data-key="${esc(carFavKey(v))}" style="margin-left:auto">${isFav('cars', carFavKey(v)) ? '♥ Favorite' : '♡ Add to favorites'}</button><button class="btn small primary lit" data-act="mb-save" data-key="${esc(v.key)}">Save as My Build</button></div><p class="muted small" style="margin:8px 0 0">Keep this car's whole build (every part, wheels, ride height, colors, plate and phone name) on this PC, to drop into any save later or swap in for another car.</p></div>` : ''}
      ${plate}${phoneName(G, v, d)}${ups}${tracker}${mods}
      <div class="note purple"><b>Bulletproof, paint finish, full carbon, plate designs, police, trunk, presets and more</b> are in the <a href="#/mods" data-act="cx-goshop" data-key="${esc(key)}">Mod shop</a> with this car picked.</div>
      <div class="card"><h3>Copy parts <span class="badge yellow">experimental</span></h3><p class="muted small" style="margin:-4px 0 10px">Move the parts that make a car special, like a lift or a blacked-out windshield, from one car to another.</p>
        <div class="row">${v.partWords?.length ? `<button class="btn small primary" data-act="cp-open" data-from="save:${esc(v.key)}">Copy this car’s parts to another car</button>` : ''}${v.partsEdit ? `<button class="btn small" data-act="cp-open" data-to="${esc(v.key)}">Copy parts onto this car</button>` : ''}</div></div>
      <div class="note purple"><b>Ride height and suspension:</b> a save only lists which parts a car has fitted. A truck sits higher or lower only when one of its parts sets that, like the Cultivator Sandking’s lift. Use <b>Copy parts</b> above to try one on another truck.</div>
      ${parts}</div>`;
  }

  // ================================================================ CAR EXTRAS (1.2.2, Tanner: "lets add 1 2 3 5 6 7 8 9
  // 10 11"): Save Garage's car tools (1.54.0 to 1.62.0, engine/garage.py) in the neon Garage, each kept in the draft and
  // written by Save & download with the rest: bulletproof ("bulletproof", 1.61.0), paint finish ("finishes"), full carbon
  // (the Mod shop's part finish lists, "mods"), registered to ("owners"), police spec and lights ("specs", "sirens"),
  // condition ("condition"), trunk ("trunks"), plate designs (the plate_front_rear list, "mods"), and presets (Save
  // Garage's own SGP codes, kept in the same browser store as the classic studio's). All experimental.
  const cxX = t => `<span class="badge yellow">${esc(t || 'experimental')}</span>`;
  // ---- BULLETPROOF (garage.py PROTECTION; Save Garage 1.61.0, PRs #395/#397): glass, run-flat tires, body armor
  const BP_LABEL = {glass: 'Bulletproof windows', tyres: 'Run-flat tires', body: 'Body armor'};
  const cxBpNow = v => v.protectionStacked ? 'stack' : (v.protection || []).length >= 3 ? 'on' : (v.protection || []).length ? 'part' : 'off';
  function cxBulletproof(file, v, g) {
    if (!v.key || !v.protectionEdit) return '';
    const now = cxBpNow(v), pick = v.key in g.bp ? (g.bp[v.key] === 'stack' ? 'stack' : g.bp[v.key] ? 'on' : 'off') : null, cur = pick || now;
    const seg = (val, t) => `<button class="tn-seg${cur === val ? ' on' : ''}" data-act="cx-bp" data-key="${esc(v.key)}" data-v="${val}">${t}</button>`;
    const has = (v.protection || []).map(p => BP_LABEL[p]).join(', ');
    return `<div class="card${pick ? ' edited' : ''}"><div class="row"><h3 style="margin:0">Bulletproof</h3>${cxX()}${pick ? `<button class="btn small" data-act="cx-bp" data-key="${esc(v.key)}" data-v="" style="margin-left:auto">Undo</button>` : ''}</div>
      <div class="tn-segs" style="margin-top:10px">${seg('off', 'Off')}${seg('on', 'Bulletproof (3 parts)')}${seg('stack', 'Stacked (5 parts)')}</div>
      <p class="muted small" style="margin:8px 0 0">Now: ${esc(now === 'stack' ? 'windows plus both tire and armor grades (5 parts)' : has || 'none')}${now === 'part' ? ' (only some of it)' : ''}.${v.protectionWeak ? ' Its body armor is a grade players saw bullets go through: Bulletproof fits the one that stops them.' : ''}</p>
      <p class="muted small" style="margin:6px 0 0">The game’s own armor parts. Bullets don’t break the windows (a window let down or shot open can’t go back up), shot tires go flat but the car keeps rolling, and the body stops bullets, though explosions can still wreck it. Stacked fits both grades of tires and armor: players saw a higher strength rating with all five. Tested on an Xbox by players, not on a PS5 yet.</p></div>`;
  }
  // ---- PAINT FINISH (garage.py PAINT FINISH; Save Garage 1.57.0): the mod shop's Paint Type, color shift ones first
  function cxFinishName(G, it) {
    const all = G?.paintFinishes?.items || [], f = all.find(x => x.item === it);
    if (!f) return 'A finish the game doesn’t name';
    if (f.name) return f.name;
    return `Color shift ${all.filter(x => x.shift && !x.name).findIndex(x => x.item === it) + 1}`;
  }
  function cxFinish(file, G, v, g) {
    const items = G?.paintFinishes?.items || [], pf = v.paintFinish;
    if (!v.key || !items.length || !pf) return '';
    if (!pf.edit) return pf.why === 'paint_pns' ? `<div class="card"><h3>Paint finish</h3><p class="muted small">This car has a Pay ’n’ Spray respray, so its paint finish is left alone.</p></div>` : '';
    const pick = g.finish[v.key] || null, now = pf.item || null, cur = pick || now;
    const chip = f => `<button class="tn-seg${f.item === cur ? ' on' : ''}" data-act="cx-finish" data-key="${esc(v.key)}" data-item="${esc(f.item)}" ${f.seenOn?.length ? `title="As on ${esc(f.seenOn.slice(0, 2).join(', '))}"` : ''}>${esc(cxFinishName(G, f.item))}${f.shop ? '' : ' <span class="tn-x">not sold</span>'}</button>`;
    return `<div class="card wide${pick ? ' edited' : ''}"><div class="row"><h3 style="margin:0">Paint finish</h3>${cxX()}${pick ? `<button class="btn small" data-act="cx-finish" data-key="${esc(v.key)}" data-item="" style="margin-left:auto">Undo</button>` : ''}</div>
      <p class="muted small" style="margin:6px 0 10px">Now: <b>${esc(now ? cxFinishName(G, now) : 'stock')}</b>${pick ? ` → <b class="yellow-t">${esc(cxFinishName(G, pick))}</b>` : ''}. The 3D view shows a rough look of it. The mod shop’s Paint Type, including finishes it never sells. Color shift (holographic, chameleon) changes between the car’s color and its partner color with the light and the angle, so how it looks depends on the car and its colors. Not tested on a PS5 yet.</p>
      <div class="mo-sec">Color shift</div><div class="tn-segs wrap">${items.filter(f => f.shift).map(chip).join('')}</div>
      <div class="mo-sec" style="margin-top:10px">Other finishes</div><div class="tn-segs wrap">${items.filter(f => !f.shift).map(chip).join('')}</div></div>`;
  }
  // ---- FULL CARBON (expcodes' fork via Save Garage 1.57.0: stCarbon): every part finish list of the car that has a
  // carbon option set to one weave, through the Mod shop's own lists (so each goes in with its shop row, as the shop does)
  const CARBON = ['Twill Weave Gloss Carbon', 'Twill Weave Matte Carbon', 'Plain Gloss Carbon', 'Plain Dry Carbon', 'Forged Gloss Carbon', 'Forged Dry Carbon',
    'Large Twill Weave Gloss Carbon', 'Large Twill Weave Dry Carbon', 'Large Plain Gloss Carbon', 'Large Plain Dry Carbon', 'Large Forged Gloss Carbon', 'Large Forged Dry Carbon'];
  const cxRaw = p => String(shopName(p) || '');
  const cxCarbonSlots = (G, v) => (G?.mods?.models?.[v.model] || []).filter(x => /^respray_/.test(x.slot) && (x.options || []).some(p => /carbon/i.test(cxRaw(p))));
  function cxCarbonOpt(sl, want) {
    const kind = t => ({weave: /forged/.test(t) ? 'forged' : /plain/.test(t) ? 'plain' : /twill/.test(t) ? 'twill' : '', dry: /dry|matte/.test(t), large: /large/.test(t)});
    const w = want.toLowerCase(), k = kind(w);
    let best = null, top = -1;
    for (const p of sl.options || []) {
      const t = cxRaw(p).toLowerCase();
      if (!/carbon/.test(t) || / \+ |package/.test(t)) continue;
      const c = kind(t), n = t.endsWith(w) ? 100 : (c.weave === k.weave ? 8 : 0) + (c.dry === k.dry ? 4 : 0) + (c.large === k.large ? 2 : 0);
      if (n > top) { top = n; best = p; }
    }
    return best;
  }
  const cxSlotNow = (g, v, slotName) => slotName in (g.mods[v.key] || {}) ? g.mods[v.key][slotName] : v.mods?.slots?.[slotName]?.part ?? null;
  function cxCarbon(file, G, v, g) {
    if (!v.key || !v.modEdit) return '';
    const sls = cxCarbonSlots(G, v);
    if (!sls.length) return '';
    const have = CARBON.filter(c => sls.some(sl => sl.options.some(p => cxRaw(p).toLowerCase().endsWith(c.toLowerCase()))));
    const onAll = c => sls.every(sl => cxSlotNow(g, v, sl.slot) === cxCarbonOpt(sl, c));
    const pend = sls.filter(sl => sl.slot in (g.mods[v.key] || {})).length;
    const name = c => c.replace(/ Carbon$/, '');
    return `<div class="card${pend ? ' edited' : ''}"><div class="row"><h3 style="margin:0">Full carbon</h3>${cxX()}<span class="muted small">${nf.format(sls.length)} panels on this car</span>${pend ? `<button class="btn small" data-act="cx-carbon" data-key="${esc(v.key)}" data-c="" style="margin-left:auto">Undo</button>` : ''}</div>
      <p class="muted small" style="margin:6px 0 10px">Every panel this car’s mod shop can finish in carbon (hood, bumpers, mirrors, roof, trim…) set to one weave, the way the shop writes each one. Fenders and doors stay painted: the game has no carbon for them. Not tested on a PS5 yet.</p>
      <div class="tn-segs wrap">${have.map(c => `<button class="tn-seg${onAll(c) ? ' on' : ''}" data-act="cx-carbon" data-key="${esc(v.key)}" data-c="${esc(c)}">${esc(name(c))}</button>`).join('')}
        <button class="tn-seg" data-act="cx-carbon" data-key="${esc(v.key)}" data-c="paint">All painted (stock)</button></div></div>`;
  }
  function cxCarbonSet(file, v, c) {
    const G = S.garage[file], g = draft(file).garage, sls = cxCarbonSlots(G, v);
    let n = 0;
    for (const sl of sls) {
      if (!c) { if (g.mods[v.key]) delete g.mods[v.key][sl.slot]; continue; }
      const p = c === 'paint' ? (sl.stock?.[0] ?? (sl.nullable ? null : undefined)) : cxCarbonOpt(sl, c);
      if (p === undefined || (c !== 'paint' && p == null)) continue;
      const own = v.mods?.slots?.[sl.slot]?.part ?? null;
      if (v.mods?.slots?.[sl.slot]?.locked) continue;
      if ((p ?? null) === own) { if (g.mods[v.key]) delete g.mods[v.key][sl.slot]; } else { (g.mods[v.key] ||= {})[sl.slot] = p; n++; }
    }
    if (g.mods[v.key] && !Object.keys(g.mods[v.key]).length) delete g.mods[v.key];
    saveDraft();
    return n;
  }
  // ---- REGISTERED TO (garage.py OWNERS, PR #132 by NexusRisen): Jason, Lucia or both
  function cxOwner(v, g) {
    if (!v.key || !v.ownerEdit) return '';
    const base = v.owner || '', edited = v.key in g.owners, cur = edited ? g.owners[v.key] : base;
    const seg = (val, t) => `<button class="tn-seg${cur === val ? ' on' : ''}" data-act="cx-owner" data-key="${esc(v.key)}" data-v="${val}">${t}</button>`;
    return `<div class="card${edited ? ' edited' : ''}"><div class="row"><h3 style="margin:0">Registered to</h3>${cxX()}${edited ? `<button class="btn small" data-act="cx-owner" data-key="${esc(v.key)}" data-v="undo" style="margin-left:auto">Undo</button>` : ''}</div>
      <div class="tn-segs" style="margin-top:10px">${seg('jason', 'Jason')}${seg('lucia', 'Lucia')}${seg('', 'Both')}</div>
      <p class="muted small" style="margin:8px 0 0">The game registers each garage car to Jason, to Lucia or to both. Not tested on a PS5: what the game does when it changes isn’t known yet.</p></div>`;
  }
  // ---- POLICE (garage.py POLICE SPEC, #155; LIGHTS AND SIREN, 1.54.0)
  const SIREN_COLORS = {red_blue: 'Red and blue', blue: 'Blue only', amber: 'Amber'};
  function cxPolice(file, G, v, g) {
    if (!v.key) return '';
    const parts = [];
    if (v.specEdit) {
      const want = typeof g.specs[v.key] === 'boolean' ? g.specs[v.key] : !!v.policeSpec;
      const seg = (val, t) => `<button class="tn-seg${want === val ? ' on' : ''}" data-act="cx-spec" data-key="${esc(v.key)}" data-v="${val ? 1 : 0}">${t}</button>`;
      parts.push(`<div class="tn-row"><div class="tn-rh"><b>Police spec</b>${v.specTested ? '<span class="kt-tag ok">tested on a PS5 (Bison 1800)</span>' : '<span class="kt-tag">not tested on this car yet</span>'}</div><div class="tn-segs">${seg(false, 'Normal')}${seg(true, 'Police')}</div>
        <p class="tn-note">The game treats it as a police vehicle: traffic made way for a Bison 1800 on its police spec when its siren was on, and the siren sound comes with it. A police vehicle takes no fuel at a gas station and a mod shop won’t work on it, so switch it back before you customize it.</p></div>`);
    }
    const opts = G?.sirens?.options || [];
    if (v.sirenEdit && opts.length) {
      const kit = G.sirens.kits?.[v.model] || {liveries: [], lights: [], sound: null}, base = {...(v.siren || {}), bar: v.siren?.bar || ''}, st = g.sirens[v.key] || {};
      const k = esc(v.key), dept = keys => (keys || []).map(x => G.sirens.departments?.[x] || x).join(', ');
      const curBar = 'bar' in st ? (st.bar || '') : base.bar;
      parts.push(`<div class="tn-row"><div class="tn-rh"><b>Roof light bar</b></div><select data-act="cx-siren" data-key="${k}" data-f="bar"><option value=""${curBar === '' ? ' selected' : ''}>None (bare roof)</option>${opts.map(o => `<option value="${esc(o.hash)}"${curBar === o.hash ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
        <p class="tn-note">Another light bar from the game’s police cars. On a car whose own police versions use another bar, the game may show it oddly.</p></div>`);
      if (kit.liveries.length > 1) { const cur = st.livery || base.livery || '';
        parts.push(`<div class="tn-row"><div class="tn-rh"><b>Department livery</b></div><select data-act="cx-siren" data-key="${k}" data-f="livery">${kit.liveries.some(o => o.hash === cur) ? '' : `<option value="">${cur ? 'As it is now' : 'None'}</option>`}${kit.liveries.map(o => `<option value="${esc(o.hash)}"${cur === o.hash ? ' selected' : ''}>${esc(o.departments?.length ? dept(o.departments) : 'Its own police livery')}</option>`).join('')}</select></div>`); }
      if (kit.lights.length > 1) { const cur = st.lights || base.lights || '';
        parts.push(`<div class="tn-row"><div class="tn-rh"><b>Light pattern</b></div><select data-act="cx-siren" data-key="${k}" data-f="lights">${kit.lights.some(o => o.hash === cur) ? '' : `<option value="">${cur ? 'As it is now' : 'None'}</option>`}${kit.lights.map(o => `<option value="${esc(o.hash)}"${cur === o.hash ? ' selected' : ''}>${esc(SIREN_COLORS[o.colours] || 'Red and blue')}${o.departments?.length ? ` (${esc(dept(o.departments))})` : ''}</option>`).join('')}</select></div>`); }
      if (kit.sound && !base.sound) parts.push(`<label class="check"><input type="checkbox" data-act="cx-siren-snd" data-key="${k}" ${st.sound ? 'checked' : ''}> Add the siren sound part this model’s police cars carry</label>`);
    }
    if (!parts.length) return '';
    const edited = v.key in g.specs || v.key in g.sirens;
    return `<div class="card${edited ? ' edited' : ''}"><div class="row"><h3 style="margin:0">Police</h3>${cxX()}${edited ? `<button class="btn small" data-act="cx-police-undo" data-key="${esc(v.key)}" style="margin-left:auto">Undo</button>` : ''}</div>${parts.join('')}
      <p class="muted small" style="margin:8px 0 0">Light bar, livery, lights and siren sound aren’t tested on a PS5 yet.</p></div>`;
  }
  // ---- CONDITION (garage.py; vehstats.py): fuel, dirt and damage of a car out in the world, and repair, refuel, clean
  function cxCondition(v, g) {
    if (!v.key) return '';
    const c = v.condition;
    if (!c) return v.repairCost ? `<div class="card"><h3>Condition</h3><p class="muted small">Parked in a garage, so the save keeps no fuel, dirt or damage for it. Repair bill on this car: $${nf.format(v.repairCost)}.</p></div>` : '';
    const want = g.cond[v.key] || {}, pct = x => `${nf.format(Math.round(x * 100))}%`;
    const box = (f, label, need) => `<label class="check"><input type="checkbox" data-act="cx-cond" data-key="${esc(v.key)}" data-f="${f}" ${want[f] ? 'checked' : ''} ${v.conditionEdit && need ? '' : 'disabled'}> ${label}${need ? '' : ' <span class="muted small">(nothing to do)</span>'}</label>`;
    return `<div class="card${Object.keys(want).length ? ' edited' : ''}"><div class="row"><h3 style="margin:0">Condition</h3>${cxX()}</div>
      <div class="row" style="margin:8px 0">${c.fuel != null ? `<span class="badge cyan">Fuel ${pct(c.fuel)}</span>` : ''}${c.dirt != null ? `<span class="badge cyan">Dirt ${pct(c.dirt)}</span>` : ''}<span class="badge ${c.damaged ? 'orange' : 'green'}">${c.damaged ? 'Damaged' : 'No damage'}</span>${v.repairCost ? `<span class="badge orange">Repair bill $${nf.format(v.repairCost)}</span>` : ''}</div>
      <div class="row">${box('repair', 'Repair', c.damaged || !!v.repairCost)}${box('refuel', 'Refuel', c.fuel != null && c.fuel < 1)}${box('clean', 'Clean', c.dirt != null && c.dirt > 0)}</div>
      <p class="muted small" style="margin:8px 0 0">Written the way the game’s own repair does: fuel full, dirt off. Not tested on a PS5 yet.</p></div>`;
  }
  // ---- TRUNK (garage.py TRUNKS; the Garage Trunk Editor, #227 by huoadf): size, and stash bags of loot in its slots
  function cxTrunkNow(v, g) {
    const d = g.trunks[v.guid];
    if (d) return d;
    const t = v.trunk || {size: 0, slots: []};
    return {size: t.size || 0, slots: (t.slots || []).filter(sl => sl.slotIndex != null).map(sl => ({slotIndex: sl.slotIndex, item: sl.item, qty: sl.qty || 1, label: sl.label,
      contents: (sl.contents || []).map(c => ({item: c.item, qty: c.qty || 1, label: c.label}))}))};
  }
  function cxTrunk(file, G, v, g) {
    const C = G?.trunkCatalog;
    if (!v.guid || !C || v.where !== 'garage' || !v.spotId || !v.key) return '';
    const t = cxTrunkNow(v, g), edited = !!g.trunks[v.guid], sizes = [...(C.sizes || []), ...(C.sizesExp || [])];
    const seg = n => `<button class="tn-seg${t.size === n ? ' on' : ''}" data-act="cx-tsize" data-guid="${esc(v.guid)}" data-n="${n}">${n ? `${n} slots` : 'No trunk'}${(C.sizesExp || []).includes(n) ? ' <span class="tn-x">experimental</span>' : ''}</button>`;
    const label = sl => { const p = (C.presets || []).find(x => x.item === sl.item && x.contents?.[0]?.item === sl.contents?.[0]?.item);
      if (p) return p.label; const b = (C.bags || []).find(x => x.id === sl.item);
      return `${b?.label || sl.label || 'Item ' + sl.item}${sl.contents?.length ? ': ' + sl.contents.map(c => `${(C.commodities || []).find(x => x.id === c.item)?.label || c.label || c.item} ×${c.qty}`).join(', ') : ''}`; };
    const rows = [];
    for (let i = 0; i < t.size; i++) {
      const sl = t.slots.find(x => x.slotIndex === i), p = sl && (C.presets || []).find(x => x.item === sl.item && x.contents?.[0]?.item === sl.contents?.[0]?.item && x.contents?.[0]?.qty === sl.contents?.[0]?.qty);
      rows.push(`<div class="row" style="gap:8px;margin:4px 0"><span class="muted small" style="width:52px">Slot ${i + 1}</span><select data-act="cx-tslot" data-guid="${esc(v.guid)}" data-i="${i}">
        <option value=""${sl ? '' : ' selected'}>Empty</option>${sl && !p ? `<option value="keep" selected>${esc(label(sl))}</option>` : ''}
        ${(C.presets || []).map(x => `<option value="${esc(x.id)}"${p?.id === x.id ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div>`);
    }
    return `<div class="card${edited ? ' edited' : ''}"><div class="row"><h3 style="margin:0">Trunk</h3>${cxX()}${edited ? `<button class="btn small" data-act="cx-tundo" data-guid="${esc(v.guid)}" style="margin-left:auto">Undo</button>` : ''}</div>
      <div class="tn-segs wrap" style="margin-top:10px">${sizes.map(seg).join('')}</div>
      ${t.size ? `<div class="row" style="margin:10px 0 4px;gap:8px"><b class="small">Fill every slot with</b><select data-act="cx-tfill" data-guid="${esc(v.guid)}"><option value="">Pick a bag…</option><option value="empty">Empty them all</option>${(C.presets || []).map(x => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join('')}</select></div>${rows.join('')}` : ''}
      <p class="muted small" style="margin:8px 0 0">Stash bags of loot to sell at a fence, in the trunk slots. ${v.trunkGame != null ? `The game gives this model ${v.trunkGame ? v.trunkGame + ' slots' : 'no trunk'}. ` : ''}Up to 10 slots is what the game’s own trunks have; 16 is experimental. Not tested on a PS5 yet: keep a backup.</p></div>`;
  }
  function cxTrunkSet(file, v, fn) {
    const g = draft(file).garage, t = JSON.parse(JSON.stringify(cxTrunkNow(v, g)));
    fn(t, S.garage[file]?.trunkCatalog || {});
    t.slots = t.slots.filter(sl => sl.slotIndex < t.size).sort((a, b) => a.slotIndex - b.slotIndex);
    const base = cxTrunkNow(v, {trunks: {}}), sig = x => JSON.stringify([x.size, x.slots.map(sl => [sl.slotIndex, sl.item, sl.qty, (sl.contents || []).map(c => [c.item, c.qty])])]);
    if (sig(t) === sig(base)) delete g.trunks[v.guid]; else g.trunks[v.guid] = t;
    saveDraft();
  }
  const cxPresetSlot = (C, id, i) => { const p = (C.presets || []).find(x => x.id === id); return p ? {slotIndex: i, item: p.item, qty: p.qty || 1, contents: (p.contents || []).map(c => ({...c}))} : null; };
  // ---- PLATE DESIGNS (garage.py MODS 1.57.0 PLATES): every design the game has, with its picture
  function cxPlateGrid(file, G, v, g, inline) {
    const sl = (G?.mods?.models?.[v.model] || []).find(x => x.slot === 'plate_front_rear');
    if (!v.key || !v.modEdit || !sl) return '';
    const cur = cxSlotNow(g, v, 'plate_front_rear'), P = G.mods.plates || {}, q = (S.plq || '').trim().toLowerCase(), grp = S.plg || '';
    const all = (sl.options || []).map(p => ({p, d: P[p]})).filter(x => x.d);
    if (!all.length) return '';
    const groups = (G.mods.plateGroups || []).filter(x => all.some(y => y.d.group === x.key));
    const shown = all.filter(x => (!grp || x.d.group === grp) && (!q || x.d.name.toLowerCase().includes(q))).sort((a, b) => a.d.name.localeCompare(b.d.name, 'en'));
    const tile = x => `<button class="cx-pl${x.p === cur ? ' on' : ''}" data-act="cx-plate" data-key="${esc(v.key)}" data-p="${esc(x.p)}" title="${esc(x.d.name)}"><img src="${esc(x.d.img)}" alt="" width="96" height="48" loading="lazy" decoding="async"><span>${esc(x.d.name)}</span>${x.d.seen ? '' : '<i>never seen in a save</i>'}</button>`;
    const edited = 'plate_front_rear' in (g.mods[v.key] || {});
    return `<details class="cx-plates"${S.plOpen || inline ? ' open' : ''} data-cxfold="plOpen"><summary><b>Plate design</b> · ${esc(P[cur]?.name || shopName(cur) || 'stock')}${edited ? ' <span class="badge yellow">changed</span>' : ''} <span class="muted small">(${nf.format(all.length)} designs, pick one)</span></summary>
      <div class="row" style="margin:10px 0;gap:8px"><input type="search" data-act="cx-plq" placeholder="Search plates" value="${esc(S.plq || '')}" data-keep style="width:200px"><select data-act="cx-plg"><option value="">All plates (${nf.format(all.length)})</option>${groups.map(x => `<option value="${esc(x.key)}"${x.key === grp ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
        ${edited ? `<button class="btn small" data-act="cx-plate" data-key="${esc(v.key)}" data-p="undo">Undo</button>` : ''}</div>
      <div class="cx-plgrid">${shown.map(tile).join('') || '<p class="muted small">No plate matches.</p>'}</div>
      <p class="muted small">Every plate design the game has, not only the ones its shop sells. “Never seen in a save” ones are written the way the game holds its own plates, but may not show. Experimental.</p></details>`;
  }
  // ---- MANY CARS' PLATES (Save Garage 1.57.0 "Change plates on many cars"): one text and/or design onto ticked cars
  function cxBulkPlates(file, G, g) {
    const cars = (G.vehicles || []).filter(v => v.key && (v.plateEdit || (v.modEdit && (G.mods?.models?.[v.model] || []).some(x => x.slot === 'plate_front_rear'))));
    if (cars.length < 2) return '';
    const B = S.bulk ||= {text: '', design: '', off: {}, q: ''}, P = G.mods?.plates || {};
    const designs = [...new Set(cars.flatMap(v => (G.mods?.models?.[v.model] || []).find(x => x.slot === 'plate_front_rear')?.options || []))].filter(p => P[p]);
    const q = B.q.trim().toLowerCase(), byName = {};
    for (const p of designs) { const n = P[p].name; if (!byName[n]) byName[n] = p; }
    const tiles = Object.entries(byName).filter(([n]) => !q || n.toLowerCase().includes(q)).sort((a, b) => a[0].localeCompare(b[0], 'en')).map(([n, p]) => `<button class="cx-pl${B.design === n ? ' on' : ''}" data-act="cx-bk-design" data-n="${esc(n)}"><img src="${esc(P[p].img)}" alt="" width="96" height="48" loading="lazy" decoding="async"><span>${esc(n)}</span></button>`).join('');
    const chosen = cars.filter(v => !B.off[v.key]);
    return `<details class="card tube yellow cx-bulk"${S.bulkOpen ? ' open' : ''} data-cxfold="bulkOpen"><summary><h2 class="neon yellow soft" style="display:inline;margin:0">Change plates on many cars</h2> <span class="muted small">one plate text and/or design on every car you tick</span></summary>
      <div class="row" style="margin:12px 0;gap:8px"><input type="text" data-act="cx-bk-text" data-keep maxlength="8" placeholder="Plate text (optional)" value="${esc(B.text)}" style="width:190px;text-transform:uppercase">
        <input type="search" data-act="cx-bk-q" data-keep placeholder="Search designs" value="${esc(B.q)}" style="width:180px">${B.design ? `<span class="badge cyan">Design: ${esc(B.design)}</span><button class="btn small" data-act="cx-bk-design" data-n="">No design change</button>` : ''}</div>
      <div class="cx-plgrid small">${tiles}</div>
      <div class="row" style="margin-top:12px;gap:8px"><div class="mo-sec" style="margin:0">Cars (${chosen.length} of ${cars.length} ticked)</div><button class="btn small" data-act="cx-bk-all" data-on="1">Tick all</button><button class="btn small" data-act="cx-bk-all" data-on="">Untick all</button></div>
      <div class="row wrap" style="gap:6px 14px">${cars.map(v => `<label class="check"><input type="checkbox" data-act="cx-bk-car" data-key="${esc(v.key)}" ${B.off[v.key] ? '' : 'checked'}> ${esc(v.appName || v.label)}${v.plate ? ` <span class="plate">${esc(v.plate)}</span>` : ''}</label>`).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="btn primary lit" data-act="cx-bk-go" ${(B.text || B.design) && chosen.length ? '' : 'disabled'}>Set on ${chosen.length} car${chosen.length === 1 ? '' : 's'}</button><span class="muted small">Same text on several cars is fine. A design a car’s list doesn’t have is skipped for that car. Designs are experimental.</span></div></details>`;
  }
  const PLATE_OK = to => /^[A-Z0-9]{1,3}( {1,2}[A-Z0-9]{1,3})?$|^[A-Z0-9]{1,6}$/.test(to);
  // ---- PRESETS (Save Garage 1.57.0 "My presets", SGP1/SGP2/SGP3 codes): a car's Mod shop picks that aren't its
  // factory ones, by list, under a name; put on another car in one click, or passed on as a code. Kept in the same
  // browser store as the classic editor's studio ('sg-studio-presets'), so presets made there show here too.
  const PRE_KEY = 'sg-studio-presets';
  const preOk = p => !!p && typeof p.name === 'string' && /^[0-9a-f]{8}$/.test(p.model || '') && Array.isArray(p.items) && p.items.length > 0 && p.items.length <= 255;
  const preAll = () => { try { const j = JSON.parse(localStorage.getItem(PRE_KEY) || '[]'); return Array.isArray(j) ? j.filter(preOk) : []; } catch { return []; } };
  const prePut = l => { try { localStorage.setItem(PRE_KEY, JSON.stringify(l.slice(0, 200))); } catch { /* full or private */ } };
  const preId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const slotHash = (G, name) => (G?.mods?.slots || []).find(x => x.slot === name)?.hash || (joaat(name) >>> 0).toString(16).padStart(8, '0');
  const preFactory = (sl, p) => (p ?? null) === (sl.stock?.[0] ?? null) || (!p && !(sl.stock || []).length);
  function preTake(file, v, name) {
    const G = S.garage[file], g = draft(file).garage, items = [];
    for (const sl of G?.mods?.models?.[v.model] || []) { const p = cxSlotNow(g, v, sl.slot); if (!preFactory(sl, p)) items.push([slotHash(G, sl.slot), p || '']); }
    return items.length ? {id: preId(), name: String(name || '').trim().slice(0, 40) || 'My preset', model: v.model, at: Date.now(), items: items.slice(0, 255)} : null;
  }
  function preApply(file, v, p) {
    const G = S.garage[file], g = draft(file).garage, list = G?.mods?.models?.[v.model] || [];
    const by = new Map(list.map(sl => [slotHash(G, sl.slot), sl]));
    let n = 0, skip = 0;
    for (const [h, part] of p.items) {
      const sl = h ? by.get(h) : list.find(x => (x.options || []).includes(part));
      if (!sl || (part ? !(sl.options || []).includes(part) : sl.nullable === false && !(sl.stock || []).length)) { skip++; continue; }
      if (v.mods?.slots?.[sl.slot]?.locked) { skip++; continue; }
      const want = part || (sl.stock?.[0] ?? null), own = v.mods?.slots?.[sl.slot]?.part ?? null;
      if (want === own) { if (g.mods[v.key]) delete g.mods[v.key][sl.slot]; } else (g.mods[v.key] ||= {})[sl.slot] = want;
      n++;
    }
    if (g.mods[v.key] && !Object.keys(g.mods[v.key]).length) delete g.mods[v.key];
    saveDraft();
    return {n, skip};
  }
  // the share code module (ui/sharecode2.js + its tables) is loaded the first time a code is made or read
  let SC2 = null;
  function sc2Load() {
    if (SC2) return SC2;
    const add = src => new Promise((ok, no) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = no; document.head.appendChild(el); });
    SC2 = (window.SGShareData ? Promise.resolve() : add('sharecode2-data.js')).then(() => window.SGShareCode || add('sharecode2.js')).then(() => window.SGShareCode).catch(e => { SC2 = null; throw e; });
    return SC2;
  }
  const preClean = t => String(t || '').replace(/[­​-‍⁠﻿]/g, '').replace(/[‐-―−﹘﹣－]/g, '-').replace(/\s+/g, '').replace(/^[`'"<“”‘’]+|[`'">“”‘’]+$/g, '');
  const B64U = t => Uint8Array.from(atob(String(t).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const CRC = (() => { const tb = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tb[n] = c >>> 0; }
    return u8 => { let c = 0xffffffff; for (const b of u8) c = tb[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
  async function preRead(text) {
    const t = preClean(text);
    if (!t) return {err: 'Paste a preset code first.'};
    if (/^SGV\d{1,3}-/i.test(t) || /^PLE/i.test(t)) return {err: 'That’s a car code. Import it on Garage → Import a build code instead. Preset codes start with SGP.'};
    const m = /^SGP(\d{1,3})-([A-Za-z0-9_-]*)$/i.exec(t);
    if (!m) return {err: 'That isn’t a preset code. Preset codes start with SGP.'};
    const ver = +m[1];
    if (ver === 3) {
      let d; try { d = (await sc2Load()).presetDecode(m[2]); } catch (e) { return {err: e?.code === 'share_version' ? 'That preset code is from a newer version of Save Garage.' : 'This preset code is incomplete or was changed. Copy it again in full.'}; }
      const p = {id: preId(), name: d.name.slice(0, 40) || 'Shared preset', model: d.model, at: Date.now(), items: d.items, shared: true};
      return preOk(p) ? {p} : {err: 'This preset code is incomplete or was changed.'};
    }
    if (ver !== 1 && ver !== 2) return {err: 'That preset code is from a newer version of Save Garage.'};
    try {
      const u8 = B64U(m[2]), body = u8.slice(0, -4), crc = ((u8[u8.length - 4] << 24) | (u8[u8.length - 3] << 16) | (u8[u8.length - 2] << 8) | u8[u8.length - 1]) >>> 0;
      if (CRC(Uint8Array.from([...('SGP' + ver)].map(c => c.charCodeAt(0)).concat([...body]))) !== crc) return {err: 'This preset code is incomplete or was changed.'};
      let o = 0; const b = () => { if (o >= body.length) throw new Error('short'); return body[o++]; };
      const hx = () => (((b() << 24) | (b() << 16) | (b() << 8) | b()) >>> 0).toString(16).padStart(8, '0');
      if (b() !== ver) return {err: 'That preset code is from a newer version of Save Garage.'};
      const nl = b(), name = new TextDecoder('utf-8', {fatal: true}).decode(body.slice(o, o + nl)); o += nl;
      const model = hx(), items = [];
      if (ver === 1) for (let n = b(); n > 0; n--) { const h = hx(), w = hx(); items.push([h, w === '00000000' ? '' : w]); }
      else { for (let n = b(); n > 0; n--) items.push(['', hx()]); for (let n = b(); n > 0; n--) { const h = hx(), w = hx(); items.push([h, w]); } for (let n = b(); n > 0; n--) items.push([hx(), '']); }
      const p = {id: preId(), name: name.slice(0, 40) || 'Shared preset', model, at: Date.now(), items, shared: true};
      return o === body.length && preOk(p) ? {p} : {err: 'This preset code is incomplete or was changed.'};
    } catch { return {err: 'This preset code is incomplete or was changed.'}; }
  }
  function cxPresets(file, G, v, g) {
    if (!v.key || !v.modEdit || !(G?.mods?.models?.[v.model] || []).length) return '';
    const mine = preAll(), take = preTake(file, v, ''), carName = m => catIndex(G).get(m)?.label || G.mods?.models?.[m] && m || m;
    const list = mine.map(p => `<div class="row" style="gap:8px;margin:6px 0"><div class="grow"><b>${esc(p.name)}</b> <span class="muted small">${esc(carName(p.model))} · ${nf.format(p.items.length)} parts${p.shared ? ' · imported' : ''}</span></div>
        <button class="btn small primary" data-act="cx-pre-apply" data-key="${esc(v.key)}" data-id="${esc(p.id)}">Put on this car</button><button class="btn small" data-act="cx-pre-code" data-id="${esc(p.id)}">Code</button><button class="btn small danger" data-act="cx-pre-del" data-id="${esc(p.id)}">Delete</button></div>
        ${S.preCode?.id === p.id ? `<textarea class="cx-code" readonly rows="2" onclick="this.select()">${esc(S.preCode.code)}</textarea>` : ''}`).join('');
    return `<div class="card"><div class="row"><h3 style="margin:0">Presets</h3>${cxX()}<span class="muted small">share codes work with Save Garage (SGP…)</span></div>
      <p class="muted small" style="margin:6px 0 10px">Save this car’s Mod shop parts (the ones that aren’t its factory parts) under a name, then put them on any car in one click, or share them as a code. A part another car’s list doesn’t have is left out.</p>
      <div class="row" style="gap:8px"><input type="text" id="cx-pre-name" data-keep maxlength="40" placeholder="Preset name" style="width:200px"><button class="btn small primary lit" data-act="cx-pre-save" data-key="${esc(v.key)}" ${take ? '' : 'disabled'}>Save this car’s parts (${nf.format(take?.items.length || 0)})</button></div>
      ${list || '<p class="muted small" style="margin:8px 0 0">No presets yet.</p>'}
      <div class="row" style="gap:8px;margin-top:10px"><input type="text" id="cx-pre-in" data-keep placeholder="Paste a preset code (SGP…)" spellcheck="false" style="width:260px"><button class="btn small" data-act="cx-pre-import">Import code</button></div>
      ${S.preErr ? `<p class="note red small">${esc(S.preErr)}</p>` : ''}
      <div class="row" style="margin-top:12px"><button class="btn small danger" data-act="cx-factory" data-key="${esc(v.key)}">Back to factory</button><span class="muted small">Every Mod shop list of this car back to its factory part (lift, wheels and other Tuning picks stay; <b>Reset car to stock</b> above takes everything off).</span></div></div>`;
  }
  function cxFactory(file, v) {
    const G = S.garage[file], g = draft(file).garage;
    let n = 0;
    for (const sl of G?.mods?.models?.[v.model] || []) {
      if (v.mods?.slots?.[sl.slot]?.locked) continue;
      const want = sl.stock?.[0] ?? (sl.nullable ? null : undefined);
      if (want === undefined) continue;
      const own = v.mods?.slots?.[sl.slot]?.part ?? null;
      if (want === own) { if (g.mods[v.key]) delete g.mods[v.key][sl.slot]; } else { (g.mods[v.key] ||= {})[sl.slot] = want; n++; }
    }
    if (g.mods[v.key] && !Object.keys(g.mods[v.key]).length) delete g.mods[v.key];
    saveDraft();
    return n;
  }
  // every extra card of a car, in the car's page
  function cxCards(file, G, v, d) {   // the Mod shop, under the 3D view (1.2.2, Tanner: "those should be under mod shop not garage")
    const parts = [cxFinish(file, G, v, d), cxBulletproof(file, v, d), cxCarbon(file, G, v, d), cxPolice(file, G, v, d), cxOwner(v, d), cxTrunk(file, G, v, d), cxCondition(v, d), cxPresets(file, G, v, d)].filter(Boolean);
    return parts.length ? `<div class="card tube pink" style="margin-top:16px"><h2 class="neon pink soft" style="margin:0 0 4px">More for your ${esc(v.appName || v.label)}</h2><p class="muted small" style="margin:0 0 12px">Armor, paint finish, carbon, police gear, who it’s registered to, the trunk, and presets. Plate designs are under Shop options → Plate design above.</p><div class="cx-grid">${parts.join('')}</div></div>` : '';
  }
  // the clicks
  function cxAct(a, b, s) {
    const file = s.file, g = draft(file).garage, v = b.dataset.key ? carOf(file, b.dataset.key) : null;
    switch (a) {
      case 'cx-bp': { if (!v) return true; const val = b.dataset.v, now = cxBpNow(v);
        if (!val || val === now) delete g.bp[v.key]; else g.bp[v.key] = val === 'stack' ? 'stack' : val === 'on';
        saveDraft(); render(true); return true; }
      case 'cx-finish': { if (!v) return true; const it = b.dataset.item;
        if (!it || it === v.paintFinish?.item) delete g.finish[v.key]; else g.finish[v.key] = it; saveDraft(); render(true); return true; }
      case 'cx-carbon': { if (!v) return true; const n = cxCarbonSet(file, v, b.dataset.c);
        if (b.dataset.c && b.dataset.c !== 'paint') toast(`${n} panel${n === 1 ? '' : 's'} set to ${b.dataset.c}. Save it on Save & download.`, 'green'); render(true); return true; }
      case 'cx-owner': { if (!v) return true; const val = b.dataset.v;
        if (val === 'undo' || val === (v.owner || '')) delete g.owners[v.key]; else g.owners[v.key] = val; saveDraft(); render(true); return true; }
      case 'cx-spec': { if (!v) return true; const want = b.dataset.v === '1';
        if (want === !!v.policeSpec) delete g.specs[v.key]; else g.specs[v.key] = want; saveDraft(); render(true); return true; }
      case 'cx-police-undo': if (v) { delete g.specs[v.key]; delete g.sirens[v.key]; saveDraft(); render(true); } return true;
      case 'cx-tsize': { const car = (S.garage[file]?.vehicles || []).find(c => c.guid === b.dataset.guid); if (car) { cxTrunkSet(file, car, t => { t.size = +b.dataset.n; }); render(true); } return true; }
      case 'cx-tundo': delete g.trunks[b.dataset.guid]; saveDraft(); render(true); return true;
      case 'cx-plate': { if (!v) return true; const p = b.dataset.p;
        if (p === 'undo') { if (g.mods[v.key]) { delete g.mods[v.key].plate_front_rear; if (!Object.keys(g.mods[v.key]).length) delete g.mods[v.key]; } saveDraft(); }
        else if ((v.mods?.slots?.plate_front_rear?.part ?? null) === p) { if (g.mods[v.key]) { delete g.mods[v.key].plate_front_rear; if (!Object.keys(g.mods[v.key]).length) delete g.mods[v.key]; } saveDraft(); }
        else shopUse(file, v, {slot: 'plate_front_rear'}, p);
        render(true); return true; }
      case 'cx-bk-design': S.bulk.design = b.dataset.n || ''; render(true); return true;
      case 'cx-bk-all': { const G = S.garage[file]; S.bulk.off = {}; if (!b.dataset.on) for (const c of G?.vehicles || []) if (c.key) S.bulk.off[c.key] = true; render(true); return true; }
      case 'cx-bk-go': { const G = S.garage[file], B = S.bulk, P = G.mods?.plates || {}, to = B.text.trim().toUpperCase();
        if (to && !PLATE_OK(to)) { toast('Plate text: use A–Z and 0–9, up to 3, a space, up to 3 more.', 'red'); return true; }
        let nt = 0, nd = 0, skip = 0;
        for (const car of (G.vehicles || []).filter(c => c.key && !B.off[c.key])) {
          if (to && car.plateEdit) { g.plates[car.key] = {key: car.key, from: car.plateState === 'placeholder' ? '' : (car.plate || ''), to}; nt++; }
          if (B.design) { const sl = (G.mods?.models?.[car.model] || []).find(x => x.slot === 'plate_front_rear'), p = sl?.options?.find(w => P[w]?.name === B.design);
            if (car.modEdit && p && !car.mods?.slots?.plate_front_rear?.locked) { if ((car.mods?.slots?.plate_front_rear?.part ?? null) !== p) (g.mods[car.key] ||= {}).plate_front_rear = p; nd++; } else skip++; }
        }
        saveDraft(); render(true); toast(`Plates set: ${nt ? `text on ${nt} car${nt === 1 ? '' : 's'}` : ''}${nt && nd ? ', ' : ''}${nd ? `design on ${nd}` : ''}${skip ? ` (${skip} skipped: no such design on their list)` : ''}. Save it on Save & download.`, 'green'); return true; }
      case 'cx-pre-save': { if (!v) return true; const p = preTake(file, v, $('#cx-pre-name')?.value);
        if (!p) { toast('This car has only its factory parts: nothing to keep.', 'yellow'); return true; }
        prePut([p, ...preAll()]); S.preErr = ''; toast(`Preset “${p.name}” saved (${p.items.length} parts).`, 'green'); render(true); return true; }
      case 'cx-pre-apply': { const p = preAll().find(x => x.id === b.dataset.id); if (!v || !p) return true; const r = preApply(file, v, p);
        toast(`${r.n} part${r.n === 1 ? '' : 's'} put on${r.skip ? `, ${r.skip} left out (not on this car’s lists)` : ''}. Save it on Save & download.`, r.n ? 'green' : 'yellow'); render(true); return true; }
      case 'cx-pre-del': prePut(preAll().filter(x => x.id !== b.dataset.id)); if (S.preCode?.id === b.dataset.id) S.preCode = null; render(true); return true;
      case 'cx-pre-code': { const p = preAll().find(x => x.id === b.dataset.id); if (!p) return true;
        if (S.preCode?.id === p.id) { S.preCode = null; render(true); return true; }
        const G = S.garage[file];
        sc2Load().then(sc => { const code = sc.presetEncode(p, G?.mods?.models?.[p.model] || null); S.preCode = {id: p.id, code}; navigator.clipboard?.writeText(code).catch(() => {}); toast('Code copied.', 'green'); render(true); })
          .catch(() => toast('The share code tables couldn’t be loaded.', 'red'));
        return true; }
      case 'cx-pre-import': { const t = $('#cx-pre-in')?.value;
        preRead(t).then(r => { if (r.err) { S.preErr = r.err; render(true); return; } S.preErr = ''; prePut([r.p, ...preAll()]); toast(`Preset “${r.p.name}” imported (${r.p.items.length} parts). Put it on a car with “Put on this car”.`, 'green'); render(true); });
        return true; }
      case 'cx-factory': { if (!v) return true; const n = cxFactory(file, v); toast(n ? `${n} list${n === 1 ? '' : 's'} back to factory. Save it on Save & download.` : 'Already factory.', n ? 'green' : 'yellow'); render(true); return true; }
    }
    return false;
  }
  // the selects, ticks and text boxes
  function cxChange(t, s, live) {
    const a = t.dataset?.act, file = s.file, g = draft(file).garage;
    if (!a || !a.startsWith('cx-')) return false;
    const v = t.dataset.key ? carOf(file, t.dataset.key) : null, G = S.garage[file];
    if (a === 'cx-plq') { S.plq = t.value; if (!live) render(true); else { clearTimeout(cxChange.tm); cxChange.tm = setTimeout(() => render(true), 250); } return true; }
    if (a === 'cx-bk-q') { (S.bulk ||= {text: '', design: '', off: {}, q: ''}).q = t.value; clearTimeout(cxChange.tm); cxChange.tm = setTimeout(() => render(true), 250); return true; }
    if (a === 'cx-bk-text') { S.bulk.text = t.value.toUpperCase(); if (!live) render(true); return true; }
    if (live) return false;
    switch (a) {
      case 'cx-plg': S.plg = t.value; render(true); return true;
      case 'cx-bk-car': if (t.checked) delete S.bulk.off[t.dataset.key]; else S.bulk.off[t.dataset.key] = true; render(true); return true;
      case 'cx-siren': { if (!v) return true; const st = {...(g.sirens[v.key] || {})}, f = t.dataset.f, base = f === 'bar' ? (v.siren?.bar || '') : (v.siren?.[f] || '');
        if (t.value === base) delete st[f]; else st[f] = f === 'bar' ? (t.value || null) : t.value;
        if (Object.keys(st).length) g.sirens[v.key] = st; else delete g.sirens[v.key]; saveDraft(); render(true); return true; }
      case 'cx-siren-snd': { if (!v) return true; const st = {...(g.sirens[v.key] || {})}; if (t.checked) st.sound = true; else delete st.sound;
        if (Object.keys(st).length) g.sirens[v.key] = st; else delete g.sirens[v.key]; saveDraft(); render(true); return true; }
      case 'cx-cond': { if (!v) return true; const c = {...(g.cond[v.key] || {})}; if (t.checked) c[t.dataset.f] = true; else delete c[t.dataset.f];
        if (Object.keys(c).length) g.cond[v.key] = c; else delete g.cond[v.key]; saveDraft(); render(true); return true; }
      case 'cx-tslot': { const car = (G?.vehicles || []).find(c => c.guid === t.dataset.guid); if (!car || t.value === 'keep') return true; const i = +t.dataset.i;
        cxTrunkSet(file, car, (tr, C) => { tr.slots = tr.slots.filter(x => x.slotIndex !== i); const sl = t.value && cxPresetSlot(C, t.value, i); if (sl) tr.slots.push(sl); }); render(true); return true; }
      case 'cx-tfill': { const car = (G?.vehicles || []).find(c => c.guid === t.dataset.guid); if (!car || !t.value) return true;
        cxTrunkSet(file, car, (tr, C) => { tr.slots = []; if (t.value !== 'empty') for (let i = 0; i < tr.size; i++) { const sl = cxPresetSlot(C, t.value, i); if (sl) tr.slots.push(sl); } }); render(true); return true; }
    }
    return false;
  }
  // what goes to the engine (patchBody), the Save page's lines and the change count
  function cxBody(file, g, garage, notOwned) {
    const G = S.garage[file], keyed = m => Object.entries(m || {}).filter(notOwned);
    const bp = keyed(g.bp).map(([key, on]) => ({key, on}));
    if (bp.length) { garage.bulletproof = bp; garage.experimental = true; }
    const fin = keyed(g.finish).map(([key, finish]) => ({key, finish}));
    if (fin.length) { garage.finishes = fin; garage.experimental = true; }
    const own = keyed(g.owners).map(([key, o]) => ({key, owner: o || null}));
    if (own.length) { garage.owners = own; garage.experimental = true; }
    const specs = keyed(g.specs).map(([key, police]) => ({key, police}));
    if (specs.length) { garage.specs = specs; garage.experimental = true; }
    const sir = keyed(g.sirens).filter(([, x]) => Object.keys(x).length).map(([key, x]) => ({key, ...x}));
    if (sir.length) { garage.sirens = sir; garage.experimental = true; }
    const cond = keyed(g.cond).filter(([, x]) => x.repair || x.refuel || x.clean).map(([key, x]) => ({key, repair: !!x.repair, refuel: !!x.refuel, clean: !!x.clean}));
    if (cond.length) { garage.condition = cond; garage.experimental = true; }
    const tr = Object.entries(g.trunks || {}).filter(([guid]) => (G?.vehicles || []).some(c => c.guid === guid && notOwned([c.key])))
      .map(([guid, t]) => ({guid, size: t.size, ...(t.size ? {slots: t.slots.map(sl => ({slotIndex: sl.slotIndex, item: sl.item, qty: sl.qty || 1, contents: (sl.contents || []).map(c => ({item: c.item, qty: c.qty || 1}))}))} : {})}));
    if (tr.length) { garage.trunks = tr; garage.experimental = true; }
  }
  function cxLines(file, g, carName) {
    const G = S.garage[file], out = [];
    for (const [k, on] of Object.entries(g.bp || {})) out.push(`${carName(k)}: ${on === 'stack' ? 'bulletproof, both grades stacked' : on ? 'bulletproof' : 'bulletproof parts off'} (experimental)`);
    for (const [k, f] of Object.entries(g.finish || {})) out.push(`${carName(k)}: paint finish → ${cxFinishName(G, f)} (experimental)`);
    for (const [k, o] of Object.entries(g.owners || {})) out.push(`${carName(k)}: registered to ${o ? o[0].toUpperCase() + o.slice(1) : 'both'} (experimental)`);
    for (const [k, p] of Object.entries(g.specs || {})) out.push(`${carName(k)}: ${p ? 'police' : 'normal'} spec (experimental)`);
    for (const k of Object.keys(g.sirens || {})) out.push(`${carName(k)}: police lights / siren changed (experimental)`);
    for (const [k, x] of Object.entries(g.cond || {})) out.push(`${carName(k)}: ${['repair', 'refuel', 'clean'].filter(f => x[f]).join(', ')} (experimental)`);
    for (const [guid, t] of Object.entries(g.trunks || {})) { const c = (G?.vehicles || []).find(x => x.guid === guid); out.push(`${c ? c.label : 'A car'}: trunk ${t.size ? `${t.size} slots, ${t.slots.length} filled` : 'taken out'} (experimental)`); }
    return out;
  }
  const cxCount = g => ['bp', 'finish', 'owners', 'specs', 'sirens', 'cond', 'trunks'].reduce((n, k) => n + Object.keys(g[k] || {}).length, 0);

  // ---- HANDLING FROM OTHER CARS (Save Garage 1.57.0, expcodes' idea; ui/studio/studio-handling.json): the game's
  // "Swap the handling ID" list (grip and drag, kind profile) and traction list (tire grip, kind traction). Each option
  // is a part word whose handling record changes the car's grip, drag or traction on top of its own handling; a car holds
  // one of each list, so the list's other words come off (as the steering angle). Written as the word alone.
  let HMV = null;
  function hmvLoad() { if (HMV) return; HMV = {loading: true}; fetch('studio/studio-handling.json').then(r => r.json()).then(j => { HMV = j?.kinds && j.words ? j : {}; render(true); }).catch(() => { HMV = {}; }); }
  const HMV_KINDS = {hprofile: ['profile', 'Grip and drag', 'the game’s “Swap the handling ID” list: grip, drag and wheelspin from another car’s handling'],
    htraction: ['traction', 'Tire grip type', 'the traction list: how the tires grip, from another car’s handling']};
  const hmvFam = tk => { const k = HMV_KINDS[tk]?.[0], K = HMV?.kinds?.[k]; return K ? [...K.words, ...(K.also || [])] : []; };
  function hmvNow(file, v, tk) {
    const sw = draft(file).garage.swap[v.key]?.['tune:' + tk];
    if (sw) return sw.add[0] || '';
    const w = tnWords(file, v), K = HMV?.kinds?.[HMV_KINDS[tk][0]];
    return K ? K.words.find(x => w.includes(x)) || '' : '';
  }
  function hmvSet(file, v, tk, pick) {
    const g = draft(file).garage, w = tnWords(file, v), K = HMV?.kinds?.[HMV_KINDS[tk][0]];
    if (!K) return;
    (g.swap[v.key] ||= {}); delete g.swap[v.key]['tune:' + tk];
    const remove = w.filter(x => (pick ? hmvFam(tk) : K.words).includes(x) && x !== pick), add = pick && !w.includes(pick) ? [pick] : [];
    if (add.length || remove.length) g.swap[v.key]['tune:' + tk] = {part: null, slot: 'tune', label: HMV_KINDS[tk][1], tune: tk, name: pick ? hmvDesc(pick) : 'stock', add, remove};
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  const hmvDesc = w => { const x = HMV?.words?.[w]; return x ? x[2] : w; };
  function tnHandlingRows(file, v) {
    hmvLoad();
    if (!HMV || HMV.loading) return '<div class="tn-row"><p class="muted small"><span class="spin"></span> Loading the handling lists…</p></div>';
    return Object.entries(HMV_KINDS).map(([tk, [kind, label, what]]) => {
      const K = HMV.kinds?.[kind];
      if (!K) return '';
      const now = hmvNow(file, v, tk), edited = !!draft(file).garage.swap[v.key]?.['tune:' + tk], models = S.garage[file] ? catIndex(S.garage[file]) : null;
      const from = w => { const m = HMV.words[w]?.[1]; return m ? (models?.get(m)?.label || '') : ''; };
      const opts = K.words.map(w => [w, hmvDesc(w), from(w)]).sort((a, b) => a[1].localeCompare(b[1], 'en', {numeric: true}));
      return `<div class="tn-row${edited ? ' edited' : ''}"><div class="tn-rh"><b>${label}</b><span class="muted small">${what}</span><span class="kt-tag">experimental</span>${edited ? `<button class="tn-undo" data-act="tn-hmv" data-key="${esc(v.key)}" data-tk="${tk}" data-w="undo">Undo</button>` : ''}</div>
        <select data-act="tn-hmv" data-key="${esc(v.key)}" data-tk="${tk}"><option value="">Stock (the car’s own)</option>${opts.map(([w, d, m]) => `<option value="${w}"${now === w ? ' selected' : ''}>${esc(d)}${m ? ` · from the ${esc(m)}` : ''}</option>`).join('')}</select>
        <p class="tn-note">Each option is another car’s handling part: it changes ${kind === 'profile' ? 'grip, drag and wheelspin' : 'how the tires grip'} on top of this car’s own handling, by the amounts shown. The car keeps one, so this replaces any other of the list. Not tested on a PS5 yet.</p></div>`;
    }).join('');
  }

  // ---- COPY PARTS (experimental): copy part codes FROM one build (a car parked in this save, a standout or a stock
  // car) ONTO a car parked in this save, narrowed down to the parts that make the source special
  async function loadDonors() {
    if (S.donors || S.donorsWait) return;
    S.donorsWait = true;
    try { S.donors = await api('/api/garage/donors'); } catch (e) { S.donors = {donors: [], uses: {}, error: errText(e)}; }
    try { S.notes = await api('/api/garage/part-notes'); } catch { S.notes = {}; }
    S.notes.labels ||= {};
    S.donorsWait = false; render(true);
  }
  // ================================================================ GARAGE MODS (ui/ple/modshop.js: the 3D side)
  // Any part of any car the Save Garage 3D assets have (rims, tyres, bumpers…) onto a parked car, seen in 3D first. A
  // part of the car's own model goes in the game's way (the Garage's mods edit: the part and its shop item); any other
  // part is a part swap (the record's word for that slot out, the new one in; EXPERIMENTAL), as Copy parts writes.
  let M3S = null, M3W = null, M3V = null, M3HOST = null, M3SIG = '', M3MSG = '';
  async function m3Load() {
    if (M3S || M3W) return M3W;
    M3W = (async () => {
      try { const m = await import('./modshop.js'); await m.catalogue(api); M3S = m; }
      catch (e) { M3MSG = e.code === 'off' ? '3D is turned off.' : 'The 3D parts list couldn’t be loaded (no internet, or savegarage.dev is down).'; }
      M3W = null; render(true);
    })();
    return M3W;
  }
  const M3 = () => M3S?.ready?.() ? M3S : null;
  // SUSPENSION (Predatuh): the mod shops write a suspension setup as a group of words in the car's record. Read from four
  // saves of one Sandking XT (Predatuh, Dec 2026: stock, highest lift, the lowrider shop's lowest, the tuner shop's lowered
  // and cambered): stock carries a 6-word off-road group; the lift adds 8 words (shared with the '82 Crawler and '92
  // Grouse); both lowered setups swap the 6 for their own (10 and 11 words, tyres included), with 74151025 and 866734bd in
  // common (also on stock lowered road cars). A setup here takes out every word of the other setups and of that stock
  // group the car has, then adds its own. Made on a Sandking XT: on another model it is an experiment.
  const SUSP_STOCK = ['82ee83b8', 'a8770f49', '151aa2d5', '37e6cf97', 'c59446aa', '2235db34'];
  const SUSP = {
    lift: {label: 'Lifted (the off-road shop’s highest lift)', keep: SUSP_STOCK, add: ['c098317d', '51f996f6', '4e3e1521', 'fc452fa8', '5c912476', '36e8dc99', '2ef83c29', '30f7ca29']},
    lowrider: {label: 'Slammed (the lowrider shop’s lowest)', add: ['c58a5a90', '31c205c7', '99efa6cc', '5aa7d621', '60a2e363', 'a6da431f', '74151025', '866734bd', 'dfb7f2cb', 'a97d4bbf']},
    stock: {label: 'Stock height (takes a lift or a lowering out)', add: SUSP_STOCK},
    tuner: {label: 'Lowered and cambered (the tuner shop’s)', add: ['74151025', '866734bd', 'c0a52072', 'a6231a8b', 'd9d34d60', 'e00aa295', 'a16cdac3', 'e46beb24', '1c80385e', '95eb379f', '3691749e']},
  };
  const SUSP_ALL = new Set([...SUSP_STOCK, ...Object.values(SUSP).flatMap(x => x.add)]);
  // STACKING ADD-ONS (Predatuh, Dec 2026, from Predatuh's in-game tests): kits that go on top of whatever the car has, and
  // can be combined. Proven: the lift piece and the whole lift kit stack on a factory lift ('95 Bison "Burner": much
  // higher, ~40" wheels); the big rim + tyre pair makes the wheels as big as the car's model allows; the wide-track piece
  // pushes the wheels out; the shop's regular (non-air) drop and the air kit stack lower than either alone. The game
  // deletes, at its next save, any piece a model doesn't take (old-school cars ignore the lowering kits), and a second
  // lift on a shop max lift can sit lower instead of higher.
  // WHEEL SIZE (Dec 10): the shop's "Sizing: 1…27" are one word each (Save Garage's garagemods LISTS.wheel_rim_size).
  // A car keeps its own size word, and with two the game goes on using the old one: that's why the max rim didn't take
  // on some models (the Vivanite kept "Sizing: 11"). An add-on that puts on the biggest size (27, 30f7ca29) takes every
  // other size word off. A kit's own size word (the lowrider drop's 15) isn't needed for the kit to count as on.
  const SIZE_WORDS = ['07ebdfb6', '1a8104d4', '1c038781', '1dc5eed7', '30f7ca29', '3459b82d', '50caf167', '633f15f7', '638896e2', '7f8f4e97', '89c9630b', '9bee0758', '9bf86b3a', 'abf42764', 'bae3c59b', 'c25ab7fe', 'c58a5a90', 'cc31e837', 'd31fd988', 'd750fe1d', 'de9bf080', 'df8e8ef0', 'e37716cd', 'e6ba1cef', 'e7aa82a1', 'f0a5b11e', 'f5a93b31'];
  const SIZE_MAX = '30f7ca29', OTHER_SIZES = SIZE_WORDS.filter(w => w !== SIZE_MAX);
  // DROP PARTS OFF ON A LIFT: the parts only the two drops have (the air suspension drop's 0dbdfd90 1b14fc1c 35e8f0c6
  // 5131ca5f d58a3a68 and the regular drop's a16cdac3 e46beb24 1c80385e 95eb379f). A Riata with some of both showed air
  // suspension in the game's vehicle settings (PS5, Dec 11), so a lift takes every one off and a lifted truck never sits
  // on air. Which drop is which: the FR36 PS5 test of Dec 10 (labels below).
  const AIR_PARTS = ['0dbdfd90', '1b14fc1c', '35e8f0c6', '5131ca5f', 'd58a3a68', 'a16cdac3', 'e46beb24', '1c80385e', '95eb379f'];
  const ADDONS = {
    lift: {short: 'Lift piece', label: 'Lift piece: one step up (stacks on a factory lift)', add: ['5c912476'], drop: AIR_PARTS},
    rally: {short: 'Rally lift', label: 'Rally lift (from the Banshee’s off-road build)', add: ['151aa2d5', 'f66e0870', '67d39c33', '07388d4a', 'a4da2dbd'], drop: AIR_PARTS},
    liftkit: {short: 'Full lift kit', label: 'Full lift kit: the off-road shop’s highest lift', add: ['c098317d', '51f996f6', '4e3e1521', 'fc452fa8', '5c912476', '36e8dc99', '2ef83c29', '30f7ca29'], drop: [...OTHER_SIZES, ...AIR_PARTS]},
    bigwheel: {short: 'Biggest rim, keeps its tire', label: 'Biggest rim, keeps the car’s own tire', add: ['36e8dc99', '30f7ca29'], drop: OTHER_SIZES},
    hugerim: {short: 'Biggest rim + thin street tire', label: 'Biggest rim + thin street tire', add: ['e00aa295', '30f7ca29', '36e8dc99'], drop: ['18c4f848', 'a70104d4', '9cd63c42', '56544852', 'd651eac4', ...OTHER_SIZES]},
    hugemud: {short: 'Biggest rim + thin mud tire', label: 'Biggest rim + thin mud tire', add: ['18c4f848', '30f7ca29', '36e8dc99'], drop: ['e00aa295', 'a70104d4', '9cd63c42', '56544852', 'd651eac4', ...OTHER_SIZES]},
    wide: {short: 'Wide track', label: 'Wide track: 2–3" negative offset (wheel poke)', add: ['51f996f6']},
    // WIDEBODY KITS (PS5, Dec 11): the game's widebody is one body_kit part (the arches, fenders, bumper and skirts) that
    // also pushes the wheels far out. On its own car it fits; on another car the flares sit where the kit's own car has its
    // wheels (WB_FIT lists the cars tested close enough). ED9 (ed91edf6) adds camber and a drop on the '90 Elegy only.
    wbElegy: {short: 'Widebody kit', label: 'Widebody kit (the ’90 Elegy’s)', add: ['dd804ee6']},
    wbComet: {short: 'Widebody kit', label: 'Widebody kit (the ’88 Comet’s)', add: ['6840fec1']},
    wbDubsta: {short: 'Widebody kit', label: 'Widebody kit (the Dubsta’s)', add: ['f4649856']},
    wbCamber: {short: 'Widebody camber', label: 'Widebody camber and drop (’90 Elegy)', add: ['ed91edf6']},
    drop: {short: 'Air suspension drop', label: 'Air suspension drop', add: ['74151025', '866734bd', 'c0a52072', 'a6231a8b', 'd9d34d60', 'e00aa295', '3691749e', '0dbdfd90', '1b14fc1c', '35e8f0c6', '5131ca5f', 'd58a3a68']},
    air: {short: 'Regular drop', label: 'Regular drop', add: ['74151025', '866734bd', 'c0a52072', 'a6231a8b', 'd9d34d60', 'e00aa295', 'a16cdac3', 'e46beb24', '1c80385e', '95eb379f', '3691749e']},
    lowrider: {short: 'Lowrider drop', label: 'Lowrider drop: the lowrider shop’s lowest', add: ['c58a5a90', '31c205c7', '99efa6cc', '5aa7d621', '60a2e363', 'a6da431f', '74151025', '866734bd', 'dfb7f2cb', 'a97d4bbf']},
  };
  // HOW THE KITS ARE SHOWN (PS5 tests, Dec 10: FR36 and Sandking XL): in sections, lowering first. On a car (the FR36)
  // the lifts do nothing and the lowrider drop adds nothing; regular drop + air suspension together is the lowest; the
  // wide track pushes the wheels out about 2-3 inches; the three biggest-rim options all give the huge rim (street tire:
  // a thin tire; mud tire: a super thin mud tire; own tire: about a 2-inch tire). The setups are one click for the
  // combinations that looked best.
  const ADDON_SECTIONS = [['Lower it', 'Stack them: the regular drop and the air suspension drop together sit the lowest.', ['air', 'drop', 'lowrider']],
    ['Lift it', 'Raises the whole car. Some cars ignore it: check the tag on each.', ['lift', 'liftkit', 'rally']],
    ['Wheels', 'Pick one. Each puts on the biggest rim the car takes.', ['bigwheel', 'hugerim', 'hugemud']],
    ['Stance', '', ['wide', 'wbElegy', 'wbComet', 'wbDubsta', 'wbCamber']]];
  // which cars show a widebody tile: the kit's own car, and cars a PS5 test showed it fits (KIT_COMPAT 'ok')
  const WB_OWN = {wbElegy: ['0bba2261', '88093e1b'], wbComet: ['c189e231'], wbDubsta: ['462fe277'], wbCamber: ['0bba2261', '88093e1b']};
  // what a kit does on one model when that differs from ADDON_INFO (PS5 tests)
  const KIT_NOTE = {'3944d5a0': {wbElegy: 'The ’90 Elegy’s widebody on the Furia: no flares show (the Furia has nothing for them to sit on and is wider than they are), so you get the widebody’s wheel push-out alone. A small dent on the left of the front bumper.'}};
  const kitShown = (model, id) => !WB_OWN[id] || WB_OWN[id].includes(model) || KIT_COMPAT[model]?.[id] === 'ok';
  // what each one does, said next to it (PS5 tests: the FR36 and Sandking XL test saves, Dec 10)
  const ADDON_INFO = {air: 'A plain drop: sits the car lower.', drop: 'Drops it on air suspension (you can raise and lower it in the game’s vehicle settings). With the regular drop on too, it sits the lowest.',
    lowrider: 'The lowrider shop’s lowest setup. Worked on the Sandking XL; did nothing on the FR36.',
    lift: 'Raises the car one step. Stacks on a factory lift (proven on the ’95 Bison).', liftkit: 'The off-road shop’s highest lift, with its big-wheel parts. On a car it doesn’t lift: it pushes the wheels far out (extra offset). Takes any drop and air suspension off.',
    rally: 'The off-road suspension words of the Banshee’s factory rally build. Being tested on other cars.',
    bigwheel: 'The biggest rim, and the car keeps its own tire (about a 2" sidewall).', hugerim: 'The biggest rim with a thin, low-profile street tire.',
    hugemud: 'The biggest rim with a super thin mud tire.', wide: 'Pushes the wheels out about 2–3": negative offset, wheel poke.',
    wbElegy: 'The game’s widebody: wide arches, fender flares, bumper and skirts, and the wheels pushed far out. With wide track on too it sits even wider.',
    wbComet: 'The game’s widebody for the ’88 Comet: wide arches and fender flares, wheels pushed out.',
    wbDubsta: 'The game’s widebody for the Dubsta: wide arches and flares. It doesn’t push the wheels out (the Elegy’s and ’88 Comet’s do).',
    wbCamber: 'Adds camber and drops it a little on a stock-height car. With the regular drop and air suspension on, it adds nothing more. ’90 Elegy only (did nothing on other cars).'};
  const ADDON_ICON = {
    air: '<path d="M4 10h16M7 6h10"/><path d="M12 13v7M9 17l3 3 3-3"/>',
    drop: '<path d="M4 9h16"/><path d="M5 14c2-2 4 2 6 0s4 2 6 0 3 1 3 1"/><path d="M12 3v4"/>',
    lowrider: '<path d="M3 13h18"/><path d="M6 13v4M18 13v4"/><path d="M9 9l3-4 3 4"/><circle cx="6" cy="19" r="1.5"/><circle cx="18" cy="19" r="1.5"/>',
    lift: '<path d="M12 20V6M8 10l4-4 4 4"/><path d="M4 21h16"/>',
    rally: '<path d="M3 17l4-6 4 3 4-7 6 10"/><path d="M4 21h16"/>',
    liftkit: '<path d="M12 21V3M8 7l4-4 4 4"/><path d="M5 14h14M5 18h14"/>',
    bigwheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5"/>',
    hugerim: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="7.5"/><path d="M12 4.5v15M4.5 12h15"/>',
    hugemud: '<circle cx="12" cy="12" r="9" stroke-dasharray="2.4 1.6"/><circle cx="12" cy="12" r="6.5"/><path d="M12 5.5v13M5.5 12h13"/>',
    wide: '<path d="M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3"/><rect x="9" y="7" width="6" height="10" rx="1.5"/>',
    wbElegy: '<path d="M2 15h3a4 4 0 0 1 8 0h0a4 4 0 0 1 8 0h1"/><path d="M3 15l2-5h14l2 5"/><path d="M4.5 12.5C5 9 8 9 9 12.5M15 12.5c1-3.5 4-3.5 4.5 0"/>',
    wbCamber: '<path d="M7 5l-3 14M17 5l3 14"/><path d="M4 12h16"/>'};
  ADDON_ICON.wbComet = ADDON_ICON.wbDubsta = ADDON_ICON.wbElegy;
  const kitIcon = id => `<svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ADDON_ICON[id] || ''}</svg>`;
  const ADDON_SETUPS = {slampoke: {label: 'Slammed with poke', sub: 'Regular drop + air suspension + wide track + biggest rim with a thin street tire.', ids: ['air', 'drop', 'wide', 'hugerim']},
    fitment: {label: 'Tucked fitment', sub: 'Regular drop + air suspension + wide track: the camber and wider stance tuck the tire.', ids: ['air', 'drop', 'wide']},
    mudlift: {label: 'Lifted mud truck', sub: 'Full lift kit + biggest rim with a thin mud tire.', ids: ['liftkit', 'hugemud']}};
  // WHAT WORKS ON WHICH CAR (PS5 tests): {model: {kit: 'ok' | 'no'}}. A kit marked 'no' is greyed out on that model
  // ("Not compatible with this vehicle"); one with no entry says it isn't tested on that car yet. Add results here.
  const KIT_COMPAT = {
    e43c11e5: {lift: 'no', liftkit: 'ok', lowrider: 'no', air: 'ok', drop: 'ok', wide: 'ok', bigwheel: 'ok', hugerim: 'ok', hugemud: 'ok'},   // FR36 (Dec 10)
    ddc0337e: {lift: 'ok', liftkit: 'ok', lowrider: 'ok', air: 'ok', drop: 'ok', wide: 'ok', bigwheel: 'ok', hugerim: 'ok', hugemud: 'ok'},   // Sandking XL (Dec 10)
    a5be6c3c: {lift: 'ok', liftkit: 'ok', hugerim: 'ok', hugemud: 'ok'},                                       // '95 Bison "Burner" (Dec 9)
    fefd644f: {lift: 'ok'}, '898eccea': {lift: 'ok', drop: 'ok', air: 'ok', hugerim: 'ok'},                          // Bison, Boxville
    a7ede74d: {air: 'ok'}, b802dd46: {air: 'ok'}, '49863e9c': {air: 'ok'},                                         // tuner drop: '98 Stanier, '84 Rebel, '20 Marshall
    '2bd3b846': {air: 'no'}, '2b7f9de3': {air: 'no', lowrider: 'no'},                                              // '55 Stanier, '56 Slamvan
    '0bba2261': {wbElegy: 'ok', wbCamber: 'ok', lowrider: 'no'}, c189e231: {wbComet: 'ok'}, '462fe277': {wbDubsta: 'ok'},             // '90 Elegy, '88 Comet, Dubsta (Dec 11)
    '3944d5a0': {wbElegy: 'ok'},                                                                                    // Furia: the Elegy widebody's stance alone (Dec 11)
    // the Elegy kit's flares float on: FR36, Vectre, Itali RSX, Tempesta, Tailgater S; the Comet's on the '19 Buffalo; the Dubsta's
    // is an empty shell on other cars (Jugular). Not listed, so no widebody tile shows on them.
    a42fc3a5: {air: 'ok', drop: 'ok', liftkit: 'ok'}, c29f8f4e: {air: 'ok', drop: 'ok', hugerim: 'ok'}, '5255a737': {air: 'ok', drop: 'ok', hugerim: 'ok'}};   // Vectre, Cavalcade XL, Sandking XT (Ready Modded)
  const kitCompat = (model, id) => KIT_COMPAT[model]?.[id] || null;
  // the tiles of Ride height & wheels, for a parked car (Garage mods) or a car being added (Add a car → Customize).
  // ctx: {model, on(id), by(id) (the kit that blocks it, or null), act, attrs (data attributes naming the car or pick)}
  function kitPanel(ctx) {
    loadCompat();
    const tile = id => { const x = ADDONS[id], on = ctx.on(id), by = on ? null : ctx.by(id), c = kitCompat(ctx.model, id), no = c === 'no' && !on;
      const tag = c === 'ok' ? '<span class="kt-tag ok">works on this car</span>' : c === 'no' ? '<span class="kt-tag no">not compatible with this vehicle</span>' : '<span class="kt-tag">not tested on this car yet</span>';
      return `<button class="kt${on ? ' on' : ''}${no || by ? ' off' : ''}" data-act="${ctx.act}" ${ctx.attrs} data-id="${id}" ${no ? 'disabled' : ''} aria-pressed="${on}" ${by ? `title="Turn off ${esc(ADDONS[by].short)} first"` : ''}>
        <span class="kt-ic">${kitIcon(id)}</span><span class="kt-tx"><b>${esc(id === 'wide' ? 'Wide track: 2–3" negative offset (wheel poke)' : x.short)}</b><span>${esc(KIT_NOTE[ctx.model]?.[id] || ADDON_INFO[id] || '')}</span>${by && !no ? `<span class="kt-tag">turn off ${esc(ADDONS[by].short)} first</span>` : tag}${players(id)}</span></button>`; };
    // SHARED COMPATIBILITY (Dec 11): what players said about this kit on this model (community server), and on a parked car
    // their own answer. Only the PS5-tested list above greys a kit out; the players' answers are shown beside it.
    const players = id => { const cv = S.compat?.models?.[ctx.model]?.[id]; return cv && cv[0] + cv[1] ? `<span class="kt-tag ${cv[0] >= cv[1] ? 'ok' : 'no'}">players: ${cv[0]} worked · ${cv[1]} didn’t</span>` : ''; };
    const vote = id => { if (!ctx.vote || !S.compat) return ''; const my = (S.compat.mine || []).find(x => x[0] === ctx.model && x[1] === id);
      return `<div class="kt-vote"><span>Did it work on your car?</span><button class="vb${my?.[2] === true ? ' on' : ''}" data-act="kt-vote" data-model="${ctx.model}" data-kit="${id}" data-works="1">Yes</button><button class="vb no${my?.[2] === false ? ' on' : ''}" data-act="kt-vote" data-model="${ctx.model}" data-kit="${id}" data-works="0">No</button></div>`; };
    const tileW = id => `<div class="ktw">${tile(id)}${vote(id)}</div>`;
    const setups = Object.entries(ADDON_SETUPS).map(([k, p]) => { const all = p.ids.every(ctx.on), no = p.ids.some(id => kitCompat(ctx.model, id) === 'no');
      return `<button class="kt setup${all ? ' on' : ''}${no ? ' off' : ''}" data-act="${ctx.act}-setup" ${ctx.attrs} data-id="${k}" ${no ? 'disabled' : ''}><span class="kt-tx"><b>${esc(p.label)}</b><span>${esc(p.sub)}</span>${no ? '<span class="kt-tag no">not compatible with this vehicle</span>' : ''}</span></button>`; }).join('');
    return `<div class="mo-sec" style="margin:8px 0 6px">One-click setups</div><div class="kts">${setups}</div>
      ${ADDON_SECTIONS.map(([h, note, ids]) => `<div class="mo-sec" style="margin:14px 0 2px">${esc(h)}</div>${note ? `<p class="muted small" style="margin:0 0 6px">${esc(note)}</p>` : ''}<div class="kts">${ids.filter(id => kitShown(ctx.model, id)).map(tileW).join('')}</div>`).join('')}`;
  }
  function addonSetup(file, v, id) {
    const P = ADDON_SETUPS[id], want = new Set(P.ids);
    for (const k of Object.keys(ADDONS)) if (!want.has(k) && addonOn(file, v, k)) {   // the clashing ones come off first
      const g = Object.entries(ADDON_GROUPS).find(([, ids]) => ids.includes(k))?.[0], wg = P.ids.map(x => Object.entries(ADDON_GROUPS).find(([, ids]) => ids.includes(x))?.[0]);
      if (g && wg.some(x => x && (ADDON_CLASH[x] || []).includes(g))) addonSet(file, v, k, false);
    }
    for (const k of P.ids) if (!addonOn(file, v, k)) addonSet(file, v, k, true);
  }
  // CONFLICTS: kits that fight each other can't be ticked together (a lift and a lowering; two wheel/tire setups).
  // Kits in the same group stack (regular lowering + air, lift piece + full lift kit).
  const ADDON_GROUPS = {up: ['lift', 'liftkit', 'rally'], down: ['drop', 'air', 'lowrider'], wheels: ['bigwheel', 'hugerim', 'hugemud']};
  const ADDON_CLASH = {up: ['down'], down: ['up'], wheels: ['wheels']};
  function addonBlockedBy(file, v, id) {
    for (const [g, ids] of Object.entries(ADDON_GROUPS)) {
      if (!ids.includes(id)) continue;
      for (const cg of ADDON_CLASH[g]) for (const o of ADDON_GROUPS[cg]) if (o !== id && addonOn(file, v, o)) return o;
    }
    return null;
  }
  // on: the car has it after the draft (its record has every word, or the draft adds them, and no draft takes it off)
  // ONE TIRE (Dec 10): a wheel option's tire takes every other tire word off, not only the ones listed (a Sandking XL kept
  // its own 33ab00cf beside the thin street tire): every part of the tire slots the 3D parts know, plus these
  const TIRE_KNOWN = ['e00aa295', '18c4f848', '99efa6cc', 'a70104d4', '9cd63c42', '56544852', 'd651eac4', '33ab00cf', '56da48e9'];
  const tireWordsAll = () => { const C = M3S?.ready?.(); return [...new Set([...TIRE_KNOWN, ...(C ? ['tyres', 'tyres_rear'].flatMap(n => (C.slotByName[n]?.parts || []).map(x => x.part)) : [])])]; };
  const TIRE_OF = {hugerim: 'e00aa295', hugemud: '18c4f848'};
  const addonDrop = id => { const d = ADDONS[id].drop || []; return TIRE_OF[id] ? [...new Set([...d, ...tireWordsAll().filter(w => w !== TIRE_OF[id])])] : d; };
  const addonNeed = id => ADDONS[id].add.filter(t => t === SIZE_MAX || !SIZE_WORDS.includes(t));
  function addonOn(file, v, id) {
    const x = draft(file).garage.swap[v.key]?.['addon:' + id];
    if (x) return !x.off;
    const w = v.partWords || v.mods?.words || [];
    return addonNeed(id).every(t => w.includes(t)) && !addonDrop(id).some(t => w.includes(t));
  }
  function addonSet(file, v, id, on) {
    const g = draft(file).garage, A = ADDONS[id], w = v.partWords || v.mods?.words || [], had = addonNeed(id).every(t => w.includes(t));
    (g.swap[v.key] ||= {});
    delete g.swap[v.key]['addon:' + id];
    if (on && (!had || addonDrop(id).some(t => w.includes(t)))) g.swap[v.key]['addon:' + id] = {part: null, slot: 'suspension', label: 'Stacked', name: A.label, add: A.add.filter(t => !w.includes(t)), remove: addonDrop(id).filter(t => w.includes(t))};
    // off on a car that has it: its words come off, except ones another add-on it keeps also uses
    if (!on && had) { const keep = new Set(Object.keys(ADDONS).filter(k => k !== id && addonOn(file, v, k)).flatMap(k => ADDONS[k].add));
      g.swap[v.key]['addon:' + id] = {part: null, slot: 'suspension', label: 'Taken off', name: A.label, add: [], remove: A.add.filter(t => !keep.has(t)), off: true}; }
    // one size only: with a biggest-size add-on on, no other add-on puts its own size word back (lowrider + max rim)
    if (Object.keys(ADDONS).some(k => ADDONS[k].add.includes(SIZE_MAX) && addonOn(file, v, k)))
      for (const [k, x] of Object.entries(g.swap[v.key])) if (k.startsWith('addon:') && !x.off) x.add = x.add.filter(t => !OTHER_SIZES.includes(t));
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  function suspSet(file, v, kind) {
    const g = draft(file).garage, words = v.partWords || v.mods?.words || [];
    (g.swap[v.key] ||= {});
    delete g.swap[v.key].susp;
    if (kind) {
      const P = SUSP[kind], keep = new Set([...(P.keep || []), ...P.add]);
      const remove = words.filter(w => SUSP_ALL.has(w) && !keep.has(w));
      const add = P.add.filter(w => !words.includes(w));
      // a lifted truck keeps (or gets back) the stock off-road group the lift sits on
      if (P.keep) for (const w of P.keep) if (!words.includes(w)) add.push(w);
      g.swap[v.key].susp = {part: null, add, slot: 'suspension', label: 'Suspension', name: P.label, remove};
    }
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  // RIM COLOUR (Predatuh, Dec 2026): a car's rim colour is a group of words of its own, kept apart from the rim part (a
  // car keeps it when its rims are swapped; the shops offer no chrome). Read from Predatuh's Sandking XT changed at a shop
  // from its factory chrome to ladybug red: CHROME is a 6-word group (in 741 of the game's factory builds); a shop colour
  // is 3 marker words (RIMC_MARK, in any order) followed by 6 colour words. A car never has both. Proven in game: chrome
  // put on a '95 Bison that had no colour group. Setting a colour takes the car's own group out first.
  const RIMC_CHROME = ['a31539f1', '44c046e7', '3174597a', '8c93750a', 'e27a9e34', '4c8dbfe7'];
  const RIMC_MARK = ['80dea2ce', '24d289d8', '79bd3c46'];
  // SECOND RIM COLOUR (Predatuh, Dec 10): a rim has a second 6-word colour group next to the first. Predatuh's all-chrome XT
  // carries RIMC_LIP_CHROME; cars built from factory records carry the common default RIMC_LIP_DEFAULT (in 1369 factory
  // builds), which leaves the rim's lip black (and, on some rims like the '07 Buffalo's 41b3c6f6, the face in the body
  // colour). The shop swapped exactly these two groups when the XT's rims went chrome -> ladybug red.
  const RIMC_LIP_CHROME = ['008b11db', '0baf33d1', 'f9c270bb', '1296d630', '94b4b4bc', '94dd81f3'];
  const RIMC_LIP_DEFAULT = ['16f1ee64', '2b2c47f5', '6f2fdc35', '73070847', 'e04db9f2', 'f3228b66'];
  const rimLipOf = words => RIMC_LIP_CHROME.every(w => words.includes(w)) ? [...RIMC_LIP_CHROME] : RIMC_LIP_DEFAULT.filter(w => words.includes(w));
  const RIMC = {chrome: {label: 'Chrome, all over (face + lip)', add: [...RIMC_CHROME, ...RIMC_LIP_CHROME]},
    ladybug: {label: 'Ladybug red', add: [...RIMC_MARK, '13aec162', '7058ac06', '751ff244', '4c43609e', '50ef37b2', 'bea99429']}};
  // a car's rim colour group in its words: [words] (chrome, or the marker words and the 6 after the last of them), or []
  function rimColourOf(words) {
    if (RIMC_CHROME.every(w => words.includes(w))) return [...RIMC_CHROME];
    const at = RIMC_MARK.map(w => words.indexOf(w)).filter(i => i >= 0);
    if (!at.length) return RIMC_CHROME.filter(w => words.includes(w));
    const last = Math.max(...at);
    return [...at.map(i => words[i]), ...words.slice(last + 1, last + 7)];
  }
  function rimColourSet(file, v, choice) {
    const g = draft(file).garage, words = v.partWords || v.mods?.words || [];
    (g.swap[v.key] ||= {});
    delete g.swap[v.key].rimcol;
    if (choice) {
      const mine = rimColourOf(words);
      let add, name;
      if (RIMC[choice]) { add = RIMC[choice].add; name = RIMC[choice].label; }
      else { const c = (S.garage[file]?.vehicles || []).find(x => x.key === choice), cw = c ? (c.partWords || c.mods?.words || []) : []; add = c ? [...rimColourOf(cw), ...rimLipOf(cw)] : []; name = `Same as your ${c?.label || 'car'}`; }
      const lip = add.some(w => RIMC_LIP_CHROME.includes(w) || RIMC_LIP_DEFAULT.includes(w)) ? rimLipOf(words) : [];
      if (add.length) g.swap[v.key].rimcol = {part: null, slot: 'rimcolour', label: 'Rim colour', name, add: add.filter(w => !words.includes(w)), remove: [...mine, ...lip].filter(w => !add.includes(w))};
    }
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  // LIGHTS AND GLASS (PS5, Dec 11, test save "show-and-sleeper"): headlight tint words work on any car, as words alone
  // (the shop offers them on 65 models; the Tailgater S, Coquette and Vectre, which don't, took them too). The windshield
  // sun strip is the G35's factory sticker (decal words shared by several tuners): it showed on the Chavos XS, Willard and
  // Akane (not its own). The rim lights are the off-road trucks' wheel lights: they showed on the Sandking XL, Riata and
  // Allander. Window tint is a shop row, not a word: two tints written as rows didn't show, so it isn't offered.
  const LIGHTS = {
    hl: {label: 'Headlights', none: 'No tint', list: [['094b7189', 'Smoked 90%'], ['b576d0dd', 'Smoked 70%'], ['4c177b88', 'Smoked 50%'], ['808b0177', 'Smoked 30%'], ['60c13f50', 'Smoked 10%'],
      ['87781935', 'Yellow'], ['bc710f8a', 'Orange'], ['701cdf46', 'Red'], ['8019a39f', 'Pink'], ['f1a7326b', 'Purple'], ['7cbe8f76', 'Blue'], ['1696f267', 'Cyan'], ['cdd1ee8d', 'Green']], extra: ['23ec9125']},
    // Tail light tint (Dec 15, Tanner: cars that have clear or tinted tail lights in the game don't show it): the shop's
    // light_tint_rear list, sold on 45 models only. Written as the word alone on any car, the way headlight tint works on
    // any car (PS5, Dec 11); on a model whose shop doesn't sell it, it's untested. ef849027 is the list's own "None".
    // CLEARS (Dec 15, PS5 t78/t80, Tanner: "its the 10% smoke by itself that does clears"): the tail tint word 10% alone
    // turns factory-red tail lights clear on any car (the '85 Sentinel, '80 Impaler, Bison 1800, Yosemite 1500, '98
    // Stanier, '19 Buffalo...); the PMP 700's own parts did nothing (t79). So the list's 10% is offered as "Clears".
    tl: {label: 'Tail lights', none: 'No tint', list: [['46439b70', 'Clears'], ['ee04746f', 'Smoked 90%'], ['758f0146', 'Smoked 70%'], ['174ff8a9', 'Smoked 50%'], ['24de9186', 'Smoked 30%'],
      ['c92ebbd3', 'Yellow'], ['3da95474', 'Orange'], ['6d956233', 'Red'], ['85d43c26', 'Pink'], ['50bee929', 'Purple'], ['33003d0a', 'Blue'], ['aced1616', 'Cyan'], ['9ee476b4', 'Green']], extra: ['ef849027'], shopSlot: 'light_tint_rear'},
    ss: {label: 'Windshield sun strip', none: 'None', list: [['e36f64ed', 'Sun strip (the G35’s)'], ['552e8c3f', 'Sun strip, second style']]},
    rl: {label: 'Rim lights', none: 'None', list: [['0f4ecfa1', 'Rim lights (the off-road trucks’)'], ['b5f23245', 'Rim lights (the ’67 Yosemite’s)']]},
    // The RV park Sandking XL's lit whips (part 56a93d06) mount on the truck bed: right on pickups with a bed (PS5, Dec 11:
    // 11 pickups incl. the Riata), between the front seats on SUVs and cars. So only pickups get it: models whose own
    // parts use the bed mount (mod_bed_attach) in the 3D catalogue, plus the Riata.
    wh: {label: 'Whips', none: 'None', list: [['56a93d06', 'Lit whips (the RV park Sandking’s)']], only: ["02e19879", "0443b4f4", "17b17bf8", "28b67aca", "2b7f9de3", "39dd8bb8", "3fc5d440", "49863e9c", "4e393796", "50a8bee2", "5255a737", "52db01e0", "62d848c4", "6f946279", "8ef5e388", "a4a4e453", "a5be6c3c", "ab092c04", "b802dd46", "b9ab1496", "ddc0337e", "f3a5f200", "f8c2e0e7", "fefd644f"]}};
  const lightWords = k => [...LIGHTS[k].list.map(x => x[0]), ...(LIGHTS[k].extra || [])];
  function lightNow(file, v, k) {
    const x = draft(file).garage.swap[v.key]?.['light:' + k];
    if (x) return x.add[0] || x.keep || '';
    const w = v.partWords || v.mods?.words || [];
    return LIGHTS[k].list.map(y => y[0]).find(t => w.includes(t)) || '';
  }
  function lightSet(file, v, k, choice) {
    const g = draft(file).garage, w = v.partWords || v.mods?.words || [], L = LIGHTS[k];
    (g.swap[v.key] ||= {});
    delete g.swap[v.key]['light:' + k];
    const now = L.list.map(y => y[0]).find(t => w.includes(t)) || '';
    if (choice !== now) {
      const name = choice ? L.list.find(y => y[0] === choice)[1] : L.none;
      g.swap[v.key]['light:' + k] = {part: null, slot: 'lights', label: L.label, name, add: choice ? [choice] : [], remove: lightWords(k).filter(t => t !== choice && w.includes(t))};
    }
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  // ENGINE UPGRADE ON ANY CAR (PS5, Dec 11, test saves stock-vs-swap and full-build-race): an engine Stage word works as a
  // plain engine upgrade on any car, whatever engine type it comes from (Raiden + muscle Stage 4: 11.3 s vs 12.0 s stock;
  // Sandking XT + supercar Stage 4 about a second faster). It doesn't swap the engine: the Itali RSX with the truck
  // engine ran the same time as a stock one, and the sound never changed. So each car gets its own type's stages when
  // the game's data names them, otherwise the street ones, as the word plus the shop row (My Mods' swap with rows).
  const ENGINE_FAM = {"bike":[["d11fcc53","f7193e72"],["df3a6888","2d5e2afb"],["78871b1f","1a9c0577"],["86e837e1","c2b6d5aa"]],"hiend":[["ad4b8624","f54bf37d"],["202b6be6","91de2c9f"],["11edcf6b","d8fa3ada"],["05f7b77f","e76c57be"]],"lowrider":[["71f2d7bb","28924da9"],["84e1fd99","5674296c"],["55231e1c","48af8de3"],["2894c4fc","76796976"]],"muscle":[["c0b22743","204617e2"],["b2780acf","dacd8ce6"],["194a586e","4926e9a3"],["af0083dc","f73945bd"]],"offroad":[["e138dc3e","40ea4741"],["efeb79a3","fb44bbf7"],["2711e7f7","ec0f1d8c"],["b46a82a2","165d7228"]],"retro":[["77b196af","b045325d"],["86eb3522","a2599686"],["a4136f72","cbb6e940"],["2d588206","bdf64dbf"]],"sport":[["1e8930a1","1ee11be3"],["1046941c","2bf7360f"],["04bf7d0e","3969d0f4"],["ee815092","4724ec6a"]],"street":[["1d07c02c","78cbc50b"],["a06346e5","9298f8a5"],["93cc2db7","9a3307e1"],["83fd8e1a","b38a3a8f"]]};
  const ENGINE_WORDS = Object.values(ENGINE_FAM).flat().map(x => x[0]);
  const NO_ENGINE = ['015e402d', 'a9cd7aa5', 'a91f52d1'];   // Fan-E, mobility scooter, Nimbe: no speed gain on a PS5 (Dec 11)
  function engineFam(file, v) {
    const x = (S.garage[file]?.mods?.models?.[v.model] || []).find(y => y.slot === 'engine');
    const f = x && Object.entries(ENGINE_FAM).find(([, L]) => L.some(([w]) => (x.options || []).includes(w)));
    return f ? f[0] : 'street';
  }
  function engineNow(file, v) {
    const x = draft(file).garage.swap[v.key]?.['perf:engine'];
    if (x) return x.add[0] || '';
    const w = v.partWords || v.mods?.words || [];
    return ENGINE_WORDS.find(t => w.includes(t)) || '';
  }
  // ================================================================ CARS NOT IN THE SAVE YET (Dec 12)
  // A car picked in Add a car or the Showroom (an add, or a build going in a free spot) can be tuned before anything is
  // saved: it's a "pending car" keyed 'new:<uid>', with the same draft lists as a parked car (swap, upgrades). On save
  // its changes go into the add itself: part words into its words (as Customize before adding does), the engine stage
  // and upgrades as an mmswap with their item rows (Save Garage 1.57's car studio edits on an added car).
  const newUid = () => Math.random().toString(16).slice(2, 10);
  // the engine's UPGRADES (garage.py): inventory item and record word; nitrous's are joaat of their names (made when first used)
  let UPGRADE_ROWS_ = null;
  const UPGRADE_ROWS = () => UPGRADE_ROWS_ ||= {turbo: {item: 'd543d54b', slot: 'induction', word: '03b0dbd7'}, transmission: {item: 'd82793df', slot: 'transmission', word: '20d4dd0a'},
    nitrous: {item: (joaat('vehiclemod_nitrous_boost_basic') >>> 0).toString(16).padStart(8, '0'), slot: 'boost', word: (joaat('nitrous_boost_basic') >>> 0).toString(16).padStart(8, '0')}};
  // where each picked car goes: free garage spots inside (never outside parking), garages first, as the engine picks
  function planSpots(G, g) {
    const props = new Map((G?.properties || []).map(p => [p.id, p])), prio = {garage: 0, unavailable: 0, safehouse: 1, story: 1, edition: 2};
    const taken = new Set([...g.add.map(a => a.spot), ...g.shared.map(x => x.spot)].filter(Boolean));
    const free = (G?.spots || []).filter(sp => sp.free && !sp.ambient && !sp.experimental && !taken.has(sp.id))
      .map((sp, i) => ({sp, i})).sort((a, b) => (prio[props.get(a.sp.property)?.kind] ?? 3) - (prio[props.get(b.sp.property)?.kind] ?? 3) || a.i - b.i).map(x => x.sp);
    const out = new Map(); let made = false;
    for (const p of [...g.add, ...g.shared]) if (!p.uid) { p.uid = newUid(); made = true; }   // kept with the draft: a pending car's tuning is keyed by it
    if (made) saveDraft();
    for (const a of g.add) { if (a.spot) out.set(a.uid, a.spot); else if (!a.edition && !a.standout) { const sp = free.shift(); if (sp) out.set(a.uid, sp.id); } }
    for (const x of g.shared) { if (x.replace) { const v = (G?.vehicles || []).find(c => c.key === x.replace); if (v?.spotId) out.set(x.uid, v.spotId); }
      else if (x.spot) out.set(x.uid, x.spot); else { const sp = free.shift(); if (sp) out.set(x.uid, sp.id); } }
    return out;
  }
  function pendingCars(file) {
    const G = S.garage[file]; if (!G) return [];
    const g = draft(file).garage, plan = planSpots(G, g), ids = (G.upgrades?.items || []).map(x => x.id), out = [];
    const base = {virtual: true, partsEdit: true, upgradeEdit: true, upgrades: {installed: [], canAdd: ids}};
    if (!S.donors) loadDonors();                    // the stock builds: what an added car is made from
    g.add.forEach((a, i) => { if (a.edition) return; const c = catIndex(G).get(a.model), cw = custWords(a), rm = new Set(cw?.remove || []);
      const stock = (stockOf(a.model)?.parts || []).filter(w => !rm.has(w)), words = [...new Set([...stock, ...(cw?.add || [])])];
      out.push({...base, key: 'new:' + a.uid, uid: a.uid, pick: 'a' + i, model: a.model, label: c?.label || a.model, appName: nameText(G, a.name) || c?.label || a.model,
        partWords: words, plate: a.plate || '', spotId: plan.get(a.uid) || null, standout: !!a.standout}); });
    g.shared.forEach((x, i) => { const car = custCarOf(x);
      out.push({...base, key: 'new:' + x.uid, uid: x.uid, pick: 's' + i, mbId: x.mbId || null, model: car.model, label: x.label, appName: nameText(G, x.name) || x.label, partWords: car.words || [],
        plate: x.plate || car.plate || '', spotId: plan.get(x.uid) || null, replaces: x.replace || null, build: true}); });
    return out;
  }
  const spotName = (G, id) => { const sp = (G?.spots || []).find(x => x.id === id); return sp ? `${sp.label}, spot ${sp.index + 1}` : 'a free garage spot'; };
  const carOf = (file, key) => (S.garage[file]?.vehicles || []).find(c => c.key === key) || (String(key || '').startsWith('new:') ? pendingCars(file).find(c => c.key === key) : null) || null;
  const custCarOf = x => { const w = custWords(x); if (!w) return x.car; const rm = new Set(w.remove);
    return {...x.car, words: [...x.car.words.filter(v => !rm.has(v)), ...w.add.filter(v => !x.car.words.includes(v))]}; };
  // a pending car's Tuning changes as {add, remove, mm: {put, drop, rows}} for its add / build
  function pendingEdits(g, key) {
    const e = {add: new Set(), remove: new Set()}, mm = {put: [], drop: [], rows: []};
    for (const [k, x] of Object.entries(g.swap[key] || {})) {
      // a pending car's words are only what was picked for it, not the stock record it's made from: so a family set here
      // takes out every other code of that family the record may hold (the donor's own rim Sizing, tire, engine stage)
      const keep = new Set(x.add || []), drop = k.startsWith('tune:') && TN[k.slice(5)] ? tnFamCodes(k.slice(5)) : k === 'tune:tire' ? tnTireAll() : k === 'perf:engine' ? ENGINE_WORDS : [];
      if (x.rows) { mm.put.push(...(x.add || [])); mm.drop.push(...(x.remove || []), ...drop.filter(w => !keep.has(w))); mm.rows.push(...x.rows); continue; }
      for (const w of drop) if (!keep.has(w)) e.remove.add(w);
      if (x.part) e.add.add(x.part);
      for (const w of x.add || []) e.add.add(w);
      for (const w of x.remove || []) e.remove.add(w);
    }
    tnWins(g, key, e);
    for (const id of g.upgrades[key] || []) { const U = UPGRADE_ROWS()[id]; if (U) { mm.put.push(U.word); mm.rows.push({item: U.item, slot: U.slot}); } }
    return {add: [...e.add], remove: [...e.remove].filter(w => !e.add.has(w)), mm: mm.rows.length || mm.put.length || mm.drop.length ? mm : null};
  }
  const pendingDrop = (g, p) => { if (!p?.uid) return; delete g.swap['new:' + p.uid]; delete g.upgrades['new:' + p.uid]; };
  const pendingKeyLive = (g, key) => g.add.some(a => 'new:' + a.uid === key) || g.shared.some(x => 'new:' + x.uid === key);
  function engineSet(file, v, choice) {
    const g = draft(file).garage, w = v.partWords || v.mods?.words || [];
    (g.swap[v.key] ||= {});
    delete g.swap[v.key]['perf:engine'];
    const now = ENGINE_WORDS.find(t => w.includes(t)) || '';
    if (choice !== now) {
      const L = Object.values(ENGINE_FAM).flat(), it = L.find(x => x[0] === choice), stage = it ? Object.values(ENGINE_FAM).find(F => F.some(x => x[0] === choice)).findIndex(x => x[0] === choice) + 1 : 0;
      g.swap[v.key]['perf:engine'] = {part: null, slot: 'engine', label: 'Engine', name: choice ? `Stage ${stage}` : 'No engine upgrade',
        add: choice ? [choice] : [], remove: ENGINE_WORDS.filter(t => t !== choice && w.includes(t)), rows: it ? [{item: it[1], slot: 'engine'}] : []};
    }
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  // ---- TUNING (Predatuh, Dec 12): a Forza-style page of sliders. Wheel / rim size, tire width, wheel offset (wheel
  // spacing), camber and ride height are the game's numbered "statmod" parts, cmn_statmod_<what>[_front|_rear]_
  // <increase|decrease|raise|lower>_NN, found by hashing those names (joaat) against the parts the lift kit, the drops and
  // the drag kit carry. Any level can be written; the game ignores a level it has no entry for (wheel size past 15 went
  // back small on a PS5, Dec 12). Front and rear set the same write the whole-car part; set differently they write the
  // front and rear parts (stagger, rake). The colored track shows what the game's own cars use (green), what Tanner's
  // PS5 tests proved (blue) and the rest (orange: untested, the game may ignore it).
  // WHEEL / RIM SIZE (Tanner, Dec 12): one slider. 1 to 27 is the shop's rim Sizing list; past 27 the rim stays at 27 and
  // the wheel size part goes on top (28 = rim 27 + wheel size 1 ... 42 = rim 27 + wheel size 15, the biggest that works).
  const joaat = s => { let h = 0; for (const ch of s.toLowerCase()) { h = (h + ch.charCodeAt(0)) >>> 0; h = (h + (h << 10)) >>> 0; h = (h ^ (h >>> 6)) >>> 0; }
    h = (h + (h << 3)) >>> 0; h = (h ^ (h >>> 11)) >>> 0; h = (h + (h << 15)) >>> 0; return h.toString(16).padStart(8, '0'); };
  const TN_MAXLV = 60, RIM_MAX = 27;
  // stem: the statmod name; up/down: the two directions; axles: front and rear sliders; pair: how two different values
  // are written ('split' = a front part and a rear part, 'stack' = the whole-car part at the smaller value plus the
  // difference on the bigger axle); game/tested: [low, high] proven ranges
  const TN = {
    // WHEEL SIZE AND RIM SIZE APART (1.2.5, Dec 15, Tanner: "kinda confusing on how to make the tires bigger ... for a drag
    // car ... that really meaty rear tire look"): until 1.2.4 one slider did both (1–27 the rim Sizing part, 28–42 rim 27 +
    // wheel size), so a size past 27 always put the biggest rim on (a bigger wheel, a thinner tire), and the game's own
    // smaller-wheel parts (the drag kit's front wheel size −3) weren't read. Now: Rim size = the Sizing part (and the
    // front/rear rim parts); Wheel size = the wheel_size parts, the whole wheel and tire, both ways. The game's drag kit
    // gets its meaty rear from the drag slick + rear wheel size +1 + rear width +3, front wheel size −3, and no rim change.
    // ONE WHEEL SIZE SLIDER (dev, Dec 15, Tanner: "why cant it just be one slider thats confusing"): 1-42 per axle =
    // rim Sizing + wheel size, and a Tire look (Thin / Normal / Meaty) decides how the number is split between the two
    // (tnSplit): Thin fills the rim first (27 + wheel size, the old slider), Meaty keeps the game's default rim (7) and
    // grows the wheel first (more tire: the game's drag kit does it this way), Normal sits between (rim up to 17). Every
    // look reaches 42 (rim 27 + wheel 15). rim and wheel stay the families that write the parts; their own rows are
    // hidden. Meaty below 7 keeps rim 7 and takes the wheel down (a drag car's skinny fronts: 4 = rim 7, wheel -3).
    size: {label: 'Wheel size', axles: true, pair: 'size', min: 1, max: 42, game: [1, 27], tested: [1, 42],
      note: '1–27 is the game’s own range; 28–42 goes bigger than the shop (tested on a PS5 up to 42). Tire look picks how much of it is rim and how much is tire.'},
    rim: {label: 'Rim size', axles: true, pair: 'rim', min: 1, max: 27, game: [1, 27], tested: [1, 27],
      note: 'The game’s rim Sizing (7 is the game’s default, 27 the biggest rim). Front and rear can differ (staggered rims). A smaller rim with a bigger Wheel size below gives more tire.'},
    wheel: {label: 'Wheel size', stem: 'wheel_size', up: 'increase', down: 'decrease', axles: true, pair: 'stack30', min: -15, max: 15, game: [-3, 8], tested: [-3, 15],
      note: 'How tall the whole wheel and tire stand, on top of the rim size. 0 is stock. The game itself goes from −3 (a drag car’s skinny fronts) to +8 (big rears); up to +15 works on a PS5 (past it the game makes it small again). Below −3 isn’t tested.'},
    width: {label: 'Tire / wheel width', stem: 'wheel_width', up: 'increase', down: 'decrease', axles: true, pair: 'stack30', min: -3, max: 15, game: [-3, 3], tested: [-3, 10],
      note: 'How fat the tire is. Minus makes it skinnier (the game’s drag kit puts −1 on the fronts). Works up to 10 (Yosemite, PS5).',
      warn: {over: 10, text: 'Going past 10 may make the wheel width go back to the default width.'}},
    spacing: {label: 'Wheel offset', stem: 'wheel_spacing', up: 'increase', down: 'decrease', axles: true, pair: 'split', min: -30, max: 30, game: [-8, 10], tested: [0, 30],
      note: 'How far out the wheels sit (poke). 10 is the ~8" push the off-road lift gives a car; 30 is the most the game takes.'},
    // the game's camber "increase" tucks the top of the tire in (PS5, t70, Dec 12): so it's NEGATIVE here, as real camber
    // −10 is the most the game takes tucked in: −11…−15 look the same, and a second camber part doesn't add (PS5 t71/t72,
    // Dec 13). The shop's own camber kit is −3 (a16cdac3 = camber increase 03): marked on the slider, never put on whole.
    camber: {label: 'Camber', stem: 'wheel_camber', up: 'decrease', down: 'increase', axles: true, pair: 'split', min: -10, max: 15, game: [-3, 3], tested: [-10, 15], kit: -3,
      note: 'Tire tilt. Minus tucks the top of the tire in (the stance look), plus leans it out. −10 is the most the game takes tucked in: past it nothing changes, and stacking camber parts doesn’t add more.'},
    // up to +50 (Dec 14, t73b on a PS5: +40 and +50 worked on Yosemites, Sandking XLs and XTs and Big Bisons; Tanner: "make
    // the slider go higher"). One part stops at 30, so past 30 it's a whole-car part plus front/rear parts.
    height: {label: 'Ride height', stem: 'suspension', up: 'raise', down: 'lower', axles: true, pair: 'stack30', min: -30, max: 50, game: [-30, 30], tested: [-30, 50],
      note: 'Right is a lift, left is a drop. Up to +50 works on a PS5: past +30 it stacks two lift parts, and the wheels can hang down a little. Front and rear on their own make a rake or a squat.',
      warn: {over: 20, text: 'Going past +20 may make the tires float off the ground on some vehicles.'}},
  };
  // TIRE SIZE (Dec 12): no tire-size part exists in the game data (25,000 part words searched): the tire is the wheel
  // minus the rim. So the tire grows by taking the rim down inside the same wheel: S steps smaller rim, same wheel size.
  const TN_SIDE = {label: 'Tire size', min: 0, max: 26, game: [0, 0], tested: [0, 0], note: 'Bigger tire: the rim goes S steps smaller inside the same wheel, so the rubber gets taller. Not tested on a PS5 yet.'};
  const TN_CAP = {wheel: 15, width: 15, height: 30};
  const TN_TABS = [['up', 'Upgrades'], ['wheels', 'Tires & wheels'], ['align', 'Alignment'], ['height', 'Ride height']];
  const TN_ON_TAB = {wheels: ['size', 'width', 'spacing'], align: ['camber'], height: ['height']};
  const TN_AXN = {whole: '', front: '_front', rear: '_rear'};
  const rimCode = n => n <= 6 ? joaat(`cmn_statmod_rim_size_decrease_${String(7 - n).padStart(2, '0')}`) : joaat(`cmn_statmod_rim_size_increase_${String(n - 7).padStart(2, '0')}`);
  // STAGGERED RIM SIZES (1.1.9, Dec 14, Tanner: "why cant i do different size rims front to back"): up to 27 the size is
  // the car's one rim Sizing part, so the rear had to follow the front. The game also has front-only and rear-only rim
  // size parts (its own shop setups use rim_size_rear_increase 04 / 08 and rim_size_front_increase 08): the smaller end's
  // size goes on as the Sizing part and the bigger end gets +difference on its own axle. Not PS5-tested past 8 apart.
  const RIM_AX_TESTED = 8;
  const rimAxCode = (ax, n) => n > 0 ? joaat(`cmn_statmod_rim_size_${ax}_increase_${String(n).padStart(2, '0')}`) : '';
  // a family's part for one axle (whole/front/rear) at a signed level; '' for 0
  function tnCode(f, ax, n) {
    if (!n) return '';
    const F = TN[f], stem = `${F.stem}${TN_AXN[ax]}_${n > 0 ? F.up : F.down}`;
    return joaat(`cmn_statmod_${stem}_${String(Math.abs(n)).padStart(2, '0')}`);
  }
  // every part of every family: code -> [family, axle, signed level] (the rim sizes as [wheel, 'rim', size])
  let TN_REV = null;
  function tnRev() {
    if (TN_REV) return TN_REV;
    TN_REV = new Map();
    for (let n = 1; n <= RIM_MAX; n++) TN_REV.set(rimCode(n), ['rim', 'rim', n]);
    for (let n = 1; n < RIM_MAX; n++) { TN_REV.set(rimAxCode('front', n), ['rim', 'rimF', n]); TN_REV.set(rimAxCode('rear', n), ['rim', 'rimR', n]); }
    for (const f of Object.keys(TN)) if (TN[f].stem) for (const ax of ['whole', 'front', 'rear']) for (let n = 1; n <= TN_MAXLV; n++) for (const sg of [1, -1]) TN_REV.set(tnCode(f, ax, n * sg), [f, ax, n * sg]);
    return TN_REV;
  }
  const tnFamCodes = f => [...tnRev()].filter(([, x]) => x[0] === f).map(([w]) => w).concat(f === 'rim' ? SIZE_WORDS : []);
  // the car's words with every draft change on top except this page's own
  function tnWords(file, v) {
    const g = draft(file).garage, sw = g.swap[v.key] || {}, mine = {}, add = [];
    for (const k of Object.keys(sw)) if (k.startsWith('tune:')) { mine[k] = sw[k]; delete sw[k]; }   // carWords without this page's own picks
    let base;
    try { base = carWords(file, v); } finally { if (Object.keys(mine).length) Object.assign(g.swap[v.key] ||= {}, mine); }
    for (const x of Object.values(sw)) { if (x.tune) continue; for (const w of x.add || []) add.push(w); if (x.part) add.push(x.part); }
    return [...new Set([...base, ...add])];
  }
  // a family's values {F, R} on the car now (the wheel: rim size + wheel size)
  function tnRead(words, f) {
    const R = tnRev(), o = {whole: 0, front: 0, rear: 0};
    let rim = 0, rf = 0, rr = 0;
    for (const w of words) { const x = R.get(w); if (!x || x[0] !== f) continue; if (x[1] === 'rim') rim = x[2]; else if (x[1] === 'rimF') rf += x[2]; else if (x[1] === 'rimR') rr += x[2]; else o[x[1]] += x[2]; }
    if (f === 'rim') { const r = rim || 7; return {F: Math.min(RIM_MAX, r + rf), R: Math.min(RIM_MAX, r + rr)}; }   // no Sizing part = the game's default 7
    return {F: o.whole + o.front, R: o.whole + o.rear};
  }
  const TN_LOOKS = [['thin', 'Thin', 'big rim, thin tire'], ['normal', 'Normal', 'middle'], ['meaty', 'Meaty', 'small rim, tall tire']];
  function tnSplit(T, look) {   // one axle's Wheel size number -> {r: rim Sizing, w: wheel size}
    T = Math.max(1, Math.min(42, Math.round(T)));
    if (look === 'meaty') return T <= 22 ? {r: 7, w: T - 7} : {r: T - 15, w: 15};
    if (look === 'normal') return T <= 17 ? {r: T, w: 0} : T <= 32 ? {r: 17, w: T - 17} : {r: T - 15, w: 15};
    return T <= 27 ? {r: T, w: 0} : {r: 27, w: T - 27};
  }
  // the look a car's rim and wheel sizes match (both axles), or null when they're split some other way
  function tnLookOf(rF, wF, rR, wR) {
    for (const [k] of TN_LOOKS) { const a = tnSplit(rF + wF, k), b = tnSplit(rR + wR, k); if (a.r === rF && a.w === wF && b.r === rR && b.w === wR) return k; }
    return null;
  }
  function tnSizeNow(file, v) {
    const r = tnNow(file, v, 'rim'), w = tnNow(file, v, 'wheel');
    const look = S.tnLook?.[v.key] || tnLookOf(r.F, w.F, r.R, w.R);
    return {F: r.F + w.F, R: r.R + w.R, look, rim: r, wheel: w};
  }
  function tnSizeSet(file, v, F, R, look) {
    look ||= tnSizeNow(file, v).look || 'thin';
    (S.tnLook ||= {})[v.key] = look;
    const a = tnSplit(F, look), b = tnSplit(R, look);
    tnSet(file, v, 'rim', a.r, b.r);
    tnSet(file, v, 'wheel', a.w, b.w);
  }
  function tnNow(file, v, f) {
    if (f === 'size') { const z = tnSizeNow(file, v); return {F: z.F, R: z.R}; }
    tnMigrate(file, v);
    const x = draft(file).garage.swap[v.key]?.['tune:' + f];
    if (x && !x.vals) { const w = tnWords(file, v).filter(y => !x.remove.includes(y)); return tnRead([...w, ...x.add.filter(y => !w.includes(y))], f); }
    return x ? {...x.vals} : tnRead(tnWords(file, v), f);
  }
  // an unsaved pick from the one Wheel / Rim Size slider (1.2.4 and older: vals {F, R, S} up to 42) becomes a Rim size pick
  // and a Wheel size pick with the same parts, so nothing a player set changes
  function tnMigrate(file, v) {
    const sw = draft(file).garage.swap[v.key], x = sw?.['tune:wheel'];
    if (!x || !x.vals || !('S' in x.vals || x.vals.F > 15 || x.vals.R > 15 || x.vals.F < -15)) return;
    const R = tnRev(), isRim = w => R.get(w)?.[0] === 'rim' || SIZE_WORDS.includes(w);
    const rim = {add: x.add.filter(isRim), remove: x.remove.filter(isRim)}, wh = {add: x.add.filter(w => !isRim(w)), remove: x.remove.filter(w => !isRim(w))};
    delete sw['tune:wheel'];
    if (rim.add.length || rim.remove.length) sw['tune:rim'] = {part: null, slot: 'tune', label: TN.rim.label, tune: 'rim', vals: null, name: 'from the older Wheel / Rim Size', ...rim};
    if (wh.add.length || wh.remove.length) sw['tune:wheel'] = {part: null, slot: 'tune', label: TN.wheel.label, tune: 'wheel', vals: null, name: 'from the older Wheel / Rim Size', ...wh};
    saveDraft();
  }
  // the parts that give these values
  function tnWant(f, F, R, S = 0) {
    const T = TN[f], cap = TN_CAP[f], clamp = n => Math.max(-cap, Math.min(cap, n));
    if (f === 'rim') {
      // the smaller end's size is the car's one Sizing part; the bigger end gets its own rim part on top
      const base = Math.min(F, R);
      return [rimCode(Math.max(1, base)), rimAxCode('front', F - base), rimAxCode('rear', R - base)].filter(Boolean);
    }
    if (T.pair === 'stack30') {   // one part goes to 30; the whole-car part and the front/rear parts add up
      if (F === R && Math.abs(F) <= cap) return [tnCode(f, 'whole', F)].filter(Boolean);
      const same = F && R && Math.sign(F) === Math.sign(R), whole = same ? Math.sign(F) * Math.min(cap, Math.abs(F), Math.abs(R)) : 0;
      return [tnCode(f, 'whole', whole), tnCode(f, 'front', clamp(F - whole)), tnCode(f, 'rear', clamp(R - whole))].filter(Boolean);
    }
    if (F === R) return [tnCode(f, 'whole', F)].filter(Boolean);
    if (T.pair === 'split') return [tnCode(f, 'front', F), tnCode(f, 'rear', R)].filter(Boolean);
    const lo = Math.min(F, R);
    return [tnCode(f, 'whole', lo), F > lo ? tnCode(f, 'front', F - lo) : tnCode(f, 'rear', R - lo)].filter(Boolean);
  }
  const tnTxt = (f, n) => f === 'rim' || f === 'size' ? String(n) : n > 0 ? `+${n}` : String(n);
  function tnSet(file, v, f, F, R, S) {
    if (f === 'size') return tnSizeSet(file, v, F, R);
    const g = draft(file).garage, words = tnWords(file, v), cur = tnRead(words, f), T = TN[f], lim = n => Math.max(T.min, Math.min(T.max, n));
    F = lim(F); R = lim(R);
    tnMigrate(file, v); S = 0;
    (g.swap[v.key] ||= {});
    delete g.swap[v.key]['tune:' + f];
    if (cur.F !== F || cur.R !== R) {
      const want = f === 'height' && kitLiftOn(file, v) && Math.min(F, R) >= 20 - KIT_X_MAX && Math.max(F, R) <= 20 + KIT_X_MAX ? kitWant(F, R) : tnWant(f, F, R, S), fam = new Set(tnFamCodes(f));
      g.swap[v.key]['tune:' + f] = {part: null, slot: 'tune', label: T.label, tune: f, vals: {F, R},
        name: (F === R ? tnTxt(f, F) : `front ${tnTxt(f, F)}, rear ${tnTxt(f, R)}`) + (want.includes(KIT_RAISE) && f === 'height' ? ' (lift kit +20 and front/rear on top)' : ''),
        add: want, remove: words.filter(w => fam.has(w) && !want.includes(w))};   // every wanted part listed: a pick takes off its family's parts it doesn't list (pendingEdits), even ones another pick or the record has
    }
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  // ---- TIRES: every tire in the game's shops (ple/tires.json, grouped by the class of the cars that come with it). One
  // tire per car (two make the game pick one at random).
  let TIRES = null;
  function tiresLoad() { if (TIRES) return; TIRES = {loading: true, tires: []}; fetch('ple/tires.json').then(r => r.json()).then(j => { TIRES = j; render(true); }).catch(() => { TIRES = {tires: []}; }); }
  const TIRE_CATS = [['street', 'Street'], ['sport', 'Sport & drag'], ['offroad', 'Off-road & trucks'], ['bike', 'Bikes & bicycles'], ['special', 'Special']];
  const tnTireAll = () => [...new Set([...tireWordsAll(), ...(TIRES?.tires || []).map(t => t.w)])];
  function tnTireNow(file, v) {
    const x = draft(file).garage.swap[v.key]?.['tune:tire'];
    if (x) return x.keep || '';
    const w = tnWords(file, v), all = tnTireAll();
    return all.find(t => w.includes(t)) || '';
  }
  function tnTireSet(file, v, tire) {
    const g = draft(file).garage, words = tnWords(file, v), all = tnTireAll();
    (g.swap[v.key] ||= {});
    delete g.swap[v.key]['tune:tire'];
    if (tire && !(words.includes(tire) && !all.some(t => t !== tire && words.includes(t))))
      g.swap[v.key]['tune:tire'] = {part: null, slot: 'tune', label: 'Tires', tune: 'tire', name: (TIRES?.tires || []).find(t => t.w === tire)?.name || tire,
        add: words.includes(tire) ? [] : [tire], remove: all.filter(t => t !== tire && words.includes(t)), keep: tire};
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  // ---- ONE TIRE, TWO PLACES (Dec 12): a tire can be picked in Tuning and in the Mod shop (its Tyres slots and the game
  // shop's tire choice). The car takes one, so picking in one place when the other already has a pick asks first, and
  // the newer pick replaces the older one.
  const MX_TIRE_SLOTS = ['tyres', 'tyres_rear', 'tyre_presets'];
  const tireName = (w, model) => (TIRES?.tires || []).find(t => t.w === w)?.name || (w ? mxName(w, model) : 'no tire');
  function mxTireOf(file, v) {   // the Mod shop's tire pick for this car in the draft: {part, name} or null
    const g = draft(file).garage, sw = g.swap[v.key] || {}, m = g.mods[v.key] || {};
    const x = Object.values(sw).find(y => !y.tune && !y.rearOf && MX_TIRE_SLOTS.includes(y.slot));
    if (x) return {part: x.part, name: tireName(x.part, v.model)};
    const k = MX_TIRE_SLOTS.find(n => n in m);
    return k ? {part: m[k], name: shopName(m[k]) || tireName(m[k], v.model)} : null;
  }
  function mxTireClear(file, v) {
    const g = draft(file).garage, sw = g.swap[v.key], m = g.mods[v.key];
    if (sw) for (const k of Object.keys(sw)) if (!sw[k].tune && MX_TIRE_SLOTS.includes(sw[k].slot)) delete sw[k];
    if (m) for (const n of MX_TIRE_SLOTS) delete m[n];
    for (const k of ['swap', 'mods']) if (g[k][v.key] && !Object.keys(g[k][v.key]).length) delete g[k][v.key];
    saveDraft();
  }
  function tnTireClear(file, v) {
    const g = draft(file).garage;
    if (g.swap[v.key]) { delete g.swap[v.key]['tune:tire']; if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key]; }
    saveDraft();
  }
  // the popup; the pick waits in S.tirePend until "Use this tire"
  function tireAsk(pend, had, from, pick) {
    S.tirePend = pend;
    const where = n => n === 'Tuning' ? 'Tuning' : 'the Mod shop', to = from === 'Tuning' ? 'Mod shop' : 'Tuning';
    modal(`<div class="box tube pink" style="width:min(520px,94vw)"><h2 class="neon yellow soft" style="margin-top:0">Replace the tire picked in ${esc(where(from))}?</h2>
      <p>This car already has <b>${esc(had)}</b> picked in ${esc(where(from))}. Tires can be picked in Tuning and in the Mod shop, but the car takes one, so <b>${esc(pick)}</b> from ${esc(where(to))} will overwrite it.</p>
      <div class="row end" style="margin-top:14px"><button class="btn small" data-act="modal-close">Keep the ${esc(from)} tire</button><button class="btn small primary" data-act="tire-ok">Use this tire</button></div></div>`);
  }
  // ---- SUPERCHARGER (Save Garage's vehstats.PERF: a543027c, the induction slot the turbo is in). No shop in the game
  // data sells it, so it is written as the part word alone (no shop row): EXPERIMENTAL, not tested on a PS5. A car has
  // a turbo or a supercharger, not both.
  const SUPER = 'a543027c', TURBO = '03b0dbd7';
  function tnInduction(file, v) {
    const d = draft(file).garage, w = tnWords(file, v);
    if (d.swap[v.key]?.['tune:super']) return 'super';
    if ((d.upgrades[v.key] || []).includes('turbo') || v.upgrades?.installed?.includes('turbo') || w.includes(TURBO)) return 'turbo';
    return w.includes(SUPER) ? 'super' : '';
  }
  function tnInductionSet(file, v, pick) {
    const g = draft(file).garage, w = tnWords(file, v), u = g.upgrades;
    u[v.key] = (u[v.key] || []).filter(x => x !== 'turbo'); if (!u[v.key].length) delete u[v.key];
    (g.swap[v.key] ||= {}); delete g.swap[v.key]['tune:super'];
    if (pick === 'turbo') (u[v.key] ||= []).push('turbo');
    if (pick === 'super' && !w.includes(SUPER)) g.swap[v.key]['tune:super'] = {part: null, slot: 'tune', label: 'Supercharger', tune: 'super', name: 'Supercharger', add: [SUPER], remove: []};
    if (pick !== 'super' && w.includes(SUPER)) g.swap[v.key]['tune:super'] = {part: null, slot: 'tune', label: 'Supercharger', tune: 'super', name: 'taken off', add: [], remove: [SUPER]};
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  // ---- STEERING ANGLE (Dec 14, Tanner: "add the steering angle for drift cars"). The game's list "Increases or Decreases
  // max steering angle" (slot 4c41a65e): each option is a part word whose handling record SETS how far the front wheels
  // turn (fSteeringLock), whatever the car had. Save Garage's game extraction (ui/studio/studio-handling.json, built by
  // its tools/gen_studiohandling.py; the idea is expcodes') finds two that change it, both on the '78 Tulip M-100's list:
  // 54° and 75° (1.31 radians, what the game's special '90 Elegy drift build carries; Save Garage tested it on a PS5 on
  // another car). The save keeps only the word: no angle between or past these can be written. Stock cars turn 26–48°.
  // Released in 1.1.4 without a PS5 test of its own (Tanner: "remove the untested wording … skip testing phase").
  // The list's other words (STEER_ALSO) come off when one of these goes on, as Save Garage does: a car holds one.
  const STEER = [['831d42b5', 54], ['ae9699a7', 75]], STEER_ALSO = ['14d18e6b', '33d4605e', '7f9363ed', 'a2afe62a', 'c5b10419', 'df13dedd'];
  const STEER_ALL = [...STEER.map(x => x[0]), ...STEER_ALSO];
  function tnSteerNow(file, v) {
    const sw = draft(file).garage.swap[v.key]?.['tune:steer'];
    if (sw) return sw.add[0] || '';
    const w = tnWords(file, v);
    return STEER.find(([x]) => w.includes(x))?.[0] || '';
  }
  function tnSteerSet(file, v, pick) {
    const g = draft(file).garage, w = tnWords(file, v);
    (g.swap[v.key] ||= {}); delete g.swap[v.key]['tune:steer'];
    const deg = STEER.find(([x]) => x === pick)?.[1];
    const remove = w.filter(x => (pick ? STEER_ALL : STEER.map(y => y[0])).includes(x) && x !== pick);
    const add = pick && !w.includes(pick) ? [pick] : [];
    if (add.length || remove.length) g.swap[v.key]['tune:steer'] = {part: null, slot: 'tune', label: 'Steering angle', tune: 'steer', name: deg ? `${deg}°` : 'stock', add, remove};
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  function tnSteerRow(file, v) {
    const now = tnSteerNow(file, v), h = vhOf(v.model), stock = h?.steer ? ` ${Math.round(h.steer)}°` : '';
    const btn = (w, n) => `<button class="tn-seg${now === w ? ' on' : ''}" data-act="tn-steer" data-key="${esc(v.key)}" data-w="${w}">${n}</button>`;
    return `<div class="tn-row"><div class="tn-rh"><b>Steering angle</b><span class="muted small">how far the front wheels turn</span>${draft(file).garage.swap[v.key]?.['tune:steer'] ? `<button class="tn-undo" data-act="tn-steer-undo" data-key="${esc(v.key)}">Undo</button>` : ''}</div>
      <div class="tn-segs">${btn('', `Stock${stock}`)}${btn('831d42b5', '54°')}${btn('ae9699a7', '75° drift')}</div>
      <p class="tn-note">For drifting and tight turns: the front wheels turn further, the grip stays the same. These are the game’s own steering options; 75° is what the game’s special ’90 Elegy drift build carries, and Save Garage tested it on a PS5 on another car. The save keeps which option is on, not a number, so there is nothing between or past these (stock cars turn about 26–48°).</p></div>`;
  }
  // ---- MOD SHOP HIGHEST LIFT + EXTRA HEIGHT (Dec 14, Tanner: "a button for install mod shop highest lift and just have a
  // mini slider right beside the option to install the biggest kit with an additional height slider on it to add even
  // more"). Install = the Full lift kit add-on (ADDONS.liftkit: the off-road shop's 8 parts: raise 20, offset +10, width +2,
  // wheel 32, grip profile and two unnamed parts; every drop and air part comes off). The mini slider adds a front and a
  // rear raise part of n on top of the kit's whole-car raise 20 (5c912476): 20 + n a side, n up to 30 (a part stops at 30;
  // a whole-car part and front/rear parts add up on a PS5, Dec 12; t73b, Dec 14: +40 and +50 worked). Extra is the Ride
  // height pick (tune:height) with front = rear: with the kit on, tnSet keeps the kit's raise 20 and puts front/rear
  // parts on top (kitWant) for any height from −10 to +50, so the main sliders can make a squat or rake without taking the
  // kit off, and Extra is never locked (1.1.6, Tanner: no Undo step). Install starts clean at the kit's +20.
  const KIT_RAISE = '5c912476', KIT_X_MAX = 30, KIT_X_SAFE = 10, KIT_WHEEL = 5;   // KIT_X_SAFE: was the end of the blue part before t73b
  const kitLiftOn = (file, v) => addonOn(file, v, 'liftkit');
  // the kit's raise 20 + front (F − 20) + rear (R − 20): the parts the t73b trucks carried (PS5, Dec 14: all worked)
  const kitWant = (F, R) => [KIT_RAISE, tnCode('height', 'front', F - 20), tnCode('height', 'rear', R - 20)].filter(Boolean);
  // the Extra slider's spot: the height over the kit's 20 (front and rear even, +20…+50), or null when set by hand otherwise
  function kitExtraNow(file, v) {
    const h = tnNow(file, v, 'height');
    return h.F === h.R && h.F >= 20 && h.F <= 20 + KIT_X_MAX ? h.F - 20 : null;
  }
  // Extra sets front and rear together, whatever was set by hand before (no Undo needed: Tanner, Dec 14)
  function kitExtraSet(file, v, n) {
    n = Math.max(0, Math.min(KIT_X_MAX, Math.round(+n || 0)));
    tnSet(file, v, 'height', 20 + n, 20 + n);
  }
  function kitLiftSet(file, v, on) {
    const g = draft(file).garage;
    if (on) {
      const by = addonBlockedBy(file, v, 'liftkit'); if (by) addonSet(file, v, by, false);   // a drop comes off: a lifted truck never sits on air
      // the kit's own height, offset and width go on, so earlier Tuning picks of those come off (they'd win over the kit);
      // a wheel size picked in Tuning bigger than the kit's (+5) stays
      const sw = g.swap[v.key] || {};
      for (const f of ['height', 'spacing', 'width']) delete sw['tune:' + f];
      tnMigrate(file, v);
      if (sw['tune:wheel'] && (!sw['tune:wheel'].vals || Math.max(sw['tune:wheel'].vals.F, sw['tune:wheel'].vals.R) < KIT_WHEEL)) delete sw['tune:wheel'];
      delete sw['tune:rim'];   // the kit puts the biggest rim on
      if (g.swap[v.key] && !Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
      addonSet(file, v, 'liftkit', true);
      kitExtraSet(file, v, 0);   // clicking Install wants the kit's lift: any height set by hand before comes off (Tanner, Dec 14)
    } else {
      // Remove takes off the whole kit, even parts another add-on shares (its raise 20 is also the Lift piece, its wheel
      // the Biggest rim's), then any ride height left (the extra parts) goes back to 0
      delete g.swap[v.key]?.['tune:height'];
      addonSet(file, v, 'liftkit', false);
      const off = g.swap[v.key]?.['addon:liftkit'], rec = v.partWords || v.mods?.words || [];
      if (off?.off) { off.remove = ADDONS.liftkit.add.filter(t => rec.includes(t)); saveDraft(); }
      const h = tnNow(file, v, 'height');
      if (h.F || h.R) tnSet(file, v, 'height', 0, 0);
    }
  }
  function tnKitRow(file, v) {
    const on = kitLiftOn(file, v), h = tnNow(file, v, 'height'), x = on ? kitExtraNow(file, v) : 0, c = kitCompat(v.model, 'liftkit'), sw = draft(file).garage.swap[v.key] || {};
    const n = x ?? Math.max(0, Math.min(KIT_X_MAX, Math.round((h.F + h.R) / 2) - 20)), edited = !!sw['addon:liftkit'] || (on && !!sw['tune:height']), k = esc(v.key);
    const tag = c === 'ok' ? '<span class="kt-tag ok">works on this car</span>' : c === 'no' ? '<span class="kt-tag no">not compatible with this vehicle</span>' : '<span class="kt-tag">not tested on this car yet</span>';
    const pct = m => m / KIT_X_MAX * 100, at = m => m <= 0 ? '0%' : m >= 100 ? '100%' : `calc(var(--th) / 2 + (100% - var(--th)) * ${(m / 100).toFixed(4)})`;
    const bg = `linear-gradient(90deg, var(--tn-test) 0 ${at(pct(KIT_X_SAFE))}, var(--tn-test) ${at(pct(KIT_X_SAFE))} 100%)`;   // all of it tested on a PS5 (t73b)
    const dis = on ? '' : 'disabled';
    return `<div class="tn-row tn-kitrow${on ? ' on' : ''}${edited ? ' edited' : ''}"><div class="tn-rh"><b>Mod shop highest lift</b><span class="muted small">the off-road shop’s full lift kit</span>${tag}</div>
      <div class="tn-kitbar">
        <button class="btn small ${on ? 'tn-kitbtn on' : 'primary lit tn-kitbtn'}" data-act="tn-kit" data-key="${k}" data-on="${on ? 0 : 1}" ${c === 'no' && !on ? 'disabled' : ''}>${on ? '✓ Installed · Remove' : 'Install highest lift'}</button>
        <div class="tn-kitx${on ? '' : ' dim'}" title="${on ? '' : 'Install the lift first'}"><span class="tn-ax">Extra</span>
          <button class="tn-step" data-act="tn-kitx-step" data-key="${k}" data-d="-1" aria-label="Less" ${dis}>−</button>
          <span class="tn-rw" style="--z:0%;--zf:0"><input type="range" class="tn-range" data-act="tn-kitx" data-keep data-key="${k}" min="0" max="${KIT_X_MAX}" step="1" value="${n}" style="--bg:${bg}" aria-label="Extra height on top of the lift kit" ${dis}></span>
          <button class="tn-step" data-act="tn-kitx-step" data-key="${k}" data-d="1" aria-label="More" ${dis}>+</button>
          <output class="tn-val test">+${n}</output></div></div>
      <p class="tn-note tn-kittot">${on ? (x == null ? `Ride height is set below (${h.F === h.R ? tnTxt('height', h.F) : `front ${tnTxt('height', h.F)}, rear ${tnTxt('height', h.R)}`}). Moving Extra sets front and rear to the kit’s +20 plus Extra.` : `Ride height: lift kit +20${n ? ` + extra +${n}` : ''} = <b>+${20 + n}</b> front and rear.`) : 'One click puts on the whole kit: +20 ride height, +10 offset (about 8" push-out), +2 tire / wheel width, the big wheel (rim size 27, wheel size +5; a bigger wheel size you picked stays), and the kit’s grip parts. Takes any drop and air suspension off.'}</p>
      <p class="tn-note tn-warn"${on && (x ?? 0) > 0 ? '' : ' hidden'}>⚠ ${esc(TN.height.warn.text)}</p>
      <p class="tn-note">Extra lifts the front and rear on top of the kit’s +20, up to +50 in all (tested on a PS5). For a squat or a rake, set front and rear apart with the Ride height sliders below: they keep the kit on.</p></div>`;
  }
  // ---- TIRE AND WHEEL MENUS (1.1.9, Dec 14, Tanner: "make this a menu you have to open instead of them all just being
  // right there ... add the same thing for wheels on the same screen ... if they select staggered setup it shows
  // additional menu button to select front or rear"). Tuning → Tires & wheels: each menu shows what's on now and stays
  // closed until clicked; open, it lists the types (tires: by the kind of car that comes with them; wheels: the shop's
  // own rim types), and a type opens its list. Wheels: "Same front & rear" or "Staggered" (then Front / Rear). A rim
  // picked here is the Mod shop's own pick (mxUse: always-max-rim, and "Front and rear" off for a staggered front).
  const TNM_N = 48;
  function tnMenu(key) { const m = S.tnm ||= {}; if (m.key !== key) Object.assign(m, {key, open: null, cat: null, end: 'front', n: TNM_N, stag: null}); return m; }
  function tnTireMenu(file, v) {
    const m = tnMenu(v.key), tn = tnTireNow(file, v), T = TIRES?.tires || [], k = esc(v.key), open = m.open === 'tires';
    const undo = draft(file).garage.swap[v.key]?.['tune:tire'] ? `<button class="tn-undo" data-act="tn-tire" data-key="${k}" data-w="">Undo</button>` : '';
    const C = M3S?.ready?.() || null, rearTyre = C?.slotByName?.tyres_rear;
    const ownRearTyre = !!(C && rearTyre && Object.values(C.garage[v.model]?.mods || {}).some(x => x.slot === rearTyre.hash));
    let inner = '';
    if (open && !T.length) inner = '<p class="muted small"><span class="spin"></span> Loading the tires…</p>';
    else if (open && !m.cat) inner = `<div class="tn-mcats">${TIRE_CATS.map(([c, n]) => { const L = T.filter(t => t.cat === c); return L.length ? `<button class="tn-mcat${L.some(t => t.w === tn) ? ' has' : ''}" data-act="tn-mcat" data-c="${c}"><b>${esc(n)}</b><span>${L.length} tire${L.length === 1 ? '' : 's'}${L.some(t => t.w === tn) ? ' · yours' : ''}</span></button>` : ''; }).join('')}</div>`;
    else if (open) {
      const L = T.filter(t => t.cat === m.cat), nm = (TIRE_CATS.find(x => x[0] === m.cat) || [])[1] || '';
      const chip = t => `<button class="tn-tire${tn === t.w ? ' on' : ''}" data-act="tn-tire" data-key="${k}" data-w="${t.w}" title="${esc(`On ${t.n} car${t.n === 1 ? '' : 's'}: ${t.cars.join(', ')}${t.n > t.cars.length ? '…' : ''}`)}">${esc(t.name)}</button>`;
      inner = `<div class="tn-mback"><button class="btn small" data-act="tn-mcat" data-c="">← Tire types</button><b>${esc(nm)}</b><span class="muted small">${L.length} tires</span></div><div class="tn-tires">${L.map(chip).join('')}</div>`;
    }
    return `<div class="tn-row tn-menu${open ? ' open' : ''}"><div class="tn-rh"><b>Tires</b><span class="muted small">${T.length ? `${T.length} shop tires` : TIRES?.loading ? 'loading…' : ''}</span>${undo}</div>
      <button class="tn-mopen" data-act="tn-menu" data-m="tires"><span>Now: <b>${esc(tn ? tireName(tn, v.model) : 'its own tire')}</b></span><span class="tn-mchev">${open ? 'Close ▴' : 'Change tires ▾'}</span></button>
      ${inner}${open ? `<p class="tn-note">Every tire the game’s shops sell, by the kind of car that comes with it (hover one to see which cars). The game names few of them, so most are named after their car. With rim size 27 every tire looks thin: a smaller rim gives more sidewall.${ownRearTyre ? ` This car also takes a separate <b>rear tire</b>: <button class="btn small" data-act="tn-stagger" data-key="${k}" data-slot="tyres_rear">Pick the rear tire</button>` : ''}</p>` : ''}</div>`;
  }
  function tnWheelMenu(file, v) {
    const m = tnMenu(v.key), C = M3S?.ready?.() || null, G = S.garage[file], k = esc(v.key), open = m.open === 'wheels';
    const front = C?.slotByName?.rims, rear = C?.slotByName?.rims_rear;
    const fNow = front ? mxNow(file, v, front) : {part: null}, rNow = rear ? mxNow(file, v, rear) : {part: null};
    const stag = !!rear && (m.stag ?? !!rNow.part);    // staggered: the car has its own rear rim, or Staggered was picked
    const end = stag && m.end === 'rear' ? 'rear' : 'front', sl = end === 'rear' ? rear : front;
    const nm = p => { if (!p) return 'its own wheels'; const all = [...(front?.parts || []), ...(rear?.parts || [])].filter(x => x.part === p), e = all.find(x => x.model === v.model) || all[0];
      return NOTE(p)?.label || shopName(p) || (e ? (e.model === v.model ? `its own (the ${e.modelName}’s)` : `the ${e.modelName}’s`) : mxName(p, v.model)); };
    const nowTxt = !C ? 'loading…' : stag ? `Front: <b>${esc(nm(fNow.part))}</b> · Rear: <b>${esc(rNow.part ? nm(rNow.part) : 'same as the front')}</b>` : `<b>${esc(nm(fNow.part))}</b> on all four`;
    let inner = '';
    if (open && !C) inner = '<p class="muted small"><span class="spin"></span> Loading the wheels from the 3D models…</p>';
    else if (open) {
      rimSizes();
      const rimType = p => rimTypeOf(G, p);
      const seen = new Set(), dual = end === 'front' && isDually(v.model);
      const list = (sl?.parts || []).filter(p => p.pieces && !seen.has(p.part) && seen.add(p.part) && (!dual || duallyRim(p.part)));
      const cnt = {}; for (const p of list) cnt[rimType(p.part)] = (cnt[rimType(p.part)] || 0) + 1;
      const now = (end === 'rear' ? rNow : fNow).part;
      const mode = !rear ? '' : `<div class="tn-segs"><button class="tn-seg${!stag ? ' on' : ''}" data-act="tn-stagmode" data-on="0">Same front &amp; rear</button><button class="tn-seg${stag ? ' on' : ''}" data-act="tn-stagmode" data-on="1">Staggered <span class="tn-x">different rear</span></button></div>`;
      const ends = stag ? `<div class="tn-segs tn-ends"><button class="tn-seg${end === 'front' ? ' on' : ''}" data-act="tn-end" data-end="front">Front wheels</button><button class="tn-seg${end === 'rear' ? ' on' : ''}" data-act="tn-end" data-end="rear">Rear wheels</button></div>` : '';
      // one type only (the rear-only rims have none of the shop's types): straight to the list
      const types = RIM_TYPES.filter(([t]) => cnt[t]), only = types.length === 1 ? types[0][0] : null;
      const cat = m.cat || only;                        // not kept: the types file may still be loading
      let pick;
      if (!cat) pick = `<div class="tn-mcats">${RIM_TYPES.filter(([t]) => cnt[t]).map(([t, l]) => `<button class="tn-mcat${now && rimType(now) === t && list.some(p => p.part === now) ? ' has' : ''}" data-act="tn-mcat" data-c="${t}"><b>${esc(l)}</b><span>${nf.format(cnt[t])} rim${cnt[t] === 1 ? '' : 's'}</span></button>`).join('')}</div>`;
      else {
        const L = list.filter(p => rimType(p.part) === cat).sort((a, b) => (b.model === v.model) - (a.model === v.model) || a.modelName.localeCompare(b.modelName));
        const shown = L.slice(0, m.n), tnw = tnSizes(file, v);
        pick = `<div class="tn-mback">${only ? '' : '<button class="btn small" data-act="tn-mcat" data-c="">← Wheel types</button>'}<b>${only && end === 'rear' ? 'Rear rims' : esc((RIM_TYPES.find(x => x[0] === cat) || [])[1] || '')}</b><span class="muted small">${nf.format(L.length)} rims${stag ? ` · ${end} wheels` : ''}</span></div>
          <div class="mx-parts tn-rims">${shown.map(p => `<button class="mxp ${p.part === now ? 'cur' : ''}" data-act="tn-rim" data-key="${k}" data-end="${end}" data-part="${p.part}">${mxPic(p.part, p.model)}<b>${esc(NOTE(p.part)?.label || shopName(p.part) || p.modelName)}</b><span class="muted small">${p.model === v.model ? '<span class="badge green">fits this model</span>' : `from the ${esc(p.modelName)}`}${sizeBadge(p.part, v.model, sl.name, tnw)}</span></button>`).join('')}</div>
          ${L.length > shown.length ? `<div class="row" style="margin-top:8px"><button class="btn small" data-act="tn-mmore">Show ${Math.min(TNM_N, L.length - shown.length)} more</button></div>` : ''}`;
      }
      inner = `${mode}${ends}${pick}<p class="tn-note">${stag ? (end === 'rear' ? '<b>Rear wheels:</b> the game has only 56 rear-only rims (mostly from older cars), against 511 regular ones: a regular rim always goes on all four, so only these can be different on the back. They work on any car (tested on a PS5). The rear size is the Rear end of Wheel / Rim Size.' : '<b>Front wheels:</b> the back keeps its own rim.') : 'A rim picked here goes on all four wheels' + (rNow.part ? ' and takes the separate rear rim off' : '') + '.'}${dual ? ' Your car is a <b>dually</b>: only rims that come in a dually version are listed, so all six wheels match.' : ''} Sizes are rough estimates at the Rim size and Wheel size below. The 3D view shows the pick.</p>`;
    }
    return `<div class="tn-row tn-menu${open ? ' open' : ''}"><div class="tn-rh"><b>Wheels</b><span class="muted small">${stag ? 'staggered' : 'the same rim front and rear'}</span>${stag ? '<span class="kt-tag ok">works on any car</span>' : ''}</div>
      <button class="tn-mopen" data-act="tn-menu" data-m="wheels"><span>Now: ${nowTxt}</span><span class="tn-mchev">${open ? 'Close ▴' : 'Change wheels ▾'}</span></button>
      ${inner}</div>`;
  }
  // (1.1.8's Staggered wheels row is the Wheels menu's Staggered choice now; tn-stagger still opens the Mod shop at a slot)

  // ---- ROLL COAL ON ANY CAR (1.1.8, Dec 14, Tanner: "add it to be able to add to all cars"). The game's exhaust effect
  // slot (exhaust_vfx, a shop option on 67 models) has 12 options: 11 flame colors and Coal Roll (23546542, black diesel
  // smoke). The Sandking XT, Sandking XL, '95 Bison and Mule come with it in the game's own builds. Written as the word
  // alone, like headlight tint (which works on any car, PS5 Dec 11); one exhaust effect per car, so it takes a flame
  // color off. Not PS5-tested on cars that don't come with it: the smoke comes out of each car's own exhaust points.
  const COAL = '23546542', EXH_VFX = ['1b921e98', '1f7c6f61', '23546542', '4b04cc43', '5760579b', '7da6ac13', '8c94ad51', '9c6dde50', 'ac33f140', 'b7a8aecb', 'd680efa0', 'f8ccc62d'];
  const COAL_OWN = ['5255a737', 'ddc0337e', 'a5be6c3c', '35ed670b'];   // Sandking XT, Sandking XL, '95 Bison, Mule
  function coalNow(file, v) {
    const x = draft(file).garage.swap[v.key]?.['tune:coal'];
    if (x) return x.add.includes(COAL);
    return (v.partWords || v.mods?.words || []).includes(COAL);
  }
  function coalSet(file, v, on) {
    const g = draft(file).garage, w = v.partWords || v.mods?.words || [];
    (g.swap[v.key] ||= {}); delete g.swap[v.key]['tune:coal'];
    if (on !== w.includes(COAL))
      g.swap[v.key]['tune:coal'] = {part: null, slot: 'tune', label: 'Exhaust smoke', name: on ? 'Roll coal' : 'stock', add: on ? [COAL] : [], remove: on ? EXH_VFX.filter(t => t !== COAL && w.includes(t)) : [COAL]};
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }
  function tnCoalRow(file, v) {
    const on = coalNow(file, v), own = COAL_OWN.includes(v.model), k = esc(v.key), edited = !!draft(file).garage.swap[v.key]?.['tune:coal'];
    const btn = (val, t) => `<button class="tn-seg${on === val ? ' on' : ''}" data-act="tn-coal" data-key="${k}" data-on="${val ? 1 : 0}">${t}</button>`;
    return `<div class="tn-row${edited ? ' edited' : ''}"><div class="tn-rh"><b>Exhaust smoke</b><span class="muted small">roll coal: black diesel smoke</span>${own ? '<span class="kt-tag ok">works on this car</span>' : '<span class="kt-tag">not tested on this car yet</span>'}</div>
      <div class="tn-segs">${btn(false, 'Stock')}${btn(true, 'Roll coal')}</div>
      <p class="tn-note">The game’s own Coal Roll exhaust effect, the one the Sandking XT, Sandking XL, ’95 Bison and Mule come with. It goes on any car; the smoke comes out of the car’s own exhaust, and it takes the place of any colored exhaust flames.${own ? '' : ' Not tried on this model on a PS5 yet: try it on a backup.'}</p></div>`;
  }
  // on save: a tuning pick wins over the same kind of part another pick adds (a kit's raise 20 under a ride height of 40)
  function tnWins(g, key, e) {
    for (const x of Object.values(g.swap[key] || {})) {
      if (!x.tune) continue;
      const fam = x.tune === 'tire' ? tnTireAll() : x.tune === 'super' ? [SUPER, TURBO] : x.tune === 'steer' ? STEER_ALL : x.tune in HMV_KINDS ? hmvFam(x.tune) : tnFamCodes(x.tune);
      for (const w of fam) if (!x.add.includes(w) && w !== x.keep && e.add.has(w)) e.add.delete(w);
    }
  }
  // ---- SETUP PRESETS (ple/presets.json): the car's own shop ride heights, the shop kits tested on a PS5 and Rockstar's
  // special builds, as slider positions. Picking one moves the sliders there; the wheels and tires stay as they are.
  let PRESETS = null;
  function presetsLoad() { if (PRESETS) return; PRESETS = {loading: true}; fetch('ple/presets.json').then(r => r.json()).then(j => { PRESETS = j; render(true); }).catch(() => { PRESETS = {}; }); }
  const PRESET_FAMS = ['height', 'spacing', 'width'];   // camber is never set by a preset (the shop kit's camber part): only by the slider
  function tnPresets(model) {
    const P = PRESETS || {}, out = [];
    const desc = vals => PRESET_FAMS.filter(f => vals[f]).map(f => { const [a, b] = vals[f]; return `${TN[f].label.toLowerCase()} ${a === b ? tnTxt(f, a) : `${tnTxt(f, a)}/${tnTxt(f, b)}`}`; }).join(', ');
    for (const [i, [a, b]] of (P.susp?.[model] || []).entries()) { const vals = {height: [a, b]};
      out.push({id: `s${i}`, group: 'This car’s own shop ride heights', name: a === b ? (a > 0 ? `Shop lift ${tnTxt('height', a)}` : `Shop lowered ${a}`) : `Shop: front ${tnTxt('height', a)}, rear ${tnTxt('height', b)}`, vals, only: ['height']}); }
    for (const [i, k] of (P.kits || []).entries()) out.push({id: `k${i}`, group: 'Shop setups (any car, tested on a PS5)', name: `${k.name} (${desc(k.vals)})`, vals: k.vals});
    for (const [i, k] of (P.standouts || []).entries()) out.push({id: `r${i}`, group: 'Rockstar’s special builds', name: `${k.name}${k.model && !k.name.includes(k.model) ? ` · ${k.model}` : ''} (${desc(k.vals)})`, vals: k.vals});
    return out;
  }
  function tnPresetApply(file, v, p) {
    const fit = (f, n) => Math.max(TN[f].min, Math.min(TN[f].max, n));
    for (const f of p.only || PRESET_FAMS) { const [a, b] = p.vals[f] || [0, 0]; tnSet(file, v, f, fit(f, a), fit(f, b)); }
  }
  // ---- STAT ESTIMATE (as Save Garage 1.57.0's vehicle stats, engine/vehstats.py: each model's handling numbers from
  // Save Garage's game data, ple/vehhandling.json; GPL v3, credit NotHGM). Bars are where the car sits among the game's
  // land vehicles. What an upgrade adds is a guess (the game's amounts aren't in any data): engine +5% torque per stage,
  // turbo or supercharger +10%, transmission +12% acceleration (Save Garage's numbers); the fitment effects are guesses.
  let VH = null, VH_RANK = null;
  function vhLoad() { if (VH) return; VH = {loading: true}; fetch('ple/vehhandling.json').then(r => r.json()).then(j => { VH = j; VH_RANK = null; render(true); }).catch(() => { VH = {cars: {}, fields: []}; }); }
  function vhOf(model) { if (!VH?.cars) return null; const a = VH.cars[model]; if (!a) return null; const o = {}; VH.fields.forEach((k, i) => o[k] = a[i]); return o; }
  // land vehicles only (kind 2 = boats, aircraft, trains: they were in the pool before and pushed cars down)
  const vhPool = h => !!h && h.torque > 0 && h.mass >= 150 && h.mass <= 5000 && h.drag > 0 && (h.gears > 0 || !!h.electric) && h.kind !== 2;
  // TOP SPEED (Dec 12, Tanner: "a stock Sandking is so slow"): Save Garage's cbrt(torque x max revs / drag) put a Sandking
  // XT (1025 Nm diesel) near the top. Now: the power near the top of the revs (from the peak-torque revs to the redline),
  // against air drag (a bike has about half a car's front) and rolling resistance by weight, solved for speed; and no
  // faster than the redline allows (revs-limited: a 3,800 rpm diesel tops out early whatever its torque). Bigger wheels
  // raise that revs limit a little. Still an estimate: the game's gearing and top speed aren't in any data.
  function vhPower(h, tq) {
    const rpm = h.rpm > 0 ? h.rpm : 7000, pk = h.peakRpm > 0 && h.peakRpm < rpm ? h.peakRpm : rpm * 0.6;
    return 0.765 * tq * (pk + 0.65 * (rpm - pk)) * Math.PI / 30;          // W at the wheels, near peak power
  }
  function vhTop(h, tq, size = 0) {
    const P = vhPower(h, tq), k = 0.066 * h.drag * (h.kind === 1 ? 0.55 : 1), crr = 0.147 * h.mass;
    let v = 40;
    for (let i = 0; i < 40; i++) v = Math.max(1, v - (crr * v + k * v ** 3 - P) / (crr + 3 * k * v * v));
    const rpm = h.rpm > 0 ? h.rpm : 7000, cap = (h.electric ? rpm / 18000 : rpm / 7000) * 83.3 * (1 + 0.01 * size);
    return Math.min(v, cap);
  }
  const TIRE_GRIP = {e00aa295: 1.03, '18c4f848': 0.95, '9cd63c42': 0.96, a70104d4: 0.95, d651eac4: 0.93, '168c3d09': 0.98};
  function vhScore(h, L = {}) {
    const tq = h.torque * (1 + 0.05 * (L.engine || 0)) * (L.turbo ? 1.10 : 1);
    const size = L.size || 0, width = L.width || 0, height = L.height || 0, camber = Math.abs(L.camber || 0), spacing = L.spacing || 0;
    const tire = TIRE_GRIP[L.tire] || ({offroad: 0.96, bike: 0.97, special: 0.94}[L.tireCat] || 1);
    return {
      speed: vhTop(h, tq, size) * (1 - 0.003 * width) * (1 - 0.0015 * Math.max(0, height)),
      // power to weight, with a little torque to weight (pull off the line)
      accel: (vhPower(h, tq) / h.mass) ** 0.7 * (tq / h.mass) ** 0.3 * (1 + 0.12 * (L.trans ? 1 : 0)) * (1 - 0.01 * size) * (1 + 0.004 * width),
      handling: (h.gripFront || 48) * (h.steer || 40) / Math.max(0.5, h.tractionLoss || 1.2) * tire * (1 + 0.008 * width) * (1 - 0.006 * Math.max(0, height) + 0.003 * Math.max(0, -height))
        * (1 + 0.004 * Math.min(camber, 5) - 0.006 * Math.max(0, camber - 5)) * (1 + 0.002 * Math.max(0, spacing)) * (1 - 0.004 * size),
      brake: (h.brake || 0.3) * tire * (1 + 0.004 * width)};
  }
  function vhRank(k, x) {
    if (!VH_RANK) { VH_RANK = {}; const hs = Object.keys(VH.cars || {}).map(vhOf).filter(vhPool).map(h => vhScore(h)); for (const q of ['speed', 'accel', 'handling', 'brake']) VH_RANK[q] = hs.map(s => s[q]).sort((a, b) => a - b); }
    const all = VH_RANK[k]; if (!all?.length) return 50;
    let below = 0; while (below < all.length && all[below] < x) below++;
    return Math.max(2, Math.min(100, Math.round(below / (all.length - 1) * 100)));
  }
  const TN_CLASS = pi => pi >= 900 ? ['X', 'green'] : pi >= 800 ? ['S2', 'cyan'] : pi >= 700 ? ['S1', 'purple'] : pi >= 600 ? ['A', 'pink'] : pi >= 500 ? ['B', 'orange'] : pi >= 400 ? ['C', 'yellow'] : ['D', 'cyan'];
  // the car's levels now (with the draft)
  function tnLevels(file, v) {
    const d = draft(file).garage, eng = engineNow(file, v);
    const stage = eng ? (Object.values(ENGINE_FAM).find(F => F.some(x => x[0] === eng))?.findIndex(x => x[0] === eng) ?? -1) + 1 : 0;
    const ups = new Set([...(v.upgrades?.installed || []), ...(d.upgrades[v.key] || [])]);
    const avg = f => { const x = tnNow(file, v, f); return (x.F + x.R) / 2; };
    const tire = tnTireNow(file, v);
    return {engine: stage, turbo: !!tnInduction(file, v), trans: ups.has('transmission'), size: Math.max(0, avg('wheel')), width: avg('width'), height: avg('height'),
      camber: avg('camber'), spacing: avg('spacing'), tire, tireCat: (TIRES?.tires || []).find(t => t.w === tire)?.cat};
  }
  // the car as it is in the save now (no unsaved changes): what the blue part of each stat bar shows
  function tnLevelsSaved(file, v) {
    const w = v.partWords || v.mods?.words || [], rd = f => tnRead(w, f), avg = f => { const x = rd(f); return (x.F + x.R) / 2; };
    const eng = ENGINE_WORDS.find(t => w.includes(t)) || '';
    const stage = eng ? (Object.values(ENGINE_FAM).find(F => F.some(x => x[0] === eng))?.findIndex(x => x[0] === eng) ?? -1) + 1 : 0;
    const ups = new Set(v.upgrades?.installed || []), tire = (TIRES?.tires || []).find(t => w.includes(t.w))?.w || '';
    return {engine: stage, turbo: ups.has('turbo') || w.includes(TURBO) || w.includes(SUPER), trans: ups.has('transmission'), size: Math.max(0, avg('wheel')),
      width: avg('width'), height: avg('height'), camber: avg('camber'), spacing: avg('spacing'), tire, tireCat: (TIRES?.tires || []).find(t => t.w === tire)?.cat};
  }
  function tnStats(file, v) {
    vhLoad();
    const h = vhOf(v.model);
    if (!vhPool(h)) return `<p class="muted small">${VH?.loading ? '<span class="spin"></span> Loading the stats…' : 'No handling numbers for this vehicle, so no stat estimate.'}</p>`;
    const L = tnLevels(file, v), stock = vhScore(h), base = v.virtual ? stock : vhScore(h, tnLevelsSaved(file, v)), now = vhScore(h, L);
    const bars = [['speed', 'Top speed'], ['accel', 'Acceleration'], ['handling', 'Handling'], ['brake', 'Braking']].map(([k, label]) => ({k, label, b: vhRank(k, base[k]), n: vhRank(k, now[k])}));
    const piOf = k => Math.round(100 + 8.99 * bars.reduce((s, x) => s + x[k], 0) / bars.length), piStock = Math.round(100 + 8.99 * ['speed', 'accel', 'handling', 'brake'].reduce((s, k) => s + vhRank(k, stock[k]), 0) / 4);
    const pi = piOf('n'), pi0 = piOf('b');
    const [cls, tone] = TN_CLASS(pi);
    const drive = h.drive <= 0 ? 'Rear-wheel drive' : h.drive >= 1 ? 'Front-wheel drive' : 'All-wheel drive';
    const seg = x => { const lo = Math.min(x.b, x.n), hi = Math.max(x.b, x.n);
      return `<i class="tn-cur" style="width:${lo}%"></i>${x.n > x.b ? `<i class="tn-up" style="left:${lo}%;width:${hi - lo}%"></i>` : x.n < x.b ? `<i class="tn-down" style="left:${lo}%;width:${hi - lo}%"></i>` : ''}`; };
    const delta = (x, k) => { const d = (x.n - x.b) / 10; return Math.abs(d) < 0.05 ? '' : `<span class="tn-d ${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d.toFixed(1)}</span>`; };
    return `<div class="tn-pi ${tone}"><span class="tn-cls">${cls}</span><span class="tn-pin">${pi}</span>${pi !== pi0 ? `<span class="tn-delta ${pi > pi0 ? 'up' : 'down'}">${pi > pi0 ? '+' : ''}${pi - pi0} vs now</span>` : ''}${pi !== piStock ? `<span class="muted small">${pi > piStock ? '+' : ''}${pi - piStock} vs stock</span>` : ''}</div>
      ${bars.map(x => `<div class="tn-bar"><div class="tn-bl"><span>${x.label}</span><b>${(x.n / 10).toFixed(1)}${delta(x)}</b></div><div class="tn-track">${seg(x)}</div></div>`).join('')}
      <div class="tn-legend tn-legend2"><span><i class="c"></i>${v.virtual ? 'stock' : 'as it is now'}</span><span><i class="u"></i>your changes: better</span><span><i class="d"></i>your changes: worse</span></div>
      <p class="muted small" style="margin:10px 0 0">${esc(drive)} · ${nf.format(Math.round(h.mass))} kg · ${h.gears || '?'} gears. An estimate, not the game’s own numbers: where it sits among the game’s land vehicles, from this model’s handling data (via Save Garage’s game data). Top speed is its power against drag and weight, no faster than its redline allows (the game’s gearing isn’t in any data); each change is a guess. Your PS5 tests showed stacking extra intakes and torque parts adds nothing, so they aren’t offered.</p>`;
  }
  // a slider: its track colored by the proven ranges
  function tnSlider(key, f, ax, val) {
    const T = ax === 'side' ? TN_SIDE : TN[f], pct = n => (n - T.min) / (T.max - T.min) * 100;
    const gl = pct(Math.max(T.min, T.game[0])), gh = pct(Math.min(T.max, T.game[1])), tl = pct(Math.max(T.min, T.tested[0])), th = pct(Math.min(T.max, T.tested[1]));
    const z = ax === 'side' ? pct(0) : f === 'rim' ? pct(7) : f === 'size' ? pct(RIM_MAX) : pct(Math.min(Math.max(0, T.min), T.max));
    const at = v => v <= 0 ? '0%' : v >= 100 ? '100%' : `calc(var(--th) / 2 + (100% - var(--th)) * ${(v / 100).toFixed(4)})`;   // under the knob's center at that value (the ends run to the track's ends)
    const bg = `linear-gradient(90deg, var(--tn-unc) 0 ${at(Math.min(gl, tl))}, var(--tn-test) ${at(Math.min(gl, tl))} ${at(gl)}, var(--tn-game) ${at(gl)} ${at(gh)}, var(--tn-test) ${at(gh)} ${at(Math.max(gh, th))}, var(--tn-unc) ${at(Math.max(gh, th))} 100%)`;
    const zone = val >= T.game[0] && val <= T.game[1] ? 'game' : val >= T.tested[0] && val <= T.tested[1] ? 'test' : 'un';
    return `<div class="tn-sl"><span class="tn-ax">${ax === 'front' ? 'Front' : ax === 'rear' ? 'Rear' : 'Tire'}</span>
      <button class="tn-step" data-act="tn-step" data-key="${esc(key)}" data-f="${f}" data-ax="${ax}" data-d="-1" aria-label="Less">−</button>
      <span class="tn-rw" style="--z:${z}%;--zf:${(z / 100).toFixed(4)}"><input type="range" class="tn-range" data-act="tn-range" data-keep data-key="${esc(key)}" data-f="${f}" data-ax="${ax}" min="${T.min}" max="${T.max}" step="1" value="${val}" style="--bg:${bg}" aria-label="${esc(T.label)} ${ax}">${T.kit != null && ax !== 'side' ? `<i class="tn-kit" style="--kf:${(pct(T.kit) / 100).toFixed(4)}" title="The game’s own camber kit (tuner shop): ${T.kit}"></i>` : ''}</span>
      <button class="tn-step" data-act="tn-step" data-key="${esc(key)}" data-f="${f}" data-ax="${ax}" data-d="1" aria-label="More">+</button>
      <output class="tn-val ${zone}">${ax === 'side' ? (val ? '+' + val : '0') : tnTxt(f, val)}</output></div>`;
  }
  // the car's rim at the slider's size, as a rough estimate in inches (front and rear when they differ)
  // the rim Sizing (N) and wheel size (W) at each end, for the rough size estimates
  function tnSizes(file, v) {
    const r = tnNow(file, v, 'rim'), w = tnNow(file, v, 'wheel');
    return {F: {N: r.F, W: w.F}, R: {N: r.R, W: w.R}};
  }
  function tnRimEst(file, v) {
    if (!rimSizes()) return '';
    const w = tnWords(file, v), rim = w.find(x => RIMSZ?.rim?.[x]?.r != null);
    if (!rim) return '';
    const z = tnSizes(file, v), F = rimSize(rim, v.model, z.F), R = rimSize(rim, v.model, z.R);
    if (!F?.inch) return '';
    const one = z => `rim ≈${z.inch} in in a ≈${z.wheelIn} in wheel`;
    return `<p class="tn-note tn-est" title="${esc(EST_TIP)}">Rough estimate on this ${esc(v.label)}: ${F.inch === R?.inch && F.wheelIn === R?.wheelIn ? one(F) : `front ${one(F)}, rear ${one(R)}`}. Not the game’s numbers.</p>`;
  }
  // LIVE PICTURES (Dec 12): a tire seen head-on that tilts with the Camber sliders, and a side view that lifts or
  // drops with the Ride height sliders. Rough looks, not the game's numbers: CAMBER_DEG (degrees a step) and LIFT_PX
  // (how far a step moves the body) are guesses until in-game photos of known values tune them.
  const CAMBER_DEG = 1.7, LIFT_PX = 0.9;   // camber: ≈17° at −10 on a PS5 photo ('98 Stanier, Dec 13)
  const TRUCKISH = ['Pickups', 'Off-Road Vehicles', 'SUVs', 'Vans', 'Trucks', 'Utility', 'Industrial', 'Transport Vehicles'];
  const tnKind = (file, v) => TRUCKISH.includes(((S.garage[file]?.catalogue || []).find(c => c.model === v.model) || {}).class) ? 'truck' : 'car';
  // one tire, head-on: the shock and axle stay put; only the tire tilts on the hub. − (negative camber) leans its top in
  // toward the spring, + leans it out
  function camberWheel(n, label) {
    const deg = n * CAMBER_DEG, hx = 105, hy = 101;                      // the hub, where the axle meets the tire
    const coils = Array.from({length: 8}, (_, i) => `<rect x="30" y="${24 + i * 8}" width="28" height="5" rx="2" fill="#2b2b30" stroke="#5c5c64" stroke-width="1"/>`).join('');
    const tread = Array.from({length: 10}, (_, i) => `<path d="M83 ${47 + i * 11} l9 6 l-9 6 M127 ${47 + i * 11} l-9 6 l9 6" stroke="#1d1d20" stroke-width="2" fill="none"/>`).join('');
    const txt = n ? `${n > 0 ? '+' : ''}${n} · ≈${Math.abs(deg).toFixed(deg % 1 ? 1 : 0)}° ${n < 0 ? 'top in' : 'top out'}` : '0 · straight';
    return `<figure class="tn-cw"><svg viewBox="-6 -4 180 172" width="152" height="146" role="img" aria-label="${esc(label)} tire tilt ${esc(txt)}">
      <line x1="-6" y1="161" x2="174" y2="161" stroke="#55555c" stroke-width="3"/>
      <rect x="37" y="14" width="14" height="96" rx="4" fill="#3a3a40"/>${coils}
      <path d="M28 12 h32 l4 10 h-40 z" fill="#f0a020"/><rect x="41" y="2" width="6" height="10" fill="#222"/>
      <rect x="34" y="92" width="22" height="22" rx="5" fill="#45454c"/><rect x="54" y="97" width="${hx - 54}" height="9" rx="2" fill="#2a2a2e"/>
      <g transform="rotate(${deg.toFixed(2)} ${hx} ${hy})">
        <rect x="78" y="42" width="54" height="118" rx="18" fill="#4a463f" stroke="#2a2824" stroke-width="2"/>
        <rect x="101" y="42" width="8" height="118" fill="#33302b"/>${tread}</g>
      <circle cx="${hx}" cy="${hy}" r="5" fill="#2a2a2e" stroke="#55555c"/></svg>
      <figcaption><b>${esc(label)}</b> ${esc(txt)}</figcaption></figure>`;
  }
  function camberViz(F, R) {
    return `<div class="tn-cws">${camberWheel(F, 'Front')}${camberWheel(R, 'Rear')}</div>
      <p class="tn-note">Head-on look at one tire: about 1.7° a step, matched to an in-game photo at −10.</p>`;
  }
  // the side view: a crew-cab pickup (pickups, SUVs, off-road, vans, trucks) or a sedan, front to the right. The wheels
  // stay on the road; the body moves with the front and rear sliders. Body drawn with y = 0 on the axle line.
  const LIFT_BODY = {
    truck: {k: 'truck', r: 27, rim: 17, rearX: 92, frontX: 318, mount: -40, paint: '#24508f',
      body: 'M14 -8 L12 -24 L17 -26 L17 -56 L148 -56 L151 -58 L154 -100 Q156 -106 164 -106 L236 -106 Q245 -106 251 -100 L283 -66 L366 -64 Q386 -64 390 -58 L393 -40 L395 -14 L392 -8 L352 -8 A34 34 0 0 0 284 -8 L126 -8 A34 34 0 0 0 58 -8 Z',
      glass: ['M162 -98 L208 -98 L208 -68 L160 -68 Z', 'M214 -98 L236 -98 Q242 -98 246 -94 L272 -68 L214 -68 Z'],
      lines: 'M150 -56 V-12 M210 -68 V-14 M281 -64 V-16 M17 -40 H148', handles: [[196, -60], [266, -60]],
      lamp: 'M372 -61 L389 -60 L391 -50 L372 -51 Z', tail: 'M17 -54 H24 V-34 H17 Z', bumper: 'M378 -22 H397 V-9 H384 Z M10 -24 H24 V-12 H12 Z',
      grille: 'M382 -48 L392 -48 L394 -24 L382 -24 Z M383 -42 H393 M383 -36 H394 M383 -30 H394', mirror: 'M268 -72 L280 -72 L281 -64 L270 -64 Z', step: 'M128 -12 H282 V-6 H128 Z'},
    car: {k: 'car', r: 24, rim: 16, rearX: 92, frontX: 320, mount: -30, paint: '#8a1f2d',            // an '80s box Chevy (Caprice / Impala)
      body: 'M34 -12 L32 -32 L35 -60 L108 -62 L120 -63 L140 -94 L238 -96 L268 -58 L384 -52 L388 -47 L390 -16 L386 -8 L349 -8 A29 29 0 0 0 291 -8 L121 -8 A29 29 0 0 0 63 -8 L38 -8 Z',
      glass: ['M146 -88 L198 -90 L198 -60 L132 -60 Z', 'M204 -90 L235 -91 L259 -61 L204 -60 Z'],
      lines: 'M201 -60 V-12 M266 -58 V-14 M129 -60 V-14 M36 -38 H388 M35 -58 L108 -60 M268 -58 L384 -52', handles: [[186, -53], [252, -52]],
      lamp: 'M378 -48 H389 V-41 H378 Z M378 -38 H389 V-31 H378 Z', tail: 'M33 -57 H41 V-40 H33 Z', bumper: 'M28 -28 H46 V-10 H31 Z M376 -26 H394 V-10 H380 Z', chrome: true,
      grille: 'M386 -46 L390 -46 L391 -27 L386 -27 Z M386 -40 H390 M386 -33 H391', mirror: 'M256 -66 L268 -66 L269 -59 L258 -59 Z', step: 'M123 -11 H289 V-7 H123 Z'}};
  const PAINTS = [['#8a1f2d', 'Candy red'], ['#24508f', 'Blue'], ['#14161a', 'Black'], ['#e8e8ea', 'White'], ['#9aa0a8', 'Silver'], ['#1f6b3a', 'Green'], ['#5b2a86', 'Purple'], ['#c9a227', 'Gold'], ['#e0601a', 'Orange']];
  const vizPaint = kind => { try { return localStorage.getItem('ple-viz-paint-' + kind) || null; } catch { return null; } };
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(x => Math.round(f > 0 ? x + (255 - x) * f : x * (1 + f)));
    return '#' + c.map(x => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0')).join(''); };
  const paintStops = c => [[0, shade(c, 0.28)], [0.5, c], [1, shade(c, -0.6)]];
  function liftWheel(x, y, B) {
    const spokes = Array.from({length: 6}, (_, i) => `<path d="M${x - 2.6} ${y - B.rim * 0.28} L${x - 4.2} ${y - B.rim * 0.92} L${x + 4.2} ${y - B.rim * 0.92} L${x + 2.6} ${y - B.rim * 0.28} Z" fill="url(#lvRim-${B.k})" transform="rotate(${i * 60 + 12} ${x} ${y})"/>`).join('');
    return `<circle cx="${x}" cy="${y}" r="${B.r}" fill="#141417"/><circle cx="${x}" cy="${y}" r="${B.r - 1.5}" fill="none" stroke="#2c2c31" stroke-width="2"/>
      <circle cx="${x}" cy="${y}" r="${B.rim + 1.5}" fill="#0c0c0e"/><circle cx="${x}" cy="${y}" r="${B.rim * 0.82}" fill="#3a3c42"/>
      <path d="M${x + B.rim * 0.35} ${y - B.rim * 0.62} a${B.rim * 0.72} ${B.rim * 0.72} 0 0 1 ${B.rim * 0.36} ${B.rim * 0.5} l-5 2 a${B.rim * 0.5} ${B.rim * 0.5} 0 0 0 -${B.rim * 0.26} -${B.rim * 0.36} z" fill="#d23a2a"/>
      ${spokes}<circle cx="${x}" cy="${y}" r="${B.rim}" fill="none" stroke="url(#lvRim-${B.k})" stroke-width="2.4"/><circle cx="${x}" cy="${y}" r="${B.rim * 0.3}" fill="url(#lvRim-${B.k})"/><circle cx="${x}" cy="${y}" r="${B.rim * 0.12}" fill="#2a2a2e"/>`;
  }
  function liftViz(F, R, kind) {
    const B = LIFT_BODY[kind] || LIFT_BODY.car, paint = vizPaint(kind) || B.paint, ground = 156, axle = ground - B.r, span = B.frontX - B.rearX;
    const lim = n => Math.max(-B.r * 0.75, n * LIFT_PX);                                      // a drop stops before the body hits the road
    const dyR = -lim(R), dyF = -lim(F), th = Math.atan2(dyF - dyR, span) * 180 / Math.PI;
    const place = (x, y) => { const t = th * Math.PI / 180, dx = x - B.rearX; return [B.rearX + dx * Math.cos(t) - y * Math.sin(t), axle + dyR + dx * Math.sin(t) + y * Math.cos(t)]; };
    const shock = x => { const [mx, my] = place(x, B.mount), len = Math.hypot(mx - x, my - axle), ang = Math.atan2(mx - x, -(my - axle)) * 180 / Math.PI, n = Math.max(4, Math.round(len / 5));
      const coil = Array.from({length: n}, (_, i) => `${i % 2 ? 5 : -5} ${-(i + 0.5) * len / n}`).join(' L');
      return `<g transform="translate(${x} ${axle}) rotate(${ang.toFixed(2)})"><rect x="-2.5" y="${-len}" width="5" height="${len}" fill="#4a4a50"/><path d="M0 0 L${coil} L0 ${-len}" fill="none" stroke="#f0a020" stroke-width="2.2" stroke-linejoin="round"/></g>`; };
    const sign = n => n > 0 ? `+${n}` : String(n);
    const what = F === R ? (F ? (F > 0 ? 'raised' : 'lowered') + ' level' : 'stock height') : F > R ? 'front higher than the rear (squat)' : 'rear higher than the front (rake)';
    // the lift warning sits in the picture's top, between the Rear and Front labels (Tanner, Dec 15: "put the warning here
    // so they see it for suspension"), while front or rear is past TN.height.warn.over; redrawn with the picture
    const warn = Math.max(F, R) > TN.height.warn.over ? `<div class="tn-lift-warn" role="note">⚠ ${esc(TN.height.warn.text)}</div>` : '';
    return `<div class="tn-liftwrap">${warn}<svg class="tn-lift" viewBox="0 -6 404 172" role="img" aria-label="Side view: front ${sign(F)}, rear ${sign(R)}">
        <defs><linearGradient id="lvPaint-${kind}" x1="0" y1="0" x2="0" y2="1">${paintStops(paint).map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>
          <linearGradient id="lvChrome-${kind}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#9aa1ab"/><stop offset="1" stop-color="#e6e9ee"/></linearGradient>
          <linearGradient id="lvGlass-${kind}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5d7a99"/><stop offset=".5" stop-color="#1a2533"/><stop offset="1" stop-color="#0b1119"/></linearGradient>
          <linearGradient id="lvRim-${kind}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2f4f8"/><stop offset="1" stop-color="#8a9099"/></linearGradient>
          <radialGradient id="lvShadow-${kind}"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>
        <ellipse cx="${(B.rearX + B.frontX) / 2}" cy="${ground}" rx="${span * 0.95}" ry="7" fill="url(#lvShadow-${kind})"/>
        <line x1="0" y1="${ground + 1}" x2="404" y2="${ground + 1}" stroke="#4a4a52" stroke-width="2"/>
        ${shock(B.rearX)}${shock(B.frontX)}
        <g transform="translate(${B.rearX} ${(axle + dyR).toFixed(2)}) rotate(${th.toFixed(2)}) translate(${-B.rearX} 0)">
          <path d="${B.body}" fill="url(#lvPaint-${kind})" stroke="#0a0d14" stroke-width="1.6" stroke-linejoin="round"/>
          <path d="${B.step}" fill="#15171c"/>
          ${B.glass.map(g => `<path d="${g}" fill="url(#lvGlass-${kind})" stroke="#0a0d14" stroke-width="1.4"/>`).join('')}
          <path d="${B.lines}" fill="none" stroke="#0a0d14" stroke-opacity=".7" stroke-width="1.2"/>
          ${B.handles.map(([x, y]) => `<rect x="${x}" y="${y}" width="10" height="2.6" rx="1.3" fill="#0a0d14" opacity=".8"/>`).join('')}
          <path d="${B.mirror}" fill="#15171c"/><path d="${B.grille}" fill="#111317" stroke="#2c2f36" stroke-width="1.2"/>
          <path d="${B.bumper}" fill="${B.chrome ? `url(#lvChrome-${kind})` : '#1b1d22'}" stroke="#0a0d14" stroke-width=".8"/><path d="${B.lamp}" fill="#e9f3ff" stroke="#8fb0d0" stroke-width=".8"/><path d="${B.tail}" fill="#d8263a"/></g>
        ${liftWheel(B.rearX, axle, B)}${liftWheel(B.frontX, axle, B)}
        <text x="${B.rearX}" y="10" text-anchor="middle" fill="#c7ccd6" font-size="12">Rear ${sign(R)}</text>
        <text x="${B.frontX}" y="10" text-anchor="middle" fill="#c7ccd6" font-size="12">Front ${sign(F)} →</text></svg></div>
      <div class="tn-paint"><span class="muted small">Paint</span>${PAINTS.map(([c, n]) => `<button class="tn-swatch${c === paint ? ' on' : ''}" data-act="viz-paint" data-kind="${kind}" data-c="${c}" title="${n}" aria-label="${n}" style="background:${c}"></button>`).join('')}<input type="color" class="tn-pick" data-act="viz-paint-c" data-kind="${kind}" value="${paint}" title="Any color" aria-label="Any color"></div>
      <p class="tn-note">Rough look: ${what}. Not to scale and not the game's exact height.</p>`;
  }
  // redraw every live picture on the page from its sliders (a paint pick, or a slider dragged)
  function vizRefresh(row) {
    for (const viz of row ? [row.querySelector('.tn-viz')].filter(Boolean) : document.querySelectorAll('.tn-viz')) {
      const r = viz.closest('.tn-row'), val = ax => +(r?.querySelector(`input.tn-range[data-ax="${ax}"]`)?.value || 0);
      viz.innerHTML = tnViz(viz.dataset.f, val('front'), val('rear'), viz.dataset.kind);
    }
  }
  function vizPaintSet(kind, c, live) {
    if (!/^#[0-9a-f]{6}$/i.test(c)) return;
    if (live) { document.querySelectorAll(`#lvPaint-${kind} stop`).forEach((st, i) => st.setAttribute('stop-color', paintStops(c)[i][1])); return; }
    try { localStorage.setItem('ple-viz-paint-' + kind, c); } catch { /* storage off */ }
    vizRefresh();
  }
  const tnViz = (f, F, R, kind) => f === 'camber' ? camberViz(F, R) : f === 'height' ? liftViz(F, R, kind) : '';
  function tnSizeRow(file, v) {
    const T = TN.size, z = tnSizeNow(file, v), sw = draft(file).garage.swap[v.key] || {}, edited = !!(sw['tune:rim'] || sw['tune:wheel']), k = esc(v.key);
    const looks = TN_LOOKS.map(([id, l, sub]) => `<button class="tn-seg${z.look === id ? ' on' : ''}" data-act="tn-look" data-key="${k}" data-l="${id}" title="${esc(sub)}">${l}</button>`).join('');
    const parts = n => `rim ${n.r}${n.w ? `, wheel ${n.w > 0 ? '+' : ''}${n.w}` : ''}`;
    const split = z.F === z.R && z.rim.F === z.rim.R ? parts({r: z.rim.F, w: z.wheel.F}) : `front ${parts({r: z.rim.F, w: z.wheel.F})} · rear ${parts({r: z.rim.R, w: z.wheel.R})}`;
    const over = Math.abs(z.rim.F - z.rim.R) > RIM_AX_TESTED;
    return `<div class="tn-row${edited ? ' edited' : ''}"><div class="tn-rh"><b>${esc(T.label)}</b>${edited ? `<button class="tn-undo" data-act="tn-undo" data-key="${k}" data-f="size">Undo</button>` : ''}</div>
      ${tnSlider(v.key, 'size', 'front', Math.max(T.min, Math.min(T.max, z.F)))}${tnSlider(v.key, 'size', 'rear', Math.max(T.min, Math.min(T.max, z.R)))}
      <div class="tn-link"><button class="tn-same" data-act="tn-same" data-key="${k}" data-f="size">Rear = front</button></div>
      <div class="tn-sub"><b>Tire look</b><div class="tn-segs">${looks}</div>
        <p class="tn-note">${z.look ? '' : '<b>Custom split now</b> (set before or by the game). Picking a look sets it again. '}<b>Thin</b> = biggest rim, thin tire · <b>Normal</b> = middle · <b>Meaty</b> = small rim, tall tire (the drag look). The wheel stays the size you set. Now: ${esc(split)}.</p></div>
      <p class="tn-note">${esc(T.note)}</p>
      ${tnRimEst(file, v)}
      ${over ? `<p class="tn-note tn-over">Front and rear rims ${Math.abs(z.rim.F - z.rim.R)} sizes apart: the game’s own setups go up to ${RIM_AX_TESTED} apart, so more isn’t tested on a PS5 yet.</p>` : ''}
      ${Math.min(z.wheel.F, z.wheel.R) < -3 ? '<p class="tn-note tn-over">Smaller than the game’s own skinny drag fronts: not tested on a PS5 yet.</p>' : ''}
      ${tnDragRow(file, v)}</div>`;
  }
  // SLIDER WARNINGS (Dec 15, Tanner): Ride height past +20 ("may cause tires to float off the ground on some vehicles")
  // and Tire / wheel width past 10 ("may cause wheel width to revert to default width"). TN[f].warn {over, text}; the
  // line shows while the front or rear slider is past it, and follows the slider while it's dragged (input handler).
  const tnWarn = (T, F, R) => T?.warn ? `<p class="tn-note tn-warn"${Math.max(F, R) > T.warn.over ? '' : ' hidden'}>⚠ ${esc(T.warn.text)}</p>` : '';
  function tnRow(file, v, f) {
    if (f === 'size') return tnSizeRow(file, v);
    const T = TN[f], now = tnNow(file, v, f), edited = !!draft(file).garage.swap[v.key]?.['tune:' + f], kitH = f === 'height' && kitLiftOn(file, v);
    return `<div class="tn-row${edited ? ' edited' : ''}"><div class="tn-rh"><b>${esc(T.label)}</b>${edited ? `<button class="tn-undo" data-act="tn-undo" data-key="${esc(v.key)}" data-f="${f}">Undo</button>` : ''}</div>
      ${tnSlider(v.key, f, 'front', Math.max(T.min, Math.min(T.max, now.F)))}${tnSlider(v.key, f, 'rear', Math.max(T.min, Math.min(T.max, now.R)))}
      <div class="tn-link"><button class="tn-same" data-act="tn-same" data-key="${esc(v.key)}" data-f="${f}">Rear = front</button></div>
      ${f === 'camber' || f === 'height' ? `<div class="tn-viz" data-f="${f}" data-kind="${tnKind(file, v)}">${tnViz(f, Math.max(T.min, Math.min(T.max, now.F)), Math.max(T.min, Math.min(T.max, now.R)), tnKind(file, v))}</div>` : ''}
      ${T.kit != null ? `<p class="tn-note tn-kitlbl"><i class="tn-kit"></i> ${T.kit}: the game’s own camber kit (tuner shop). Every value here is yours to pick; the kit itself isn’t put on.</p>` : ''}
      <p class="tn-note">${esc(T.note)}</p>
      ${f === 'height' ? '' : tnWarn(T, Math.max(T.min, Math.min(T.max, now.F)), Math.max(T.min, Math.min(T.max, now.R)))}
      ${f === 'rim' ? tnRimEst(file, v) : ''}
      ${Math.min(now.F, now.R) < T.min ? `<p class="tn-note tn-over">This car has ${esc(T.label.toLowerCase())} past ${T.min} on it now (${now.F === now.R ? now.F : `front ${now.F}, rear ${now.R}`}, from an earlier test). The game stops at ${T.min}; moving a slider rewrites it within range.</p>` : ''}
      ${kitH ? `<p class="tn-note tn-kitlbl">The lift kit is on: these sliders include its +20 and keep the kit on from −10 to +50. Extra above sets front and rear together.</p>` : ''}
      ${Math.max(now.F, now.R) > T.max && !kitH ? `<p class="tn-note tn-over">This car has more than ${T.max} on it now (${now.F === now.R ? now.F : `front ${now.F}, rear ${now.R}`}, from an earlier test). The game doesn’t go bigger than ${T.max}; moving a slider rewrites it within range.</p>` : ''}
      ${f === 'rim' && Math.abs(now.F - now.R) > RIM_AX_TESTED ? `<p class="tn-note tn-over">Front and rear rims ${Math.abs(now.F - now.R)} sizes apart: the game’s own setups go up to ${RIM_AX_TESTED} apart, so more than that isn’t tested on a PS5 yet. Try it on a backup.</p>` : ''}
      ${f === 'wheel' ? tnDragRow(file, v) : ''}</div>`;
  }
  // DRAG SETUP (1.2.5, Dec 15, Tanner: "that really meaty rear tire look"): the wheels of the game's own drag kit in one
  // click: the drag slick, skinny fronts (wheel size −3, width −1) and big wide rears (wheel size +1, width +3), and the
  // rim size left alone (a smaller rim = more tire). "Big meaty rears" goes further: rear wheel size +8 (the most any of
  // the game's own setups uses) and width +5 (width works to 10 on a PS5). Ride height is left alone.
  const DRAG_TIRE = '168c3d09';
  const DRAG_SETUPS = [
    {id: 'game', name: 'Game drag setup', wheel: [-3, 1], width: [-1, 3]},
    {id: 'meaty', name: 'Big meaty rears', wheel: [-3, 8], width: [-1, 5]},
  ];   // wheel sizes on the game's default rim (7): with the Meaty look, Wheel size 4 / 8 and 4 / 15
  function tnDragRow(file, v) {
    const k = esc(v.key), w = tnNow(file, v, 'wheel'), rr = tnNow(file, v, 'rim'), d = tnNow(file, v, 'width'), on = rr.F === 7 && rr.R === 7 && DRAG_SETUPS.find(x => x.wheel[0] === w.F && x.wheel[1] === w.R && x.width[0] === d.F && x.width[1] === d.R && tnWords(file, v).concat(draft(file).garage.swap[v.key]?.['tune:tire']?.add || []).includes(DRAG_TIRE));
    return `<div class="tn-sub tn-drag"><b>Drag setup</b><div class="tn-segs">${DRAG_SETUPS.map(x => `<button class="tn-seg${on === x ? ' on' : ''}" data-act="tn-drag" data-key="${k}" data-d="${x.id}">${esc(x.name)}</button>`).join('')}</div>
      <p class="tn-note">Puts on the <b>drag slick</b>, the <b>Meaty</b> tire look, skinny fronts (Wheel size 4, width −1) and big wide rears. <b>Game drag setup</b> is the game’s own drag kit (rears: Wheel size 8, width +3). <b>Big meaty rears</b>: Wheel size 15, width +5. Ride height stays (the game’s drag kit also rakes it, front −5 and rear +3: set that under Ride height if you want it).</p></div>`;
  }
  function tnDragSet(file, v, id) {
    const d = DRAG_SETUPS.find(x => x.id === id); if (!d) return;
    if (mxTireOf(file, v)) mxTireClear(file, v);   // one tire per car: the drag slick replaces a Mod shop tire pick
    tnSizeSet(file, v, 7 + d.wheel[0], 7 + d.wheel[1], 'meaty');
    tnSet(file, v, 'width', d.width[0], d.width[1]);
    tnTireSet(file, v, DRAG_TIRE);
  }
  // the words a car picked in build mode ends up with: its stock build, then Tuning and the Mod shop on top
  function wbWords(file, v) {
    const g = draft(file).garage, pe = pendingEdits(g, v.key), add = [...pe.add], rmv = new Set(pe.remove);
    for (const [sl, part] of Object.entries(g.mods[v.key] || {})) {
      const opts = (S.garage[file]?.mods?.models?.[v.model] || []).find(y => y.slot === sl)?.options || [];
      for (const w of opts) if (w !== part) rmv.add(w);
      if (part) add.push(part);
    }
    const base = v.partWords || [];
    return [...new Set([...base.filter(w => !rmv.has(w) || add.includes(w)), ...add.filter(w => !base.includes(w))])];
  }
  async function wbSave(key) {
    const s = slot(), v = carOf(s.file, key); if (!v) return;
    const got = await askText('Name this build', '<p class="muted small">It goes in My Builds on this PC. Post it to the Community page or add it to a save later.</p>', v.appName || v.label, [['save', 'Save to My Builds'], ['', 'Cancel']]);
    if (!got) return; const label = got.text;
    try {
      const out = await api('/api/builds/new', {body: {model: v.model, words: wbWords(s.file, v), label: String(label).trim() || v.label, plate: v.plate || '', modelLabel: v.label}});
      S.mb = out.builds || S.mb; toast('Saved to My Builds. Find it under Add a car → Builds → My Builds.', 'green', 6000);
    } catch (e) { toast(errText(e), 'red', 8000); }
  }
  function viewWorkbench() {
    const s = slot(), G = S.garage[s.file];
    if (!G) { loadGarage(s.file); return `<div class="page">${pageHead('Build mode', 'cyan')}<p class="muted"><span class="spin"></span> Loading the cars…</p></div>`; }
    if (!S.mb) loadMyBuilds();
    loadCarpics();
    const cars = pendingCars(s.file), d = draft(s.file).garage;
    const card = v => { const n = Object.keys(d.swap[v.key] || {}).length + Object.keys(d.mods[v.key] || {}).length;
      return `<div class="card tube cyan" style="padding:14px"><div class="row"><div class="pic" style="width:96px;height:56px" ${carPic(G, v.model)}></div>
        <div style="flex:1"><b>${esc(v.appName || v.label)}</b><div class="muted small">${esc(v.label)}${v.mbId ? ' · editing your build' : v.build ? ' · from a build' : ''} · ${n ? n + ' change' + (n === 1 ? '' : 's') : 'stock'}</div></div></div>
        <div class="row" style="margin-top:10px"><button class="btn small" data-act="tn-open" data-key="${esc(v.key)}">Tune it</button>
          <button class="btn small" data-act="wb-mods" data-key="${esc(v.key)}">Mod shop</button>
          ${v.mbId ? `<button class="btn small primary lit" data-act="wb-update" data-key="${esc(v.key)}">Update build</button><button class="btn small" data-act="wb-save" data-key="${esc(v.key)}">Save as new</button>` : `<button class="btn small primary lit" data-act="wb-save" data-key="${esc(v.key)}">Save to My Builds</button>`}
          <button class="btn small" data-act="ac-undo" data-id="${esc(v.pick)}" style="margin-left:auto">Remove</button></div></div>`; };
    const mine = (S.mb || []).slice(0, 12);
    return `<div class="page">${pageHead('Build mode', 'cyan', 'No save open: build cars anyway and keep them as My Builds on this PC. Post them to the Community page or add them to a save later.')}
      <div class="note cyan small"><b>How it works:</b> pick a car in <a href="#/addcar">Add a car</a>, set it up in <b>Tuning</b> and the <b>Mod shop</b>, then press <b>Save to My Builds</b>. Engine upgrades, turbo and transmission go on once the car is in a save. Nothing here touches a save.</div>
      <div class="row" style="margin:14px 0"><a class="btn primary lit" href="#/addcar">+ Pick a car to build</a></div>
      ${cars.length ? `<div class="grid two">${cars.map(card).join('')}</div>` : '<p class="empty">No cars picked yet. Press <b>Pick a car to build</b>.</p>'}
      <h2 class="neon purple soft" style="margin:26px 0 8px">My Builds (${nf.format((S.mb || []).length)})</h2>
      ${mine.length ? `<ul class="list">${mine.map(b => `<li><div class="grow"><div class="t">${esc(b.label)}</div><div class="s">${esc(b.modelLabel || '')}${b.source === 'build' ? ' · made in build mode' : ''}</div></div><button class="btn small" data-act="mb-edit" data-id="${esc(b.id)}">Edit</button></li>`).join('')}</ul>
        <p class="muted small">All of them, with Share and Post, are under Add a car → Builds → My Builds.</p>` : '<p class="empty">None yet.</p>'}</div>`;
  }
  function viewTune() {
    const s = slot(), G = S.garage[s.file];
    if (!G) { loadGarage(s.file); return `<div class="page">${pageHead('Tuning', 'cyan')}<p class="muted"><span class="spin"></span> Reading the garage…</p></div>`; }
    tiresLoad(); presetsLoad();
    if (!M3() && !M3W) m3Load();              // the 3D view with the fitment rig (m3Fit)
    const X = S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true};
    const cars = [...(G.vehicles || []).filter(c => c.key && c.partsEdit), ...pendingCars(s.file)];   // + cars picked but not in the save yet
    const v = cars.find(c => c.key === X.key) || cars[0];
    if (!v) return `<div class="page">${pageHead('Tuning', 'cyan')}<p class="empty">${s.workbench ? 'Build mode (no save open): pick a car to build first. <a href="#/addcar">Add a car</a>' : 'No car parked in a garage spot with a record of its own. Park one and save first.'}</p></div>`;
    X.key = v.key;
    const d = draft(s.file).garage, tab = S.tnTab || 'up';
    const carRow = cars.map(c => `<button class="car mini ${c.key === v.key ? 'sel' : ''}${c.virtual ? ' new' : ''}" data-act="mx-car" data-key="${esc(c.key)}"><div class="pic" ${carPic(G, c.model)}></div><div class="nm">${c.virtual ? '<span class="badge green">new</span> ' : ''}${esc(c.appName || c.label)}</div>${Object.keys(d.swap[c.key] || {}).some(k => k.startsWith('tune:') || k === 'perf:engine' || k === 'addon:liftkit') || d.upgrades[c.key]?.length ? '<span class="badge yellow">tuned</span>' : ''}</button>`).join('');
    let body = '';
    if (tab === 'up') {
      const noRows = (v.virtual && v.build) || s.workbench;   // a build goes in from its share code: its engine and upgrades go on once it's in
      const fam = engineFam(s.file, v), now = engineNow(s.file, v), L = ENGINE_FAM[fam], stage = now ? (L.findIndex(x => x[0] === now) + 1 || 'other') : 0;
      const seg = [['', 'Stock'], ...L.map(([w], i) => [w, `Stage ${i + 1}`])].map(([w, n]) => `<button class="tn-seg${(now || '') === w ? ' on' : ''}" data-act="tn-engine" data-key="${esc(v.key)}" data-w="${w}" ${noRows ? 'disabled' : ''}>${n}</button>`).join('');
      const items = G.upgrades?.items || [], ups = d.upgrades[v.key] || [];
      const upBtn = id => { const u = items.find(x => x.id === id); if (!u) return '';
        const have = v.upgrades?.installed?.includes(id), can = v.upgradeEdit && v.upgrades?.canAdd?.includes(id), on = have || ups.includes(id);
        return `<button class="tn-seg${on ? ' on' : ''}" data-act="tn-up" data-key="${esc(v.key)}" data-up="${id}" ${have || !can || noRows ? 'disabled' : ''}>${esc(u.label)}${have ? ' (fitted)' : ''}</button>`; };
      const ind = tnInduction(s.file, v), turboFitted = v.upgrades?.installed?.includes('turbo'), turboCan = v.upgradeEdit && v.upgrades?.canAdd?.includes('turbo');
      const indBtn = (k, n, dis) => `<button class="tn-seg${ind === k ? ' on' : ''}" data-act="tn-ind" data-key="${esc(v.key)}" data-k="${k}" ${dis || noRows ? 'disabled' : ''}>${n}</button>`;
      body = `<div class="tn-row"><div class="tn-rh"><b>Engine</b><span class="muted small">${esc({offroad: 'Off-road', street: 'Street', sport: 'Sport', muscle: 'Muscle', retro: 'Retro', lowrider: 'Lowrider', hiend: 'High-end', bike: 'Bike', donk: 'Donk'}[fam] || fam)} engine${stage === 'other' ? ' · another type’s upgrade fitted' : ''}</span></div><div class="tn-segs">${seg}</div>
          <p class="tn-note">Upgrades the car’s own engine (Raiden 12.0 s → 11.3 s with Stage 4 on a PS5). Works on cars whose shop doesn’t sell it.</p></div>
        <div class="tn-row"><div class="tn-rh"><b>Forced induction</b></div><div class="tn-segs">${indBtn('', 'Stock', turboFitted)}${indBtn('turbo', turboFitted ? 'Turbo (fitted)' : 'Turbo', turboFitted || !turboCan)}${indBtn('super', 'Supercharger <span class="tn-x">experimental</span>', turboFitted)}</div>
          <p class="tn-note">One or the other: they go in the same slot. The turbo is tested on a PS5; the supercharger is written as its part alone (no shop sells it in the game’s data) and isn’t tested yet.${turboFitted ? ' This car has a turbo fitted already.' : ''}</p></div>
        <div class="tn-row"><div class="tn-rh"><b>Transmission &amp; boost</b></div><div class="tn-segs">${upBtn('transmission')}${upBtn('nitrous')}</div>
          <p class="tn-note">${v.upgradeEdit ? 'Click to add, click again to take it back off.' : esc(G.upgrades?.why || 'This car can’t take these here.')}</p></div>
        ${tnCoalRow(s.file, v)}`;
    } else if (tab === 'wheels') {
      body = `${tnWheelMenu(s.file, v)}
        ${tnTireMenu(s.file, v)}
        ${TN_ON_TAB.wheels.map(f => tnRow(s.file, v, f)).join('')}`;
    } else body = (tab === 'align' ? tnSteerRow(s.file, v) + (v.virtual ? '' : tnHandlingRows(s.file, v)) : tab === 'height' ? tnKitRow(s.file, v) : '') + TN_ON_TAB[tab].map(f => tnRow(s.file, v, f)).join('');
    const pres = tnPresets(v.model), groups = [...new Set(pres.map(p => p.group))];
    const presetSel = `<div class="tn-preset"><label for="tn-preset"><b>Setup preset</b></label>
        <select id="tn-preset" data-act="tn-preset" data-key="${esc(v.key)}"><option value="">${PRESETS?.loading ? 'Loading presets…' : 'Pick a setup to move the sliders there…'}</option><option value="stock">Stock stance (ride height, camber, offset, tire width back to 0)</option>
          ${groups.map(gname => `<optgroup label="${esc(gname)}">${pres.filter(p => p.group === gname).map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</optgroup>`).join('')}</select>
        <span class="muted small">Moves the ride height, offset and tire / wheel width sliders to that setup. Camber stays where you set it, and your wheels and tires stay; edit from there.</span></div>`;
    const changes = Object.keys(d.swap[v.key] || {}).filter(k => k.startsWith('tune:') || k === 'perf:engine' || k === 'addon:liftkit').length + (d.upgrades[v.key]?.length || 0);
    return `<div class="page">${pageHead('Tuning', 'cyan', 'Forza-style tuning: pick a setup or drag a slider, see the number, then Save &amp; download.')}
      <div class="note yellow small"><b>Experimental.</b> Every number here is a part in the car’s record. Past the blue part of a slider is untested: the game may ignore it. Try it on a backup.</div>
      <div class="cars mini-row">${carRow}</div>
      <div class="tn-layout${pin3d() ? ' pin' : ''}"><div class="tn-left">
      <div class="card tube purple mx-stage tn-3d"><div class="m3-wrap"><div id="m3-slot" class="m3-slot"></div>${M3_WARN}</div>
        <div class="row" style="margin-top:8px"><button class="btn small" data-act="m3-reset">Reset view</button><label class="check small" title="The 3D view stays on screen while you scroll the menus"><input type="checkbox" data-act="pin3d" ${pin3d() ? 'checked' : ''}> Keep 3D in view</label><span class="muted small" id="m3-msg">${esc(M3MSG)}</span></div></div>
        <div class="card tube cyan tn-side"><h3 style="margin:0 0 4px">${esc(v.appName || v.label)}</h3><p class="muted small" style="margin:0 0 12px">${esc(v.label)}${v.plate ? ' · ' + esc(v.plate.replace(/\s+/g, ' ')) : ''}</p>
          ${s.workbench ? `<div class="note cyan small" style="margin:0 0 12px"><b>Build mode.</b> No save open: this car is kept as a build when you press <b>Save to My Builds</b>. Engine upgrades go on once it's in a save.</div>` : ''}${v.virtual && !s.workbench ? `<div class="note green small" style="margin:0 0 12px"><b>Not in the save yet.</b> ${v.replaces ? 'It goes in place of your ' + esc(carOf(s.file, v.replaces)?.label || 'car') : v.spotId ? 'It goes in ' + esc(spotName(G, v.spotId)) : v.standout ? 'A standout goes in the spot you picked' : 'It goes in the first free garage spot'} when you save, with everything you set here. No need to save it in first.</div>` : ''}
          ${tnStats(s.file, v)}
          <div class="tn-legend"><span><i class="g"></i>the game’s own cars</span><span><i class="t"></i>tested on a PS5</span><span><i class="u"></i>untested</span></div></div></div>
        <div class="tn-right"><div class="card tube purple tn-main">${presetSel}<div class="tn-tabs" role="tablist">${TN_TABS.map(([k, n]) => `<button class="tn-tab${tab === k ? ' on' : ''}" role="tab" aria-selected="${tab === k}" data-act="tn-tab" data-t="${k}">${n}</button>`).join('')}</div>
          <div class="tn-body">${body}</div>
          <div class="row" style="margin-top:14px">${changes ? `<span class="muted small">${changes} tuning change${changes === 1 ? '' : 's'} on this car</span>` : '<span class="muted small">No changes yet</span>'}
            <a class="btn small" href="#/mods">Mod shop (rims, body parts) →</a>${v.mbId ? `<button class="btn small primary lit" data-act="wb-update" data-key="${esc(v.key)}" title="Write these changes back over this build in My Builds">Update build</button>` : ''}${s.workbench ? `<button class="btn small ${v.mbId ? '' : 'primary lit'}" data-act="wb-save" data-key="${esc(v.key)}" style="margin-left:auto">${v.mbId ? 'Save as a new build' : 'Save to My Builds'}</button>` : changes ? `<a class="btn small primary lit" href="#/save" style="margin-left:auto">Save &amp; download →</a>` : ''}</div></div>
      </div></div></div>`;
  }
  // the record's words of a car with the draft on top (Copy parts' adds, the swaps' removals)
  function carWords(file, v) {
    const g = draft(file).garage, cfg = g.swap[v.key]?.cfg, add = [...(cfg?.add || []), ...(g.parts[v.key]?.add || [])], rm = new Set();   // + a game configuration's parts (1.2.5)
    for (const x of Object.values(g.swap[v.key] || {})) for (const w of x.remove || []) rm.add(w);
    const base = g.reset[v.key] ? (stockOf(v.model)?.parts || []) : (v.partWords || v.mods?.words || []);
    const C = M3S?.ready?.();
    if (C && g.parts[v.key]?.add?.length && g.parts[v.key]?.replace !== false) {   // REPLACE: a copied part takes out the car's own part of that slot
      const slotOf = (w, m) => C.garage[m]?.mods[w]?.slot ?? (C.byPart[w] || [])[0]?.slot;
      const taken = new Set(g.parts[v.key].add.map(w => slotOf(w, v.model)).filter(Boolean));
      for (const w of base) if (!add.includes(w) && taken.has(slotOf(w, v.model))) rm.add(w);
    }
    return [...base.filter(w => !rm.has(w)), ...add.filter(w => !rm.has(w))];
  }
  // the slots to show: the car's own model's, then the common bolt-ons any car can take
  function mxSlots(v) {
    const C = M3S.ready(), gv = C.garage[v.model], seen = new Set(), out = [];
    for (const m of Object.values(gv?.mods || {})) { if (C.slots[m.slot] && !seen.has(m.slot)) { seen.add(m.slot); out.push(C.slots[m.slot]); } }
    for (const n of ['rims', 'tyres', 'rims_rear']) { const x = C.slotByName[n]; if (x && !seen.has(x.hash)) { seen.add(x.hash); out.push({...x, notOwn: true}); } }   // wheels on every car, the rear rim too (staggered: proven on 13 cars on a PS5, Dec 11). A rear TIRE only shows on cars that come with one (FR36, Sandking XL: no change), so Rear tires is only listed for those
    const rank = n => { const i = M3S.COMMON.indexOf(n); return i < 0 ? 99 : i; };
    out.sort((a, b) => rank(a.name) - rank(b.name) || a.label.localeCompare(b.label));
    const more = M3S.COMMON.map(n => C.slotByName[n]).filter(x => x && !seen.has(x.hash));
    return {own: out, more};
  }
  // what's in a slot now: the draft's pick, else the record's word for it
  function mxNow(file, v, sl) {
    const g = draft(file).garage, sw = g.swap[v.key]?.[sl.hash];
    if (sw) return {part: sw.part, how: 'swap'};
    const m = g.mods[v.key]?.[sl.name];
    if (m !== undefined) return {part: m, how: 'mod'};
    if (g.reset[v.key]) { const x = (S.garage[file]?.mods?.models?.[v.model] || []).find(y => y.slot === sl.name); if (x) return {part: x.stock?.[0] || null, how: 'record'}; }
    const C = M3S.ready(), words = carWords(file, v);
    const own = words.find(w => C.garage[v.model]?.mods[w]?.slot === sl.hash);
    if (own) return {part: own, how: 'record'};
    const other = words.find(w => (C.byPart[w] || []).some(x => x.slot === sl.hash));
    return {part: other || null, how: other ? 'record' : 'none', foreign: !!other && !M3S.SHARED.has(sl.name)};
  }
  // PART PICTURES (Predatuh): a box drawn from the part's 3D model (modshop.js observePics fills it when it's on screen)
  const mxPic = (part, model) => { const m = M3S?.picModel?.(part, model); return m ? `<span class="mxp-pic" data-pic="${m}:${part}"></span>` : '<span class="mxp-pic none"></span>'; };
  const RIM_TYPES = [['donk', 'Donk'], ['offroad', 'Off-road'], ['lowrider', 'Lowrider'], ['street', 'Street'], ['muscle', 'Muscle'], ['race', 'Race'],
    ['highend', 'High end'], ['hotrod', 'Hot rod'], ['retro', 'Retro'], ['universal', 'Universal'], ['industrial', 'Industrial'], ['bike', 'Bike'],
    ['quad', 'Quad'], ['serv911', 'Emergency'], ['other', 'Other (cars’ own rims)']];
  // EVERY RIM'S TYPE (1.1.9): ple/rimgroups.json is the engine's garagemods.GROUP (the shop sections of all 498 shop rims),
  // so a rim gets its type whatever cars the save holds (the save's mods.groups only covers the models in it)
  let RIMGROUPS = null;
  function rimGroupsLoad() { if (RIMGROUPS) return; RIMGROUPS = {}; fetch('ple/rimgroups.json').then(r => r.json()).then(j => { RIMGROUPS = j || {}; render(true); }).catch(() => {}); }
  const RIM_TYPE_KEYS = new Set(RIM_TYPES.map(x => x[0]));
  function rimTypeOf(G, w) {
    rimGroupsLoad();
    const t = G?.mods?.groups?.[w] || RIMGROUPS?.[w];
    const k = !t ? 'other' : t.startsWith('uni_') ? 'universal' : t.startsWith('motorbike') ? 'bike' : t;
    return RIM_TYPE_KEYS.has(k) ? k : 'other';
  }
  // SHOP OPTIONS (Predatuh, from Save Garage 1.56's mod lists): the mod shop's own lists that have no 3D part to swap,
  // such as the wheel size, plate design and frame, finishes, caliper colour, headlight tint and exhaust flames. They go in
  // the shop's way (the Garage's mods edit, the part and its shop item); the wheel size of a car whose record holds two
  // size words (locked for that edit) goes in as a word swap that takes the other sizes out.
  function shopSlots(file, v) {
    const C = M3S?.ready?.(), G = S.garage[file];
    return (G?.mods?.models?.[v.model] || []).filter(x => !C?.slotByName?.[x.slot]?.parts?.some(p => p.pieces));
  }
  function shopNow(file, v, x) {
    const g = draft(file).garage;
    if (x.slot === 'wheel_rim_size' && g.swap[v.key]?.size) return {part: g.swap[v.key].size.part, edited: true};
    if (g.mods[v.key] && x.slot in g.mods[v.key]) return {part: g.mods[v.key][x.slot], edited: true};
    const cur = v.mods?.slots?.[x.slot];
    if (x.slot === 'wheel_rim_size') { const ws = (v.partWords || v.mods?.words || []).filter(w => SIZE_WORDS.includes(w)); if (ws.length) return {part: ws[ws.length - 1], two: ws.length > 1}; }
    return {part: cur?.part ?? null, locked: cur?.locked};
  }
  const sizeNum = p => +(/(\d+)\s*$/.exec(shopName(p) || '')?.[1] || 0);
  function shopUse(file, v, x, part) {
    const g = draft(file).garage, cur = v.mods?.slots?.[x.slot];
    if (x.slot === 'wheel_rim_size') {
      if (g.swap[v.key]) delete g.swap[v.key].size;
      if (g.mods[v.key]) delete g.mods[v.key].wheel_rim_size;
      const words = v.partWords || v.mods?.words || [];
      if (cur?.locked || words.filter(w => SIZE_WORDS.includes(w)).length > 1 || !x.options.includes(part)) {
        (g.swap[v.key] ||= {}).size = {part, slot: 'wheel_rim_size', label: 'Wheel size', name: shopName(part) || part, add: part ? [part] : [], remove: words.filter(w => SIZE_WORDS.includes(w) && w !== part)};
      } else (g.mods[v.key] ||= {}).wheel_rim_size = part;
    } else {
      if (cur?.locked) { toast('This car’s record holds that slot in a way the shop edit can’t change.', 'yellow'); return; }
      (g.mods[v.key] ||= {})[x.slot] = part;
    }
    for (const k of ['swap', 'mods']) if (g[k][v.key] && !Object.keys(g[k][v.key]).length) delete g[k][v.key];
    saveDraft();
  }
  const shopName = part => part ? S.garage[slot()?.file]?.mods?.names?.[part] || null : null;   // the game's own name (Save Garage 1.56)
  const mxName = (part, model) => { const C = M3S?.ready?.(); if (!C || !part) return part ? shopName(part) || part : 'Nothing'; const i = C.byPart[part] || [];
    const own = i.find(x => x.model === model), lab = NOTE(part)?.label || shopName(part);
    const homes = [...new Set(i.map(x => x.model))];
    return lab || (own ? `${C.models[model]}’s own (${part})` : homes.length > 1 ? `shared: ${C.models[homes[0]]} +${homes.length - 1} (${part})` : homes.length ? `${C.models[homes[0]]} (${part})` : part); };
  // REMOVE PARTS (Predatuh): every part on the car that can come off, the ones no slot list shows included (a police
  // truck's roof light bar sits in a slot the 3D assets don't name; its police-only parts have no 3D model at all). A
  // removal takes that word out of the car's record (a part swap, EXPERIMENTAL), as "Nothing" does for a named slot.
  // Never offered: the chassis (the car's own body) and the tracker. Roof light bars are named by the engine's list.
  function mxRemovable(file, v) {
    const C = M3S.ready(), gv = C.garage[v.model], G = S.garage[file], g = draft(file).garage;
    const bars = new Map((G?.sirens?.options || []).map(o => [o.hash, o.name]));
    const cfgs = Object.values(gv?.configs || {}), civil = new Set(), police = new Set();
    for (const c of cfgs) for (const p of c.parts) (c.emergency ? police : civil).add(p);
    const words = carWords(file, v), out = [];
    for (const w of new Set(words)) {
      const own = gv?.mods[w], other = (C.byPart[w] || [])[0];
      const slotHash = own?.slot || other?.slot, slotName = slotHash ? C.names[slotHash] : null;
      if (slotName === 'chassis' || own?.body) continue;
      let label = slotName ? M3S.slotLabel?.(slotName) || slotName : null, kind = 'part';
      if (bars.has(w)) { label = 'Roof light bar'; kind = 'lights'; }
      else if (!slotName && police.has(w) && !civil.has(w)) { label = own ? 'Police part (unnamed slot)' : 'Police part (no 3D model)'; kind = own ? 'police' : 'unknown'; }
      else if (!slotName && own) { label = 'Unnamed slot part'; kind = 'unnamed'; }
      else if (!slotName) continue;                        // not a part the assets know (engine words, paint, extras)
      out.push({w, label, kind, name: bars.get(w) || (own || other ? mxName(w, v.model) : w)});
    }
    const removed = Object.entries(g.swap[v.key] || {}).filter(([k]) => k.startsWith('rm:')).map(([k, x]) => ({w: k.slice(3), label: x.label, name: x.name}));
    return {list: out, removed};
  }
  // keep the clicked (or just closed) row on screen after the list changes under it
  function mxKeepRow(was) {
    requestAnimationFrame(() => {
      const row = was ? document.querySelector(`.slotrow[data-slot="${CSS.escape(was)}"]`) : document.querySelector('.mx-slots .slotrow.on');
      row?.scrollIntoView({block: 'nearest'});
    });
  }
  const MX_CATS = [['wheels', 'Wheels'], ['body', 'Body parts'], ['lights', 'Head & tail lights'], ['finish', 'Paint & finishes'], ['interior', 'Interior'], ['engine', 'Engine & exhaust'], ['remove', 'Remove parts']];
  function mxCatOf(n) {
    if (/^(rims|tyres|spare_wheels|brakediscs|calipers|arch_covers)|^respray_wheel/.test(n)) return 'wheels';
    if (/^(headlights|lights_|light_tint|searchlight|sirens|windows)/.test(n)) return 'lights';
    if (/^respray_int|^(interior|seat|seats|steering|doorcard)/.test(n)) return 'interior';
    if (/^respray_eng|^(engine|induction|intakes|exhaust|boost|transmission|fuel_tank|sprocket)/.test(n)) return 'engine';
    if (/^respray_|^(livery|sticker|badges|plaques|plate_|dirt|flag|sign_mesh)/.test(n)) return 'finish';
    return 'body';
  }
  // covered elsewhere, so not listed twice in the categories: head and tail light tint and rim lights (the Lights & glass
  // card, which works on any car), engine, boost and transmission (Tuning → Upgrades). The classic list keeps them.
  const MX_DUP = new Set(['light_tint_front', 'light_tint_rear', 'lights_rims', 'engine', 'boost', 'transmission']);
  const MX_RENAME = {respray_wheel_brake_caliper: 'Brake caliper color', truckbed_accessories: 'Truck bed accessories'};
  const mxLabel = (name, label, mode) => (mode !== 'classic' && MX_RENAME[name] || label).replace(/Tyre/g, 'Tire').replace(/tyre/g, 'tire');
  function viewMods() {
    const s = slot(), G = S.garage[s.file];
    if (!S.donors) loadDonors();
    if (!G) { loadGarage(s.file); return `<div class="page">${pageHead('Leonida Customs', 'purple')}<p class="muted"><span class="spin"></span> Reading the garage…</p></div>`; }
    if (!M3()) { m3Load(); return `<div class="page">${pageHead('Leonida Customs', 'purple', 'Swap rims, tyres, bumpers and more from any car onto yours, and see it in 3D first.')}
      ${M3MSG ? `<div class="note red">${esc(M3MSG)}</div><button class="btn" data-act="m3-retry">Try again</button>` : '<p class="muted"><span class="spin"></span> Loading every car’s parts from the 3D models (about 24 MB, once per start)…</p>'}</div>`; }
    const C = M3().ready(), X = S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true};
    const cars = [...(G.vehicles || []).filter(v => v.key && v.partsEdit), ...pendingCars(s.file)];   // + cars picked, not in the save yet
    const v = cars.find(c => c.key === X.key) || cars[0];
    if (!v) return `<div class="page">${pageHead('Leonida Customs', 'purple')}<p class="empty">No car parked in a garage spot with a record of its own. Park one and save first.</p></div>`;
    X.key = v.key;
    const d = draft(s.file).garage, gv = C.garage[v.model];
    const carRow = cars.map(c => `<button class="car mini ${c.key === v.key ? 'sel' : ''}${c.virtual ? ' new' : ''}" data-act="mx-car" data-key="${esc(c.key)}" title="${esc(c.label)}"><div class="pic" ${carPic(G, c.model)}></div><div class="nm">${esc(c.appName || c.label)}</div>${c.virtual ? `<span class="badge green">${slot()?.workbench ? 'building' : 'adding on save'}</span>` : ''}${Object.keys(d.swap[c.key] || {}).length || Object.keys(d.mods[c.key] || {}).length ? '<span class="badge yellow">edited</span>' : ''}</button>`).join('');
    const {own, more} = mxSlots(v);
    const slotRow = sl => { const now = mxNow(s.file, v, sl), edited = now.how === 'swap' || now.how === 'mod';
      return `<button class="slotrow ${X.slot === sl.hash ? 'on' : ''}" data-act="mx-slot" data-slot="${sl.hash}"><span class="sl">${esc(sl.label)}</span>
        <span class="cur ${edited ? 'edited' : ''}">${esc(mxName(now.part, v.model))}${now.foreign ? ' <span class="badge orange">another car’s</span>' : ''}</span></button>${X.slot === sl.hash && browser ? `<div class="mx-inline">${browser}</div>` : ''}`; };
    let browser = '';
    const sl = X.slot && C.slots[X.slot];
    if (sl) {
      const now = mxNow(s.file, v, sl), q = X.q.trim().toLowerCase();
      const engineOpts = new Set((G.mods?.models?.[v.model] || []).find(x => x.hash === sl.hash || x.slot === sl.name)?.options || []);
      let list = sl.parts.filter(p => (!X.only3d || p.pieces) && (!q || p.modelName.toLowerCase().includes(q) || p.part.includes(q) || (NOTE(p.part)?.label || '').toLowerCase().includes(q)));
      const seen = new Set(); list = list.filter(p => !seen.has(p.part) && seen.add(p.part));
      if (['rims', 'rims_rear'].includes(sl.name)) rimSizes();
      if (sl.name === 'rims' && isDually(v.model) && X.dually !== false) list = list.filter(p => duallyRim(p.part));
      // RIM TYPE (Save Garage 1.56's rim groups: the shop's own sections, donk, off-road, lowrider…)
      const rimType = p => rimTypeOf(G, p);
      let typeRow = '';
      if (['rims', 'rims_rear'].includes(sl.name)) {
        const cnt = {}; for (const p of list) cnt[rimType(p.part)] = (cnt[rimType(p.part)] || 0) + 1;
        if (X.rimType && !cnt[X.rimType]) X.rimType = '';
        typeRow = `<div class="acsubs" style="margin:0 0 10px"><button class="acsub${!X.rimType ? ' on' : ''}" data-act="mx-rimtype" data-t="">All types <span>${nf.format(list.length)}</span></button>${RIM_TYPES.filter(([k]) => cnt[k]).map(([k, l]) => `<button class="acsub${X.rimType === k ? ' on' : ''}" data-act="mx-rimtype" data-t="${k}">${esc(l)} <span>${nf.format(cnt[k])}</span></button>`).join('')}</div>`;
        if (X.rimType) list = list.filter(p => rimType(p.part) === X.rimType);
      }
      const pctOf = w => (RIMSZ?.rim?.[w]?.r ?? 0);
      if (X.big && ['rims', 'rims_rear'].includes(sl.name)) list.sort((a, b) => (pctOf(b.part) >= .97 ? 0 : pctOf(b.part)) - (pctOf(a.part) >= .97 ? 0 : pctOf(a.part)));
      else list.sort((a, b) => (b.model === v.model) - (a.model === v.model) || a.modelName.localeCompare(b.modelName));
      const shown = list.slice(0, X.n);
      // FROM YOUR CARS (Predatuh): this slot's part on every other car in the save, to put on this one with “Use this”
      const mineBy = new Map();
      for (const c of G.vehicles || []) {
        if (c.key === v.key) continue;
        for (const w of c.partWords || c.mods?.words || []) {
          const h = C.garage[c.model]?.mods[w]?.slot ?? (C.byPart[w] || [])[0]?.slot;
          if (h !== sl.hash) continue;
          const e = mineBy.get(w) || {part: w, model: c.model, cars: []}; if (!e.cars.includes(c.label)) e.cars.push(c.label); mineBy.set(w, e);
        }
      }
      const mine = [...mineBy.values()];
      // cars with no part in this slot: their wheels (or this part) come with the model itself, so there's nothing to take
      const builtIn = (G.vehicles || []).filter(c => c.key !== v.key && (c.partWords || c.mods?.words || []).length && ![...mineBy.values()].some(e => e.cars.includes(c.label))).map(c => c.label);
      const WH = {impound: 'impound', storage: 'storage', exclusive: 'story spot'};
      const noRec = (G.vehicles || []).filter(c => c.key !== v.key && !(c.partWords || c.mods?.words || []).length).map(c => `${c.label}${WH[c.where] ? ' (' + WH[c.where] + ')' : ''}`);
      const ownHas = !!(gv && Object.values(gv.mods || {}).some(m => m.slot === sl.hash));
      browser = `<div class="card tube cyan mx-browser"><div class="row"><h3 style="margin:0">${esc(sl.label)} <span class="muted small">${nf.format(list.length)} parts · now: ${esc(mxName(now.part, v.model))}</span></h3><button class="btn small" data-act="mx-close" style="margin-left:auto">Close ✕</button></div>
        <div class="row" style="margin:10px 0"><input type="text" id="mx-q" value="${esc(X.q)}" placeholder="Search a car (e.g. Sandking, Bison, Infernus)" style="flex:1">
          <label class="check"><input type="checkbox" data-act="mx-only3d" ${X.only3d ? 'checked' : ''}> Only parts with a 3D model</label>
          ${['rims', 'rims_rear'].includes(sl.name) ? `<label class="check"><input type="checkbox" data-act="mx-big" ${X.big ? 'checked' : ''}> Biggest rims first</label>` : ''}
          ${sl.name === 'rims' && isDually(v.model) ? `<label class="check"><input type="checkbox" data-act="mx-dually" ${X.dually !== false ? 'checked' : ''}> Only rims for all 6 wheels</label>` : ''}
          ${['rims', 'tyres'].includes(sl.name) && C.slotByName[sl.name + '_rear'] ? `<label class="check"><input type="checkbox" data-act="mx-rear" ${S.mxRear !== false ? 'checked' : ''}> Front and rear (takes out a separate rear ${sl.name === 'rims' ? 'rim' : 'tyre'})</label>` : ''}</div>
        ${sl.name === 'rims' && isDually(v.model) ? `<div class="note yellow small">Your ${esc(v.label)} is a <b>dually</b> (doubled rear wheels). Only rims that come in a dually version go on all six wheels; any other rim changes the front wheels only, which is why the back can keep its old wheels. ${X.dually !== false ? 'Showing just those (14 in the game) under Every car’s parts.' : ''}</div>` : ''}
        ${['rims', 'rims_rear'].includes(sl.name) ? `<p class="muted small" style="margin:-4px 0 10px"><b>Rough estimates.</b> “Fills ≈84%” is how much of the tire’s height the rim takes and “≈24 in” its size on your ${esc(v.label)} at its Rim size and Wheel size now (rim ${esc(String(tnNow(s.file, v, 'rim').F))}, wheel ${esc(tnTxt('wheel', tnNow(s.file, v, 'wheel').F))}; change them on Tuning). From the 3D models and a guess for each size step: the game’s own numbers aren’t known, so they can be off by a few inches.</p>` : ''}
        ${typeof typeRow === 'string' ? typeRow : ''}
        ${X.prev ? `<div class="note cyan small">Previewing <b>${esc(mxName(X.prev, v.model))}</b> on your ${esc(v.label)}. <button class="btn small primary lit" data-act="mx-use" data-part="${X.prev}">Use this</button> <button class="btn small" data-act="mx-unprev">Stop preview</button></div>` : ''}
        ${sl.name === 'rims_rear' ? `<div class="note green small"><b>Staggered wheels:</b> this is the back wheels only. Pick the front rim under Rims with “Front and rear” unticked, then the back one here. <span class="badge green">works on any car</span> (tested on a PS5 on 13 cars, Dec 11). Only the game’s rear-only rims (the ones the cars with a separate back rim came with) can go on the back, so the list is shorter than Rims. A rear rim with a higher “Fills” share looks bigger than the front: the wheel size is one for the whole car.</div>` : ''}
        ${sl.name === 'tyres_rear' ? `<div class="note ${ownHas ? 'cyan' : 'yellow'} small"><b>Rear tires:</b> the back wheels only. Pick the front tire under Tires with “Front and rear” unticked, then the back one here.${ownHas ? '' : ` Your ${esc(v.label)} doesn’t come with a rear-only tire, and the game ignores one put on it (tested on a PS5, Dec 11).`}</div>` : ''}
        ${!ownHas && ['rims', 'tyres'].includes(sl.name) ? `<div class="note yellow small">Your ${esc(v.label)}’s ${sl.name === 'rims' ? 'wheels are' : 'tyres are'} built into the model: the game offers no ${sl.name} for it. A ${sl.name === 'rims' ? 'rim' : 'tyre'} from another car is added on top and may not show in the game. Experimental: try it on a backup.</div>` : ''}
        ${builtIn.length && ['rims', 'tyres'].includes(sl.name) ? `<p class="muted small">Not listed under From your cars: ${esc(builtIn.join(', '))}. Their ${sl.name === 'rims' ? 'wheels' : 'tyres'} come with the model itself (no part in the save), so there’s nothing to copy. Their shop ${sl.name} are under Every car’s parts.</p>` : ''}
        ${mine.length ? `<div class="mo-sec">From your cars</div><div class="mx-parts" style="margin-bottom:10px">${mine.map(p => `<button class="mxp ${p.part === now.part ? 'cur' : ''} ${p.part === X.prev ? 'prev' : ''}" data-act="mx-prev" data-part="${p.part}">
            ${mxPic(p.part, p.model)}<b>${esc(NOTE(p.part)?.label || (p.cars.length > 1 ? `Same part on ${p.cars.length} of your cars` : p.cars[0] + '’s'))}</b><span class="muted small">on your ${esc(p.cars.join(', your '))}${p.model === v.model ? ' · <span class="badge green">fits this model</span>' : ''}${sizeBadge(p.part, v.model, sl.name, tnSizes(s.file, v))}${p.cars.length > 2 && ['rims', 'tyres'].includes(sl.name) ? ' · likely the game’s standard part: on most of these the wheels you see come with the model' : ''}</span><code class="small">${p.part}</code></button>`).join('')}</div>
        ${noRec.length ? `<p class="muted small">Not here: ${esc(noRec.join(', '))}. A car in the impound, in storage or in a story spot has no parts record in the save; park it in a garage spot in the game and save to use its parts.</p>` : ''}<div class="mo-sec">Every car’s parts</div>` : ''}
        <div class="mx-parts">
          <button class="mxp ${!now.part ? 'cur' : ''}" data-act="mx-none"><b>Nothing</b><span class="muted small">take the part off</span></button>
          ${shown.map(p => `<button class="mxp ${p.part === now.part ? 'cur' : ''} ${p.part === X.prev ? 'prev' : ''}" data-act="mx-prev" data-part="${p.part}">
            ${mxPic(p.part, p.model)}<b>${esc(NOTE(p.part)?.label || shopName(p.part) || p.modelName)}</b>${shopName(p.part) && !NOTE(p.part)?.label ? `<span class="muted small">${esc(p.modelName)}</span>` : ''}<span class="muted small">${p.model === v.model ? '<span class="badge green">fits this model</span>' : `from the ${esc(p.modelName)}`}${engineOpts.has(p.part) ? ' · <span class="badge green">in this car’s shop</span>' : ''}${sizeBadge(p.part, v.model, sl.name, tnSizes(s.file, v))}</span>
            <code class="small">${p.part}</code>${p.pieces ? '' : '<span class="badge">no 3D</span>'}</button>`).join('')}
        </div>${list.length > shown.length ? `<div class="row" style="margin-top:10px"><button class="btn small" data-act="mx-more">Show ${Math.min(60, list.length - shown.length)} more</button></div>` : ''}
        <p class="muted small" style="margin-top:8px">Click a part to see it on the car. “Use this” puts it in your edits. A part from another model sits where it sits on that car (a bumper may float, as in the game); wheels go on this car’s hubs.</p></div>`;
    }
    const shopX = !sl && X.shop && shopSlots(s.file, v).find(x => x.slot === X.shop);
    if (shopX && shopX.slot === 'plate_front_rear' && (G.mods?.plates && Object.keys(G.mods.plates).length)) {   // 1.2.2: the 94 plate designs as pictures
      browser = `<div class="card tube cyan mx-browser"><div class="row"><h3 style="margin:0">Plate design</h3><button class="btn small" data-act="mx-close" style="margin-left:auto">Close ✕</button></div>${cxPlateGrid(s.file, G, v, d, true)}</div>`;
    } else if (shopX) {
      const now = shopNow(s.file, v, shopX), size = shopX.slot === 'wheel_rim_size';
      let opts = [...shopX.options];
      if (size) opts.sort((a, b) => sizeNum(a) - sizeNum(b));
      const pics = opts.some(p => M3S?.picModel?.(p, v.model));
      const tile = p => `<button class="${pics ? 'mxp' : 'shopchip'} ${p === now.part ? 'cur' : ''}" data-act="mx-shop-use" data-part="${p || ''}">${pics && p ? mxPic(p, v.model) : ''}<b>${esc(p ? (size ? `Size ${sizeNum(p)}` : p === '46439b70' ? 'Clears (Black 10%)' : shopName(p) || p) : (shopX.nullable ? 'Stock (nothing)' : 'Stock'))}</b>${p && shopX.stock.includes(p) ? '<span class="badge green">stock</span>' : ''}${size && p === SIZE_MAX ? '<span class="badge pink">biggest</span>' : ''}</button>`;
      browser = `<div class="card tube cyan mx-browser"><div class="row"><h3 style="margin:0">${esc(shopX.label)} <span class="muted small">${nf.format(opts.length)} options · now: ${esc(now.part ? (size ? `Size ${sizeNum(now.part)}` : shopName(now.part) || now.part) : 'stock')}</span></h3><button class="btn small" data-act="mx-close" style="margin-left:auto">Close ✕</button></div>
        ${size ? `<p class="muted small" style="margin:8px 0">The shop’s “Sizing” list: 1 is the smallest wheel, 27 the biggest. A car keeps one size; picking one here takes the car’s other size out${now.two ? ' (this car has two right now, which is why its wheels may not change)' : ''}. The max-rim kits under Wheels &amp; stacking kits set size 27 on their own.</p>` : '<p class="muted small" style="margin:8px 0">The mod shop’s own list for this car. It goes in the shop’s way, as if bought.</p>'}
        <div class="${pics ? 'mx-parts' : 'shopchips'}">${shopX.nullable && !size ? tile(null) : ''}${opts.map(tile).join('')}</div></div>`;
    }
    // MOD SHOP LIST (1.2.6, Dec 15, Tanner: "clicking tail light tint ... moves the entire part menu away and puts it all the
    // way at the top ... make it just open the menu right here", "not so many double options", "remove the wheel size
    // option from that list so people have to use the slider", "put a button that has the categories ... one button
    // that says Classic All Parts list"). A slot's parts now open right under its row (mx-inline), the list is split
    // into categories (MX_CATS, mxCatOf) with the cards that belong to each, and the shop slots another card or Tuning
    // already covers are left out of the categories (MX_DUP). Classic all parts = the old one long list (opening in place
    // too, and without the Sizing list: Rim size and Wheel size are Tuning sliders).
    if (S.mxCat == null) { try { S.mxCat = localStorage.getItem('ple-mxcat') || 'wheels'; } catch { S.mxCat = 'wheels'; } }
    const mxMode = MX_CATS.some(([k]) => k === S.mxCat) || S.mxCat === 'classic' ? S.mxCat : 'wheels';
    const shopL = shopSlots(s.file, v).filter(x => x.slot !== 'wheel_rim_size');
    const inl = open => open && browser ? `<div class="mx-inline">${browser}</div>` : '';
    const shopRow = x => { const now = shopNow(s.file, v, x);
      return `<button class="slotrow ${X.shop === x.slot ? 'on' : ''}" data-act="mx-shop" data-slot="${esc(x.slot)}"><span class="sl">${esc(mxLabel(x.slot, x.label, mxMode))}</span><span class="cur ${now.edited ? 'edited' : ''}">${esc(now.part ? shopName(now.part) || now.part : x.nullable ? 'Stock (nothing)' : 'Stock')}${now.two ? ' <span class="badge orange">2 sizes</span>' : ''}</span></button>${inl(X.shop === x.slot)}`; };
    const cardTune = () => `<div class="card" style="margin:14px 0 0;padding:14px"><h4 style="margin:0 0 6px">Ride height, stance &amp; performance</h4>
            <p class="muted small" style="margin:0 0 8px">Rim size, wheel size (past 27 too), offset, camber, tires, lifts and drops are sliders on the Tuning page, with the game’s own setups.</p>
            <a class="btn small primary lit" href="#/tune">Open Tuning →</a>
            ${(() => { const W = wheelMax(); return `<label class="check small" style="display:flex;gap:8px;align-items:center;margin:10px 0 0"><input type="checkbox" data-act="wmax-on" ${W.on ? 'checked' : ''}> Always biggest rim: any new rim I pick goes on at the biggest size (with the thin mud tire if that option is ticked, otherwise the thin street tire)</label>`; })()}</div>`;
    const cardRimCol = () => `${(() => { const G2 = S.garage[s.file], others = (G2?.vehicles || []).filter(c => c.key !== v.key && rimColourOf(c.partWords || c.mods?.words || []).length >= 6 && !RIMC_CHROME.every(w => (c.partWords || c.mods?.words || []).includes(w)));
            const cur = d.swap[v.key]?.rimcol, now = rimColourOf(v.partWords || v.mods?.words || []);
            const nowTxt = !now.length ? 'none (the game’s default)' : RIMC_CHROME.every(w => now.includes(w)) ? 'chrome' : RIMC.ladybug.add.every(w => now.includes(w)) ? 'ladybug red' : 'a shop colour';
            return `<div class="card" style="margin:14px 0 0;padding:14px"><h4 style="margin:0 0 6px">Rim colour <span class="badge yellow">experimental</span></h4>
            <select data-act="mx-rimcol" data-key="${esc(v.key)}" style="width:100%"><option value="">${cur ? 'Leave it as it is now' : 'As it is now'}</option>
              ${Object.entries(RIMC).map(([k, x]) => `<option value="${k}" ${cur?.name === x.label ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}
              ${others.map(c => `<option value="${esc(c.key)}" ${cur?.name === 'Same as your ' + c.label ? 'selected' : ''}>Same as your ${esc(c.label)}${c.plate ? ' (' + esc(c.plate.replace(/\s+/g, ' ')) + ')' : ''}</option>`).join('')}</select>
            <p class="muted small" style="margin:6px 0 0">Now: ${esc(nowTxt)}. The colour stays when you change rims. Chrome is the factory finish many cars are born with; the shops can’t paint it.</p></div>`; })()}`;
    const cardEngine = () => `${(() => { const fam = engineFam(s.file, v), now = engineNow(s.file, v), L = ENGINE_FAM[fam];
            if (NO_ENGINE.includes(v.model) && !now) return `<div class="card" style="margin:14px 0 0;padding:14px"><h4 style="margin:0 0 6px">Engine upgrade</h4><p class="muted small" style="margin:0">Scooters don’t get any faster from engine upgrades (tested on a PS5 on the Fan-E, the mobility scooter and the Nimbe), so there’s no option here.</p></div>`;
            return `<div class="card" style="margin:14px 0 0;padding:14px"><h4 style="margin:0 0 6px">Engine upgrade <span class="badge yellow">experimental</span></h4>
            <select data-act="mx-engine" data-key="${esc(v.key)}" style="width:100%"><option value="">No engine upgrade</option>${L.map(([w], i) => `<option value="${w}" ${now === w ? 'selected' : ''}>Stage ${i + 1}</option>`).join('')}${now && !L.some(([w]) => w === now) ? `<option value="${now}" selected>Another engine type’s upgrade</option>` : ''}</select>
            <p class="muted small" style="margin:6px 0 0">Works on cars and trucks, even ones whose shop doesn’t sell engine upgrades (PS5, Dec 11: Raiden 12.0 s → 11.3 s, Sandking XT about a second faster). It upgrades the car’s own engine: the sound stays the same. For a full sleeper, add turbo and transmission in Garage → this car → Performance.</p></div>`; })()}`;
    const cardLights = () => `<div class="card" style="margin:14px 0 0;padding:14px"><h4 style="margin:0 0 6px">Lights &amp; glass <span class="badge yellow">experimental</span></h4>
            ${Object.entries(LIGHTS).filter(([, L]) => !L.only || L.only.includes(v.model)).map(([k, L]) => { const now = lightNow(s.file, v, k);
              return `<label class="small" style="display:block;margin:8px 0 4px">${esc(L.label)}</label><select data-act="mx-light" data-kind="${k}" data-key="${esc(v.key)}" style="width:100%"><option value="">${esc(L.none)}</option>${L.list.map(([w, n]) => `<option value="${w}" ${now === w ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`; }).join('')}
            <p class="muted small" style="margin:6px 0 0">Headlights, sun strip and rim lights work on any car (tested on a PS5 on 11 cars, Dec 11), including cars whose shop doesn’t sell them. <b>Clears</b> under Tail lights turns red tail lights clear on any car (tested on a PS5, Dec 15). Tail light tint is sold on 45 models${(S.garage[s.file]?.mods?.models?.[v.model] || []).some(x => x.slot === 'light_tint_rear') ? ', this one included' : ': on this one it’s untested, put on the same way as headlight tint'}. Whips show on pickups only: on other cars they end up between the front seats.</p></div>`;
    const cardRemove = () => `${(() => { const R = mxRemovable(s.file, v), named = R.list.filter(x => x.kind === 'part' || x.kind === 'lights' || x.kind === 'police' || x.kind === 'unnamed'), unknown = R.list.filter(x => x.kind === 'unknown');
            const row = x => `<div class="mx-rm"><span class="mx-rm-pic">${x.kind === 'unknown' ? '' : mxPic(x.w, v.model)}</span><span class="mx-rm-txt"><b>${esc(x.label)}</b><span class="muted small">${esc(x.name)}</span><code class="small">${x.w}</code></span><button class="btn small danger" data-act="mx-rm" data-w="${x.w}" data-label="${esc(x.label)}" data-name="${esc(x.name)}">Remove</button></div>`;
            return `<div class="card" style="margin:14px 0 0;padding:14px"><h4 style="margin:0 0 6px">Remove parts <span class="badge yellow">experimental</span></h4>
            <p class="muted small" style="margin:0 0 8px">Everything on this car that can come off, including parts the slot list above can’t show, like a police roof light bar. Removing takes it out of the car when you save.</p>
            <div class="mx-rms">${named.map(row).join('') || '<p class="muted small">Nothing to remove.</p>'}</div>
            ${unknown.length ? `<details style="margin-top:8px"><summary class="muted small">${unknown.length} police-only part${unknown.length === 1 ? '' : 's'} with no 3D model (what each does in the game isn’t known: remove one at a time to find, for example, a searchlight)</summary><div class="mx-rms">${unknown.map(row).join('')}</div></details>` : ''}
            ${R.removed.length ? `<div class="mo-sec" style="margin-top:10px">Coming off when you save</div><div class="mx-rms">${R.removed.map(x => `<div class="mx-rm"><span class="mx-rm-txt"><b>${esc(x.label)}</b><span class="muted small">${esc(x.name)}</span><code class="small">${x.w}</code></span><button class="btn small" data-act="mx-unrm" data-w="${x.w}">Put back</button></div>`).join('')}</div>` : ''}</div>`; })()}`;
    const moreRows = list => list.length ? `<details ${X.slot && list.some(x => x.hash === X.slot) ? 'open' : ''}><summary class="muted small" style="margin-top:10px">More slots any car can try</summary>${list.map(slotRow).join('')}</details>` : '';
    const mxClassic = () => `${own.map(slotRow).join('')}
          ${moreRows(more)}
          ${shopL.length ? `<div class="mo-sec" style="margin-top:12px">Shop options <span class="muted small">(plates, finishes, colors)</span></div>${shopL.map(shopRow).join('')}` : ''}
          ${cardTune()}${cardRimCol()}${cardEngine()}${cardLights()}${cardRemove()}`;
    const inCat = (name, c) => mxCatOf(name) === c && !MX_DUP.has(name);
    const catItems = c => ({own: own.filter(x => inCat(x.name, c)), more: more.filter(x => inCat(x.name, c)), shop: shopL.filter(x => inCat(x.slot, c))});
    const catCount = c => { const z = catItems(c); return z.own.length + z.shop.length + (c === 'lights' ? Object.entries(LIGHTS).filter(([, L]) => !L.only || L.only.includes(v.model)).length : 0); };
    const mxCatBar = `<div class="mx-cats">${MX_CATS.map(([k, l]) => { const n = k === 'remove' ? null : catCount(k); return `<button class="mx-cat${mxMode === k ? ' on' : ''}" data-act="mx-cat" data-c="${k}">${esc(l)}${n ? ` <span>${n}</span>` : ''}</button>`; }).join('')}
      <button class="mx-cat classic${mxMode === 'classic' ? ' on' : ''}" data-act="mx-cat" data-c="classic">Classic all parts list</button></div>`;
    const mxCatView = () => {
      if (mxMode === 'remove') return cardRemove();
      const z = catItems(mxMode), rows = z.own.map(slotRow).join('') + z.shop.map(shopRow).join('') + moreRows(z.more);
      const extra = mxMode === 'wheels' ? cardTune() + cardRimCol()
        : mxMode === 'lights' ? cardLights()
        : mxMode === 'engine' ? `<div class="card" style="margin:14px 0 0;padding:14px"><h4 style="margin:0 0 6px">Engine, turbo &amp; transmission</h4><p class="muted small" style="margin:0 0 8px">Engine stages, turbo or supercharger, transmission and roll coal are on Tuning → Upgrades, with the car’s stats.</p><button class="btn small primary lit" data-act="mx-go-up">Open Tuning → Upgrades</button></div>`
        : mxMode === 'finish' ? `<p class="muted small" style="margin:12px 0 0">Paint finish, full carbon, bulletproof, police gear and presets are under <b>More for your ${esc(v.appName || v.label)}</b> below.</p>`
        : '';
      return (rows || '<p class="muted small" style="margin:10px 0">Nothing in this group for this car.</p>') + extra;
    };
    const sw = Object.entries(d.swap[v.key] || {}), md = Object.entries(d.mods[v.key] || {});
    return `<div class="page">${pageHead('Leonida Customs', 'purple', 'Swap rims, tyres, bumpers and more from any car onto yours, and see it in 3D before you save.')}
      <div class="note yellow small"><b>Experimental.</b> Parts from other models aren’t tested on a PS5 yet. Try it on a backup.</div>
      <div class="cars mini-row">${carRow}</div>
      <div class="mx-grid${pin3d() ? ' pin' : ''}">
        <div class="card tube purple mx-stage"><div class="m3-wrap"><div id="m3-slot" class="m3-slot"></div>${M3_WARN}</div>
          <div class="row" style="margin-top:8px"><button class="btn small" data-act="m3-reset">Reset view</button><label class="check small" title="The 3D view stays on screen while you scroll the menus"><input type="checkbox" data-act="pin3d" ${pin3d() ? 'checked' : ''}> Keep 3D in view</label><span class="muted small" id="m3-msg">${esc(M3MSG)}</span></div></div>
        <div class="mx-col"><div class="card tube purple mx-slots"><div class="row" style="margin-bottom:8px"><h3 style="margin:0">${esc(v.label)}${gv ? '' : ' <span class="badge red">no 3D model of this car</span>'}</h3><button class="btn small" data-act="mb-save" data-key="${esc(v.key)}" ${v.virtual ? 'hidden' : ''} style="margin-left:auto">Save as My Build</button></div>
          ${mxCatBar}
          ${mxMode === 'classic' || mxMode === 'body' ? cfgRow(s.file, v) : ''}
          ${mxMode === 'classic' ? mxClassic() : mxCatView()}
          ${d.reset[v.key] ? `<div class="note green small" style="margin-top:12px"><b>Reset to stock</b> when you save: every part back to a stock ${esc(v.label)}, copied and swapped parts out. Changes you make here now go on top.</div>` : ''}
          <div class="row" style="margin-top:12px">${sw.length || md.length ? `<span class="muted small">${sw.length + md.length} change${sw.length + md.length === 1 ? '' : 's'} on this car</span>` : ''}
            ${d.reset[v.key] || v.virtual ? '' : `<button class="btn small danger" data-act="car-reset" data-key="${esc(v.key)}" ${stockOf(v.model) ? '' : 'disabled title="No stock build of this model is known"'}>Reset car to stock</button>`}
            ${sw.length || md.length || d.reset[v.key] ? `<button class="btn small" data-act="mx-undo-car" style="margin-left:auto">Undo this car’s changes</button><a class="btn small primary lit" href="#/save">Save & download →</a>` : ''}</div></div>
        ${v.virtual ? '' : cxCards(s.file, G, v, d, true)}
        ${cxBulkPlates(s.file, G, d)}</div>
      </div></div>`;
  }
  // KEEP 3D IN VIEW (Dec 14, Tanner: "menus on the sides and the model in the middle and the viewer scrolls with the page to
  // always see what youre doing"): Mod shop and Tuning pin the 3D view (and Tuning's numbers) beside the menus while the
  // page scrolls. On by default; the switch under the view turns it off (this PC's browser storage)
  const pin3d = () => { try { return localStorage.getItem('ple-pin3d') !== '0'; } catch { return true; } };
  // 3D WARNING (Dec 12): over every 3D view, fading in and out in red: the 3D models aren't the game's (ride height, wheel
  // size past the game's levels, offsets and the like aren't shown as the game shows them)
  const M3_WARN = '<div class="m3-warn" aria-hidden="true">3D VIEW IS NOT AN ACCURATE REPRESENTATION OF HOW THE CAR WILL APPEAR IN GAME</div>';
  // the 3D viewer: one host kept across renders, put into the page's #m3-slot after each render, and the car redrawn
  // when what it shows changed
  function m3Attach() {
    const at = document.getElementById('m3-slot');
    if (!at || !M3()) return;
    if (!M3HOST) { M3HOST = document.createElement('div'); M3HOST.className = 'm3-host'; }
    if (M3HOST.parentNode !== at) at.appendChild(M3HOST);
    if (!M3V) { try { M3V = new (M3().Mod3D)(M3HOST); } catch (e) { M3MSG = '3D doesn’t work here: ' + e.message; return; } }
    M3V.view.resize?.();
    m3Draw();
  }
  // FITMENT RIG (Dec 14): the Tuning page's numbers for the 3D view (ple/fitrig.js): ride height, camber and offset per
  // axle, and the Wheel / Rim Size slider as rim steps from the game's default (7) and how much bigger the wheel is past 27
  function m3Fit(file, v) {
    const n = f => { try { return tnNow(file, v, f) || {}; } catch { return {}; } };
    const H = n('height'), C = n('camber'), P = n('spacing'), Rm = n('rim'), Wh = n('wheel');
    const ax = k => {
      const N = Rm[k] == null ? RIM_EST.base : Rm[k], W = Math.max(-15, Math.min(15, +Wh[k] || 0));
      return {ride: +H[k] || 0, camber: +C[k] || 0, spacing: +P[k] || 0, rimSteps: N - RIM_EST.base, grow: +(1 + RIM_EST.perWheel * W).toFixed(4)};
    };
    return {f: ax('F'), r: ax('R')};
  }
  // PAINT FINISH IN 3D (1.2.2, Tanner: "have the car change to the finish the use chooses"): the 3D car's paint (the
  // materials the viewer marks sgPaint, a clear-coated MeshPhysicalMaterial) set to look like the finish picked in the
  // Mod shop, else the car's own: color shifts as a thin film (three.js iridescence, the film thickness from the game's
  // number), chrome and brushed metal as metal, matte and satin rougher, metallic and glitter shinier. A look, not the
  // game's own shader. Carbon isn't drawn: in these 3D files the hood, roof and trim are one piece with the body.
  function cxFinishLook(G, it) {
    const f = it && (G?.paintFinishes?.items || []).find(x => x.item === it);
    if (!f) return null;
    const n = String(f.name || '').toLowerCase(), met = /metallic/.test(n);
    if (f.shift) return {p: {metalness: 0.55, roughness: 0.22, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.8}, range: [120, 220 + 260 * (f.film || 1.5)]};
    if (/chrome/.test(n)) return {p: {metalness: 1, roughness: 0.04, clearcoat: 1}};
    if (/brushed/.test(n)) return {p: {metalness: 1, roughness: 0.38, clearcoat: 0}};
    if (/matte/.test(n)) return {p: {metalness: met ? 0.5 : 0.05, roughness: 0.85, clearcoat: 0}};
    if (/satin/.test(n)) return {p: {metalness: met ? 0.5 : 0.15, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.4}};
    if (/pearl/.test(n)) return {p: {metalness: 0.4, roughness: 0.3, clearcoat: 1, iridescence: 0.45, iridescenceIOR: 1.5}, range: [200, 500]};
    if (/glitter|flake/.test(n)) return {p: {metalness: 0.7, roughness: 0.3, clearcoat: 1}};
    if (met) return {p: {metalness: 0.6, roughness: 0.3, clearcoat: 1}};
    if (/smooth/.test(n)) return {p: {metalness: 0.2, roughness: 0.2, clearcoat: 1}};
    if (/gloss/.test(n)) return {p: {metalness: 0.1, roughness: 0.25, clearcoat: 1}};
    return null;
  }
  function m3Finish() {
    const s = slot(), v = carOf(s?.file, S.mx?.key), root = M3V?.view?.vehicle?.root;
    if (!v || !root) return;
    const G = S.garage[s.file], it = draft(s.file).garage.finish?.[v.key] || v.paintFinish?.item || null, L = cxFinishLook(G, it), sig = v.key + '|' + it;
    if (root.userData.cxFin === sig) return;
    root.userData.cxFin = sig;
    root.traverse(o => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m?.userData?.sgPaint) continue;
        const B = m.userData.cxBase ||= {metalness: m.metalness, roughness: m.roughness, clearcoat: m.clearcoat, clearcoatRoughness: m.clearcoatRoughness,
          iridescence: m.iridescence || 0, iridescenceIOR: m.iridescenceIOR || 1.3, range: [...(m.iridescenceThicknessRange || [100, 400])]};
        const was = m.iridescence || 0;
        Object.assign(m, {metalness: B.metalness, roughness: B.roughness, clearcoat: B.clearcoat, clearcoatRoughness: B.clearcoatRoughness, iridescence: B.iridescence, iridescenceIOR: B.iridescenceIOR});
        m.iridescenceThicknessRange = [...B.range];
        if (L) { Object.assign(m, L.p); if (L.range) m.iridescenceThicknessRange = L.range; }
        if ((was > 0) !== ((m.iridescence || 0) > 0)) m.needsUpdate = true;    // the shader with or without the film
      }
    });
    M3V.view.render?.();
  }
  async function m3Draw() {
    const s = slot(), G = S.garage[s?.file], X = S.mx;
    const v = carOf(s?.file, X?.key);
    if (!v || !M3V) return;
    m3Finish();
    const C = M3().ready(), g = draft(s.file).garage, swaps = {};
    for (const [n, p] of Object.entries(g.mods[v.key] || {})) { const sl = C.slotByName[n]; if (sl) swaps[sl.hash] = p; }
    for (const [h, x] of Object.entries(g.swap[v.key] || {})) swaps[h] = x.part;
    if (X.slot && X.prev) swaps[X.slot] = X.prev;
    const fit = m3Fit(s.file, v);
    const car = {model: v.model, words: carWords(s.file, v)}, sig = JSON.stringify([car, swaps, fit]);
    if (sig === M3SIG) return;
    const keep = !!M3SIG && JSON.parse(M3SIG)[0].model === v.model;
    M3SIG = sig;
    const msg = t => { M3MSG = t; const el = document.getElementById('m3-msg'); if (el) el.textContent = t; };
    msg('Loading the car…');
    try {
      const a = await M3V.show(car, swaps, {keepView: keep, fit, onProgress: (n, t) => t && msg(`Loading the car… ${Math.round(100 * n / t)}%`)});
      if (sig !== M3SIG) return;
      m3Finish();
      // the fitment rig's sizes (rough estimate, like the badges)
      const fr = a.rig && (a.rig.lf || a.rig.rf), rr = a.rig && (a.rig.lr || a.rig.rr);
      const sz = K => K ? `${K.rimIn ? `≈${Math.round(K.rimIn)} in rim · ` : ''}≈${Math.round(K.tireIn)} in tire` : '';
      const rigTxt = fr ? `Front ${sz(fr)}${rr && Math.round(rr.tireIn) !== Math.round(fr.tireIn) || rr && Math.round(rr.rimIn || 0) !== Math.round(fr.rimIn || 0) ? ` · rear ${sz(rr)}` : ''} (rough estimate).` : '';
      msg([a.missing.length ? `${a.missing.length} part${a.missing.length === 1 ? ' has' : 's have'} no 3D model: the car is shown without ${a.missing.length === 1 ? 'it' : 'them'}.` : '', rigTxt].filter(Boolean).join(' '));
    } catch (e) { if (e.name !== 'AbortError' && sig === M3SIG) msg(e.code === 'no_model' ? 'There’s no 3D model of this car.' : 'The car couldn’t be loaded: ' + (e.message || e)); }
  }
  // RIM SIZES (Predatuh): every rim's size measured from its 3D model (ple/rimsizes.json): r = how much of its tyre's
  // height the rim fills on the car it's made for, d = its diameter there (m); tyre = each model's tyre diameter (m). The
  // game sizes the whole wheel by the car, so a rim keeps its share of the tyre: on this car it is about r x tyre.
  let RIMSZ = null, RIMSZ_WAIT = false;
  function rimSizes() {
    if (RIMSZ || RIMSZ_WAIT) return RIMSZ;
    RIMSZ_WAIT = true;
    fetch('ple/rimsizes.json').then(r => r.json()).then(j => { RIMSZ = j; render(true); }).catch(() => { RIMSZ = {rim: {}, tyre: {}}; });
    return null;
  }
  // ROUGH ESTIMATE (Dec 12), always labeled so: the game's own numbers for rim and wheel size levels aren't in any data.
  // The 3D models give each rim's share of its tyre (r) and each model's wheel diameter. On top: the car's Wheel / Rim Size
  // slider. Sizing N (1-27; 7 = the game's default) moves the rim's share by RIM_EST.perRim a step (27 = the thin-tire
  // look); past 27, wheel size W (1-15) makes the whole wheel RIM_EST.perWheel bigger a step, the rim keeping its share.
  // Both rates are guesses to tune against the game (an in-game photo next to a known size).
  const RIM_EST = {base: 7, perRim: 0.0125, perWheel: 0.04, minFill: 0.2, maxFill: 0.95};
  function rimSize(part, model, z = null) {
    const R = RIMSZ?.rim?.[part]; if (!R || R.r == null) return null;
    const tyre = RIMSZ.tyre?.[model], whole = R.r >= 0.97, F = z;
    const N = z ? z.N : RIM_EST.base, W = z ? Math.max(-15, Math.min(15, z.W || 0)) : 0;
    const fill = whole ? R.r : Math.max(RIM_EST.minFill, Math.min(RIM_EST.maxFill, R.r + (N - RIM_EST.base) * RIM_EST.perRim));
    const wheel = tyre ? tyre * (1 + RIM_EST.perWheel * W) : null;
    return {pct: Math.round(fill * 100), inch: wheel ? Math.round(fill * wheel / 0.0254) : null, wheelIn: wheel ? Math.round(wheel / 0.0254) : null, whole, fit: F != null};
  }
  const EST_TIP = 'Rough estimate, not the game’s numbers: from the 3D models and this car’s Rim size and Wheel size (Tuning). It can be off by a few inches.';
  // DUALLIES (Predatuh): trucks with doubled rear wheels (Moocher, Sandking XT, Bison 3800…) take a rim on all six wheels
  // only when the rim comes in a dually version (14 do); any other rim changes the front wheels only.
  const isDually = model => !!RIMSZ?.duallyModels?.includes(model);
  const duallyRim = part => !!RIMSZ?.dually?.includes(part);
  const sizeBadge = (part, model, slName, tn) => { if (slName !== 'rims' && slName !== 'rims_rear') return ''; const ax = tn ? (slName === 'rims_rear' ? tn.R : tn.F) : null, z = rimSize(part, model, ax);
    const fit = isDually(model) && slName === 'rims' ? (duallyRim(part) ? ' · <span class="badge green">all 6 wheels</span>' : ' · <span class="badge orange">front wheels only</span>') : '';   // a rear rim is never a front-only one
    if (!z) return fit;
    return ` · <span class="badge ${z.pct >= 80 ? 'yellow' : ''}" title="${esc(EST_TIP)}">${z.whole ? 'whole wheel' : `fills ≈${z.pct}%`}${z.inch && !z.whole ? ` · ≈${z.inch} in` : ''} · rough estimate</span>${fit}`; };

  // ALWAYS MAX RIM (Predatuh, Dec 10): a saved setting. On, every rim picked in Garage mods also puts on the max-rim setup
  // (both size parts + one tyre: the mud tyre if the car has the mud max-rim option on, otherwise the thin street tyre).
  const WMAX_KEY = 'ple-wheel-max';
  const wheelMax = () => { try { return {on: true, tyre: 'street', ...JSON.parse(localStorage.getItem(WMAX_KEY) || '{}')}; } catch { return {on: true, tyre: 'street'}; } };
  const wheelMaxSet = o => { try { localStorage.setItem(WMAX_KEY, JSON.stringify({...wheelMax(), ...o})); } catch { /* storage off */ } };
  // GAME CONFIGURATIONS (1.2.5, Dec 15, Tanner: "save garage ... has like a configuration dropdown menu to see all the
  // specific in game configs for different models"): the game's own versions of each model (its carvariations, from the
  // 3D data Save Garage exports: configurations[n].parts / implied / paint / emergency, ui/garage3d.js readGarage), as
  // Save Garage's 3D view and its "game configuration looks" list them. Picking one swaps the car's parts for that
  // configuration's (body kit, bumpers, lights, rims, tires, liveries, and any stance parts it has); Tuning picks of a
  // family the configuration doesn't set stay, the paint stays. A part swap like any other: EXPERIMENTAL.
  function cfgOf(v) { const C = M3S?.ready?.(), gv = C?.garage?.[v.model]; return gv ? Object.entries(gv.configs).filter(([, c]) => c.parts.length).map(([n, c]) => ({n, c})) : []; }
  function cfgSet(file, v, n) {
    const C = M3S?.ready?.(), gv = C?.garage?.[v.model], c = gv?.configs?.[n], g = draft(file).garage; if (!c) return;
    (g.swap[v.key] ||= {}); delete g.swap[v.key].cfg;
    for (const h of Object.keys(c.slots)) { delete g.swap[v.key][h]; const nm = C.slots[h]?.name; if (nm && g.mods[v.key]) delete g.mods[v.key][nm]; }   // Mod shop picks for its slots come off: it's the new start
    if (g.mods[v.key] && !Object.keys(g.mods[v.key]).length) delete g.mods[v.key];
    // engine, turbo and transmission stay the car's own; trackers and the non-spawnable marker never go on (engine garage.py
    // TRACKERS / OMITTED_PARTS: a game configuration can list the integrated tracker, which keeps a car out of mod shops)
    const perf = new Set([...ENGINE_WORDS, TURBO, SUPER, UPGRADE_ROWS().transmission.word, 'bcd8a25f', '3a402c7e', '499debec', '6cfddd3e', '41c9fac3']);
    const words = carWords(file, v), want = [...new Set([...c.parts, ...c.implied])].filter(w => !perf.has(w)), R = tnRev();
    const U = new Set(Object.keys(gv.mods)); for (const x of Object.values(gv.configs)) for (const w of [...x.parts, ...x.implied]) U.add(w);
    const famOf = w => R.get(w)?.[0] || (SIZE_WORDS.includes(w) ? 'rim' : null), fams = new Set(want.map(famOf).filter(Boolean));
    const tires = tnTireAll(), hasTire = want.some(w => tires.includes(w));
    const body = w => gv.mods[w]?.body || C.names?.[gv.mods[w]?.slot] === 'chassis';
    const slotOf = w => gv.mods[w]?.slot ?? (C.byPart[w] || [])[0]?.slot, its = new Set(Object.keys(c.slots));   // a part from another car in a slot the configuration fills comes off too
    const remove = words.filter(w => !want.includes(w) && !body(w) && !perf.has(w) && (U.has(w) || its.has(slotOf(w)) || fams.has(famOf(w)) || (hasTire && tires.includes(w))));
    for (const f of fams) delete g.swap[v.key]['tune:' + f];   // its own stance parts win over a Tuning pick of that family
    if (hasTire) delete g.swap[v.key]['tune:tire'];
    g.swap[v.key].cfg = {part: null, slot: 'config', label: 'Game configuration', name: `Configuration ${n}${c.emergency ? ' (police / emergency)' : ''}`, n,
      add: want.filter(w => !words.includes(w)), remove};
    saveDraft();
  }
  function cfgRow(file, v) {
    const L = cfgOf(v); if (!L.length) return '';
    const x = draft(file).garage.swap[v.key]?.cfg, closest = x ? null : M3S?.closestCfg?.(v.model, carWords(file, v)), sel = S.cfgSel?.[v.key] ?? x?.n ?? closest ?? L[0].n;
    const opt = ({n, c}) => `<option value="${esc(n)}"${String(n) === String(sel) ? ' selected' : ''}>Configuration ${esc(n)}${c.emergency ? ' · police / emergency' : ''}${x && String(x.n) === String(n) ? ' · picked' : !x && String(closest) === String(n) ? ' · closest to yours' : ''}</option>`;
    const pc = L.find(y => String(y.n) === String(sel))?.c;
    return `<div class="card cfg-card" style="margin:0 0 12px;padding:12px 14px"><div class="row" style="gap:8px;align-items:center"><h4 style="margin:0">Game configurations</h4><span class="muted small">${L.length} for this model</span><span class="badge yellow">experimental</span></div>
      <div class="row" style="gap:8px;margin-top:8px;align-items:center"><select data-act="cfg-sel" data-key="${esc(v.key)}" style="flex:1;min-width:0">${L.map(opt).join('')}</select>${pc?.paint ? `<span class="cfg-paint" title="This configuration’s own paint (yours stays)" style="background:${esc(pc.paint)}"></span>` : ''}
        <button class="btn small primary" data-act="cfg-use" data-key="${esc(v.key)}">Put it on</button>${x ? `<button class="btn small" data-act="cfg-undo" data-key="${esc(v.key)}">Undo</button>` : ''}</div>
      <p class="muted small" style="margin:8px 0 0">${x ? `<b>${esc(x.name)}</b> is on (not saved yet). ` : ''}The versions of this model the game itself spawns: each has its own body kit, bumpers, lights, rims, tires and liveries${L.some(y => y.c.emergency) ? ', and the police or emergency ones their light bars' : ''}. Putting one on swaps your car’s parts for its parts and starts the Mod shop from there; your paint and Tuning stay. The 3D view shows it.</p></div>`;
  }
  function mxUse(file, v, slHash, part) {
    mxUse0(file, v, slHash, part);
    const sl = M3().ready().slots[slHash], W = wheelMax();
    if (W.on && part && sl && (sl.name === 'rims' || sl.name === 'rims_rear')) {
      const id = addonOn(file, v, 'hugemud') ? 'hugemud' : 'hugerim', sw = draft(file).garage.swap[v.key];
      for (const o of ADDON_GROUPS.wheels) if (o !== id) { if (sw?.['addon:' + o] && !sw['addon:' + o].off) delete sw['addon:' + o]; else if (addonOn(file, v, o)) addonSet(file, v, o, false); }
      addonSet(file, v, id, true);
    }
  }
  function mxUse0(file, v, slHash, part) {
    const C = M3().ready(), sl = C.slots[slHash], g = draft(file).garage, G = S.garage[file];
    const engine = (G.mods?.models?.[v.model] || []).find(x => x.hash === slHash || x.slot === sl.name);
    const ownOk = engine && (part === null ? engine.nullable : engine.options.includes(part));
    delete (g.swap[v.key] ||= {})[slHash];
    if (ownOk) { (g.mods[v.key] ||= {})[engine.slot] = part; }
    else {
      if (g.mods[v.key]) delete g.mods[v.key][sl.name];
      const words = (v.partWords || v.mods?.words || []);
      const remove = words.filter(w => (C.byPart[w] || []).some(x => x.slot === slHash) || C.garage[v.model]?.mods[w]?.slot === slHash);
      g.swap[v.key][slHash] = {part, slot: sl.name, label: sl.label, name: part ? mxName(part, v.model) : null, remove};
    }
    // FRONT AND REAR (Predatuh): some builds keep a separate rear rim (or rear tyre) part, which a new rim leaves on the
    // back wheels; on by default, that rear part comes out too so the new one is on all four wheels.
    const rear = C.slotByName[sl.name + '_rear'];
    if (rear && ['rims', 'tyres'].includes(sl.name)) {
      delete g.swap[v.key][rear.hash];
      const words = v.partWords || v.mods?.words || [];
      const back = words.filter(w => (C.byPart[w] || []).some(x => x.slot === rear.hash) || C.garage[v.model]?.mods[w]?.slot === rear.hash);
      if (back.length && S.mxRear !== false && part !== undefined) g.swap[v.key][rear.hash] = {part: null, slot: rear.name, label: rear.label, name: null, remove: back, rearOf: sl.name};
    }
    if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
    saveDraft();
  }

  // ================================================================ WARDROBE (Predatuh)
  // Each character's outfit and saved outfits (GET /api/outfit-editor), and DRESS ONE LIKE THE OTHER: Lucia's clothes
  // are made for her body (fr1 in the game's names) and Jason's for his (mr1), so a garment can't change hands. The game
  // sells the same item for both in many cases, though: same shop name and colour ("Baseball Cap (Fern Green)"). This
  // finds each piece's twin in the other's catalogue (GET /api/garments), adds the twins they don't own to their wardrobe
  // (items add) and saves them as an outfit in an empty outfit slot (the Outfit editor's edit, EXPERIMENTAL).
  const WHO_NAME = {lucia: 'Lucia', jason: 'Jason'};
  async function loadWardrobe(file) {
    if (S.wd?.[file] || S.wdWait) return;
    S.wdWait = true;
    try {
      const [oe, gm] = await Promise.all([api('/api/outfit-editor?file=' + encodeURIComponent(file)), S.gm ? Promise.resolve(S.gm) : api('/api/garments')]);
      S.gm = gm; (S.wd ||= {})[file] = {oe};
    } catch (e) { (S.wd ||= {})[file] = {error: errText(e)}; }
    S.wdWait = false; render(true);
  }
  const wdName = s => String(s || '').replace(/,? ?(style|colour|variant) \d+/g, '').trim().toLowerCase();
  const wdBase = s => wdName(s).replace(/\s*\(.*?\)/g, '').trim();
  function wdIndex() {
    if (S.gmIdx) return S.gmIdx;
    const X = {byId: new Map(), name: {lucia: new Map(), jason: new Map()}, base: {lucia: new Map(), jason: new Map()}};
    for (const g of S.gm?.garments || []) {
      X.byId.set(g.id, g);
      if (!g.inCatalogue || g.kind !== 'clothing' || /^unnamed/i.test(g.readable || '')) continue;
      for (const w of g.who || []) {
        const n = wdName(g.readable), b = wdBase(g.readable);
        if (!X.name[w]?.has(n)) X.name[w]?.set(n, g);
        if (!X.base[w]?.has(b)) X.base[w]?.set(b, []); X.base[w]?.get(b)?.push(g);
      }
    }
    return S.gmIdx = X;
  }
  // a piece's twin for the other character: {kind: 'exact'|'colour'|'none', g, options}
  function wdTwin(label, to) {
    const X = wdIndex();
    if (!label || /^unnamed/i.test(label)) return {kind: 'none', options: []};
    const ex = X.name[to].get(wdName(label));
    if (ex) return {kind: 'exact', g: ex, options: [ex]};
    const opts = X.base[to].get(wdBase(label)) || [];
    return opts.length ? {kind: 'colour', g: opts[0], options: opts} : {kind: 'none', options: []};
  }
  const otherOf = w => w === 'lucia' ? 'jason' : 'lucia';
  function viewWardrobe() {
    const s = slot(), W = S.wd?.[s.file];
    if (!W) { loadWardrobe(s.file); return `<div class="page">${pageHead('Wardrobe', 'pink')}<p class="muted"><span class="spin"></span> Reading the wardrobe…</p></div>`; }
    if (W.error) return `<div class="page">${pageHead('Wardrobe', 'pink')}<div class="note red">${esc(W.error)}</div></div>`;
    const C = Object.fromEntries((W.oe.characters || []).map(c => [c.key, c]));
    const X = S.wx ||= {from: 'lucia', src: 'current', pick: {}, slot: null};
    const to = otherOf(X.from), F = C[X.from], T = C[to];
    if (!F || !T) return `<div class="page">${pageHead('Wardrobe', 'pink')}<p class="empty">This save’s outfits can’t be read.</p></div>`;
    const srcs = [['current', `What ${WHO_NAME[X.from]} is wearing now`], ...(F.slots || []).filter(x => !x.empty && x.kits?.length).map(x => [x.slot, `Saved outfit: ${x.labelName || 'Outfit'} (${x.kits.length} pieces)`])];
    if (!srcs.some(([k]) => k === X.src)) X.src = 'current';
    const kits = X.src === 'current' ? (F.current?.kits || []) : ((F.slots || []).find(x => x.slot === X.src)?.kits || []).map(k => ({...k, label: wdIndex().byId.get(k.id || k[0])?.readable || k.label}));
    const owned = new Set(T.owned || []);
    const rows = kits.map((k, i) => {
      const id = k.id || k[0], label = k.label || wdIndex().byId.get(id)?.readable || id, tw = wdTwin(label, to);
      const pick = X.pick[i] !== undefined ? X.pick[i] : X.force && !tw.g ? id : tw.g?.id || null;
      const mine = `<option value="${id}"${pick === id ? ' selected' : ''}>Try ${X.from === 'lucia' ? 'her' : 'his'} own piece on ${WHO_NAME[to]} (experimental)</option>`;
      return `<div class="wd-row ${tw.kind}"><div class="grow"><div class="t">${esc(label)}</div>
          <div class="muted small">${tw.kind === 'exact' ? `<span class="badge green">same item</span> ${WHO_NAME[to]} can wear it too` : tw.kind === 'colour' ? `<span class="badge yellow">other colour</span> ${WHO_NAME[to]} has this item in ${tw.options.length} colour${tw.options.length === 1 ? '' : 's'}` : `<span class="badge red">no ${WHO_NAME[to]} version</span> made for ${WHO_NAME[X.from]}’s body only`}</div></div>
        <select data-act="wd-pick" data-i="${i}" class="${pick === id ? 'cross' : ''}"><option value="">Leave it out</option>${tw.options.map(g => `<option value="${g.id}"${g.id === pick ? ' selected' : ''}>${esc(g.readable)}${owned.has(g.id) ? ' (owned)' : ''}</option>`).join('')}${mine}</select></div>`;
    }).join('');
    const chosen = wdChosen(kits, X, to);
    const empty = (T.slots || []).filter(x => x.empty);
    if (!X.slot || !(T.slots || []).some(x => x.slot === X.slot)) X.slot = empty[0]?.slot || (T.slots || [])[0]?.slot || null;
    const dd = draft(s.file), staged = Object.keys(dd.outfitEditor?.[to]?.slots || {}).length;
    const outfitList = c => `<ul class="list">${(c.slots || []).filter(x => !x.empty).map(x => `<li><div class="grow"><div class="t">${esc(x.labelName || 'Outfit')}</div><div class="s">${x.kits.length} pieces</div></div></li>`).join('') || '<li class="muted">No saved outfits</li>'}</ul>`;
    return `<div class="page">${pageHead('Wardrobe', 'pink', 'Dress Jason like Lucia (or Lucia like Jason), and see what each one has on.')}
      <div class="card tube pink"><h2 class="neon pink soft">Dress one like the other</h2>
        <p class="sub">Lucia’s clothes are made for her body and Jason’s for his, so a piece can’t move over as it is. But the game sells many items to both: this finds ${WHO_NAME[to]}’s version of each piece, adds it to his wardrobe if he hasn’t got it, and saves the set as an outfit he can put on.</p>
        <div class="row"><label class="stack" style="gap:4px"><span class="stat-label">From</span><select data-act="wd-from"><option value="lucia"${X.from === 'lucia' ? ' selected' : ''}>Lucia → Jason</option><option value="jason"${X.from === 'jason' ? ' selected' : ''}>Jason → Lucia</option></select></label>
          <label class="stack grow" style="gap:4px"><span class="stat-label">Outfit</span><select data-act="wd-src">${srcs.map(([k, t]) => `<option value="${k}"${k === X.src ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
        <label class="check" style="margin-top:10px"><input type="checkbox" data-act="wd-force" ${X.force ? 'checked' : ''}> Try ${X.from === 'lucia' ? 'her' : 'his'} own pieces on ${WHO_NAME[to]} where there’s no ${WHO_NAME[to]} version <span class="badge red">experimental: may look broken or not show</span></label>
        <p class="muted small" style="margin:4px 0 0 26px">Made for ${WHO_NAME[X.from]}’s body, so on ${WHO_NAME[to]} they may stretch, float, show through or simply be left off by the game. Any piece’s dropdown also has this choice. Keep a backup save.</p>
        <p class="muted small" style="margin-top:8px">To copy clothes you put on in the game: wear them, save in the game, download the save again, then pick “What ${WHO_NAME[X.from]} is wearing now”.</p>
        <div class="wd-rows">${rows || '<p class="empty">No clothes in that outfit.</p>'}</div>
        <div class="row" style="margin-top:12px"><label class="stack" style="gap:4px"><span class="stat-label">Save it as ${WHO_NAME[to]}’s outfit in</span><select data-act="wd-slot">${(T.slots || []).map((x, i) => `<option value="${x.slot}"${x.slot === X.slot ? ' selected' : ''}>Outfit slot ${i + 1}${x.empty ? ' (empty)' : `: ${esc(x.labelName || 'Outfit')} (replaces it)`}</option>`).join('')}</select></label>
          <button class="btn primary lit" data-act="wd-apply" ${chosen.length ? '' : 'disabled'}>Add ${chosen.length} piece${chosen.length === 1 ? '' : 's'} to ${WHO_NAME[to]}</button>
          ${staged ? `<span class="badge yellow">${staged} outfit edit${staged === 1 ? '' : 's'} for ${WHO_NAME[to]}</span><button class="btn small" data-act="wd-undo" data-who="${to}">Undo</button>` : ''}</div>
        <p class="muted small">Experimental. A piece the game hasn’t been seen wearing a certain way may not show; the rest of the outfit still does. Saved outfits copied this way have been tested on a PS5 (the Outfit editor), twin pieces haven’t.</p></div>
      <div class="grid2">${['lucia', 'jason'].map(w => `<div class="card tube ${w === 'lucia' ? 'pink' : 'cyan'}"><h3>${WHO_NAME[w]}</h3>
        <div class="muted small">Wearing now: ${(C[w]?.current?.kits || []).map(k => esc((k.label || '').replace(/,? ?(style|colour|variant) \d+/g, ''))).join(' · ') || 'nothing read'}</div>
        <h4 style="margin:12px 0 4px">Saved outfits</h4>${outfitList(C[w] || {})}<div class="muted small">${nf.format((C[w]?.owned || []).length)} clothing items owned</div>
        <div class="row" style="margin-top:10px">${(dd.naked || []).includes(w) ? `<span class="badge red">${WHO_NAME[w]} is stripped when you save</span><button class="btn small" data-act="wd-naked-undo" data-who="${w}">Undo</button>` : `<button class="btn small danger" data-act="wd-naked" data-who="${w}">Take everything off ${WHO_NAME[w]}</button>`}</div>
        <p class="muted small" style="margin:4px 0 0">Takes off every piece ${WHO_NAME[w]} has on right now (nothing leaves the wardrobe). Piercings stay on, the editor can’t remove those. Experimental: if the game puts something back on, take it off in a wardrobe there.</p>
        <details style="margin-top:10px"><summary class="muted small">Empty the wardrobe instead</summary>
        <div class="row" style="margin-top:8px">${(dd.removeClothing?.all || []).includes(w) ? `<span class="badge red">wardrobe emptied when you save</span><button class="btn small" data-act="wd-rm-undo" data-who="${w}">Undo</button>` : `<button class="btn small danger" data-act="wd-rm-all" data-who="${w}">Empty ${WHO_NAME[w]}’s wardrobe</button>`}</div>
        <p class="muted small" style="margin:4px 0 0">Deletes the clothes ${WHO_NAME[w]} owns from the wardrobe (keeps what’s worn, saved outfits and story items). This doesn’t change what ${WHO_NAME[w]} has on.</p></details></div>`).join('')}</div>
      <p class="muted small">The rest of the wardrobe tools (add any item, the 3D outfit editor, share codes) are still in <a href="classic.html">the classic editor</a> for now.</p></div>`;
  }
  // the pieces picked: each row's pick, else its twin, else (Try anyway on) the piece itself
  function wdChosen(kits, X, to) {
    return [...new Set(kits.map((k, i) => { const id = k.id || k[0], tw = wdTwin(k.label || wdIndex().byId.get(id)?.readable, to);
      return X.pick[i] !== undefined ? X.pick[i] : X.force && !tw.g ? id : tw.g?.id || null; }).filter(Boolean))];
  }
  async function wdApply(file) {
    const W = S.wd[file], C = Object.fromEntries(W.oe.characters.map(c => [c.key, c])), X = S.wx, to = otherOf(X.from), T = C[to], F = C[X.from];
    const kits = X.src === 'current' ? (F.current?.kits || []) : ((F.slots || []).find(x => x.slot === X.src)?.kits || []);
    const ids = wdChosen(kits, X, to), srcIds = new Set(kits.map(k => k.id || k[0]));
    const cross = ids.some(id => srcIds.has(id) && !(wdIndex().byId.get(id)?.who || []).includes(to));
    const srcState = Object.fromEntries(kits.map(k => [k.id || k[0], k.state || k[1]]));
    const state = id => T.modelStates?.[id] || T.guessStates?.[id] || srcState[id] || '44e21c90';
    const edit = {[to]: {slots: {[X.slot]: {kits: ids.map(id => [id, state(id)]), label: 'cbe62f7c', flag: 0}}, acknowledgeUnverified: true, ...(cross ? {tryCrossBody: true} : {})}};
    let r;
    try { r = await api('/api/outfit-editor/check', {body: {file, edit}}); } catch (e) { toast(errText(e), 'red', 9000); return; }
    if (r.refused) { toast(`The outfit was refused: ${ERR[r.refused] || r.refused}${r.detail ? ' (' + r.detail + ')' : ''}`, 'red', 12000); return; }
    const d = draft(file), owned = new Set(T.owned || []);
    // (the outfit editor adds the pieces they don't own to their wardrobe itself, the other's own pieces too)
    d.outfitEditor ||= {}; d.outfitEditor[to] ||= {slots: {}, acknowledgeUnverified: true};
    d.outfitEditor[to].slots[X.slot] = edit[to].slots[X.slot];
    if (cross) d.outfitEditor[to].tryCrossBody = true;
    saveDraft(); render(true);
    const nNew = ids.filter(i => !owned.has(i)).length, pl = n => n === 1 ? '' : 's';
    toast(`${ids.length} piece${pl(ids.length)} go${ids.length === 1 ? 'es' : ''} to ${WHO_NAME[to]} when you save: ${nNew} new to ${to === 'lucia' ? 'her' : 'his'} wardrobe, all saved as an outfit.`, 'green', 9000);
  }

  // ---- PART FINDER: what's known about a part word, your own names for them, and the halving hunt
  const NOTE = w => S.notes?.labels?.[w];
  async function saveNotes(patch) { try { S.notes = await api('/api/garage/part-notes', {body: patch}); S.notes.labels ||= {}; } catch (e) { toast(errText(e), 'red'); } }
  // foreign: a part only builds of the source's own model carry (a body panel shaped for it), going onto another model
  function partFacts(w, toModel, fromModel) {
    const I = S.donors?.info || {}, M = I.models || {}, n = S.donors?.uses?.[w] || 0;
    const fits = I.fits?.[w], slot = I.slot?.[w];
    const foreign = !!(toModel && fromModel && toModel !== fromModel && ((fits && fits.includes(fromModel) && !fits.includes(toModel)) || (!fits && slot && slot[1] === fromModel)));
    const m3 = M3()?.partInfo(w)?.[0], m3name = m3 ? `${m3.slotLabel} · ${m3.modelName}` : '';
    return {name: NOTE(w)?.label || m3name || I.name?.[w] || '', mine: !!NOTE(w)?.label, verdict: NOTE(w)?.verdict || '', note: NOTE(w)?.note || '',
      slot: slot ? `${slot[0]} · ${M[slot[1]] || slot[1]} shop part` : '', fits: fits ? fits.map(m => M[m] || m) : null, foreign, uses: n};
  }
  function nameDialog(w, opts = {}) {
    const f = partFacts(w);
    return new Promise(res => {
      modal(`<div class="box tube cyan" style="max-width:560px"><h2 class="neon cyan soft">${opts.title || 'Name this part'}</h2>
        <p class="muted small">Part <code>${esc(w)}</code>${f.slot ? ' · ' + esc(f.slot) : ''}${f.fits ? ' · on builds of ' + esc(f.fits.join(', ')) : ''}</p>
        <label class="stack" style="gap:4px"><span class="stat-label">What it is</span><input type="text" id="pn-label" maxlength="80" value="${esc(f.mine ? f.name : '')}" placeholder="e.g. Rake lift, blacked-out windshield, Sandking front bumper"></label>
        <label class="stack" style="gap:4px;margin-top:10px"><span class="stat-label">Worth copying?</span><select id="pn-verdict">${[['', 'Not sure yet'], ['good', 'Yes: it looks right'], ['bad', 'No: it looks wrong (floats, clips, breaks the car)']].map(([v, t]) => `<option value="${v}"${(opts.verdict ?? f.verdict) === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="stack" style="gap:4px;margin-top:10px"><span class="stat-label">Note</span><input type="text" id="pn-note" maxlength="300" value="${esc(f.note)}" placeholder="e.g. works on Riata, floats on the Manana"></label>
        <div class="row end" style="margin-top:14px"><button class="btn small" data-pn="cancel">Cancel</button><button class="btn small primary lit" data-pn="save">Save</button></div></div>`);
      $('#modal').onclick = async e => { const b = e.target.closest('[data-pn]'); if (!b) return;
        const v = {label: $('#pn-label').value.trim(), verdict: $('#pn-verdict').value, note: $('#pn-note').value.trim()};
        $('#modal').onclick = null; modal('');
        if (b.dataset.pn === 'save') { const labels = {...(S.notes.labels || {})}; labels[w] = v; await saveNotes({labels}); res(true); } else res(false); };
    });
  }
  const huntOn = () => { const h = S.notes?.hunt; return h && h.from === S.cp.from && h.to === S.cp.to ? h : null; };
  async function huntStep(h, cands) {
    if (cands.length <= 1) {
      const w = cands[0];
      await saveNotes({hunt: null});
      if (!w) { toast('Nothing left: the look may need two parts together, or a test went the other way. Start again with the whole list.', 'red', 12000); render(true); return; }
      cpSet([w]); render(true);
      toast(`Found it: part ${w}. Give it a name.`, 'green', 9000);
      await nameDialog(w, {title: 'Found it! Name this part', verdict: 'good'}); render(true); return;
    }
    const test = cands.slice(0, Math.ceil(cands.length / 2));
    cpSet(test);
    await saveNotes({hunt: {...h, cands, test, round: (h.round || 0) + 1}});
    render(true);
  }
  function huntPanel(h, toLabel) {
    const left = Math.max(0, Math.ceil(Math.log2(h.cands.length)) - 1);
    return `<div class="card tube green"><div class="row"><span class="stepnum">🔎</span><h3 style="margin:0">Finding the part ${h.goal ? `for: ${esc(h.goal)}` : ''}</h3><button class="btn small danger" data-act="hunt-stop" style="margin-left:auto">Stop</button></div>
      <p style="margin:10px 0 4px"><b>Round ${h.round}:</b> testing <b>${h.test.length}</b> of the ${h.cands.length} parts it could be. About ${left} more test${left === 1 ? '' : 's'} after this one.</p>
      <ol class="muted small" style="margin:4px 0 10px 18px"><li><a href="#/save">Save & download</a> and send it back to the PS5.</li><li>Look at your ${esc(toLabel)}. Is ${h.goal ? esc(h.goal) : 'what you’re looking for'} there?</li></ol>
      <div class="row"><button class="btn go lit" data-act="hunt-yes">Yes, it’s there</button><button class="btn" data-act="hunt-no">No, it’s not</button></div></div>`;
  }
  // every source: the cars parked in this save (their own records), then the standouts and the stock builds
  function sources() {
    const G = S.garage[slot()?.file], spot = c => (G?.spots || []).find(x => x.id === c.spotId);
    const mine = (G?.vehicles || []).filter(c => c.partWords?.length)
      .map(c => ({id: 'save:' + c.key, key: c.key, kind: 'save', label: `Your ${c.label}${spot(c) ? ' (' + spot(c).label + ', spot ' + (spot(c).index + 1) + ')' : ''}`, model: c.model, parts: c.partWords}));
    const loose = (G?.looseRecords || []).map(c => ({id: 'save:' + c.key, key: c.key, kind: 'save', label: `The ${c.label} you drove (not yours)`, model: c.model, parts: c.partWords}));
    return mine.concat(loose, S.donors?.donors || []);
  }
  const sourceById = id => sources().find(x => x.id === id);
  const donorLabel = id => sourceById(id)?.label || 'another build';
  const stockOf = model => (S.donors?.donors || []).find(x => x.kind === 'stock' && x.model === model);
  // the parts the list shows: the source's parts the target lacks, less what a normal one has, and so on
  function cpList() {
    const c = S.cp, from = sourceById(c.from), G = S.garage[slot()?.file], to = (G?.vehicles || []).find(v => v.key === c.to);
    if (!from || !to) return {from, to, list: [], steps: []};
    const uses = S.donors.uses, steps = [];
    let list = from.parts.filter(w => !new Set(to.partWords || []).has(w));
    steps.push([`parts the ${to.label} doesn’t have`, list.length]);
    const minus = c.minus === 'auto' ? stockOf(from.model) : c.minus ? sourceById(c.minus) : null;
    if (minus) { const m = new Set(minus.parts); list = list.filter(w => !m.has(w)); steps.push([`not on ${minus.label}`, list.length]); }
    const also = c.also ? sourceById(c.also) : null;
    if (also) { const a = new Set(also.parts); list = list.filter(w => a.has(w)); steps.push([`also on ${also.label}`, list.length]); }
    if (c.rare >= 0) { list = list.filter(w => (uses[w] || 0) <= c.rare); steps.push([c.rare ? `on ${c.rare} stock cars or fewer` : 'no stock car has them', list.length]); }
    if (c.hideBad !== false && list.some(w => NOTE(w)?.verdict === 'bad')) { list = list.filter(w => NOTE(w)?.verdict !== 'bad'); steps.push(['not ones you marked wrong', list.length]); }
    // a part you marked "works" is never left out as another model's body part
    const isForeign = w => partFacts(w, to.model, from.model).foreign && NOTE(w)?.verdict !== 'good';
    const foreign = list.filter(isForeign).length;
    if (c.hideForeign && foreign) { list = list.filter(w => !isForeign(w)); steps.push([`not body parts made for other models`, list.length]); }
    if (c.onlyNamed) { list = list.filter(w => NOTE(w)?.label); steps.push(['only parts you’ve named', list.length]); }
    return {from, to, list, steps, minus, also, foreign};
  }
  // why a part of the FROM car is left out of the list (the step that took it out), or '' when it's in
  function cpWhy(w) {
    const c = S.cp, from = sourceById(c.from), G = S.garage[slot()?.file], to = (G?.vehicles || []).find(v => v.key === c.to);
    if (!from || !to) return '';
    const uses = S.donors.uses;
    if (new Set(to.partWords || []).has(w)) return `your ${to.label} already has it`;
    const minus = c.minus === 'auto' ? stockOf(from.model) : c.minus ? sourceById(c.minus) : null;
    if (minus?.parts.includes(w)) return `a ${minus.label.replace(/ \(stock build\)$/, '')} has it too (step 3, first box)`;
    const also = c.also ? sourceById(c.also) : null;
    if (also && !also.parts.includes(w)) return `the ${also.label} doesn’t have it (step 3)`;
    if (c.rare >= 0 && (uses[w] || 0) > c.rare) return `on ${uses[w]} stock cars, over your “how rare” limit (step 3)`;
    if (c.hideBad !== false && NOTE(w)?.verdict === 'bad') return 'you marked it “looks wrong”';
    if (c.hideForeign && partFacts(w, to.model, from.model).foreign && NOTE(w)?.verdict !== 'good') return 'made for another model (step 3)';
    if (c.onlyNamed && !NOTE(w)?.label) return 'not named yet (step 3)';
    return '';
  }
  function cpSelected() { const c = S.cp, x = draft(slot().file).garage.parts[c.to]; return x && x.donor === c.from ? x.add : []; }
  function cpSet(add) {
    const c = S.cp, g = draft(slot().file).garage, from = sourceById(c.from);
    const keep = from ? from.parts.filter(w => add.includes(w)) : add;          // in the source's own order
    if (keep.length) g.parts[c.to] = {donor: c.from, add: keep, replace: g.parts[c.to]?.replace !== false}; else delete g.parts[c.to];
    saveDraft();
  }
  function viewParts() {
    const s = slot(), G = S.garage[s.file];
    if (!G) { loadGarage(s.file); return `<div class="page">${pageHead('Copy parts', 'pink')}<p class="muted"><span class="spin"></span> Reading the garage…</p></div>`; }
    if (!S.donors) { loadDonors(); return `<div class="page">${pageHead('Copy parts', 'pink')}<p class="muted"><span class="spin"></span> Loading builds…</p></div>`; }
    const c = S.cp, targets = (G.vehicles || []).filter(v => v.partsEdit), all = sources();
    if (c.to && !targets.some(v => v.key === c.to)) c.to = null;
    if (c.from && !all.some(x => x.id === c.from)) c.from = null;
    const opt = (cur, filt) => x => filt(x) ? `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${esc(x.label)}</option>` : '';
    const groups = (cur, skip) => {
      const f = x => x.id !== skip;
      return `${all.some(x => x.kind === 'save') ? `<optgroup label="Your cars in this save">${all.filter(x => x.kind === 'save').map(opt(cur, f)).join('')}</optgroup>` : ''}
        <optgroup label="Special builds (standouts)">${all.filter(x => x.kind === 'standout').map(opt(cur, f)).join('')}</optgroup>
        <optgroup label="Stock cars">${all.filter(x => x.kind === 'stock').map(opt(cur, f)).join('')}</optgroup>`;
    };
    m3Load();                                  // the 3D catalogue names many parts (Front bumper · Sandking XT)
    const hunt = huntOn();                     // a hunt picks the parts under test (also after a restart of the app)
    if (hunt && cpList().to && (cpSelected().length !== hunt.test.length || hunt.test.some(w => !cpSelected().includes(w)))) cpSet(hunt.test);
    const R = cpList(), sel = new Set(cpSelected()), uses = S.donors.uses;
    const autoStock = R.from && stockOf(R.from.model);
    const toHas = new Set(R.to?.partWords || []);
    const row = (w, why = '') => { const n = uses[w] || 0, f = partFacts(w, R.to?.model, R.from?.model), has = toHas.has(w);
      return `<div class="part ${f.verdict}"><label class="check"><input type="checkbox" data-act="cp-part" data-w="${w}" ${sel.has(w) ? 'checked' : ''} ${has ? 'disabled' : ''}><code>${w}</code>
          <span class="badge ${n ? n > 20 ? 'purple' : 'cyan' : 'pink'}" title="${n ? `Part of ${n} stock car build${n === 1 ? '' : 's'}` : 'No stock car has this part'}">${n ? `on ${n} car${n === 1 ? '' : 's'}` : 'special'}</span></label>
        <div class="pinfo">${f.name ? `<span class="pname ${f.mine ? 'mine' : ''}">${esc(f.name)}</span>` : '<span class="muted">unknown part</span>'}
          ${f.verdict === 'good' ? '<span class="badge green">works</span>' : f.verdict === 'bad' ? '<span class="badge red">looks wrong</span>' : ''}
          ${f.slot ? `<span class="badge cyan">${esc(f.slot)}</span>` : ''}${f.foreign ? `<span class="badge orange" title="Only builds of these models have it: likely a body part shaped for them, which can float or clip on another car">made for ${esc(f.fits ? f.fits.slice(0, 3).join(', ') + (f.fits.length > 3 ? '…' : '') : 'another model')}</span>` : f.fits && n ? `<span class="muted small" title="The only stock or special builds that have this part">seen on ${esc(f.fits.slice(0, 3).join(', ') + (f.fits.length > 3 ? '…' : ''))}</span>` : ''}
          <button class="link small" data-act="pn-edit" data-w="${w}">✎ ${f.mine ? 'edit' : 'name it'}</button></div>${f.note ? `<div class="muted small">${esc(f.note)}</div>` : ''}
        ${why ? `<div class="small" style="margin:4px 0 0 26px;color:#ffb35c">Left out: ${esc(why)}${has ? '' : '. Tick it to copy it anyway.'}</div>` : ''}</div>`; };
    const q = (S.cp.find || '').trim().toLowerCase();
    const found = q && R.from ? R.from.parts.filter(w => { const f = partFacts(w, R.to?.model, R.from?.model);
      return w.includes(q) || f.name.toLowerCase().includes(q) || f.slot.toLowerCase().includes(q) || (f.note || '').toLowerCase().includes(q); }) : null;
    const rows = (found || R.list).map(w => row(w, found ? cpWhy(w) : '')).join('');
    const step = (n, t, body) => `<div class="card tube ${['', 'cyan', 'pink', 'purple', 'green'][n]}"><div class="row"><span class="stepnum">${n}</span><h3 style="margin:0">${t}</h3></div><div style="margin-top:12px">${body}</div></div>`;
    return `<div class="page">${pageHead('Copy parts', 'pink', 'Put the parts that make one car special (a lift, a blacked-out windshield) onto another car. <span class="badge yellow">experimental · untested</span>')}
      <div class="note yellow"><b>Try it on a backup.</b> No one has tested yet what the game does with a part from a different car: it may show it, ignore it, or refuse the car. Same-model copies are the safest bet.</div>
      <div class="cp-grid">
        ${step(1, 'Copy FROM', `<p class="muted small" style="margin:0 0 8px">The car with the look you want, such as your blacked-out Yosemite. To use one you found in the world, park it in a garage and save first.</p>
          <select data-act="cp-from" style="width:100%"><option value="">Choose the car to copy from…</option>${groups(c.from, null)}</select>`)}
        <div class="cp-arrow neon pink" aria-hidden="true">➜</div>
        ${step(2, 'Copy ONTO', `<p class="muted small" style="margin:0 0 8px">The car to change. It has to be parked in one of your garage spots.</p>
          <select data-act="cp-to" style="width:100%"><option value="">Choose the car to change…</option>${targets.filter(v => 'save:' + v.key !== c.from).map(v => `<option value="${esc(v.key)}"${v.key === c.to ? ' selected' : ''}>Your ${esc(v.label)}</option>`).join('')}</select>
          ${targets.length ? '' : '<p class="note red small">No car in this save can take parts: park one in a garage spot in the game and save.</p>'}`)}
      </div>
      ${R.from && R.to ? step(3, 'Narrow it down', `<div class="stack">
          <label class="stack" style="gap:4px"><span class="stat-label">Leave out the parts a normal one has</span>
            <select data-act="cp-minus"><option value="">Don’t leave anything out</option>${autoStock ? `<option value="auto"${c.minus === 'auto' ? ' selected' : ''}>A stock ${esc(autoStock.label.replace(' (stock build)', ''))} (recommended)</option>` : ''}${groups(c.minus, c.from)}</select>
            <span class="muted small">Best: a normal one of the same model parked in your garage. Then only what’s different is left.</span></label>
          <label class="stack" style="gap:4px"><span class="stat-label">Keep only the parts this other car also has</span>
            <select data-act="cp-also"><option value="">Off</option>${groups(c.also, c.from)}</select>
            <span class="muted small">For a look several cars share: pick a second blacked-out car of a different model. The part they share is the one.</span></label>
          <label class="stack" style="gap:4px"><span class="stat-label">How rare the parts are</span>
            <select data-act="cp-rare">${[[0, 'Only parts no stock car has'], [3, 'On 3 stock cars or fewer'], [10, 'On 10 stock cars or fewer (recommended)'], [-1, 'Any part']].map(([v, t]) => `<option value="${v}"${c.rare === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
            <span class="muted small">Some special looks are shared by a few cars the game spawns (a blacked-out windshield is), so their part is on a few stock builds too. “No stock car has” is too strict for those.</span></label>
          ${(R.to.installedParts || []).includes('Window tint') ? `<div class="note yellow small"><b>Heads up:</b> your ${esc(R.to.label)} already has a mod-shop window tint. A copied windshield tint may not show over it. To test a tint, copy onto a car without one${(G.vehicles || []).filter(v => v.partsEdit && !(v.installedParts || []).includes('Window tint') && 'save:' + v.key !== c.from).length ? ` (like your ${esc((G.vehicles || []).filter(v => v.partsEdit && !(v.installedParts || []).includes('Window tint') && 'save:' + v.key !== c.from)[0].label)})` : ''}.</div>` : ''}
          <div class="stack" style="gap:6px"><label class="check"><input type="checkbox" data-act="cp-foreign" ${c.hideForeign ? 'checked' : ''}> Leave out body parts made for other models${!c.hideForeign && R.foreign ? ` <span class="badge orange">${R.foreign} here</span>` : ''}</label>
            <span class="muted small" style="margin-left:26px">A best guess, off unless you tick it. It leaves out the source car’s own mod-shop parts (bumpers, exhausts…: known from the game’s data) and parts only that model’s builds carry (a guess). Leave it off while hunting for a lift. Parts you marked “works” are never left out.</span>
            <label class="check"><input type="checkbox" data-act="cp-hidebad" ${c.hideBad !== false ? 'checked' : ''}> Leave out parts you marked “looks wrong”</label>
            <label class="check"><input type="checkbox" data-act="cp-named" ${c.onlyNamed ? 'checked' : ''}> Only parts you’ve named</label>
            <label class="check"><input type="checkbox" data-act="cp-replace" ${draft(s.file).garage.parts[c.to]?.replace === false ? '' : 'checked'}> Replace: a copied rim, bumper or other shop part takes this car’s own one out (like Mod shop’ “Use this”) <span class="badge green">recommended</span></label></div>
          <div class="funnel">${R.steps.map(([t, n], i) => `<span class="${i === R.steps.length - 1 ? 'last' : ''}"><b>${nf.format(n)}</b> ${esc(t)}</span>`).join('<span class="muted">→</span>')}</div>
        </div>`) : ''}
      ${R.from && R.to && huntOn() ? huntPanel(huntOn(), R.to.label) : ''}
      ${R.from && R.to ? step(4, `Pick parts to copy <span class="muted small">${sel.size} picked</span>`, `
          <div class="row"><button class="btn small go" data-act="cp-all" ${R.list.length ? '' : 'disabled'}>Pick all ${R.list.length}</button><button class="btn small" data-act="cp-clear" ${sel.size ? '' : 'disabled'}>Clear</button>
            <button class="btn small" data-act="cp-half" data-h="0" ${sel.size > 1 ? '' : 'disabled'}>Keep first half</button><button class="btn small" data-act="cp-half" data-h="1" ${sel.size > 1 ? '' : 'disabled'}>Keep second half</button>
            ${!huntOn() && R.list.length > 1 ? `<button class="btn small primary" data-act="hunt-start">🔎 Find the part that does it</button>` : ''}
            ${R.to.key ? `<button class="btn small" data-act="cp-3d" data-key="${esc(R.to.key)}" title="Your ${esc(R.to.label)} with the picked parts, in Mod shop">See it in 3D</button>` : ''}
            ${sel.size ? '<a class="btn small primary lit" href="#/save" style="margin-left:auto">Save & download →</a>' : ''}</div>
          <div class="row" style="margin-top:10px"><input type="text" id="cp-find" value="${esc(S.cp.find || '')}" placeholder="Can’t find a part? Search every part of the ${esc(R.from.label)}: a code (a70104d4) or a name (tyres, rims, bumper)" style="flex:1">${q ? '<button class="btn small" data-act="cp-find-clear">Clear search</button>' : ''}</div>
          ${found ? `<p class="muted small" style="margin:6px 0 0">${found.length} part${found.length === 1 ? '' : 's'} of the ${esc(R.from.label)} match, the filters ignored; each says why the list left it out.</p>` : ''}
          <div class="parts">${rows || (found ? '<p class="empty">No part of it matches.</p>' : '<p class="empty">Nothing left to copy. Loosen the filters in step 3, or search above.</p>')}</div>
          <details style="margin-top:10px"><summary class="muted small" style="cursor:pointer">How to find the one part that does it</summary><ol class="muted small">
            <li>Pick all, save, send it back to the PS5 and look at the car.</li><li>If it changed: come back, <b>Keep first half</b>, save and test again. If that half doesn’t do it, the part is in the other half.</li>
            <li>Keep halving: 40 parts take about 6 tests, 14 parts about 4.</li><li>Or press <b>🔎 Find the part that does it</b> and the app does the halving and keeps count. Name the part when it’s found: the name shows up every time after, on every car.</li></ol></details>`) : ''}
    </div>`;
  }
  // ================================================================ ADD A CAR (Predatuh, Dec 10)
  // One page for every car that can go in, sorted like Save Garage 1.56's lists but in categories with sub-categories:
  // Predatuh's Ready Modded (builds Predatuh made and drove on a PS5, engine/premades.py: add one to a free spot or put it
  // in place of one of your cars), cars by class, police and emergency by department (Save Garage's own groups),
  // standouts and game looks, special vehicles. Pictures are Save Garage's car renders (the 3D assets' carpics) where
  // they have the car; a Ready Modded card draws the build itself from its own parts once the 3D parts are loaded.
  // Every pick can carry a phone name (the phone app's two words) and a plate, so test cars are easy to tell apart.
  const AC_CATS = [['ready', '★ Builds', 'pink'], ['cars', 'Cars & trucks', 'cyan'], ['police', 'Police & emergency', 'purple'],
    ['standouts', 'Standouts & game looks', 'yellow'], ['special', 'Special vehicles', 'orange']];
  const AC_POLICE = [['police', 'Police'], ['sheriff_highway', 'Sheriff & highway patrol'], ['slicktop', 'Slicktops (unmarked)'], ['police_spec', 'Police spec (unmarked)'], ['fire_ems', 'Fire & EMS']];
  const AC_ROAD = ['Sports', 'Supercars', 'Muscle Cars', 'Coupes', 'Sedans', 'SUVs', 'Pickups', 'Off-Road Vehicles', 'Vans', 'Bikes', 'Utility', 'Industrial', 'Trucks', 'Transport Vehicles', 'Unclassified', 'Other land vehicles'];
  // MY BUILDS (Dec 10): cars the player saved as builds of their own (engine/mybuilds.py, builds.json on this PC), shown
  // with Predatuh's Ready Modded under Builds and put in the same way (a shared car)
  async function loadMyBuilds(force) {
    if ((S.mb && !force) || S.mbWait) return;
    S.mbWait = true;
    try { S.mb = (await api('/api/builds')).builds || []; } catch { S.mb = S.mb || []; }
    S.mbWait = false; render(true);
  }
  // COMMUNITY BUILDS (Dec 11): builds players shared (engine/community.py, community/worker.js on Cloudflare): who made it,
  // a 1–10 rating with the average, how many players added it, its picture. They go in like Ready Modded builds.
  const comItem = b => ({id: 'c-' + b.id, cid: b.id, kind: 'com', label: b.name, desc: b.descr || '', tags: b.tags || [], model: b.model, modelLabel: b.modelLabel,
    car: b.car, code: b.code, maker: b.maker, avg: b.avg, n: b.n || 0, adds: b.adds || 0, myScore: b.myScore ?? null, mine: !!b.mine, photo: !!b.photo, photos: b.photos ?? (b.photo ? 1 : 0), hidden: b.hidden || 0});
  const allBuilds = () => { const seen = new Set(), out = [];
    for (const p of [
      ...(S.mb || []).map(b => ({id: 'mb-' + b.id, bid: b.id, kind: 'mine', label: b.label, desc: '', tags: b.tags || [], model: b.model, modelLabel: b.modelLabel, car: b.car, code: b.code})),
      ...[...(S.com?.builds || []), S.com?.botw, ...Object.values(S.comFav || {})].filter(Boolean).map(comItem)])
      if (!seen.has(p.id)) { seen.add(p.id); out.push(p); }
    return out; };
  const comRaw = cid => [...(S.com?.builds || []), S.com?.botw, S.comFav?.[cid]].filter(x => x && x.id === cid);
  const favKey = p => p.kind === 'pm' ? 'pm:' + p.id : p.kind === 'mine' ? 'mb:' + p.bid : 'com:' + p.cid;
  const artKey = p => p.kind === 'pm' ? 'pm-' + p.id : p.kind === 'mine' ? p.bid : null;
  const COM_ERR = {community_off: 'the community server isn’t set up in this copy of the app', community_offline: 'couldn’t reach the community server (check your internet)',
    already_shared: 'you already shared this build', slow_down: 'too many in a short time: try again in an hour', need_maker: 'set your builder name first',
    bad_photo: 'the picture couldn’t be used', own_build: 'you can’t rate your own build', not_yours: 'only the player who shared it can delete it',
    not_found: 'that build is gone', bad_code: 'that build’s code doesn’t work in this version', not_admin: 'the admin key isn’t right', bad_admin_key: 'an admin key is 16 to 128 letters, numbers, - or _',
    need_garlic: 'sign in to GarlicSaves on Home first (your GarlicSaves username shows as who made it)', need_descr: 'write a short description of the build (10 letters or more)',
    too_many_photos: 'up to 4 photos', not_mod: 'that mod key isn’t working any more (the owner may have removed it)',
    bad_mod_key: 'that isn’t a mod key the server knows (they start with mod- and come from the app’s owner)', missing: 'type a name first',
    bad_event: 'the server didn’t take that'};
  const comErr = c => COM_ERR[c] || ERR[c] || c;
  async function loadCs(force) {
    if ((S.cs && !force) || S.csWait) return;
    S.csWait = true;
    try { S.cs = await api('/api/community/settings'); } catch { S.cs = {url: ''}; }
    S.csWait = false; render(true);
  }
  async function loadCom(force, more) {
    const C = S.com ||= {sort: 'top', q: ''};
    if (C.wait || (C.builds && !force && !more)) return;
    C.wait = true; C.err = null;
    try {
      const r = await api(`/api/community/list?sort=${C.sort}&q=${encodeURIComponent(C.q || '')}&offset=${more ? (C.builds || []).length : 0}`);
      if (r.refused) throw Object.assign(new Error(r.refused), {code: r.refused});
      C.builds = more ? [...(C.builds || []), ...r.builds] : r.builds; C.total = r.total;
      if (!more) { const w = await api('/api/community/botw').catch(() => null); C.botw = w?.build || null; C.botwHow = w?.how; }
    } catch (e) { C.err = e.code || e.message; if (!more) { C.builds = []; C.total = 0; } }
    C.wait = false; render(true);
  }
  async function loadComFavs() {
    if (S.comFavWait || !S.favs || !S.cs?.url) return;
    S.comFav ||= {};
    const want = S.favs.builds.filter(k => k.startsWith('com:')).map(k => k.slice(4)).filter(id => !(id in S.comFav) && !(S.com?.builds || []).some(b => b.id === id));
    if (!want.length) return;
    S.comFavWait = true;
    for (const id of want.slice(0, 30)) { const r = await api('/api/community/get?id=' + id).catch(() => null); S.comFav[id] = r?.build || null; }
    S.comFavWait = false; render(true);
  }
  async function loadArt(force) {
    if ((S.art && !force) || S.artWait) return;
    S.artWait = true;
    try { S.art = await api('/api/build-art'); } catch { S.art = {items: {}}; }
    S.artWait = false; render(true);
  }
  async function loadFavs() {
    if (S.favs || S.favsWait) return;
    S.favsWait = true;
    try { S.favs = await api('/api/favs'); } catch { S.favs = {cars: [], builds: []}; }
    S.favsWait = false; render(true);
  }
  async function loadCompat() {
    if (S.compat !== undefined || S.compatWait) return;
    S.compatWait = true;
    try { const r = await api('/api/community/compat'); S.compat = r.refused ? null : r; } catch { S.compat = null; }
    S.compatWait = false; render(true);
  }
  const isFav = (kind, key) => (S.favs?.[kind] || []).includes(key);
  async function favToggle(kind, key) {
    const on = !isFav(kind, key), r = await api('/api/favs', {body: {kind, key, on}}).catch(() => null);
    if (r?.cars) { S.favs = r; render(true); toast(on ? 'Added to your favorites.' : 'Taken out of your favorites.', 'pink'); }
  }
  // pictures the player picks are re-drawn as a JPEG here (smaller, and without the camera's own data) before they're kept
  async function toJpeg(src, maxW, q) {
    const blob = src instanceof Blob ? src : await (await fetch(src)).blob();
    const bmp = await createImageBitmap(blob), sc = Math.min(1, maxW / bmp.width), w = Math.round(bmp.width * sc), h = Math.round(bmp.height * sc);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h); bmp.close?.();
    return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('encode')), 'image/jpeg', q));
  }
  const blobB64 = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.readAsDataURL(b); });
  const pickImage = () => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/png,image/jpeg,image/webp'; i.onchange = () => res(i.files?.[0] || null); i.click(); });
  const buildPicUrl = p => { const k = artKey(p); if (k && S.art?.items?.[k]) return S.art.items[k];
    if (p.kind === 'com' && p.photo) { const n = Math.min((S.comPic?.[p.cid] || 0), Math.max(0, (p.photos || 1) - 1)); return '/api/community/photo/' + p.cid + (n ? '?n=' + n : ''); }
    return S.pmPic?.[p.id] || ''; };
  const pickImages = () => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = 'image/png,image/jpeg,image/webp'; i.onchange = () => res([...(i.files || [])]); i.click(); });
  function askForm(title, intro, fields, okText) {
    return new Promise(res => {
      modal(`<div class="box tube pink" style="width:min(600px,94vw)"><h2 class="neon pink soft">${title}</h2>${intro}
        ${fields.map(f => `<label class="stack" style="gap:4px;margin-top:10px"><span class="stat-label">${esc(f.label)}</span>${f.multi ? `<textarea id="af-${f.id}" rows="4" maxlength="${f.max}" style="width:100%" placeholder="${esc(f.ph || '')}">${esc(f.value || '')}</textarea>` : `<input type="text" id="af-${f.id}" maxlength="${f.max}" value="${esc(f.value || '')}" placeholder="${esc(f.ph || '')}" style="width:100%">`}</label>`).join('')}
        <div class="row" style="margin-top:14px"><button class="btn small primary lit" data-choice="ok">${esc(okText)}</button><button class="btn small" data-choice="">Cancel</button></div></div>`);
      setTimeout(() => $('#af-' + fields[0].id)?.focus(), 30);
      $('#modal').onclick = e => { const b = e.target.closest('[data-choice]'); if (!b) return; const out = {}; for (const f of fields) out[f.id] = ($('#af-' + f.id)?.value || '').trim(); $('#modal').onclick = null; modal(''); res(b.dataset.choice ? out : null); };
    });
  }
  function askYes(title, body, yes, tone = 'red') {
    return new Promise(res => {
      modal(`<div class="box tube ${tone}" style="width:min(520px,92vw)"><h2 class="neon ${tone} soft">${title}</h2>${body}<div class="row" style="margin-top:14px"><button class="btn small ${tone === 'red' ? 'danger' : 'primary lit'}" data-choice="y">${esc(yes)}</button><button class="btn small" data-choice="">Cancel</button></div></div>`);
      $('#modal').onclick = e => { const b = e.target.closest('[data-choice]'); if (!b) return; $('#modal').onclick = null; modal(''); res(!!b.dataset.choice); };
    });
  }
  // POST A BUILD (Dec 12): who made it is the player's GarlicSaves username (the engine adds it; it isn't typed). Step 1
  // asks for a name, a description (needed) and tags; step 2 for in-game photos so other players see the exact look:
  // up to 4, and none is fine (Continue without photos).
  const COM_MAX_PHOTOS = 4;
  async function comShare(p) {
    if (!S.cs?.url) { toast('The community server isn’t set up in this copy of the app yet.', 'yellow', 7000); return; }
    const gname = ST.garlic?.signedIn && !ST.garlic?.refused ? ST.garlic.username : null;
    if (!gname) { toast('Sign in to GarlicSaves on Home first: your GarlicSaves username shows on your posts as who made the build.', 'yellow', 9000); return; }
    let r = {name: p.label, descr: p.desc || '', tags: (p.tags || []).join(', ')}, why = '';
    for (;;) {                                  // the form comes back, as typed, until it has a name and a description
      r = await askForm('Post a build', `<p class="muted">Everyone using the app can see this build, add it to their garage and rate it 1 to 10. Posting as <b>${esc(gname)}</b> (your GarlicSaves username).</p>${why ? `<div class="note yellow small">${esc(why)}</div>` : ''}`,
        [{id: 'name', label: 'Build name', value: r.name, max: 40}, {id: 'descr', label: 'Description: what makes it look the way it does (needed)', value: r.descr, max: 600, multi: true, ph: 'Lifted 30 front, dropped 30 rear, 27+15 chrome wheels on off-road tires…'},
          {id: 'tags', label: 'Tags, separated by commas', value: r.tags, max: 120, ph: 'Lowered, Chrome, Stance'}], 'Next: photos');
      if (!r) return;
      why = !r.name ? 'Give the build a name.' : r.descr.length < 10 ? 'Write a short description of the build (10 letters or more): it helps other players know what they’re adding.' : '';
      if (!why) break;
    }
    // step 2: photos; the build's own photo on this PC (Set photo) starts the list
    const own = artKey(p) && String(S.art?.items?.[artKey(p)] || '');
    const pics = [];
    if (own && own.startsWith('/api/build-art/')) { try { pics.push(await toJpeg(own, 1600, .88)); } catch { /* not usable: skip it */ } }
    const go = await comPhotos(p, pics);
    if (!go) return;
    toast('Uploading…', 'cyan', 3000);
    const photos = [];
    for (const src of pics) { try { let j = await toJpeg(src, 1280, .85); if (j.size > 880000) j = await toJpeg(src, 960, .7); photos.push(await blobB64(j)); } catch { /* skip */ } }
    const out = await api('/api/community/share', {body: {source: p.kind === 'mine' ? 'mine' : 'pm', id: p.kind === 'mine' ? p.bid : p.id, name: r.name,
      tags: r.tags.split(',').map(t => t.trim()).filter(Boolean), descr: r.descr, photos}}).catch(e => ({refused: e.code || errText(e)}));
    if (out.refused) { toast(`Couldn’t post it: ${comErr(out.refused)}.`, 'red', 8000); return; }
    (S.com ||= {q: ''}).sort = 'new'; S.ac.sub = 'com'; await loadCom(true);
    toast(`Posted${photos.length ? ` with ${photos.length} photo${photos.length === 1 ? '' : 's'}` : ''}. It’s in the Showroom’s Community builds now.`, 'green', 7000);
  }
  // the photo step: pick screenshots (several at once is fine), see them, take one out, then post or go on without
  function comPhotos(p, pics) {
    return new Promise(res => {
      const urls = new Map();
      const url = f => { if (!urls.has(f)) urls.set(f, URL.createObjectURL(f)); return urls.get(f); };
      const done = v => { for (const u of urls.values()) URL.revokeObjectURL(u); $('#modal').onclick = null; modal(''); res(v); };
      const draw = () => modal(`<div class="box tube green" style="width:min(760px,94vw)"><h2 class="neon green soft">Photos of it in the game</h2>
        <p class="muted">Screenshots from GTA VI help other players see exactly how your ${esc(p.modelLabel || 'car')} looks (the 3D picture isn’t exact). Up to ${COM_MAX_PHOTOS}; PNG, JPG or WebP; a PS5 screenshot works. Not required.</p>
        <div class="ph-grid">${pics.map((f, i) => `<div class="ph" style="background-image:url('${esc(url(f))}')"><span class="ph-n">${i === 0 ? 'Cover' : i + 1}</span><button class="ph-x" data-ph="del" data-i="${i}" aria-label="Take this photo out">×</button></div>`).join('')}
          ${pics.length < COM_MAX_PHOTOS ? `<button class="ph add" data-ph="add"><b>+</b><span>${pics.length ? 'Add more' : 'Add photos'}</span></button>` : ''}</div>
        <div class="row" style="margin-top:14px">${pics.length ? `<button class="btn primary lit" data-ph="post">Post build with ${pics.length} photo${pics.length === 1 ? '' : 's'}</button>` : '<button class="btn primary lit" data-ph="post">Continue without photos</button>'}
          <button class="btn small" data-ph="cancel">Cancel</button></div></div>`);
      draw();
      $('#modal').onclick = async e => {
        const b = e.target.closest('[data-ph]'); if (!b) return;
        const k = b.dataset.ph;
        if (k === 'cancel') return done(false);
        if (k === 'post') return done(true);
        if (k === 'del') { pics.splice(+b.dataset.i, 1); return draw(); }
        if (k === 'add') {
          const files = (await pickImages()).slice(0, COM_MAX_PHOTOS - pics.length);
          for (const f of files) { try { pics.push(await toJpeg(f, 1600, .88)); } catch { toast(`Couldn’t use ${f.name}.`, 'red'); } }
          draw();
        }
      };
    });
  }
  // one build card (Ready Modded, My Builds, Community): picture, who made it, rating, favorite, the ways to put it in
  function buildCard(G, g, p, left, mine) {
    const n = g.shared.filter(x => x.pid === p.id).length, k = p.kind, tone = k === 'mine' ? 'cyan' : k === 'com' ? 'green' : 'pink';
    const fk = favKey(p), fav = isFav('builds', fk), ak = artKey(p), ownArt = !!ak && String(S.art?.items?.[ak] || '').startsWith('/api/build-art/');
    const rating = k !== 'com' ? '' : `<div class="rate"><span class="score">${p.avg != null ? `<b>${(+p.avg).toFixed(1)}</b> / 10` : 'Not rated yet'}</span>
      <span class="muted small">${p.n ? `${nf.format(p.n)} rating${p.n === 1 ? '' : 's'}` : ''}${p.adds ? `${p.n ? ' · ' : ''}added by ${nf.format(p.adds)}` : ''}</span>
      ${p.mine ? '<span class="muted small">your build</span>' : `<div class="rbs" role="group" aria-label="Your rating, 1 to 10">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => `<button class="rb${p.myScore === i ? ' on' : p.myScore && i < p.myScore ? ' lo' : ''}" data-act="com-rate" data-cid="${p.cid}" data-score="${i}" title="${p.myScore === i ? 'Take your rating back' : `Rate it ${i} out of 10`}">${i}</button>`).join('')}</div>`}</div>`;
    const replace = `<select data-act="ac-pm-replace" data-id="${esc(p.id)}" ${mine.length ? '' : 'disabled'}><option value="">Replace a car in your garage…</option>${mine.map(v => `<option value="${esc(v.key)}">${esc(v.label)}${v.plate ? ' (' + esc(v.plate.replace(/\s+/g, ' ')) + ')' : ''} · ${esc(spotText(G, v))}</option>`).join('')}</select>`;
    const mineActs = k === 'mine' ? `<button class="btn small primary" data-act="mb-edit" data-id="${esc(p.bid)}" title="Keep working on it in Tuning and the Mod shop">Edit</button><button class="btn small" data-act="mb-rename" data-id="${esc(p.bid)}">Rename</button>${p.code ? `<button class="btn small" data-act="mb-code" data-id="${esc(p.bid)}" title="A code to paste in a chat: a friend can import it">Copy share code</button>` : ''}<button class="btn small danger" data-act="mb-delete" data-id="${esc(p.bid)}">Delete</button>` : '';
    const photoActs = k === 'com' ? '' : `<button class="btn small" data-act="bp-set" data-key="${esc(ak)}" title="Pick an in-game screenshot of this build">${ownArt ? 'Change photo' : 'Set photo'}</button>${ownArt ? `<button class="btn small" data-act="bp-del" data-key="${esc(ak)}">Remove photo</button>` : ''}`;
    const shareAct = k === 'mine' || (k === 'pm' && S.cs?.admin) ? `<button class="btn small" data-act="com-share" data-id="${esc(p.id)}">Share to Community</button>` : '';
    const comActs = k !== 'com' ? '' : `<button class="btn small" data-act="com-save" data-cid="${p.cid}">Save to My Builds</button>${p.mine || S.cs?.admin ? `<button class="btn small danger" data-act="com-del" data-cid="${p.cid}">Delete</button>` : `<button class="btn small" data-act="com-report" data-cid="${p.cid}">Report</button>`}
      ${S.cs?.admin ? `<button class="btn small" data-act="com-hide" data-cid="${p.cid}" data-hidden="${p.hidden === 2 ? '0' : '1'}">${p.hidden === 2 ? 'Bring back' : 'Take down'}</button><button class="btn small" data-act="com-botw" data-cid="${p.cid}">Make build of the week</button>`
        : S.cs?.mod && !p.mine ? `<button class="btn small ${p.hidden === 2 ? '' : 'danger'}" data-act="com-hide" data-cid="${p.cid}" data-hidden="${p.hidden === 2 ? '0' : '1'}" title="As a mod: ${p.hidden === 2 ? 'put it back on the Community page' : 'take it off the Community page (the owner can bring it back)'}">${p.hidden === 2 ? 'Bring back' : 'Remove'}</button>` : ''}`;
    return `<div class="accard ${tone}${n ? ' on' : ''}">${acPic(G, 'premade', p)}<div class="acbody"><div class="row" style="gap:6px;align-items:flex-start;flex-wrap:nowrap"><div class="nm grow">${esc(p.label)}</div><button class="favb${fav ? ' on' : ''}" data-act="fav" data-kind="builds" data-key="${esc(fk)}" aria-pressed="${fav}" title="${fav ? 'Take out of your favorites' : 'Add to your favorites'}">${fav ? '♥' : '♡'}</button></div>
      <div class="meta">${k === 'com' ? `by <b>${esc(p.maker)}</b> · ` : ''}${esc(p.modelLabel)} · plate ${esc(p.car.plate.replace(/\s+/g, ' '))} · phone name “${esc(nameText(G, p.car.name) || '—')}”</div>${rating}
      ${p.desc ? `<p class="muted small" style="margin:6px 0">${esc(p.desc)}</p>` : ''}<div class="tags">${k === 'mine' ? '<span class="badge cyan">My Build</span>' : k === 'com' ? '<span class="badge green">Community</span>' : ''}${p.hidden ? `<span class="badge red">${p.hidden === 2 ? 'taken down' : 'hidden: reported'}</span>` : ''}${(p.tags || []).map(t => `<span class="badge pink">${esc(t)}</span>`).join('')}${k === 'pm' ? '<span class="badge green">driven on a PS5</span>' : ''}${n ? `<span class="badge yellow">${n} picked</span>` : ''}</div>
      <div class="acacts"><button class="btn small primary lit" data-act="ac-pm-add" data-id="${esc(p.id)}" ${left ? '' : 'disabled title="No free garage spot left: replace a car instead"'}>Add to garage</button>${replace}
        <button class="btn small" data-act="ac-pm-3d" data-id="${esc(p.id)}">3D preview</button>${photoActs}${shareAct}${mineActs}${comActs}</div></div></div>`;
  }
  async function loadPremades() {
    if (S.pm || S.pmWait) return;
    S.pmWait = true;
    try { S.pm = (await api('/api/garage/premades')).premades || []; } catch { S.pm = []; }
    S.pmWait = false; render(true);
  }
  // Save Garage's car pictures (carpics/manifest.json beside the 3D assets, "save-garage-carpics/1")
  async function loadCarpics() {
    if (S.cpics !== undefined || S.cpicsWait) return;
    S.cpicsWait = true;
    try {
      const base = (await api('/api/models3d'))?.assets?.base;
      if (!base) throw new Error('off');
      const r = await fetch(new URL('carpics/manifest.json', base).href, {credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors', signal: AbortSignal.timeout(20000)});
      const j = await r.json();
      if (j?.format !== 'save-garage-carpics/1' || !/^v\d{1,3}$/.test(j.set || '')) throw new Error('format');
      const dir = new URL(`carpics/${j.set}/`, base).href, ok = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => typeof v === 'string' && /^[0-9a-f]{8}\/[0-9a-z:]{1,40}$/.test(v)));
      const configs = {};
      for (const [h, ns] of Object.entries(j.configs || {})) if (Array.isArray(ns)) configs[h] = new Set(ns.map(String));
      S.cpics = {dir, models: ok(j.models), police: ok(j.police), standouts: ok(j.standouts), configs};
    } catch { S.cpics = null; }
    S.cpicsWait = false; render(true);
  }
  const acImg = url => `<div class="acpic" style="background-image:url('${esc(url)}')"></div>`;
  // a community build with several in-game photos: arrows and dots over its picture
  const comGallery = (x, u) => { const n = x.photos, i = Math.min(S.comPic?.[x.cid] || 0, n - 1);
    return `<div class="acpic gal" style="background-image:url('${esc(u)}')"><button class="gal-b l" data-act="com-pic" data-cid="${esc(x.cid)}" data-d="-1" aria-label="Previous photo">‹</button><button class="gal-b r" data-act="com-pic" data-cid="${esc(x.cid)}" data-d="1" aria-label="Next photo">›</button>
      <span class="gal-dots">${Array.from({length: n}, (_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</span><span class="gal-n">${i + 1} / ${n}</span></div>`; };
  function acPic(G, kind, x) {
    const C = S.cpics;
    if (kind === 'premade') { const u = buildPicUrl(x); if (u) return x.kind === 'com' && (x.photos || 0) > 1 ? comGallery(x, u) : acImg(u); }
    if (kind === 'standout' && x.image) return acImg(`art/standouts/${x.image}`);
    if (C) {
      let key = '';
      if (kind === 'police') key = C.police[x.id] || C.police[x.variant] || C.models[x.model] || '';
      else if (kind === 'standout') key = C.standouts[`${x.model}:${x.preset}`] || C.models[x.model] || '';
      else if (kind === 'premade') { const n = M3S?.closestCfg?.(x.model, x.car.words); key = n != null && C.configs[x.model]?.has(String(n)) ? `${x.model}/${n}` : C.models[x.model] || ''; }
      else key = C.models[x.model] || '';
      if (key) return acImg(`${C.dir}${key}-320.webp`);
    }
    const art = carPic(G, x.model);
    return art ? `<div class="acpic art" ${art}></div>` : '<div class="acpic none">no picture</div>';
  }
  // the build pictures of the Ready Modded cards: drawn from their own parts (modshop.js carPicture) once 3D is loaded
  function acPremadePics() {
    if (!M3() || !allBuilds().length) return;
    S.pmPic ||= {};
    for (const p of allBuilds()) {
      if (p.id in S.pmPic || (p.kind === 'com' && p.photo) || (artKey(p) && S.art?.items?.[artKey(p)])) continue;
      S.pmPic[p.id] = '';
      M3S.carPicture?.({model: p.model, words: p.car.words}, `${p.id}:2:${p.car.words.length}:${p.car.words[0]}`).then(u => { if (u) { S.pmPic[p.id] = u; render(true); } });
    }
  }
  const nameWords = G => (G.appNames || []);
  function nameSelect(G, id, cur, which) {
    const L = nameWords(G), first = L.filter(n => n.list === 'first'), last = L.filter(n => n.list === 'last');
    const opt = n => `<option value="${n.hash}" ${cur === n.hash ? 'selected' : ''}>${esc(n.text)}</option>`;
    return `<select data-act="ac-name" data-id="${esc(id)}" data-which="${which}" aria-label="Phone name, word ${which + 1}"><option value="00000000">${which ? '(no second word)' : '(no first word)'}</option>
      <optgroup label="First words">${first.map(opt).join('')}</optgroup><optgroup label="Last words">${last.map(opt).join('')}</optgroup></select>`;
  }
  const nameText = (G, w) => (w || []).map(h => nameWords(G).find(n => n.hash === h)?.text).filter(Boolean).join(' ');
  // a pick's own id: adds are 'a<i>', Ready Modded picks 's<i>'
  const acPick = (g, id) => id[0] === 's' ? g.shared[+id.slice(1)] : g.add[+id.slice(1)];
  // CUSTOMIZE BEFORE ADDING (Dec 10): a picked car gets its ride height and wheels, chrome rims and a rim before it goes in.
  // The choices are part words added to (and taken out of) the car's record as it is written: an add's "words", a
  // build's own word list. p.cust = {kits: {id: true}, chrome: bool, rim: part | null}.
  const LOWER_IDS = ['air', 'drop', 'lowrider'];
  function pickBlocked(p, id) {
    const on = p.cust?.kits || {};
    for (const [gname, ids] of Object.entries(ADDON_GROUPS)) {
      if (!ids.includes(id)) continue;
      for (const cg of ADDON_CLASH[gname]) for (const o of ADDON_GROUPS[cg]) if (o !== id && on[o]) return o;
    }
    return null;
  }
  function rimWordsAll() {
    const C = M3S?.ready?.(); if (!C) return [];
    return [...new Set(['rims', 'rims_rear'].flatMap(n => (C.slotByName[n]?.parts || []).map(x => x.part)))];
  }
  function custWords(p) {
    const c = p.cust || {}, add = [], rm = [];
    const kits = Object.keys(c.kits || {}).filter(k => c.kits[k] && ADDONS[k]);
    for (const k of kits) { add.push(...ADDONS[k].add); rm.push(...addonDrop(k)); }
    if (kits.some(k => LOWER_IDS.includes(k))) rm.push(...SUSP_STOCK);
    let A = [...new Set(add)];
    if (A.includes(SIZE_MAX)) { A = A.filter(w => w === SIZE_MAX || !SIZE_WORDS.includes(w)); rm.push(...OTHER_SIZES); }
    if (c.chrome) { A.push(...RIMC_CHROME, ...RIMC_LIP_CHROME); rm.push(...RIMC_LIP_DEFAULT, ...RIMC_MARK); }
    const all = rimWordsAll().length ? rimWordsAll() : c.rimAll || [];
    if (c.rim && all.length) { A.push(c.rim); rm.push(...all.filter(w => w !== c.rim)); }   // never two rims: without the list, no rim change
    A = [...new Set(A)];
    const R = [...new Set(rm)].filter(w => !A.includes(w));
    return A.length || R.length ? {add: A, remove: R} : null;
  }
  const custCount = p => Object.values(p.cust?.kits || {}).filter(Boolean).length + (p.cust?.chrome ? 1 : 0) + (p.cust?.rim ? 1 : 0);
  function custPanel(G, id, p) {
    const model = p.model || p.car?.model, C = M3S?.ready?.(), R = S.acRim ||= {t: '', q: ''};
    if (!C && !M3W) m3Load();
    const rimType = w => rimTypeOf(G, w);
    let rims = [];
    if (C) { const seen = new Set(); rims = (C.slotByName.rims?.parts || []).filter(x => x.pieces && !seen.has(x.part) && seen.add(x.part)); }
    const q = R.q.trim().toLowerCase(), cnt = {};
    for (const x of rims) cnt[rimType(x.part)] = (cnt[rimType(x.part)] || 0) + 1;
    const shown = rims.filter(x => (!R.t || rimType(x.part) === R.t) && (!q || (shopName(x.part) || x.modelName).toLowerCase().includes(q))).slice(0, 36);
    const rimNow = p.cust?.rim;
    return `<div class="card" style="margin:6px 0 12px;padding:14px">
      <p class="muted small" style="margin:0 0 6px">Lift, drop, wheel size, offset, camber, tires and engine: press <b>Tune it</b> (no need to save the car in first).</p>
      <div class="mo-sec" style="margin:8px 0 6px">Rims</div>
      <div class="kts"><button class="kt${p.cust?.chrome ? ' on' : ''}" data-act="ac-chrome" data-pick="${esc(id)}" aria-pressed="${!!p.cust?.chrome}"><span class="kt-ic">${kitIcon('hugerim')}</span><span class="kt-tx"><b>Chrome rims</b><span>Chrome all over, face and lip.</span></span></button>
        <button class="kt${rimNow === '41b3c6f6' ? ' on' : ''}" data-act="ac-rim" data-pick="${esc(id)}" data-part="41b3c6f6" ${C ? '' : 'disabled'}><span class="kt-ic">${kitIcon('bigwheel')}</span><span class="kt-tx"><b>’07 Buffalo rim</b><span>A big chrome rim that fits most cars.</span></span></button>
        <button class="kt${!rimNow ? ' on' : ''}" data-act="ac-rim" data-pick="${esc(id)}" data-part=""><span class="kt-ic">${kitIcon('bigwheel')}</span><span class="kt-tx"><b>Keep its own rim</b><span>The rim the car comes with.</span></span></button></div>
      ${C ? `<div class="row" style="margin:10px 0 6px;gap:8px"><input type="search" id="ac-rimq" data-keep placeholder="Search rims" value="${esc(R.q)}" style="flex:1;min-width:160px">${rimNow && rimNow !== '41b3c6f6' ? `<span class="badge pink">picked: ${esc(shopName(rimNow) || rimNow)}</span>` : ''}</div>
        <div class="acsubs" style="margin:0 0 8px"><button class="acsub${!R.t ? ' on' : ''}" data-act="ac-rimtype" data-t="">All</button>${RIM_TYPES.filter(([k]) => cnt[k]).map(([k, l]) => `<button class="acsub${R.t === k ? ' on' : ''}" data-act="ac-rimtype" data-t="${k}">${esc(l)} <span>${cnt[k]}</span></button>`).join('')}</div>
        <div class="mx-parts" style="max-height:330px">${shown.map(x => `<button class="mxp ${x.part === rimNow ? 'cur' : ''}" data-act="ac-rim" data-pick="${esc(id)}" data-part="${x.part}">${mxPic(x.part, x.model)}<b>${esc(shopName(x.part) || x.modelName)}</b><span class="muted small">${esc(x.modelName)}</span></button>`).join('')}</div>`
        : '<p class="muted small"><span class="spin"></span> Loading the rims from the 3D parts…</p>'}
    </div>`;
  }
  function acPickRow(G, g, id, label, extra) {
    const p = acPick(g, id), nm = nameText(G, p.name);
    return `<div class="acpick"><div class="grow"><b>${esc(label)}</b> <span class="muted small">${extra}</span></div>
      <label class="small">Phone name ${nameSelect(G, id, p.name?.[0], 0)} ${nameSelect(G, id, p.name?.[1], 1)}</label>
      <label class="small">Plate <input type="text" data-act="ac-plate" data-id="${esc(id)}" maxlength="8" placeholder="${esc(p.car?.plate?.replace(/\s+/g, ' ') || 'SAV GAR')}" value="${esc(p.plate || '')}" style="width:96px;text-transform:uppercase"></label>
      ${nm ? `<span class="badge cyan">“${esc(nm)}”</span>` : ''}<button class="btn small primary" data-act="tn-open" data-key="new:${esc(p.uid || '')}" ${p.uid && !p.edition ? '' : 'disabled'}>Tune it</button><button class="btn small primary" data-act="mx-open" data-key="new:${esc(p.uid || '')}" ${p.uid && !p.edition && !p.standout ? '' : 'disabled'}>Mod shop</button>${custCount(p) ? `<span class="badge pink" title="Picked before with Customize; they’re on the car in the Mod shop">${custCount(p)} rim pick${custCount(p) === 1 ? '' : 's'}</span>` : ''}<button class="btn small danger" data-act="ac-undo" data-id="${esc(id)}">Undo</button></div>
`;
  }
  function viewAddCar(o = {}) {
    const s = slot(), G = S.garage[s.file];
    if (!G) { loadGarage(s.file); return `<div class="page">${pageHead('Add a car', 'green')}<p class="muted"><span class="spin"></span> Reading the garage…</p></div>`; }
    loadMyBuilds(); loadCarpics(); loadCs(); loadArt(); loadFavs();
    const d = draft(s.file), g = d.garage, A = S.ac ||= {cat: 'ready', sub: '', q: ''}, q = A.q.trim().toLowerCase();
    planSpots(G, g);                              // gives every pick its id (Tune it) before the cards draw
    if (o.showroom) { A.cat = 'ready'; if (!S.srInit && S.cs) { A.sub = S.cs.url ? 'com' : 'pm'; S.srInit = true; } }
    const cat = catIndex(G), has = new Set((G.vehicles || []).map(v => v.model));
    const used = g.add.length + g.shared.filter(x => !x.replace).length, left = Math.max(0, (G.freeSpots || 0) - used);
    const match = (...xs) => !q || xs.some(x => String(x || '').toLowerCase().includes(q));
    // the lists, each item {kind, key, label, sub, model, ...}
    const ready = allBuilds().filter(p => match(p.label, p.modelLabel, p.desc, ...(p.tags || [])));
    const road = (G.catalogue || []).filter(c => !c.noRecord && !c.edition && !c.special && AC_ROAD.includes(c.class) && match(c.label, c.name, c.class));
    const police = (G.policeLooks || []).filter(x => match(x.label, x.modelLabel, x.group));
    const standouts = (G.standouts || []).filter(x => match(x.name));
    const special = (G.special || []).map(x => ({...cat.get(x.model), ...x})).filter(x => x.label && match(x.label, x.class));
    const counts = {ready: ready.length, cars: road.length, police: police.length, standouts: standouts.length, special: special.length};
    if (!counts[A.cat] && q) A.cat = Object.keys(counts).find(k => counts[k]) || A.cat;
    const chips = AC_CATS.map(([k, l, t]) => `<button class="acchip ${t}${A.cat === k ? ' on' : ''}" data-act="ac-cat" data-cat="${k}">${esc(l)} <span>${nf.format(counts[k])}</span></button>`).join('');
    let subs = [], items = [];
    if (A.cat === 'cars') {
      const by = new Map(); for (const c of road) by.set(c.class, (by.get(c.class) || 0) + 1);
      subs = AC_ROAD.filter(c => by.get(c)).map(c => [c, c, by.get(c)]);
      items = road.filter(c => !A.sub || c.class === A.sub).sort((a, b) => (a.tag === 'garage_seen' ? 0 : 1) - (b.tag === 'garage_seen' ? 0 : 1) || a.label.localeCompare(b.label));
    } else if (A.cat === 'police') {
      subs = AC_POLICE.map(([k, l]) => [k, l, police.filter(x => x.group === k).length]).filter(x => x[2]);
      items = police.filter(x => !A.sub || x.group === A.sub);
    } else if (A.cat === 'standouts') {
      subs = [['standout', 'Standouts', standouts.filter(x => !x.look).length], ['look', 'Game looks', standouts.filter(x => x.look).length]].filter(x => x[2]);
      items = standouts.filter(x => !A.sub || (A.sub === 'look') === !!x.look);
    } else if (A.cat === 'special') items = special;
    else {
      if (S.cs?.url) { if (S.com && (S.com.q || '') !== A.q.trim()) { S.com.q = A.q.trim(); loadCom(true); } else { S.com ||= {sort: 'top', q: A.q.trim()}; loadCom(); } loadComFavs(); }
      const favSet = new Set(S.favs?.builds || []), comList = (S.com?.builds || []).map(comItem), favs = ready.filter(p => favSet.has(favKey(p)));
      subs = [['mine', 'My Builds', ready.filter(p => p.kind === 'mine').length],
        ['com', 'Community', S.com?.total ?? 0], ['fav', '♥ Favorites', favs.length]];
      items = A.sub === 'fav' ? favs : A.sub === 'com' ? comList : A.sub ? ready.filter(p => p.kind === A.sub) : [...ready.filter(p => p.kind !== 'com'), ...comList];
    }
    if (A.sub && !subs.some(x => x[0] === A.sub)) A.sub = '';
    const subsShown = A.cat === 'ready' ? subs : subs;
    const subRow = subs.length ? `<div class="acsubs"><button class="acsub${!A.sub ? ' on' : ''}" data-act="ac-sub" data-sub="">All <span>${nf.format(subs.reduce((n, x) => n + x[2], 0))}</span></button>${subs.map(([k, l, n]) => `<button class="acsub${A.sub === k ? ' on' : ''}" data-act="ac-sub" data-sub="${esc(k)}">${esc(l)} <span>${nf.format(n)}</span></button>`).join('')}</div>` : '';
    const freeIn = (G.spots || []).filter(sp => sp.free && !sp.ambient && !sp.experimental);
    const pickedN = (pred) => g.add.filter(pred).length;
    const btnAdd = (attrs, n) => `<button class="btn small ${n ? '' : 'primary lit'}" ${attrs} ${left ? '' : 'disabled title="No free garage spot left"'}>${n ? `+ Add another (${n} picked)` : '+ Add'}</button>`
      // EDIT IT STRAIGHT AWAY (Dec 12): the wrench picks the car and opens it in Tuning, before anything is saved
      + `<button class="btn small icon" ${attrs.replace('data-act="ac-add"', 'data-act="ac-add" data-edit="1"')} ${left ? '' : 'disabled'} title="Add it and tune it now: ride height, wheels, tires, engine" aria-label="Add it and tune it now"><svg viewBox=\"0 0 24 24\" width=\"16\" height=\"16\" aria-hidden=\"true\"><path fill=\"currentColor\" d=\"M22.7 19.3l-6.2-6.2a6 6 0 0 0-7.6-7.6l3.6 3.6-2.8 2.8-3.6-3.6a6 6 0 0 0 7.6 7.6l6.2 6.2a1 1 0 0 0 1.4 0l1.4-1.4a1 1 0 0 0 0-1.4z\"/></svg></button>`;
    let cards = '', cardsTop = '', cardsBottom = '';
    if (A.cat === 'ready') {
      if (!M3()) m3Load(); else acPremadePics();
      const mine = (G.vehicles || []).filter(v => v.key && v.where === 'garage' && v.spotId && !g.shared.some(x => x.replace === v.key));
      cards = items.map(p => buildCard(G, g, p, left, mine)).join('');
      const C = S.com || {}, showCom = A.sub === 'com' || !A.sub;
      const comTop = !showCom ? '' : !S.cs ? '' : !S.cs.url ? (A.sub === 'com' ? '<div class="note yellow">The community server isn’t set up in this copy of the app yet.</div>' : '')
        : `${C.botw && !A.q.trim() ? `<div class="botw"><div class="botw-h"><span class="neon yellow soft">Build of the week</span><span class="muted small">${C.botwHow === 'picked' ? 'picked by Predatuh' : 'the best-rated build'}</span></div>${buildCard(G, g, comItem(C.botw), left, mine)}</div>` : ''}
          ${A.sub === 'com' ? `<div class="acsubs">${[['top', 'Top rated'], ['new', 'Newest'], ['week', 'This week'], ['adds', 'Most added']].map(([k, l]) => `<button class="acsub${C.sort === k ? ' on' : ''}" data-act="com-sort" data-sort="${k}">${l}</button>`).join('')}<button class="btn small" data-act="com-reload" style="margin-left:auto">Refresh</button></div>` : ''}
          ${C.err ? `<div class="note red small">Community: ${esc(comErr(C.err))}.</div>` : C.wait && !C.builds ? '<p class="muted"><span class="spin"></span> Loading the community builds…</p>' : ''}`;
      const comMore = A.sub === 'com' && (C.builds || []).length < (C.total || 0) ? `<div class="row" style="margin-top:12px"><button class="btn" data-act="com-more">${C.wait ? '<span class="spin"></span> ' : ''}Show more (${nf.format(C.total - C.builds.length)} left)</button></div>` : '';
      if (A.sub === 'com' && S.cs?.url && C.builds && !C.builds.length && !C.err) cards = `<p class="empty">${A.q.trim() ? 'No community build matches that search.' : 'No community builds yet. Share one of yours: My Builds → Share to Community.'}</p>`;
      if (A.sub === 'fav' && !items.length) cards = '<p class="empty">No favorites yet. Press ♡ on a build to keep it here.</p>';
      cardsTop = comTop; cardsBottom = comMore;
      if (!S.mb) cards = '<p class="muted"><span class="spin"></span> Loading the builds…</p>';
      else if (A.sub === 'mine' && !items.length) cards = '<p class="empty">No builds of your own yet. On Garage (a car’s card) or Mod shop, press <b>Save as My Build</b>, or import a build code someone shared with you.</p>';
    } else if (A.cat === 'cars') {
      cards = items.map(c => { const n = pickedN(a => a.model === c.model && !a.police && !a.standout && !a.policeSpec);
        return `<div class="accard cyan${n ? ' on' : ''}">${acPic(G, 'model', c)}<div class="acbody"><div class="nm">${esc(c.label)}</div><div class="meta">${esc(c.class)}</div>
          <div class="tags"><span class="badge ${c.tag === 'garage_seen' ? 'green' : 'yellow'}">${c.tag === 'garage_seen' ? 'the game parks these' : 'may not spawn'}</span>${has.has(c.model) ? '<span class="badge cyan">you have one</span>' : ''}${c.crashWarn ? '<span class="badge red">crash reports</span>' : ''}</div>
          <div class="acacts">${btnAdd(`data-act="ac-add" data-model="${c.model}"`, n)}</div></div></div>`; }).join('');
    } else if (A.cat === 'police') {
      cards = items.map(x => { const n = pickedN(a => a.model === x.model && (x.policeSpec ? a.policeSpec : a.police && (a.variant || null) === (x.variant || null)));
        const cfg = x.config == null ? '' : `${x.configExact ? 'Game configuration' : 'Closest game configuration'} ${x.config}`;
        return `<div class="accard purple${n ? ' on' : ''}">${acPic(G, 'police', x)}<div class="acbody"><div class="nm">${esc(x.label)}</div><div class="meta">Base model: ${esc(x.modelLabel)}${cfg ? ' · ' + cfg : ''}</div>
          <div class="tags">${x.policeSpec ? '<span class="badge purple">Police spec</span>' : x.unmarked ? '<span class="badge purple">Unmarked</span>' : x.slicktop ? '<span class="badge purple">Slicktop</span>' : x.roofBar?.length ? '<span class="badge purple">Roof light bar</span>' : ''}${x.kind === 'ambulance' ? '<span class="badge">Ambulance</span>' : x.kind === 'fire' ? '<span class="badge">Fire truck</span>' : ''}${x.experimental ? '<span class="badge yellow">experimental</span>' : ''}${x.tested ? '<span class="badge green">Tested on a PS5</span>' : '<span class="badge">Not tested yet</span>'}</div>
          <div class="acacts">${btnAdd(`data-act="ac-add" data-model="${x.model}" data-police="${x.policeSpec ? 'spec' : '1'}" data-variant="${esc(x.variant || '')}"`, n)}</div></div></div>`; }).join('');
    } else if (A.cat === 'standouts') {
      cards = items.map(x => { const i = g.add.findIndex(a => a.standout === x.preset && a.model === x.model);
        return `<div class="accard yellow${i >= 0 ? ' on' : ''}">${acPic(G, 'standout', x)}<div class="acbody"><div class="nm">${esc(x.name)}</div><div class="meta">${x.look ? `Game look${x.config != null ? ' · configuration ' + x.config : ''}` : 'Standout vehicle'}${x.registered ? ' · registered' : ''}</div>
          <div class="tags"><span class="badge yellow">experimental</span>${x.oversized ? '<span class="badge red">big record</span>' : ''}</div>
          <div class="acacts">${i >= 0 ? `<span class="badge green">goes in ${esc(g.add[i].spot)}</span>` : freeIn.length ? `<select data-act="ac-standout" data-model="${x.model}" data-preset="${x.preset}"><option value="">Add to a garage spot…</option>${freeIn.filter(sp => !g.add.some(a => a.spot === sp.id)).map(sp => `<option value="${esc(sp.id)}">${esc(sp.label)}, spot ${sp.index + 1}</option>`).join('')}</select>` : '<span class="muted small">Needs a free indoor spot in a garage you own.</span>'}</div></div></div>`; }).join('');
    } else {
      cards = items.map(x => { const n = pickedN(a => a.model === x.model && !a.police && !a.standout);
        return `<div class="accard orange${n ? ' on' : ''}">${acPic(G, 'model', x)}<div class="acbody"><div class="nm">${esc(x.label)}</div><div class="meta">${esc(x.class || '')}</div>
          <div class="tags">${x.tested ? '<span class="badge green">Tested on a PS5</span>' : '<span class="badge">Not tested yet</span>'}<span class="badge yellow">experimental</span></div>
          <div class="acacts">${btnAdd(`data-act="ac-add" data-model="${x.model}" data-special="1"`, n)}</div></div></div>`; }).join('');
    }
    // your picks: every car going in, with its phone name and plate
    const label = a => a.standout ? (G.standouts || []).find(x => x.preset === a.standout)?.name || 'Standout' : a.police || a.policeSpec ? (G.policeLooks || []).find(x => x.model === a.model && (a.policeSpec ? x.policeSpec : (x.variant || null) === (a.variant || null) && !x.policeSpec))?.label || 'Police car' : cat.get(a.model)?.label || a.model;
    const picks = [...g.add.map((a, i) => acPickRow(G, g, 'a' + i, label(a), a.spot ? `spot ${esc(a.spot)}` : 'first free garage spot')),
      ...g.shared.map((x, i) => acPickRow(G, g, 's' + i, '★ ' + x.label, x.replace ? `in place of your ${esc((G.vehicles || []).find(v => v.key === x.replace)?.label || 'car')}` : 'first free garage spot'))];
    if (o.showroom) return `<div class="page"><header class="gh-h"><div><div class="gh-k">${s.workbench ? 'Build mode · no save open' : `${nf.format(G.freeSpots ?? 0)} free garage spots · ${nf.format(left)} left after your picks`}</div><h1 class="gh-t yellow">Showroom</h1></div>
        <div class="row"><button class="btn primary lit" data-act="post-build">${navSvg('post', 16)} Post a build</button><button class="btn" data-act="mb-import">Import a build code</button><a class="btn small" href="#/addcar">Add any car →</a></div></header>
      ${parkWarn(G, left, (G.spots || []).filter(sp => sp.ambient && sp.free).length)}
      <p class="lead" style="margin-top:-6px">Finished builds to drop in your garage: your own builds and builds other players posted. Rate them 1 to 10, favorite them, or put one in place of a car you have.</p>
      <div class="row"><input type="search" id="acq" data-keep placeholder="Search builds: Bison, lowered, chrome, a builder’s name…" value="${esc(A.q)}" style="flex:1;min-width:240px"></div>
      ${subRow}
      ${picks.length ? `<div class="card tube green"><div class="row"><h3 style="margin:0">Your picks (${picks.length})</h3><button class="btn small" data-act="ac-autoname" style="margin-left:auto">Give each a different phone name</button></div>${picks.join('')}</div>` : ''}
      ${cardsTop}<div class="acgrid">${cards || '<p class="empty">Nothing here matches.</p>'}</div>${cardsBottom}</div>`;
    return `<div class="page">${pageHead('Add a car', 'green', s.workbench ? 'Build mode (no save open): pick cars to build, then tune them and save them to My Builds from the Garage page.' : `${nf.format(G.freeSpots ?? 0)} free garage spots · ${nf.format(left)} left after your picks. Nothing goes in until you save on Save & download.`)}
      ${parkWarn(G, left, (G.spots || []).filter(sp => sp.ambient && sp.free).length)}
      <div class="row"><input type="search" id="acq" data-keep placeholder="Search every category: Bison, Buffalo, police, chrome…" value="${esc(A.q)}" style="flex:1;min-width:240px"><a class="btn small" href="#/garage">← Garage</a></div>
      <div class="acchips">${chips}</div>${subRow}
      ${picks.length ? `<div class="card tube green"><div class="row"><h3 style="margin:0">Your picks (${picks.length})</h3><button class="btn small" data-act="ac-autoname" style="margin-left:auto">Give each a different phone name</button></div>
        <p class="muted small" style="margin:6px 0 10px">A phone name is two words from the game’s own lists (the phone app has no free text). Naming each test car differently makes them easy to find in the phone. Plates: up to 3 letters or numbers, a space, up to 3 more.</p>${picks.join('')}</div>` : ''}
      ${A.cat === 'ready' ? `<div class="note pink small">Ready-made builds: add one to a free spot, or pick a car of yours for it to replace (that car comes out of the save). <b>My Builds</b> are cars you saved yourself (Save as My Build on a car), kept on this PC for any save. <span class="badge yellow">experimental</span>
        <div class="row" style="margin-top:8px"><button class="btn small" data-act="mb-import">Import a build code</button></div></div>` : ''}
      ${A.cat === 'police' ? '<p class="muted small">Police and emergency looks are Save Garage’s, grouped by its departments. The variants marked experimental are the game’s own configurations, not tested on a PS5 yet.</p>' : ''}
      ${A.cat === 'standouts' ? '<p class="muted small">Each goes into a free indoor spot of a standard garage you own.</p>' : ''}
      ${cardsTop}<div class="acgrid">${cards || '<p class="empty">Nothing here matches.</p>'}</div>${cardsBottom}
      ${S.cpics ? '<p class="muted small" style="margin-top:12px">Car pictures: Save Garage 3D assets (savegarage.dev).</p>' : ''}</div>`;
  }
  // phone names for every pick that has none: a different pair for each (Predatuh's tests)
  function acAutoName(G, g) {
    const L = nameWords(G), first = L.filter(n => n.list === 'first'), last = L.filter(n => n.list === 'last'), used = new Set();
    for (const v of G.vehicles || []) if (v.nameWords) used.add(v.nameWords.join(':'));
    for (const p of [...g.add, ...g.shared]) if (p.name) used.add(p.name.join(':'));
    let i = 0;
    for (const p of [...g.add, ...g.shared]) {
      if (p.name && p.name.some(h => h !== '00000000')) continue;
      for (; i < first.length * last.length; i++) { const pair = [first[(i * 7) % first.length].hash, last[(i * 11) % last.length].hash]; if (!used.has(pair.join(':'))) { p.name = pair; used.add(pair.join(':')); i++; break; } }
    }
  }
  async function acPreview3d(p) {
    modal(`<div class="box tube pink" style="width:min(900px,94vw)"><div class="row"><h2 class="neon pink soft" style="margin:0">${esc(p.label)}</h2><button class="btn small" data-act="modal-close" style="margin-left:auto">Close</button></div>
      <div class="m3-wrap"><div id="ac3d" style="height:min(60vh,520px);margin-top:10px;border-radius:12px;overflow:hidden"></div>${M3_WARN}</div><p class="muted small" id="ac3d-msg">Loading the 3D parts…</p></div>`);
    try {
      await m3Load();
      if (!M3()) throw new Error(M3MSG || '3D is off');
      const host = $('#ac3d'); if (!host) return;
      S.ac3d?.dispose?.(); S.ac3d = new M3S.Mod3D(host);
      await S.ac3d.show({model: p.model, words: p.car.words}, M3S.wheelSwaps?.({model: p.model, words: p.car.words}) || {});
      const m = $('#ac3d-msg'); if (m) m.textContent = 'Drag to turn it. The ride height isn’t shown: the 3D model sits at stock height.';
    } catch (e) { const m = $('#ac3d-msg'); if (m) m.textContent = 'Couldn’t show it in 3D: ' + (e.message || e); }
  }

  // ================================================================ MORE TOOLS (the classic editor, for now)
  function viewTools() {
    const tools = [['player', 'Lucia & Jason', 'Health, armour, skills, profile, levels, capacity bars', 'cyan'], ['world', 'World & map', 'Time of day, reveal the map', 'green'],
      ['teleport', 'Teleport', 'Map, named spots, exact position', 'purple'], ['gear', 'Weapons & gear', 'Guns, finishes, parts, consumables, missing ammo', 'orange'],
      ['looks', 'Wardrobe extras', 'Any item, outfit builder, share codes, hair, tattoos', 'pink'], ['garagex', 'Garage extras', 'Properties, standouts, police, editions, remove cars', 'cyan'],
      ['completion', '100% completion', 'Checklist, collectibles, stunts, cheats, missed events', 'yellow'], ['stats', 'Stats', 'Featured stats and every stat in the save', 'cyan'],
      ['trophies', 'Trophies', 'Set the progress behind trophies, profile awards', 'yellow'], ['savedata', 'Save data', 'Every raw value, section by section', 'red']];
    return `<div class="page">${pageHead('More tools', 'yellow', 'Every tool of the classic editor now has a page here. Each one keeps its edits until you save on Save & download.')}
      <div class="tools">${tools.map(([r, n, d, t]) => `<a class="card tube ${t} tool" href="#/${r}"><span class="tool-name neon ${t} soft">${esc(n)}</span><span class="muted small">${esc(d)}</span></a>`).join('')}</div>
      <div class="card"><h3 style="margin-top:0">Still only in the classic editor</h3><p class="muted">Xbox save files from this PC (your Xbox cloud saves are on Home: pick Xbox), VIctory and Whiplash saves, and the 3D outfit preview. <a href="classic.html">Open the classic editor</a> for those; it opens the same save.</p>
      ${totalDraft() ? '<div class="note yellow"><b>Save your edits first.</b> Edits made here and not saved yet don’t show in the classic editor.</div>' : ''}</div></div>`;
  }

  // ================================================================ SAVE & SEND
  // WHEEL GUARD (Predatuh, Dec 10): a save that would take a car's last rim or last tyre off without putting another on
  // is refused, so no car leaves the editor with a missing wheel (a factory car with no rim or tyre part at all uses its
  // built-in wheel and is fine; it's taking the part away that breaks it). Returns ['<car>: no rim', ...].
  function wheelProblems(file) {
    const C = M3S?.ready?.(), parts = patchBody(file).garage?.parts || [], out = [];
    if (!C) return out;
    const slotOf = (w, m) => C.garage[m]?.mods[w]?.slot ?? (C.byPart[w] || [])[0]?.slot;
    const hashes = n => [C.slotByName[n]?.hash, C.slotByName[n + '_rear']?.hash].filter(Boolean);
    const RIM = hashes('rims'), TYRE = hashes('tyres');
    for (const e of parts) {
      const car = (S.garage[file]?.vehicles || []).find(c => c.key === e.key); if (!car) continue;
      const before = car.partWords || car.mods?.words || [], rm = new Set(e.remove || []);
      const after = [...before.filter(w => !rm.has(w)), ...(e.add || [])];
      const has = (ws, set) => ws.some(w => set.includes(slotOf(w, car.model)));
      const name = `${car.label}${car.plate ? ' (' + car.plate.replace(/\s+/g, ' ') + ')' : ''}`;
      if (has(before, RIM) && !has(after, RIM)) out.push(`${name}: no rim`);
      if (has(before, TYRE) && !has(after, TYRE)) out.push(`${name}: no tyre`);
    }
    return out;
  }
  function patchBody(file) {
    const d = draft(file), g = d.garage, body = {slot: file, selectionId: ST.selectionId};
    if (Object.keys(d.money).length) body.money = Object.values(d.money);
    if (Object.keys(d.ammo).length) body.ammo = Object.values(d.ammo);
    if (Object.keys(d.items || {}).length) body.items = {add: Object.values(d.items)};
    const oe = Object.fromEntries(Object.entries(d.outfitEditor || {}).filter(([, v]) => Object.keys(v?.slots || {}).length));
    if (Object.keys(oe).length) body.outfitEditor = oe;
    if (d.removeClothing?.all?.length) body.removeClothing = {all: d.removeClothing.all};
    if (d.naked?.length) body.naked = d.naked;
    const garage = {};
    const ADD_KEYS = ['model', 'police', 'variant', 'policeSpec', 'standout', 'spot', 'plate', 'name'];
    const GP = S.garage[file], plan = GP ? planSpots(GP, g) : new Map();   // every pick gets its garage spot here (never outside)
    let pendingMM = false;
    if (g.add.length) garage.add = g.add.map(a => { const o = Object.fromEntries(ADD_KEYS.filter(k => a[k] !== undefined && a[k] !== null && a[k] !== '').map(k => [k, a[k]]));
      if (!o.spot && !a.edition && !a.standout && plan.get(a.uid)) o.spot = plan.get(a.uid);
      const w = !a.standout && custWords(a), pe = pendingEdits(g, 'new:' + a.uid);       // + what was tuned before it's in
      if (w || pe.add.length || pe.remove.length) { const A = [...new Set([...(w?.add || []), ...pe.add])], rmv = new Set([...(w?.remove || []), ...pe.remove]);
        o.words = {add: A, remove: [...rmv].filter(x => !A.includes(x))}; }
      if (pe.mm) { o.mmswap = pe.mm; pendingMM = true; }
      const sm = Object.fromEntries(Object.entries(g.mods['new:' + a.uid] || {}));    // the Mod shop's shop options (Save Garage MODS on an add)
      if (Object.keys(sm).length && !a.standout && !a.edition) { o.mods = sm; pendingMM = true; }
      return o; });
    if (pendingMM || g.add.some(a => pendingEdits(g, 'new:' + a.uid).add.length)) garage.experimental = true;
    if (g.add.some(a => a.variant || a.standout || a.policeSpec || a.special || custCount(a))) garage.experimental = true;
    // READY MODDED: premade builds go in as shared cars (vehicleshare.py), into a free spot or in place of a car
    const custCar = x => { const c = custCarOf(x), pe = pendingEdits(g, 'new:' + x.uid), add = [...pe.add], rmv = new Set(pe.remove);
      for (const [slot, part] of Object.entries(g.mods['new:' + x.uid] || {})) {   // a build's shop options go in as words
        const opts = (S.garage[file]?.mods?.models?.[c.model] || []).find(y => y.slot === slot)?.options || [];
        for (const w of opts) if (w !== part) rmv.add(w);
        if (part) add.push(part);
      }
      if (!add.length && !rmv.size) return c;
      return {...c, words: [...c.words.filter(v => !rmv.has(v) || add.includes(v)), ...add.filter(v => !c.words.includes(v))]}; };
    if (g.shared.length) { garage.shared = g.shared.map(x => ({car: custCar(x), ...(x.replace ? {replace: x.replace} : {}), ...(x.plate ? {plate: x.plate} : {}), ...(x.name ? {name: x.name} : {})})); garage.experimental = true; }
    const own = Object.entries(g.own), owned = new Set(own.map(([k]) => k)), notOwned = ([k]) => !owned.has(k) && !String(k).startsWith('new:');
    for (const [, o] of own) if (o.replace) owned.add(o.replace);
    if (own.length) { garage.remove = own.map(([k, o]) => o.loose ? o.replace : k).filter(Boolean); if (!garage.remove.length) delete garage.remove;
      garage.add = (garage.add || []).concat(own.map(([k, o]) => ({model: o.model, spot: o.spot, clone: k}))); garage.experimental = true; }
    const plates = Object.values(g.plates).filter(p => !owned.has(p.key));
    if (plates.length) garage.plates = plates;
    const ups = Object.entries(g.upgrades).filter(notOwned).filter(([, a]) => a.length).map(([key, add]) => ({key, add}));
    if (ups.length) garage.upgrades = ups;
    const resets = Object.keys(g.reset).filter(k => !owned.has(k) && !k.startsWith('new:'));
    if (resets.length) { garage.reset = resets; garage.experimental = true; }
    const Gs = S.garage[file], modsBy = {...g.mods};
    for (const k of resets) {
      const v = (Gs?.vehicles || []).find(c => c.key === k), set = {};
      for (const x of Gs?.mods?.models?.[v?.model] || []) { if (x.stock?.length) set[x.slot] = x.stock[0]; else if (x.nullable) set[x.slot] = null; }
      modsBy[k] = {...set, ...(g.mods[k] || {})};
    }
    const mods = Object.entries(modsBy).filter(notOwned).filter(([, m]) => Object.keys(m).length).map(([key, set]) => ({key, set, ...(g.force[key] ? {force: true} : {})}));
    if (mods.length) { garage.mods = mods; garage.experimental = true; }
    const names = Object.entries(g.names || {}).filter(notOwned).map(([key, name]) => ({key, name}));
    if (names.length) { garage.names = names; garage.experimental = true; }
    // TRACKERS OFF ON EVERY SAVE (Dec 11): the game can put its own tracker on a car it builds from a garage record (the
    // Sugoi in Tanner's Dec 11 download got the integrated one), and a mod shop won't let a car with a tracker in. So every
    // save the editor writes takes the tracker out of every car it can ("untrack", tested on a PS5 on 5 Dec 2026).
    const tracked = (S.garage[file]?.vehicles || []).filter(v => v.key && v.trackerKind && (v.trackerEdit || v.trackerExp) && !owned.has(v.key));
    const untrack = [...new Set([...Object.keys(g.untrack).filter(k => !owned.has(k)), ...tracked.map(v => v.key)])];
    if (untrack.length) { garage.untrack = untrack; if (tracked.some(v => v.trackerExp && !v.trackerEdit)) garage.experimental = true; }
    const pm = {};
    for (const [key, x] of Object.entries(g.parts)) if (x.add?.length) {
      pm[key] = {add: new Set(x.add), remove: new Set(), replace: x.replace !== false};
      const C = M3S?.ready?.(), car = (S.garage[file]?.vehicles || []).find(c => c.key === key);
      if (C && car && x.replace !== false) {           // FRONT AND REAR: a copied rim/tyre also takes out a separate rear one (3D data knows it)
        const slotOf = (w, m) => C.garage[m]?.mods[w]?.slot ?? (C.byPart[w] || [])[0]?.slot;
        for (const n of ['rims', 'tyres']) {
          const fr = C.slotByName[n], rr = C.slotByName[n + '_rear'];
          if (!fr || !rr || !x.add.some(w => slotOf(w, car.model) === fr.hash)) continue;
          for (const w of car.partWords || car.mods?.words || []) if (slotOf(w, car.model) === rr.hash && !x.add.includes(w)) pm[key].remove.add(w);
        }
      }
    }
    const mmSwaps = [];
    for (const [key, sw] of Object.entries(g.swap)) for (const x of Object.values(sw)) {
      if (key.startsWith('new:')) continue;               // a pending car's: in its add (above)
      if (x.rows && !notOwned([key])) continue;
      if (x.rows) { mmSwaps.push({key, ...(x.add?.length ? {put: x.add} : {}), ...(x.remove?.length ? {drop: x.remove} : {}), ...(x.rows.length ? {rows: x.rows} : {})}); continue; }
      const e = pm[key] ||= {add: new Set(), remove: new Set()};
      if (x.part) e.add.add(x.part);
      for (const w of x.add || []) e.add.add(w);
      for (const w of x.remove || []) e.remove.add(w);
    }
    for (const [key, e] of Object.entries(pm)) if (!key.startsWith('new:')) tnWins(g, key, e);   // TUNING: a slider's pick wins over a kit's same kind of part
    const parts = Object.entries(pm).filter(notOwned).map(([key, e]) => ({key, add: [...e.add], remove: [...e.remove].filter(w => !e.add.has(w)), ...(e.replace ? {replace: true} : {})})).filter(x => x.add.length || x.remove.length);
    if (parts.length) { garage.parts = parts; garage.experimental = true; }
    if (mmSwaps.length) { garage.mmSwaps = mmSwaps; garage.experimental = true; }
    cxBody(file, g, garage, notOwned);              // 1.2.2 car extras: bulletproof, finish, owners, police, condition, trunks
    if (Object.keys(garage).length) { if (file === AUTOSAVE) garage.autosave = true; body.garage = garage; }
    if (MORE().body) {                              // the ported tools (ple/more*.js); their garage edits join the Garage page's
      const {_garage, ...rest} = MORE().body(d.x || {}, file); Object.assign(body, rest);
      if (_garage) { const G = body.garage ||= {};
        for (const [k, v] of Object.entries(_garage)) G[k] = Array.isArray(v) ? [...(Array.isArray(G[k]) ? G[k] : []), ...v] : k === 'properties' ? {...(G.properties || {}), ...v} : v;
        if (file === AUTOSAVE) G.autosave = true; }
    }
    // GARAGE SPOTS (Dec 12): every add and build got its spot from planSpots above (a copy of a model the save has went
    // in before only with a spot of its own; now they all have one), and a build going in a free spot the same way
    if (body.garage?.shared?.length) for (const [i, x] of body.garage.shared.entries()) { const src = g.shared[i]; if (!x.replace && !x.spot && src && plan.get(src.uid)) x.spot = plan.get(src.uid); }
    return body;
  }
  // ---- PICKS NOT ON THE CAR'S LIST (Predatuh, Dec 13): a tester's save failed with "A mod picked isn't one of the
  // game's parts for this car" and nothing said which. Save & download now checks each Mod shop pick against the car's
  // own parts list before saving (the list the engine checks: G.mods.models), names the car, slot and part, and offers
  // Take it out, or Write it anyway (experimental: the engine's FORCE override, never for trackers). A refusal the engine
  // still makes comes back with error.mod (garage._mod_tag) and gets the same buttons on the job card.
  const HEX8 = /^(0x)?[0-9a-f]{8}$/i;
  const lowHex = w => String(w).toLowerCase().replace(/^0x/, '');
  function badPicks(file) {
    const g = draft(file).garage, G = S.garage[file], out = [];
    if (!G) return out;
    const name = key => { const v = carOf(file, key); return v ? (v.virtual ? `New ${v.appName || v.label}` : v.appName || v.label) : 'Car ' + key; };
    for (const [key, m] of Object.entries(g.mods)) {
      const v = carOf(file, key), list = v && G.mods?.models?.[v.model];
      if (!list) continue;
      for (const [slot, part] of Object.entries(m)) {
        const x = list.find(y => y.slot === slot);
        const why = !x ? 'slot' : part == null ? (x.nullable ? null : 'stock') : !HEX8.test(String(part)) ? 'code' : x.options.includes(lowHex(part)) ? null : 'part';
        if (why) out.push({key, car: name(key), slot, label: x?.label || slot, part, partName: part ? shopName(lowHex(part)) : null, why,
          canForce: why !== 'code' && !key.startsWith('new:'), forced: !!g.force[key] && why !== 'code'});
      }
    }
    const codeBad = (key, label, ws) => { const w = ws.find(z => z != null && !HEX8.test(String(z))); if (w !== undefined) out.push({key, car: name(key), slot: null, label, part: w, why: 'code', canForce: false}); };
    for (const [key, sw] of Object.entries(g.swap)) for (const x of Object.values(sw))
      codeBad(key, x.label || x.slot || 'part', [x.part, ...(x.add || []), ...(x.remove || []), ...(x.rows || []).map(r => r.item)]);
    for (const [key, x] of Object.entries(g.parts)) codeBad(key, 'copied parts', [...(x.add || [])]);
    return out;
  }
  const BAD_WHY = {part: 'isn’t one of the game’s parts for this car', slot: 'is for a slot this car doesn’t have', stock: 'leaves empty a slot that always holds a part on this car', code: 'isn’t a part code the save can take'};
  // the draft key the engine's record id (hex) names, or the pending car of an add (its index in the edit's add list)
  function pickKey(file, m) {
    const g = draft(file).garage;
    if (m.where === 'add') { const a = g.add[m.add]; return a ? 'new:' + a.uid : null; }
    if (!m.key) return null;
    const all = new Set([...Object.keys(g.mods), ...Object.keys(g.swap), ...Object.keys(g.parts), ...Object.keys(g.upgrades)]);
    return [...all].find(k => k.toLowerCase() === lowHex(m.key)) || m.key;
  }
  // take one pick out of the edit list: the slot's Mod shop pick, else every edit of that car that puts in that part
  function takeOutPick(file, key, slot, part) {
    const g = draft(file).garage, p = part == null ? null : lowHex(part); let n = 0;
    const m = g.mods[key];
    if (m && slot != null && slot in m) { delete m[slot]; n++; }
    else if (m && p) for (const [k, w] of Object.entries(m)) if (w != null && lowHex(w) === p) { delete m[k]; n++; }
    if (m && !Object.keys(m).length) { delete g.mods[key]; delete g.force[key]; }
    const sw = g.swap[key];
    if (sw && p) for (const [id, x] of Object.entries(sw)) {
      const ws = [x.part, ...(x.add || []), ...(x.remove || []), ...(x.rows || []).map(r => r.item)].filter(w => w != null).map(lowHex);
      if (ws.includes(p)) { delete sw[id]; n++; }
    }
    if (sw && !Object.keys(sw).length) delete g.swap[key];
    const pa = g.parts[key];
    if (pa && p && (pa.add || []).some(w => lowHex(w) === p)) { pa.add = pa.add.filter(w => lowHex(w) !== p); n++; if (!pa.add.length) delete g.parts[key]; }
    if (p && g.upgrades[key]) { const before = g.upgrades[key].length;
      g.upgrades[key] = g.upgrades[key].filter(id => { const U = UPGRADE_ROWS()[id]; return !U || (lowHex(U.item) !== p && lowHex(U.word) !== p); });
      n += before - g.upgrades[key].length; if (!g.upgrades[key].length) delete g.upgrades[key]; }
    saveDraft(); M3SIG = ''; return n;
  }
  async function forceAsk(file, key, car) {
    const c = await ask('Write it anyway?', `<p>The save will put in parts that aren’t on <b>${esc(car)}</b>’s own parts list. The game may not show them, may drop them when it loads the save, or the car may look broken.</p>
      <p class="note red" style="margin:10px 0"><b>Experimental.</b> Keep a backup of this save before you try it. Trackers are never written, even this way.</p>`, [['yes', 'Write it anyway']]);
    if (c !== 'yes') return false;
    draft(file).garage.force[key] = true; saveDraft(); return true;
  }
  function badPicksCard(file) {
    const L = badPicks(file);
    if (!L.length) return '';
    const open = L.filter(b => !b.forced), row = b => `<li style="display:block"><div><b>${esc(b.car)}</b> · ${esc(b.label)}: <b>${esc(b.part == null ? 'stock (nothing)' : b.partName || String(b.part))}</b>${b.part != null && b.partName ? ` <code class="small">${esc(String(b.part))}</code>` : ''}${b.forced ? ' <span class="badge red">written anyway (experimental)</span>' : ''}</div>
        <div class="muted small" style="margin-top:2px">This part ${esc(BAD_WHY[b.why] || '')}.</div>
        <span class="row" style="gap:6px;margin-top:8px"><button class="btn small" data-act="bad-out" data-file="${esc(file)}" data-key="${esc(b.key)}" data-slot="${esc(b.slot ?? '')}" data-part="${esc(b.part == null ? '' : String(b.part))}">Take it out</button>${
          b.forced ? `<button class="btn small" data-act="bad-unforce" data-file="${esc(file)}" data-key="${esc(b.key)}">Don’t force it</button>`
          : b.canForce ? `<button class="btn small danger" data-act="bad-force" data-file="${esc(file)}" data-key="${esc(b.key)}" data-car="${esc(b.car)}">Write it anyway (experimental)</button>` : ''}</span></li>`;
    return `<div class="card tube ${open.length ? 'red' : 'yellow'}" style="margin-top:12px"><h3 style="margin:0">${open.length ? `${open.length === 1 ? 'A pick' : `${open.length} picks`} the save will refuse` : 'Parts written anyway'}</h3>
      <p class="muted small" style="margin:6px 0 0">${open.length ? 'These aren’t on the car’s own parts list, so saving stops and nothing is written. Take each one out, or write it anyway at your own risk.' : 'These go in even though they aren’t on the car’s own parts list (experimental).'}</p>
      <ul class="list" style="margin-top:8px">${L.map(row).join('')}</ul></div>`;
  }
  // the job card's buttons for a mod refusal the engine made (error.mod)
  function modErrHtml(e) {
    const m = e?.mod; if (!m) return '';
    const file = S.lastJob?.file || slots()[0]?.file, key = file ? pickKey(file, m) : null, v = file && key ? carOf(file, key) : null;
    const car = v ? (v.virtual ? `New ${v.appName || v.label}` : v.appName || v.label) : m.modelName || (m.key ? 'Car ' + m.key : 'A car');
    const part = m.stock ? 'stock (nothing)' : m.partName ? `${m.partName} (${m.part})` : m.part || '?';
    const canForce = key && !key.startsWith('new:') && m.where === 'mods' && ['save_mod_unknown_part', 'save_mod_wrong_slot', 'save_mod_no_stock', 'save_mod_unknown_slot'].includes(e.code);
    return `<div class="note red" style="margin-top:8px">Car: <b>${esc(car)}</b>${m.slotLabel || m.slot ? ` · Slot: <b>${esc(m.slotLabel || m.slot)}</b>` : ''} · Part: <b>${esc(part)}</b>${m.twice ? ' · picked twice for one slot' : ''}
      ${file && key ? `<div class="row" style="margin-top:8px"><button class="btn small" data-act="bad-out" data-file="${esc(file)}" data-key="${esc(key)}" data-slot="${esc(m.where === 'mods' || m.where === 'add' ? m.slot || '' : '')}" data-part="${esc(m.stock ? '' : m.part || '')}" data-again="1">Take it out and save again</button>${
        canForce ? `<button class="btn small danger" data-act="bad-force" data-file="${esc(file)}" data-key="${esc(key)}" data-car="${esc(car)}" data-again="1">Write it anyway (experimental)</button>` : ''}</div>` : ''}</div>`;
  }
  function draftLines(file) {
    const s = slots().find(x => x.file === file), d = draft(file), g = d.garage, G = S.garage[file], out = [];
    for (const m of Object.values(d.money)) { const x = (s.items || []).find(i => i.inv === m.inv && i.idx === m.idx); out.push(`${x ? MONEY_NAME(x) : 'Money'}: ${money(m.value)} → ${money(m.newValue)}`); }
    for (const m of Object.values(d.ammo)) { const x = (s.ammo || []).find(i => i.inv === m.inv && i.idx === m.idx); out.push(`${x ? WHO(x.inv) + ', ' + (x.label || x.type) : 'Ammo'}: ${nf.format(m.value)} → ${nf.format(m.newValue)}`); }
    const carName = key => { const v = carOf(file, key); return v ? (v.virtual ? `New ${v.appName || v.label} (not in the save yet)` : v.label) : 'Car ' + key; };
    const nm = w => w?.some(h => h !== '00000000') ? ` · phone name “${(w || []).map(h => (G?.appNames || []).find(n => n.hash === h)?.text).filter(Boolean).join(' ')}”` : '';
    const cu = p => { const c = p.cust || {}, l = [...Object.keys(c.kits || {}).filter(k => c.kits[k] && ADDONS[k]).map(k => ADDONS[k].short), ...(c.chrome ? ['chrome rims'] : []), ...(c.rim ? [`rim ${shopName(c.rim) || c.rim}`] : [])]; return l.length ? ` · customized: ${l.join(', ')}` : ''; };
    for (const a of g.add) out.push(`Add a car: ${a.standout ? 'standout ' : a.police || a.policeSpec ? 'police ' : ''}${G ? catIndex(G).get(a.model)?.label || a.model : a.model}${a.plate ? ` · plate ${a.plate}` : ''}${nm(a.name)}${cu(a)}`);
    for (const [k, w] of Object.entries(g.names || {})) out.push(`${carName(k)}: phone name “${w.map(h => (G?.appNames || []).find(n => n.hash === h)?.text).filter(Boolean).join(' ') || 'none'}” (experimental)`);
    for (const x of g.shared || []) out.push(`Build: ${x.label}${cu(x)}${x.replace ? ` in place of your ${carName(x.replace)}` : ''}${x.plate ? ` · plate ${x.plate}` : ''}${nm(x.name)} (experimental)`);
    for (const [w, v] of Object.entries(d.outfitEditor || {})) for (const sl of Object.keys(v?.slots || {})) out.push(`${w === 'lucia' ? 'Lucia' : 'Jason'}: an outfit of ${v.slots[sl]?.kits?.length || 0} pieces in outfit slot ${sl} (Wardrobe; experimental)`);
    for (const w of d.naked || []) out.push(`${w === 'lucia' ? 'Lucia' : 'Jason'}: everything she/he is wearing taken off (experimental)`.replace('she/he', w === 'lucia' ? 'she' : 'he'));
    for (const w of d.removeClothing?.all || []) out.push(`${w === 'lucia' ? 'Lucia' : 'Jason'}: all clothing taken out of the wardrobe (kept: worn, saved outfits, story) (experimental)`);
    const ni = Object.keys(d.items || {}).length; if (ni) out.push(`${ni} clothing item${ni === 1 ? '' : 's'} added to a wardrobe`);
    for (const k of Object.keys(g.reset)) out.push(`${carName(k)}: reset to stock (experimental)`);
    for (const [k, sw] of Object.entries(g.swap)) for (const x of Object.values(sw)) out.push(`${carName(k)}: ${x.label || 'part'} → ${x.tune ? x.name : x.part || x.add?.length ? x.name || x.part : 'nothing'} (${x.tune ? 'Tuning' : 'Mod shop'}; experimental)`);
    for (const [k, o] of Object.entries(g.own)) out.push(o.loose ? `${o.label}: made yours in a garage spot${o.replace ? ` (replaces your ${carName(o.replace)})` : ''} (experimental)` : `${carName(k)}: made yours (an owned copy takes its spot; experimental)`);
    for (const p of Object.values(g.plates)) out.push(`${carName(p.key)}: plate → ${p.to}`);
    for (const [k, a] of Object.entries(g.upgrades)) if (a.length) out.push(`${carName(k)}: add ${a.join(', ')}`);
    for (const [k, m] of Object.entries(g.mods)) if (Object.keys(m).length) out.push(`${carName(k)}: ${Object.keys(m).length} part${Object.keys(m).length === 1 ? '' : 's'} changed (experimental)`);
    for (const k of Object.keys(g.force || {})) if (g.mods[k]) out.push(`${carName(k)}: parts not on its list written anyway (experimental)`);
    for (const k of Object.keys(g.untrack)) out.push(`${carName(k)}: tracker out`);
    for (const [k, x] of Object.entries(g.parts)) if (x.add?.length) out.push(`${carName(k)}: ${x.add.length} part${x.add.length === 1 ? '' : 's'} copied from ${donorLabel(x.donor)} (experimental)`);
    out.push(...cxLines(file, g, carName));
    if (MORE().lines) out.push(...MORE().lines(d.x || {}, file));
    return out;
  }
  function viewSave() {
    const busy = jobRunning();
    const cards = slots().map(s => {
      const lines = draftLines(s.file), dirty = isDirty(s.file);
      return `<div class="card tube ${dirty ? 'yellow' : lines.length ? 'green' : 'purple dim'}"><div class="row"><h3 style="margin:0">${esc(slotName(s))}</h3>${dirty ? '<span class="badge yellow">unsaved changes</span>' : lines.length ? '<span class="badge green">saved</span>' : ''}</div>
        ${lines.length ? `<p class="muted small" style="margin:8px 0 0">Your edits to this save. Saving writes all of them into the save as downloaded, so the list stays here: change it and save again any time.</p><ul class="list" style="margin-top:10px">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:8px 0 0">No edits.</p>'}
        ${dirty ? badPicksCard(s.file) : ''}
        ${dirty ? `<div class="row" style="margin-top:12px">${lines.length ? `<button class="btn primary lit" data-act="patch" data-file="${esc(s.file)}" ${busy ? 'disabled' : ''}>Save these edits</button>` : `<button class="btn primary lit" data-act="restore" ${busy ? 'disabled' : ''}>Put the original back</button>`}<button class="btn small danger" data-act="draft-drop" data-file="${esc(s.file)}">Throw the changes away</button></div>` : ''}
        ${!ST.localEdit ? `<div class="row" style="margin-top:12px">${s.exportReady ? `<button class="btn go lit" data-act="exp-open" data-file="${esc(s.file)}">⬇ Download this save (encrypted)</button>` : ''}<button class="btn small" data-act="exp-open" data-file="${esc(s.file)}">${s.exportReady ? 'More download options' : 'Download options'}</button></div>` : ''}
        ${s.modified && !dirty ? `<div class="note cyan" style="margin-top:12px"><b>Edit what you just added?</b> Cars you added (and anything else just saved) can only be edited once they’re in the save that’s open. <b>Keep editing</b> opens this saved result as the save to edit, here on this PC, with no trip through the PS5. Your edit list starts empty because everything in it is already in the save.
          <div class="row" style="margin-top:8px"><button class="btn go lit" data-act="keep-editing" data-file="${esc(s.file)}" ${busy ? 'disabled' : ''}>Keep editing this result</button></div></div>`
        : dirty && draftLines(s.file).some(l => /^(Garage: add|Add )/i.test(l) || / added$/.test(l)) ? `<p class="muted small" style="margin-top:10px">Cars you’re adding can be changed before you save: they’re in the <a href="#/mods">Mod shop</a> and <a href="#/tune">Tuning</a> lists, marked “adding on save”.</p>` : ''}
        ${(s.changes || []).length ? `<details style="margin-top:10px"><summary class="muted small">What the engine wrote last time (${s.changes.length})</summary><ul class="list" style="margin-top:8px">${s.changes.map(c => `<li>${esc(changeText(c))}</li>`).join('')}</ul></details>` : ''}</div>`;
    }).join('');
    const local = ST.localEdit, xbox = !!ST.xboxCloudSession;
    const lf = slots()[0] || {}, rawName = lf.file === AUTOSAVE ? 'memory.dat' : (lf.file || '').replace('sdimg_SAVEDATA', '');
    const send = xbox ? xboxSendCard(busy) : local ? `<div class="card tube green"><h2 class="neon green soft">Get it back onto the PS5</h2>
        <p class="sub">Send it straight to your PS5: it goes into a save of one of your PS5 downloads, GarlicSaves encrypts and signs it, and the PS5 takes it back over its own Data Transfer.</p>
        <div class="row" style="margin-top:10px"><button class="btn go lit" data-act="ret-start" ${busy ? 'disabled' : ''}>Send this file to my PS5</button></div>
        <p class="muted small">It needs a download from your PS5 on this PC (Home → Download my saves), and you pick which save your file replaces. Save your edits first.</p>
        <details style="margin-top:12px"><summary class="muted small">Other ways: a PS5 save file for GarlicSaves or GarlicTransfer (<b>sdimg_SAVEDATA${esc(lf.inner || rawName)}</b>)</summary>
        ${ST.encrypted ? encExportCard(busy) : `<div class="row" style="margin-top:10px"><button class="btn go lit" data-act="enc-attach" ${busy ? 'disabled' : ''}>Set up encrypting</button>
            <button class="btn small" data-act="exp-get" data-path="/api/local-export/ps5-folder" data-name="sdimg_SAVEDATA${esc(lf.inner || rawName)} decrypted (edited).zip">⬇ Decrypted PS5 folder (.zip)</button></div>
          <p class="muted small">Set up encrypting takes the encrypted copy and the sce_sys folder from the PS5 download this save came from. Then <b>Encrypt</b> and download <b>sdimg_SAVEDATA${esc(lf.inner || rawName)}</b>. The decrypted folder is the same save, unencrypted, for tools that encrypt it themselves.</p>
          <div class="note cyan" style="margin-top:10px"><b>Decrypted it with GarlicSaves?</b> Then there’s no PS5 download on this computer to take the PS5 parts from. Add them from the .zip GarlicSaves gave you when it decrypted the save (the <b>sdimg_SAVEDATA${esc(lf.inner || rawName)}</b> folder with sce_sys and chives.dat). Then press <b>Decrypted PS5 folder (.zip)</b>, and on GarlicSaves encrypt it and resign it to your account.
            <div class="row" style="margin-top:8px"><label class="btn small cyan"><input type="file" id="parts-file" accept=".zip" hidden>Add PS5 parts from a decrypted .zip</label></div></div>`}
        <details style="margin-top:12px"><summary class="muted small">Other: the bare save file (${esc(rawName)})</summary>
          <p class="muted small">Just the game’s save data, with no PS5 wrapper. GarlicSaves’ resign can’t read it (“Could not determine save platform”). It’s for tools that take the one file.</p>
          <div class="row"><button class="btn small" data-act="exp-get" data-path="/api/local-file?selectionId=${encodeURIComponent(ST.selectionId || '')}" data-name="${esc(rawName)}">Export ${esc(rawName)}</button></div></details>
        ${lf.modified ? `<div class="row" style="margin-top:10px"><button class="btn small danger" data-act="restore" ${busy ? 'disabled' : ''}>Undo all saved edits</button></div>` : ''}
        <div id="exp-saved">${savedLine()}</div></details></div>`
      : `${retCard(busy)}${sendBackCard(busy)}<div class="card tube pink dim"><details><summary><b>Or download the edited saves</b> <span class="muted small">for GarlicTransfer or to keep</span></summary>

        <p class="sub">${slots().some(s => s.exportReady) ? 'Your edits are saved and encrypted. Download them, then put them on the PS5 with GarlicTransfer.' : 'Save your edits first. Each save is encrypted again as it’s saved; then it can be downloaded.'}</p>
        <ol class="muted small" style="margin:8px 0 0 18px"><li>Save your edits (above).</li><li>Download the edited saves: encrypted, or decrypted folders if GarlicTransfer asks for those (any save’s <b>Download options</b> also shows its title ID and account ID to copy).</li>
          <li>Put them on the PS5 with GarlicTransfer, with GTA VI closed. Load the edited save from Load Game.</li></ol>
        <div class="row" style="margin-top:12px"><button class="btn go ${slots().some(s => s.exportReady) ? 'lit' : ''}" data-act="exp-get" data-path="/api/local-export/all?kind=image" data-name="${esc((ST.title || 'GTA VI') + ' edited saves (encrypted).zip')}" ${slots().some(s => s.exportReady) ? '' : 'disabled'}>⬇ All edited saves, encrypted (.zip)</button>
          <button class="btn small" data-act="exp-get" data-path="/api/local-export/all?kind=folder" data-name="${esc((ST.title || 'GTA VI') + ' edited saves (decrypted).zip')}" ${slots().some(s => s.exportReady) ? '' : 'disabled'}>⬇ All, decrypted folders (.zip)</button>
          ${slots().some(s => s.modified) ? `<button class="btn small danger" data-act="restore" ${busy ? 'disabled' : ''}>Undo all saved edits</button>` : ''}</div>
        <div id="exp-saved">${savedLine()}</div></details></div>`;
    return `<div class="page">${pageHead('Save & download', 'pink', xbox ? 'Save writes your edits into the save. Then Send to Xbox puts them back in your GTA VI cloud saves.' : 'Save writes your edits into the save. Then send it back to your PS5: GarlicSaves encrypts and signs it, and your PS5 takes it over Data Transfer.')}
      ${jobBox(['patch', 'restore', 'recover'])}<div class="stack">${cards}</div>${send}</div>`;
  }

  // ================================================================ SEND BACK TO THE PS5 (Predatuh, Dec 12)
  // The whole loop in the app, on the engine's own GarlicSaves and Data Transfer code (Save Garage 1.59.5, GPL v3, credit
  // NotHGM; its Data Transfer code comes from GarlicTransfer by earthonion): Download my saves (GarlicSaves decrypts),
  // edit, Save these edits, then Send back. The save is encrypted and signed (for another account of this PS5 if one is
  // picked) BEFORE anything is deleted on the PS5 (/api/send-prep), GarlicSaves' key service is checked (/api/key-check),
  // then the player deletes the PS5 save and the PS5 takes the edited one with its own Data Transfer (/api/upload).
  // A file opened on this PC goes into a save of one of the PS5's downloads first (/api/recover-slot), then the same.
  const PS5_DELETE = 'Settings → Saved Data and Game/App Settings → Saved Data (PS5) → Upload or Delete from Console Storage → Delete → Grand Theft Auto VI';
  const PS5_XFER = 'Settings → System → System Software → Data Transfer';
  const sentBack = j => j?.kind === 'upload' && j.status === 'done' && j.stage === 'uploaded';
  const signedIn = () => !!(ST.garlic?.signedIn && !ST.garlic?.refused);
  const sendTo = () => (ST.users || []).find(u => u.id === S.sendTo && u.id !== String(ST.user?.id || '').toLowerCase()) || null;
  const prepSig = () => [ST.selectionId || '', sendTo()?.id || '', slots().map(x => x.editedAt || x.savedAt || '').join(',')].join('|');
  function prepState() {
    const j = ST.job || {}, to = sendTo(), p = ST.sendPrep;
    if (j.kind === 'send-prep' && j.status === 'running') return 'running';
    if (!p) return 'unknown';
    if (p.pending > 0 || (to && !(p.copies || []).includes(to.id)))
      return j.kind === 'send-prep' && j.status === 'error' && j.error?.code !== 'cancelled' && S.prepSig === prepSig() ? 'failed' : 'needed';
    return 'ready';
  }
  function sendPrep() { const to = sendTo(); S.prepSig = prepSig(); return act(() => api('/api/send-prep', {body: to ? {to: to.id} : {}})); }
  // the key service before the delete step: asked at most once a minute; while the keys can't come, don't delete yet
  function keyCheck(force) {
    const c = S.keyCheck;
    if (c?.busy || (!force && c?.done && Date.now() - c.at < 60000)) return;
    S.keyCheck = {...(c || {}), busy: true};
    api('/api/key-check').then(r => { S.keyCheck = {...r, done: true, at: Date.now()}; })
      .catch(() => { S.keyCheck = {ready: true, done: true, at: Date.now()}; })      // the send-back's own check still stands
      .finally(() => render(true));
  }
  function keyBlock() {
    const k = ST.keyService;
    if (k && !k.ready) return k;
    const c = S.keyCheck;
    return c && c.done && !c.ready && Date.now() - c.at < 60000 ? c : null;
  }
  const KEY_WHY = {worker: 'Your PS5’s helper isn’t answering', unreachable: 'Can’t reach GarlicSaves', limited: 'Your sign-in reached GarlicSaves’ limit for now',
    paused: 'Giving GarlicSaves a moment', busy: 'GarlicSaves is busy right now', closed: 'GarlicSaves’ free queue is closed right now', down: 'GarlicSaves is down right now'};
  // PS5 system software from 14.40: Save Garage's own notes say a send-back doesn't finish on some of those consoles yet
  const fwNum = f => { const m = /^(\d+)\.(\d+)/.exec(String(f || '')); return m ? +m[1] + +m[2] / 100 : 0; };
  const newFirmware = () => fwNum(ST.console?.firmware) >= 14.40;
  // the step after a sign-in, a pairing or a download is missing: what to do first
  function sendNeeds() {
    if (!signedIn()) return 'Sign in to GarlicSaves on Home first: it encrypts and signs the save for your PS5.';
    if (!ST.console) return 'Find your PS5 on Home first.';
    if (!ST.paired) return 'Pair this PC with your PS5 on Home first.';
    return '';
  }
  function sendBackCard(busy) {
    const j = ST.job || {}, to = sendTo(), uploading = j.kind === 'upload' && j.status === 'running';
    const head = `<h2 class="neon green soft">Send it back to your PS5</h2>`;
    if (sentBack(j)) return `<div class="card tube green">${head}
        <div class="note green"><b>Your save is back on the PS5.</b> Start GTA VI and load the save you edited (Story Mode → Load Game). Check your edits in the game before you play on.</div>
        <details style="margin-top:10px"><summary class="muted small">If the save won’t load</summary>
          <ol class="muted small" style="margin:8px 0 0 18px"><li>Delete the GTA VI save on the PS5 again: ${esc(PS5_DELETE)}.</li><li>Press <b>Put the originals back</b>, then send again: the PS5 gets your untouched saves.</li></ol>
          <div class="row" style="margin-top:8px"><button class="btn small danger" data-act="restore" ${busy ? 'disabled' : ''}>Put the originals back</button></div></details></div>`;
    if (ST.backupReady === false) return `<div class="card tube red">${head}<div class="note red">The backup of your original saves on this PC doesn’t check out, so nothing is sent. Download your saves from the PS5 again first.</div></div>`;
    const need = sendNeeds();
    if (!ST.readyToUpload && !to) return `<div class="card tube purple dim">${head}<p class="sub">Save your edits first (above). Then this sends them back to the PS5: GarlicSaves encrypts and signs them, and your PS5 takes them over its own Data Transfer. No GarlicTransfer needed.</p>${jobBox(['upload', 'send-prep'])}</div>`;
    if (need) return `<div class="card tube yellow">${head}<div class="note yellow">${esc(need)} <a href="#/home">Go to Home</a></div></div>`;
    const others = (ST.users || []).filter(u => u.id !== String(ST.user?.id || '').toLowerCase());
    const who = others.length ? `<label class="stack" style="gap:4px;margin-top:10px"><span class="stat-label">Send it to</span>
        <select data-act="send-to" data-keep ${busy ? 'disabled' : ''}><option value="">${esc(ST.user?.name || 'The account it came from')} (the account it came from)</option>${others.map(u => `<option value="${esc(u.id)}" ${S.sendTo === u.id ? 'selected' : ''}>${esc(u.name || u.id)} (signed for this account first)</option>`).join('')}</select></label>` : '';
    const ps = prepState(), kb = keyBlock(), keysOk = !kb && S.keyCheck?.done;
    const prep = uploading ? '' : ps === 'running' ? `<div class="note cyan"><span class="spin"></span> <b>Getting your save ready to send.</b> GarlicSaves is encrypting${to ? ' and signing' : ''} it. Keep the save on your PS5 for now.</div>`
      : ps === 'failed' ? `<div class="note red"><b>Don’t delete the save on your PS5 yet.</b> GarlicSaves couldn’t get your save ready just now; nothing is lost. <button class="btn small" data-act="send-prep">Try again</button></div>`
      : ps === 'needed' ? `<div class="note cyan"><b>First, your save gets encrypted${to ? ' and signed' : ''}.</b> Keep the save on your PS5 for now. <button class="btn small primary" data-act="send-prep" ${busy ? 'disabled' : ''}>Get it ready</button></div>`
      : ps === 'ready' ? `<div class="note green"><b>Your save is ready to send.</b> It’s encrypted${to ? ` and signed for ${esc(to.name || to.id)}` : ''}, before you change anything on the PS5.</div>` : '';
    const keys = uploading || ps !== 'ready' ? '' : kb ? `<div class="note yellow"><b>${esc(KEY_WHY[kb.why] || KEY_WHY.busy)}.</b> Don’t delete your PS5 save yet: the PS5 needs a key from GarlicSaves to take the save.${kb.why !== 'worker' ? ' That’s on GarlicSaves’ side, not you or the app: there’s nothing to do until it can give keys again.' : ''}${kb.seconds ? ` Asking again in ${nf.format(kb.seconds)} s.` : ''} <button class="btn small" data-act="key-check">Check again</button>${kb.why !== 'worker' ? gsLive() : ''}</div>`
      : !S.keyCheck?.done ? '<p class="muted small"><span class="spin"></span> Checking GarlicSaves…</p>' : '';
    const ready = ps === 'ready' && keysOk && ST.backupReady === true;
    const steps = uploading || !ready ? '' : `<ol class="send-steps">
        <li><b>${to ? 'On the PS5, switch to that account and delete its GTA VI save.' : 'Delete the GTA VI save on the PS5.'}</b><span class="muted small">Do it now, right before you send: the PS5 only takes a save once its old one is gone. Your original is backed up on this PC. ${esc(PS5_DELETE)}</span>
          <label class="check"><input type="checkbox" data-act="send-deleted" ${S.sendDeleted ? 'checked' : ''}> I deleted the GTA VI save on my PS5</label></li>
        <li><b>Press Send save to PS5, then start the transfer on the PS5.</b><span class="muted small">${esc(PS5_XFER)}, pick <b>Save Garage</b> (the name the PS5 lists this PC under), then Start Transfer. Keep this app open until it says your save is back.</span></li></ol>`;
    const fw = newFirmware() ? `<p class="muted small">Your PS5 is on system software ${esc(ST.console.firmware)}. On 14.40 and newer, Save Garage notes that a send-back doesn’t finish on some consoles yet. If yours stops, put the originals back or use the GarlicTransfer way below.</p>` : '';
    const failed = j.kind === 'upload' && j.status === 'error';
    const canSend = !busy && ready && S.sendDeleted;
    return `<div class="card tube green">${head}
      <p class="sub">GarlicSaves encrypts and signs your edited save, and your PS5 takes it back over its own Data Transfer. No GarlicTransfer, no GarlicSaves website.</p>
      ${who}${prep}${keys}${steps}
      ${failed ? `<div class="note red"><b>The send didn’t finish.</b> Your edited save is safe on this PC. If the PS5’s save is already deleted, press <b>Send it again</b>; or put the originals back.</div>` : ''}
      <div class="row" style="margin-top:12px"><button class="btn go ${canSend ? 'lit' : ''}" data-act="upload" ${canSend ? '' : 'disabled'}>${failed ? 'Send it again' : 'Send save to PS5'}</button>
        <button class="btn small danger" data-act="restore" ${busy ? 'disabled' : ''}>Undo all edits</button></div>
      ${!busy && ready && !S.sendDeleted ? '<p class="muted small">Tick “I deleted the GTA VI save on my PS5” first.</p>' : ''}
      ${fw}
      ${jobBox(['upload', 'send-prep'])}
      <details style="margin-top:10px"><summary class="muted small">If the PS5 shows a network error right after you pick Save Garage</summary>
        <label class="check"><input type="checkbox" data-act="send-ipv4" ${S.sendIpv4 || ST.console?.sendIpv4 ? 'checked' : ''} ${busy ? 'disabled' : ''}> Send over IPv4 (some home networks block the IPv6 the PS5 asks for)</label>
        <label class="check"><input type="checkbox" data-act="send-ipv6" ${S.sendGlobalIpv6 ? 'checked' : ''} ${busy ? 'disabled' : ''}> Send over this PC’s main IPv6 address (for a PS5 Pro that never opens the save connection)</label></details></div>`;
  }
  // the auto steps of the Send back card: get the save ready once per set of edits, then check the keys
  function sendAuto() {
    if (S.route !== 'save' || ST.localEdit || !ST.hasSession || jobRunning() || sentBack(ST.job) || sendNeeds()) return;
    if (!(ST.readyToUpload || sendTo()) || ST.backupReady !== true) return;
    const ps = prepState();
    if (ps === 'needed' && S.prepSig !== prepSig()) { S.prepSig = prepSig(); setTimeout(sendPrep, 0); return; }
    if (ps === 'ready') keyCheck(false);
  }
  // ---- A FILE FROM THIS PC TO THE PS5: it goes into a save of one of the PS5's downloads (the save it replaces keeps its
  // own mission title on the PS5), then it's sent back like any edit.
  // Dec 13 (a tester, connected and signed in, got "Your file waits here" every time): after the app restarts no PS5 is
  // chosen until Find my PS5, even though the pairing and the GarlicSaves sign-in are remembered, so this now looks for
  // the PS5 used last itself (/api/console/last, as Save Garage's Send to PS5 does, #87). With no download on this PC
  // (or only an old one), Home shows what's missing with the file waiting, and a download that ends goes on by itself.
  const RET_HOURS = 6;                                  // the engine's RESTORE_HOURS: older downloads aren't reopened unasked
  function retAge(id) { const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(id || ''); return m ? (Date.now() - new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])) / 36e5 : 1e9; }
  const retStale = id => !!id && (retAge(id) > RET_HOURS || !!S.history?.sent?.includes(id));
  async function retStart() {
    const lf = slots()[0];
    if (!lf) return;
    if (slots().some(s => isDirty(s.file))) { toast('Save your edits first (Save these edits, above).', 'yellow', 7000); return; }
    const name = lf.inner || (lf.file || '').replace('sdimg_SAVEDATA', '');
    if (!/^(SARC\d{4}|memory\.dat)$/.test(name)) { toast('This file’s name doesn’t say which save it is (SARC0001… or memory.dat).', 'red', 8000); return; }
    let data;
    try {
      const r = await fetch('/api/local-file?' + new URLSearchParams({selectionId: ST.selectionId || ''}), {cache: 'no-store'});
      if (!r.ok) throw new Error('read');
      data = await r.arrayBuffer();
    } catch { toast('Couldn’t read the edited file. Save your edits and try again.', 'red', 8000); return; }
    // closing it used to fail silently (a job still running): the file then stayed open and no download could be found
    try { await api('/api/local-close', {body: {selectionId: ST.selectionId}}); }
    catch (e) { toast(`Couldn’t get your file ready to send: ${errText(e)}`, 'red', 9000); await poll(); return; }
    S.ret = {name, data, label: slotName(lf)};
    await poll();
    if (!ST.console) {                                  // no PS5 chosen since the app started: the one used last
      S.retLooking = true; location.hash = '#/home'; render(true);
      await api('/api/console/last', {body: {}}).catch(() => null);
      S.retLooking = false; await poll();
    }
    await loadLists();
    await retNext();
  }
  // where the waiting file goes next: into the newest download from this PS5 if there is one and it's fresh (or the
  // player chose to use an older one); otherwise Home, where the waiting card says which step is missing
  async function retNext() {
    if (!S.ret || jobRunning()) return;
    const g = ST.garlic || {}, newest = (S.history?.sessions || [])[0];
    if (!ST.console || !g.signedIn || g.refused || !ST.paired || !newest || (retStale(newest) && !S.ret.useOld)) {
      location.hash = '#/home'; render(true); return;
    }
    const r = await act(() => api('/api/open-history', {body: {session: newest}}));
    if (r === null) { location.hash = '#/home'; return; }
    S.ret.dl = newest; location.hash = '#/save';
    toast(`Your PS5 download from ${fmtDate(newest)} is open. Choose the save your file replaces.`, 'green', 8000);
  }
  const retName = R => R.label && R.label !== R.name ? `<b>${esc(R.label)}</b> (${esc(R.name)})` : `<b>${esc(R.name)}</b>`;
  // Home: the file waiting for the PS5, with each step it needs and the one that's next
  function retWait() {
    if (!S.ret) return '';
    const R = S.ret, g = ST.garlic || {}, c = ST.console, newest = (S.history?.sessions || [])[0];
    const open = ST.hasSession && !ST.localEdit, busy = jobRunning();
    const downloading = busy && ST.job?.kind === 'download';
    const steps = [
      [!!c, 'Your PS5', c ? `${esc(c.name || 'PS5')} (${esc(c.host)})`
        : S.retLooking ? '<span class="spin"></span> Looking for the PS5 you used last…'
        : 'No PS5 is chosen (after the app restarts you choose it again). Turn the PS5 on, or put it in rest mode with “Stay connected to the internet” on, on the same network as this PC. Then press <b>Find my PS5</b> below and <b>Use this PS5</b>.'],
      [g.signedIn && !g.refused, 'Signed in to GarlicSaves', g.signedIn && !g.refused ? `as <b>${esc(g.username || 'you')}</b>` : 'Press <b>Sign in to GarlicSaves</b> below. GarlicSaves encrypts and signs your file for the PS5.'],
      [!!ST.paired, 'Paired with this PS5', ST.paired ? 'Done' : 'Press <b>Start pairing</b> below (once per PS5 and system software).'],
      [!!newest && (!retStale(newest) || R.useOld), 'A download of your saves on this PC',
        downloading ? '<span class="spin"></span> Downloading your saves now. Your file goes on by itself when it’s done.'
        : !newest ? 'Press <b>Download my saves</b> below and start the Data Transfer on the PS5 as it shows. The PS5 only takes saves back as a transfer of its own download, so your file goes into one of those saves.'
        : retStale(newest) && !R.useOld ? `Your newest download is from <b>${esc(fmtDate(newest))}</b>${S.history?.sent?.includes(newest) ? ' and was sent back to the PS5 already' : ''}. Sending puts <b>every</b> GTA VI save on the PS5 back the way it was then, so if you’ve played since, download again first.
            <div class="row" style="margin-top:8px"><button class="btn small go lit" data-act="download" ${!ST.paired || !g.signedIn || busy ? 'disabled' : ''}>Download my saves again</button><button class="btn small" data-act="ret-use-old">Use the one from ${esc(fmtDate(newest))}</button></div>`
        : `From ${esc(fmtDate(newest))}`]];
    const next = steps.findIndex(x => !x[0]);
    return `<div class="card tube yellow"><div class="row"><h2 class="neon yellow soft" style="margin:0">Your file is waiting to go to your PS5</h2><span class="grow"></span><button class="btn small" data-act="ret-cancel">Cancel</button></div>
      <p class="sub">${retName(R)}. It goes into one of the saves of a PS5 download and takes its place, then GarlicSaves encrypts and signs it and the PS5 takes it back over its own Data Transfer.</p>
      <ol class="ret-steps">${steps.map(([ok, t, d], i) => `<li class="${ok ? 'ok' : i === next ? 'next' : ''}"><span class="ret-dot">${ok ? '✓' : i + 1}</span><div><b>${t}</b><div class="small ${ok ? 'muted' : ''}">${d}</div></div></li>`).join('')}</ol>
      ${next < 0 ? (open ? `<div class="row" style="margin-top:10px"><a class="btn go lit" href="#/save">Choose the save it replaces →</a></div>`
        : `<div class="row" style="margin-top:10px"><button class="btn go lit" data-act="ret-next" ${busy ? 'disabled' : ''}>Open the download and go on →</button></div>`) : ''}</div>`;
  }
  function retCard(busy) {
    if (!S.ret || ST.localEdit || !ST.hasSession) return '';
    const R = S.ret, list = slots();
    const pick = S.retTo && list.some(s => s.file === S.retTo) ? S.retTo : (list.find(s => s.inner === R.name)?.file || '');
    const target = list.find(s => s.file === pick), cross = target && (R.name === 'memory.dat') !== (target.inner === 'memory.dat');
    // a download decrypts one save at once and the rest when they're opened: the save it replaces must be decrypted
    const waiting = waitingDecrypt(target);
    if (waiting && target.decrypt !== 'failed') decryptAsk(target);
    const dl = R.dl && retStale(R.dl) ? `<div class="note yellow">This download is from ${esc(fmtDate(R.dl))}. Every other GTA VI save goes back to the PS5 the way it was then.</div>` : '';
    return `<div class="card tube cyan"><h2 class="neon cyan soft">Your file from this PC goes to the PS5</h2>
      <p class="sub">Your edited ${retName(R)} goes into a save of this PS5 download. Choose the save it replaces: your file takes its place and keeps that save’s mission title on the PS5. The other saves go back as they are.</p>${dl}
      <div class="stack" style="gap:6px;margin-top:8px">${list.map(s => `<label class="check"><input type="radio" name="ret-to" data-act="ret-to" value="${esc(s.file)}" ${s.file === pick ? 'checked' : ''}> ${esc(slotName(s))} <span class="muted small">(${esc(s.inner || s.file)})${waitingDecrypt(s) ? ' · not decrypted yet' : ''}</span></label>`).join('')}</div>
      ${cross ? '<div class="note yellow">This moves progress between the Autosave and a manual save. Continue in the game loads the Autosave.</div>' : ''}
      ${waiting ? (target.decrypt === 'failed' ? gsBlame(target.decryptError, `<button class="btn small primary" data-act="decrypt-slot" data-file="${esc(target.file)}">Try again</button>`, 'decrypt that save') || `<div class="note red">That save didn’t decrypt${target.decryptError ? `: ${esc(errText(target.decryptError))}` : ''}. <button class="btn small" data-act="decrypt-slot" data-file="${esc(target.file)}">Try again</button></div>`
        : `<p class="muted small" style="margin-top:8px"><span class="spin"></span> GarlicSaves is decrypting that save first (it has to be, to swap your file in). This takes a moment.</p>`) : ''}
      <div class="row" style="margin-top:10px"><button class="btn primary lit" data-act="ret-attach" data-file="${esc(pick)}" ${!target || waiting || busy ? 'disabled' : ''}>Put my file in this save</button><button class="btn small" data-act="ret-cancel">Cancel</button></div></div>`;
  }
  async function retAttach(file) {
    const R = S.ret, s = slots().find(x => x.file === file);
    if (!R || !s) return;
    const cross = (R.name === 'memory.dat') !== (s.inner === 'memory.dat');
    if (!(await ask('Replace this save with your file?', `<p>${esc(R.label || R.name)} (${esc(R.name)}) → <b>${esc(slotName(s))}</b>. It keeps that save’s mission title on the PS5.${cross ? ' This moves progress between the Autosave and a manual save.' : ''}</p>`, [['yes', 'Replace it']]))) return;
    const q = new URLSearchParams({file: s.file, source: R.name, selectionId: ST.selectionId || ''});
    if (cross) q.set('confirmTypeChange', '1');
    const r = await act(() => api('/api/recover-slot?' + q, {raw: R.data}));
    if (r?.job) S.retJob = r.job;
  }
  // ---- DECRYPT ON OPEN: a download decrypts one save right away; each other save is decrypted by GarlicSaves when it's
  // opened (/api/decrypt-slot). This app never asked before, so a save opened later stayed encrypted.
  const waitingDecrypt = s => !!s && !!s.decrypt && s.decrypt !== 'done';
  function decryptAsk(s, retry) {
    if (!s || ST.localEdit) return;
    S.decAsked ||= {};
    const k = (ST.selectionId || '') + s.file;
    if (!retry && S.decAsked[k]) return;
    S.decAsked[k] = Date.now();
    api('/api/decrypt-slot', {body: {file: s.file, selectionId: ST.selectionId, retry: !!retry}}).then(() => poll()).catch(e => toast(errText(e), 'red', 8000));
  }
  function viewDecrypting(s) {
    gsHot();                                    // GarlicSaves' light checks every 30 s while a save waits on it
    if (s.decrypt === 'waiting' || (s.decrypt === 'failed' && !S.decAsked?.[(ST.selectionId || '') + s.file])) { if (s.decrypt === 'waiting') decryptAsk(s); }
    const failed = s.decrypt === 'failed';
    return `<div class="page">${pageHead(slotName(s), 'cyan')}
      <div class="card tube ${failed ? 'red' : 'cyan'}">${failed ? `<h2 class="neon red soft" style="margin-top:0">This save didn’t decrypt</h2>
        ${gsBlame(s.decryptError, `<button class="btn small primary lit" data-act="decrypt-slot" data-file="${esc(s.file)}">Try again</button>`, 'decrypt this save') || `<p>${esc(s.decryptError ? errText(s.decryptError) : 'GarlicSaves couldn’t decrypt it just now.')}</p><div class="row"><button class="btn primary lit" data-act="decrypt-slot" data-file="${esc(s.file)}">Try again</button></div>`}`
        : `<h2 class="neon cyan soft" style="margin-top:0"><span class="spin"></span> Decrypting this save</h2><p>GarlicSaves is decrypting ${esc(slotName(s))} from your PS5 download. It opens here by itself in a moment.</p>${s.decrypt === 'queued' ? '<p class="muted small">Waiting its turn in GarlicSaves’ queue.</p>' : ''}${gsLive()}`}
        ${slots().length > 1 ? '<p class="muted small" style="margin-top:10px">Other saves can be picked at the top while this one decrypts.</p>' : ''}</div></div>`;
  }

  // ---- downloads (Predatuh): the encrypted save to resign on GarlicSaves, its decrypted folder, the original
  async function saveDownload(path, name) {
    if (DESK() && DESK().save_download) {
      const r = await DESK().save_download(path, name);
      if (r.ok) { S.savedFile = r.path; toast(`Saved: ${r.path}`, 'green', 9000); if ($('#exp-saved')) $('#exp-saved').innerHTML = savedLine(); }
      else if (!r.cancelled) toast(errText({code: r.code, detail: r.error, message: r.error}), 'red', 9000);
      return;
    }
    const a = document.createElement('a'); a.href = path; a.download = name; document.body.append(a); a.click(); a.remove();
  }
  const savedLine = () => S.savedFile ? `<div class="note green"><b>Saved:</b> ${esc(S.savedFile)} <button class="link" data-act="exp-show">Show in folder</button></div>` : '';
  const kb = n => n == null ? '' : n >= 1048576 ? `${(n / 1048576).toFixed(n % 1048576 ? 1 : 0)} MB` : `${Math.ceil(n / 1024)} KB`;
  const swapHex = h => (h || '').match(/../g)?.reverse().join('') || '';
  async function exportModal(file) {
    let i;
    try { i = await api('/api/local-export/info?file=' + encodeURIComponent(file)); } catch (e) { toast(errText(e), 'red'); return; }
    S.savedFile = null;
    const f = i.files, q = k => `/api/local-export?file=${encodeURIComponent(file)}&kind=${k}`;
    const item = (k, title, what) => `<li><div class="grow"><div class="t">${title}</div><div class="s">${what}${f[k] ? ` · <code>${esc(f[k].name)}</code>${f[k].size ? ` · ${kb(f[k].size)}` : ''}` : ''}</div></div>
      ${f[k] ? `<button class="btn small ${k === 'image' ? 'go lit' : ''}" data-act="exp-get" data-path="${esc(q(k))}" data-name="${esc(f[k].name)}">Download</button>` : '<span class="badge">save your edits first</span>'}</li>`;
    const copy = (label, v) => `<div class="row" style="gap:8px"><span class="stat-label" style="min-width:120px">${label}</span><code class="grow">${esc(v || '—')}</code>${v ? `<button class="btn small" data-act="copy" data-text="${esc(v)}">Copy</button>` : ''}</div>`;
    modal(`<div class="box tube green" style="max-width:760px"><h2 class="neon green soft">Download ${esc(slotName(slots().find(x => x.file === file) || {file}))}</h2>
      <ul class="list">
        ${item('image', 'Encrypted save, edited', 'Encrypted for this PS5 account, the way it goes back to the PS5. Upload this to GarlicSaves to resign it for another account.')}
        ${item('folder', 'Decrypted save folder, edited (.zip)', 'The save file with its chives.dat, chives.json and sce_sys (param.sfo, keystone): what gets encrypted. For tools that encrypt and sign it themselves.')}
        ${item('original', 'Encrypted save, original', 'As downloaded from the PS5, before any edit. Keep it as a backup.')}
      </ul>
      <h3 style="margin:16px 0 6px">What this save is signed with</h3>
      <div class="stack" style="gap:6px">${copy('Title ID', i.title)}${copy('Account ID', i.account)}</div>
      <p class="muted small">The account ID is shown the way param.sfo stores it (the form GarlicSaves’ encrypt takes). Some tools show the same ID with its bytes reversed: <code>${esc(swapHex(i.account))}</code>. The title ID is your copy of the game’s region; the save keeps it.</p>
      <div id="exp-saved">${savedLine()}</div>
      <div class="row end"><button class="btn small" data-act="modal-close">Close</button></div></div>`);
  }
  function encExportCard(busy) {
    const e = ST.encrypted, x = e.export;
    return `<div style="margin-top:14px"><h3 style="margin:0 0 6px">Encrypted for the PS5</h3>
      <p class="sub">This save came from an encrypted PS5 image (${esc(e.name)}, title ${esc(e.titleId || '?')}). Encrypt the saved edits again for an account, then download the image.</p>
      <label class="stack" style="gap:4px"><span class="stat-label">Account ID (16 hex digits, param.sfo order). Empty: the save’s own, ${esc(e.account || '?')}</span>
        <input type="text" id="enc-acct" data-keep maxlength="16" placeholder="${esc(e.account || '')}" spellcheck="false"></label>
      <div class="row" style="margin-top:10px"><button class="btn primary ${slots()[0]?.modified ? 'lit' : ''}" data-act="enc-export" ${busy ? 'disabled' : ''}>Encrypt</button>
        ${x ? `<button class="btn go ${x.upToDate ? 'lit' : ''}" data-act="exp-get" data-path="/api/local-enc/download?selectionId=${encodeURIComponent(ST.selectionId || '')}" data-name="${esc(x.name)}">⬇ Download ${esc(x.name)}</button>${x.upToDate ? '' : '<span class="badge yellow">older than your last save: encrypt again</span>'}` : ''}</div>
      ${jobBox(['enc-export'])}<div id="exp-saved">${savedLine()}</div></div>`;
  }

  // ================================================================ SETTINGS
  // THEMES (Dec 10): the neon tubes stay; the tube colors and the wall change. CLEAN THEMES (1.1.7, Dec 14, Tanner: "10
  // different themes ... non neon tubing etc basic ones, basic dark theme"): flat-… in ple/themes.css, no neon at all.
  // [id, name, what it looks like, swatches (the background first for the clean ones), group]. The pick is kept in this
  // PC's data folder (community.json theme), and the engine puts it on <html data-theme> as it serves the page: the
  // window's own storage is new every start (before 1.1.7 the pick was lost each time the app opened).
  const THEMES = [['', 'Neon Vice', 'Vice City neon: hot pink and cyan on dark brick.', ['#ff2ea6', '#18e4ff', '#b04dff'], 'neon'],
    ['gator', 'Gator', 'Grassrivers swamp: lime and gold tubes on gator-scale green.', ['#8cff3f', '#f2c14e', '#2fd3a0'], 'neon'],
    ['sunset', 'Sunset Strip', 'Vice Beach at dusk: orange and magenta over a warm haze.', ['#ff7a1a', '#ff3d81', '#ffb02e'], 'neon'],
    ['lights', 'Lights & Sirens', 'Leonida police: red and blue on a midnight wall.', ['#ff2b3d', '#2b6bff', '#f4f6ff'], 'neon'],
    ['flat-dark', 'Basic Dark', 'Plain dark gray with blue buttons.', ['#121214', '#4c8dff', '#38bdf8', '#4ade80'], 'flat'],
    ['flat-light', 'Basic Light', 'White and light gray, dark text.', ['#f3f4f6', '#2563eb', '#0369a1', '#15803d'], 'flat'],
    ['flat-amoled', 'AMOLED Black', 'True black with soft teal.', ['#000000', '#2dd4bf', '#60a5fa', '#c084fc'], 'flat'],
    ['flat-slate', 'Slate', 'Blue-gray, calm and easy to read.', ['#1e293b', '#38bdf8', '#818cf8', '#6ee7b7'], 'flat'],
    ['flat-graphite', 'Graphite', 'Charcoal with amber.', ['#242428', '#f59e0b', '#22d3ee', '#a3e635'], 'flat'],
    ['flat-midnight', 'Midnight Blue', 'Deep navy with bright blue.', ['#111c33', '#5b9dff', '#7dd3fc', '#5eead4'], 'flat'],
    ['flat-forest', 'Forest', 'Dark green with lime.', ['#142019', '#4ade80', '#a3e635', '#2dd4bf'], 'flat'],
    ['flat-crimson', 'Crimson', 'Dark red-black with rose.', ['#1e1013', '#f43f5e', '#fda4af', '#f472b6'], 'flat'],
    ['flat-sand', 'Sand', 'Warm light beige with copper.', ['#f4efe6', '#b45309', '#0f766e', '#9d174d'], 'flat'],
    ['flat-contrast', 'High Contrast', 'Black and white with yellow: the easiest to read.', ['#000000', '#ffd400', '#00e5ff', '#ffffff'], 'flat']];
  const themeNow = () => document.documentElement.dataset.theme || '';
  // the picker: Settings → Look and the top bar's Theme button (1.1.7, Tanner: "a button on top that says theme")
  const themeGrid = () => [['neon', 'Neon', 'Glowing neon signs on a brick wall.'], ['flat', 'Clean', 'No neon: plain colors, plain text.']].map(([gk, gn, gd]) => `<div class="mo-sec" style="margin:12px 0 2px">${gn}</div><p class="muted small" style="margin:0 0 8px">${gd}</p>
        <div class="themes">${THEMES.filter(x => x[4] === gk).map(([k, n, d, c]) => `<button class="theme ${gk}${themeNow() === k ? ' on' : ''}" data-act="theme" data-t="${k}"><span class="sw">${c.map((x, i) => `<i class="${gk === 'flat' && !i ? 'bgsw' : ''}" style="background:${x};color:${x}"></i>`).join('')}</span><b>${esc(n)}</b><span class="muted small">${esc(d)}</span></button>`).join('')}</div>`).join('');
  const themeBox = () => modal(`<div class="box tube pink theme-box"><div class="row" style="justify-content:space-between;align-items:center"><h2 class="neon pink soft" style="margin:0">Theme</h2><button class="btn small" data-act="theme-close">Done</button></div>
    <p class="muted small" style="margin:6px 0 0">Click one: it changes right away and stays picked next time. Also in Settings → Look.</p>${themeGrid()}</div>`);
  function themeSet(t, keep = true) {
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    if (keep) api('/api/community/settings', {body: {theme: t}}).then(out => { S.cs = out; }).catch(() => toast('Couldn’t keep the theme for next time.', 'orange'));
  }
  // CHOOSE YOUR THEME (Dec 15, Tanner: "make it pop up on the initial startup as the first thing ... with examples of how
  // it'll look but it only pops up on initial first open not after updates or any other opens"). startPrompts shows it
  // only on a first install (no seenVersion and a data folder that was empty at engine start, ST.dataUsedBefore false);
  // seenVersion is written right then, so it never comes back. Each card is a real picture of the app (Home) in that
  // theme (ui/ple/themes/<id or neon>.webp); a click puts the theme on the whole app at once and keeps it (themeSet).
  // Continue goes on to the tutorial pop-up.
  const themePic = k => `ple/themes/${k || 'neon'}.webp`;
  function themeIntro(then) {
    const card = ([k, n, d]) => `<button class="theme-pick${themeNow() === k ? ' on' : ''}" data-act="theme-intro" data-t="${k}" aria-pressed="${themeNow() === k}">
        <img src="${themePic(k)}" alt="The app in the ${esc(n)} theme" loading="lazy"><span class="tp-name">${esc(n)}<i class="tp-tick">✓ Picked</i></span><span class="tp-desc">${esc(d)}</span></button>`;
    const group = (gk, gn, gd) => `<div class="mo-sec" style="margin:14px 0 2px">${gn}</div><p class="muted small" style="margin:0 0 10px">${gd}</p>
      <div class="theme-picks">${THEMES.filter(x => x[4] === gk).map(card).join('')}</div>`;
    modal(`<div class="box tube pink theme-intro"><h2 class="neon pink soft" style="margin:0">Choose your theme</h2>
      <p style="margin:8px 0 0">Pick how the app looks. Each picture shows the app in that theme. Click one and the whole app changes right away, so you can see it for real.</p>
      <p class="muted small" style="margin:4px 0 0">You can change it any time with the <b>Theme</b> button at the top, or in Settings → Look.</p>
      <div class="ti-scroll">${group('neon', 'Neon', 'Glowing neon signs on a brick wall.')}${group('flat', 'Clean', 'No neon: plain colors, plain text.')}</div>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn primary lit" data-choice="go">Continue</button></div></div>`);
    $('#modal').onclick = e => {
      const t = e.target.closest('[data-act="theme-intro"]');
      if (t) {
        themeSet(t.dataset.t);
        for (const b of $('#modal').querySelectorAll('.theme-pick')) { const on = b === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
        return;
      }
      if (!e.target.closest('[data-choice]')) return;
      $('#modal').onclick = null; modal('');
      if (then) then();
    };
  }
  // a pick from before 1.1.7 (kept in the window's storage) moves to the data folder once
  (() => { let old = ''; try { old = localStorage.getItem('ple-theme') || ''; localStorage.removeItem('ple-theme'); } catch { /* storage off */ }
    if (old && !themeNow() && THEMES.some(x => x[0] === old)) themeSet(old); })();
  // ---- ADMIN (Dec 12, Tanner: "an admin panel for my account only so i can give people mod status ... and a panel that
  // counts how many daily users, new users, builds created, builds uploaded and creates a log"). Only with the admin key
  // saved on this PC (Settings → Community → For the server’s owner); the server checks the key on every call. A mod
  // (mod key) gets Mod tools: reported and removed builds. community/worker.js version 3, engine/community.py.
  const ADM_KINDS = [['all', 'Everything', []], ['users', 'New users', ['new_user']], ['made', 'Builds made', ['build_created']], ['posted', 'Builds posted', ['upload']],
    ['reports', 'Reports', ['report', 'auto_hidden']], ['removals', 'Removals', ['take_down', 'bring_back', 'delete']], ['mods', 'Mods', ['mod_added', 'mod_removed', 'botw']]];
  const ADM_WHAT = {new_user: ['New user', 'green'], build_created: ['Build made', 'cyan'], upload: ['Build posted', 'purple'], report: ['Report', 'yellow'],
    auto_hidden: ['Hidden by reports', 'orange'], take_down: ['Removed', 'red'], bring_back: ['Brought back', 'green'], delete: ['Deleted', 'red'],
    botw: ['Build of the week', 'yellow'], mod_added: ['New mod', 'pink'], mod_removed: ['Mod removed', 'pink']};
  const ADM_METRICS = [['users', 'Daily users'], ['new', 'New users'], ['created', 'Builds made'], ['uploaded', 'Builds posted']];
  const admCall = body => api('/api/community/admin', {body}).catch(er => ({refused: er.code || errText(er)}));
  async function loadAdmin(force) {
    const A = S.adm ||= {days: 30, metric: 'users', kind: 'all', at: 0};
    if (A.busy || (!force && A.at && Date.now() - A.at < 60000)) return;
    A.busy = true; if (force) render(true);
    const own = !!S.cs?.admin;
    const [st, md, rp] = await Promise.all([own ? admCall({act: 'stats', days: A.days}) : null, own ? admCall({act: 'mods'}) : null, admCall({act: 'reported'})]);
    A.err = [st, md, rp].find(x => x?.refused)?.refused || null;
    if (st && !st.refused) A.stats = st;
    if (md && !md.refused) A.mods = md.mods || [];
    if (rp && !rp.refused) A.reported = rp.builds || [];
    A.busy = false; A.at = Date.now();
    if (own) await loadAdminLog(); else render(true);
  }
  async function loadAdminLog(more) {
    const A = S.adm; if (!A || !S.cs?.admin) return;
    const kinds = ADM_KINDS.find(x => x[0] === A.kind)?.[2] || [], last = more ? A.log?.rows?.at(-1)?.at : 0;
    A.logBusy = true;
    const out = await admCall({act: 'log', kinds, ...(last ? {before: last} : {})});
    A.logBusy = false;
    if (out.refused) { toast(`Couldn’t load the log: ${comErr(out.refused)}.`, 'red'); render(true); return; }
    A.log = {rows: [...(more ? A.log?.rows || [] : []), ...(out.rows || [])], more: !!out.more};
    render(true);
  }
  const admWhen = at => new Date(at).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});
  const admDay = (d, long) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString('en-US', long ? {weekday: 'short', month: 'short', day: 'numeric'} : {month: 'short', day: 'numeric'}); };
  // one series per chart (picked with the chips above it), so no legend; a bar per day with a hover tooltip, recessive grid
  function admChart(days, key, label) {
    const W = 720, H = 190, L = 34, B = 22, T = 10, n = days.length, gap = n > 60 ? 1 : 2, bw = Math.max(2, (W - L) / n - gap);
    const max = Math.max(1, ...days.map(d => d[key])), step = max <= 4 ? 1 : Math.ceil(max / 4 / (max > 40 ? 10 : 1)) * (max > 40 ? 10 : 1), top = Math.ceil(max / step) * step;
    const y = v => T + (H - T - B) * (1 - v / top), grid = [];
    for (let v = 0; v <= top; v += step) grid.push(`<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="adm-grid"/><text x="${L - 6}" y="${y(v) + 4}" class="adm-ax" text-anchor="end">${nf.format(v)}</text>`);
    const bars = days.map((d, i) => { const x = L + i * ((W - L) / n) + gap / 2, v = d[key], h = (H - T - B) * v / top, r = Math.min(4, bw / 2, h);
      const path = v ? `M${x},${y(0)}V${y(v) + r}Q${x},${y(v)} ${x + r},${y(v)}H${x + bw - r}Q${x + bw},${y(v)} ${x + bw},${y(v) + r}V${y(0)}Z` : '';
      return `<g class="adm-bar"><title>${esc(admDay(d.day, true))}: ${nf.format(v)} ${esc(label.toLowerCase())}</title><rect x="${x - gap / 2}" y="${T}" width="${bw + gap}" height="${H - T - B}" fill="transparent"/>${path ? `<path d="${path}" class="b"/>` : ''}</g>`; }).join('');
    const ticks = [0, Math.floor((n - 1) / 2), n - 1].filter((v, i, a) => a.indexOf(v) === i).map(i => `<text x="${L + i * ((W - L) / n) + bw / 2}" y="${H - 6}" class="adm-ax" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${esc(admDay(days[i].day))}</text>`).join('');
    return `<svg class="adm-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)} per day">${grid.join('')}${bars}<line x1="${L}" x2="${W}" y1="${y(0)}" y2="${y(0)}" class="adm-base"/>${ticks}</svg>`;
  }
  function admReported(list) {
    if (!list) return '<p class="muted"><span class="spin"></span> Loading…</p>';
    if (!list.length) return '<p class="muted">Nothing reported or removed. 👍</p>';
    return list.map(x => `<div class="adm-rep row"><div class="grow"><b>${esc(x.name)}</b> <span class="muted small">by ${esc(x.maker)} · ${esc(x.modelLabel)}${x.reports ? ` · ${x.reports} report${x.reports === 1 ? '' : 's'}` : ''}</span>
        ${x.hidden ? `<span class="badge ${x.hidden === 2 ? 'red' : 'orange'}">${x.hidden === 2 ? 'removed' : 'hidden: reported'}</span>` : ''}${(x.reasons || []).length ? `<div class="muted small">“${x.reasons.map(esc).join('”, “')}”</div>` : ''}</div>
      ${x.hidden === 2 ? `<button class="btn small" data-act="com-hide" data-cid="${x.id}" data-hidden="0">Bring back</button>` : `<button class="btn small danger" data-act="com-hide" data-cid="${x.id}" data-hidden="1">Remove</button>${x.hidden === 1 ? `<button class="btn small" data-act="com-hide" data-cid="${x.id}" data-hidden="0">Show again</button>` : ''}`}
      ${S.cs?.admin ? `<button class="btn small danger" data-act="com-del" data-cid="${x.id}" title="Gone for good, with its ratings and photos">Delete</button>` : ''}</div>`).join('');
  }
  function viewAdmin() {
    loadCs(); const cs = S.cs || {};
    if (!cs.admin && !cs.mod) return `<div class="page">${pageHead('Admin', 'pink')}<div class="card tube pink"><p>This page is for the community server’s owner and mods. The owner saves the admin key in <a href="#/settings">Settings → Community</a>; a mod pastes the mod key the owner sent them there.</p></div></div>`;
    if (!cs.url) return `<div class="page">${pageHead(cs.admin ? 'Admin' : 'Mod tools', 'pink')}<div class="card tube yellow"><p>The community server isn’t set up in this copy of the app yet (Settings → Community → Server address).</p></div></div>`;
    loadAdmin(); const A = S.adm || {};
    const err = A.err ? `<div class="note red">${esc(comErr(A.err))}${A.err === 'not_admin' ? ' Check the admin key in Settings → Community.' : ''}</div>` : '';
    const repCard = `<div class="card tube red"><div class="row"><h2 class="neon red soft" style="margin:0">Reported &amp; removed builds</h2><span class="muted small grow">${A.reported ? `${A.reported.length} build${A.reported.length === 1 ? '' : 's'}` : ''}</span></div>
      <p class="sub">Three reports from different players hide a build until it’s looked at. <b>Remove</b> takes it off the Community page for everyone (it can be brought back)${cs.admin ? '; <b>Delete</b> is for good' : ''}. Every removal is in the owner’s log with who did it.</p>${admReported(A.reported)}</div>`;
    if (!cs.admin) return `<div class="page">${pageHead('Mod tools', 'pink', `You’re a mod${cs.modName ? ` as <b>${esc(cs.modName)}</b>` : ''}. You can take a build off the Community page and put it back. On the Community page, builds show a <b>Remove</b> button for you.`)}${err}${repCard}</div>`;
    const st = A.stats, days = st?.days || [], tot = st?.totals || {}, td = days.at(-1) || {}, sum = k => days.reduce((a, d) => a + (d[k] || 0), 0);
    const avg = days.length ? sum('users') / days.length : 0, range = A.days === 7 ? 'this week' : `last ${A.days} days`;
    const tile = (tone, label, big, sub) => `<div class="adm-tile ${tone}"><div class="stat-label">${label}</div><div class="adm-big">${big}</div><div class="muted small">${sub}</div></div>`;
    const tiles = !st ? `<p class="muted"><span class="spin"></span> Loading the numbers…</p>` : `<div class="adm-tiles">
      ${tile('cyan', 'Users today', nf.format(td.users || 0), `avg ${avg >= 10 ? nf.format(Math.round(avg)) : avg.toFixed(1)} a day, ${range}`)}
      ${tile('cyan', 'Active users', nf.format(tot.active7 || 0), `this week · ${nf.format(tot.active30 || 0)} this month · ${nf.format(tot.users || 0)} ever`)}
      ${tile('green', 'New users', nf.format(sum('new')), `${range} · ${nf.format(td.new || 0)} today`)}
      ${tile('purple', 'Builds made', nf.format(sum('created')), `${range} · ${nf.format(td.created || 0)} today · ${nf.format(tot.created || 0)} ever`)}
      ${tile('pink', 'Builds posted', nf.format(sum('uploaded')), `${range} · ${nf.format(td.uploaded || 0)} today · ${nf.format(tot.shown || 0)} on Community now`)}
      ${tile('red', 'Removed', nf.format(sum('removed')), `${range} · ${nf.format(sum('reports'))} reports · ${nf.format(tot.reported || 0)} waiting`)}</div>`;
    const metric = ADM_METRICS.find(x => x[0] === A.metric) || ADM_METRICS[0];
    const chart = !st ? '' : `<div class="row" style="gap:6px;margin-top:14px">${ADM_METRICS.map(([k, l]) => `<button class="chipbtn${A.metric === k ? ' on' : ''}" data-act="adm-metric" data-m="${k}">${l}</button>`).join('')}</div>
      ${admChart(days, metric[0], metric[1])}
      <details class="muted small"><summary>As a table</summary><table class="adm-table"><thead><tr><th>Day</th>${ADM_METRICS.map(x => `<th>${x[1]}</th>`).join('')}<th>Removed</th><th>Reports</th></tr></thead>
        <tbody>${days.slice().reverse().map(d => `<tr><td>${esc(admDay(d.day, true))}</td><td>${d.users}</td><td>${d.new}</td><td>${d.created}</td><td>${d.uploaded}</td><td>${d.removed}</td><td>${d.reports}</td></tr>`).join('')}</tbody></table></details>`;
    const L = A.log;
    const logRows = !L ? '<p class="muted"><span class="spin"></span> Loading…</p>' : !L.rows.length ? '<p class="muted">Nothing here yet.</p>'
      : `<div class="adm-log">${L.rows.map(r => { const w = ADM_WHAT[r.kind] || [r.kind, 'cyan']; return `<div class="adm-lrow"><span class="muted small adm-t">${esc(admWhen(r.at))}</span><span class="badge ${w[1]}">${esc(w[0])}</span><span class="adm-by">${esc(r.by)}</span><span class="muted small grow">${esc(r.detail)}</span></div>`; }).join('')}</div>
        ${L.more ? `<div class="row" style="margin-top:10px"><button class="btn small" data-act="adm-more" ${A.logBusy ? 'disabled' : ''}>${A.logBusy ? 'Loading…' : 'Load older'}</button></div>` : ''}`;
    const mods = A.mods, live = (mods || []).filter(m => !m.gone), gone = (mods || []).filter(m => m.gone);
    const modRows = !mods ? '<p class="muted"><span class="spin"></span> Loading…</p>' : !live.length ? '<p class="muted">No mods yet.</p>'
      : live.map(m => `<div class="adm-rep row"><div class="grow"><b>${esc(m.name)}</b> <span class="muted small">mod since ${esc(admWhen(m.added * 1000))} · ${m.last ? `last active ${esc(admWhen(m.last * 1000))}` : 'hasn’t used it yet'} · ${nf.format(m.removals || 0)} removed</span></div>
          <button class="btn small danger" data-act="adm-mod-remove" data-id="${esc(m.id)}" data-name="${esc(m.name)}">Remove mod</button></div>`).join('');
    return `<div class="page">${pageHead('Admin', 'pink', 'Only on this PC: it works with the admin key saved here, and the server checks it every time. Numbers count PCs that opened the app (players can turn counting off in Settings).')}${err}
      <div class="card tube cyan"><div class="row"><h2 class="neon cyan soft" style="margin:0">How much attention it’s getting</h2><span class="grow"></span>
        ${[7, 30, 90].map(d => `<button class="chipbtn${A.days === d ? ' on' : ''}" data-act="adm-days" data-days="${d}">${d} days</button>`).join('')}
        <button class="btn small" data-act="adm-refresh" ${A.busy ? 'disabled' : ''}>${A.busy ? '<span class="spin"></span>' : '↻'} Refresh</button></div>
        ${st ? `<p class="muted small" style="margin:6px 0 10px">Days run midnight to midnight, ${esc(st.tz === 'America/Chicago' ? 'Central time' : st.tz)}. Updated ${esc(admWhen(A.at))}.</p>` : ''}${tiles}${chart}</div>
      <div class="card tube purple"><div class="row"><h2 class="neon purple soft" style="margin:0">Log</h2><span class="grow"></span><button class="btn small" data-act="adm-csv" title="Everything in the log with this filter, as a spreadsheet file">⬇ Download (.csv)</button></div>
        <p class="sub">Who did what, newest first (kept 180 days). Players show as a short tag that stays the same for the same PC; posts show the GarlicSaves name the build was posted under.</p>
        <div class="row" style="gap:6px;margin-bottom:10px">${ADM_KINDS.map(([k, l]) => `<button class="chipbtn${A.kind === k ? ' on' : ''}" data-act="adm-kind" data-k="${k}">${l}</button>`).join('')}</div>${logRows}</div>
      <div class="card tube pink"><div class="row"><h2 class="neon pink soft" style="margin:0">Mods</h2><span class="grow"></span><button class="btn small primary lit" data-act="adm-mod-add">+ Make someone a mod</button></div>
        <p class="sub">A mod can remove a build from the Community page and bring it back. They can’t delete builds for good, see these numbers or make mods. Each one gets their own key, so you can take it away without changing anyone else’s.</p>
        ${modRows}${gone.length ? `<p class="muted small" style="margin-top:10px">Former mods: ${gone.map(m => esc(m.name)).join(', ')}</p>` : ''}</div>
      ${repCard}</div>`;
  }

  function viewSettings() {
    const u = S.upd, st = u?.settings || {};
    const desk = !!DESK();
    const status = !u ? '' : ({idle: 'Not checked yet.', checking: 'Checking GitHub…', no_token: 'No release found. If the repository is private, add a GitHub token.', up_to_date: `Up to date${u.latest ? ` (latest ${u.prerelease ? 'alpha test build' : 'release'} v${u.latest})` : ''}.`,
      available: `Version ${u.latest}${u.prerelease ? ' (alpha test build)' : ''} is available.`, downloading: `Downloading ${u.latest}…`, downloaded: 'Downloaded, installing…', installing: 'Installing… the app restarts by itself.',
      waiting: u.error, error: u.error})[u.status] || u.status;
    const pct = u?.status === 'downloading' && u.total ? Math.round(100 * (u.progress || 0) / u.total) : null;
    loadCs();
    const cs = S.cs || {};
    let host = ''; try { host = cs.url ? new URL(cs.url).host : ''; } catch { host = ''; }
    return `<div class="page">${pageHead('Settings', 'yellow')}
      <div class="card tube yellow"><h2 class="neon yellow soft">Tutorial</h2>
        <label class="check"><input type="checkbox" data-act="tut-popup" ${cs.tutorialPopup !== false ? 'checked' : ''}> Show the tutorial pop-up when the app opens</label>
        <div class="row" style="margin-top:10px"><a class="btn small" href="#/tutorial">Open the tutorial</a></div></div>
      <div class="card tube green"><h2 class="neon green soft">Community</h2>
        <p class="sub">${cs.url ? `Community builds come from ${esc(host)}.` : 'The community server isn’t set up in this copy of the app yet.'} Builds you post show your GarlicSaves username as who made them: ${ST.garlic?.signedIn && ST.garlic?.username ? `<b>${esc(ST.garlic.username)}</b>` : 'sign in to GarlicSaves on Home to post'}.</p>
        ${cs.url ? `<label class="check" style="margin-top:10px"><input type="checkbox" data-act="cs-count" ${cs.count !== false ? 'checked' : ''}> Count this PC in the app’s usage numbers</label>
        <p class="muted small" style="margin:4px 0 0 28px">Once a day the app tells the community server it was opened, with only its random install id, and each car you edit (or save in My Builds) is counted once by its car model. No names, saves or account details are kept, and no IP addresses (only a scrambled one for an hour, against spam). The app’s owner sees the totals.</p>` : ''}
        <details style="margin-top:12px" ${cs.mod ? 'open' : ''}><summary class="muted small">Mod key ${cs.mod ? `<span class="badge pink">mod: ${esc(cs.modName || '')}</span>` : ''}</summary>
          <div class="stack" style="gap:8px;margin-top:8px"><p class="muted small" style="margin:0">If the app’s owner made you a mod, paste the key they sent you. Mods can remove a build from the Community page (and bring it back) on <a href="#/admin">Mod tools</a>.</p>
            <label class="stack" style="gap:4px"><span class="stat-label">Mod key</span><input type="password" id="cs-mod" data-keep autocomplete="off" placeholder="${cs.mod ? 'Saved: paste a new one to change it' : 'mod-…'}"></label>
            <div class="row"><button class="btn small" data-act="cs-mod-save">Save</button>${cs.mod ? '<button class="btn small danger" data-act="cs-mod-clear">Stop being a mod on this PC</button>' : ''}</div></div></details>
        <details style="margin-top:12px"><summary class="muted small">For the server’s owner</summary>
          <div class="stack" style="gap:8px;margin-top:8px"><label class="stack" style="gap:4px"><span class="stat-label">Admin key ${cs.admin ? '<span class="badge green">saved on this PC</span>' : ''}</span><input type="password" id="cs-admin" data-keep autocomplete="off" placeholder="${cs.admin ? 'Saved: type a new one to change it' : 'Only the server’s owner has this'}"></label>
            <label class="stack" style="gap:4px"><span class="stat-label">Server address (empty: the app’s own)</span><input type="text" id="cs-url" data-keep value="${cs.customUrl ? esc(cs.url) : ''}" placeholder="https://….workers.dev"></label>
            <div class="row"><button class="btn small" data-act="cs-save-adv">Save</button>${cs.admin ? '<a class="btn small" href="#/admin">Admin page</a><button class="btn small danger" data-act="cs-admin-clear">Forget the admin key</button>' : ''}</div></div></details></div>
      <div class="card tube pink"><h2 class="neon pink soft">Look</h2><p class="sub">Pick how the app looks. It changes right away and stays picked next time.</p>
        ${themeGrid()}</div>
      <div class="card tube yellow"><h2 class="neon yellow soft">Updates</h2>
        <div class="row" style="margin-bottom:10px"><span class="muted small">This copy is version ${esc(ST.appVersion || '')}.</span><button class="btn small" data-act="news">What’s new</button></div>
        ${ST.devCopy ? `<p class="sub"><b>This is the DEV COPY:</b> it runs your project folder from source, so it never updates itself from GitHub; its changes are the files in that folder. It keeps its own data (admin key, GarlicSaves sign-in, pairing, downloads) in <b>PredatuhLeoniduhEdituh-Dev</b>, apart from the copy installed from GitHub, which works the way everyone else’s does.</p>` : desk ? `<p class="sub">On every start the app checks your GitHub repository’s latest release. If it’s newer, it downloads the installer, installs it and starts again by itself.</p>
          <div class="stack">
            <label class="stack" style="gap:4px"><span class="stat-label">Repository</span><input type="text" id="u-repo" data-keep value="${esc(st.repo || '')}" placeholder="Owner/Name"></label>
            <label class="stack" style="gap:4px"><span class="stat-label">GitHub token ${st.hasToken ? `<span class="badge green">saved: ${esc(st.tokenHint)}</span>` : '<span class="badge red">not set</span>'}</span>
              <input type="password" id="u-token" data-keep placeholder="${st.hasToken ? 'Leave empty to keep the saved token' : 'github_pat_…'}" autocomplete="off"></label>
            <label class="check"><input type="checkbox" id="u-auto" ${st.auto !== false ? 'checked' : ''}> Update automatically when the app starts</label>
            ${st.alpha || u?.testBuild ? `<label class="check"><input type="checkbox" id="u-alpha" ${st.alpha ? 'checked' : ''}> <span><b>Alpha tester:</b> get the alpha test builds (new fixes and features before they go public) as well as the public releases</span></label>
            <p class="muted small" style="margin:-4px 0 0">This copy came from an alpha test build, so it updates to the newest alpha or release, whichever is newer. Untick it and Save to get public releases only (it moves to the next public release that’s newer than this copy).</p>` : ''}
            <div class="row"><button class="btn primary" data-act="u-save">Save</button><button class="btn" data-act="u-check">Check now</button>${u?.status === 'available' ? '<button class="btn go lit" data-act="u-now">Update now</button>' : ''}</div>
            <div class="note ${u?.status === 'error' ? 'red' : u?.status === 'available' ? 'green' : 'cyan'}"><b>Status:</b> ${esc(status)}${u?.notes ? ` <button class="link" data-act="open" data-url="${esc(u.notes)}">Release page</button>` : ''}</div>
            ${pct != null ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}
            <details><summary class="muted small" style="cursor:pointer">How to make the token</summary><ol class="muted small">
              <li>On GitHub: your picture → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.</li>
              <li>Repository access: Only select repositories → your app’s repository.</li><li>Permissions → Repository permissions → Contents: Read-only. Nothing else.</li>
              <li>Generate, copy it, paste it above and Save. It’s kept on this PC only, in the app’s data folder.</li></ol></details>
          </div>` : (window.SaveGarageAndroid ? `<p class="sub">This is the Android app (test build). It doesn’t update by itself yet: to update, download the newer APK from the app’s GitHub releases and install it over this one. Your saves, builds and settings stay.</p><button class="btn small" data-act="open" data-url="https://github.com/Predatuh/Predatuh-Leoniduh-Edituh/releases">GitHub releases</button>` : '<p class="muted">Updates work in the installed desktop app. This copy runs from source in a browser.</p>')}
      </div>
      ${desk ? codeCard() : ''}
      <div class="card tube purple"><h2 class="neon purple soft">About</h2><ul class="list">
        <li><div class="grow"><div class="t">Version</div><div class="s">${esc(ST.appVersion || '')}</div></div></li>
        <li><div class="grow"><div class="t">Save engine</div><div class="s">based on ${esc(ST.version || '')}</div></div></li>
        <li><div class="grow"><div class="t">Classic editor</div><div class="s">The older editor, for the sections this one doesn’t have yet</div></div><a class="btn small" href="classic.html">Open</a></li>
      </ul></div></div>`;
  }
  async function loadUpd() { if (DESK()) { try { S.upd = await DESK().update_status(); } catch { /* not ready */ } render(); } }

  // Live code: the installed app runs the engine and these pages straight from the project folder (engine/desktop.py)
  function codeCard() {
    const c = S.code;
    if (!c) return '';
    if (!c.frozen) return `<div class="card tube cyan"><h2 class="neon cyan soft">Live code</h2><p class="sub">This copy already runs from the project folder. Restart picks up engine changes.</p>
      <div class="row"><button class="btn primary" data-act="c-restart">Restart the app</button></div></div>`;
    const on = c.running === 'folder';
    return `<div class="card tube cyan"><h2 class="neon cyan soft">Live code</h2>
      <p class="sub">With this on, the app runs its engine and pages straight from your project folder instead of the copy built into the .exe. When the folder’s files change, <b>Restart the app</b> (or close and open it) and the changes are in. No rebuild, no reinstall.</p>
      <div class="note ${c.error ? 'red' : on ? 'green' : 'cyan'}"><b>Running:</b> ${on ? `the project folder’s code, version ${esc(c.version)}` : `the built-in code, version ${esc(c.builtVersion)}`}<br><span class="small muted">${esc(c.runningFrom)}</span>${c.error ? `<br>${esc(c.error)}` : ''}</div>
      <div class="stack" style="margin-top:12px">
        <label class="check"><input type="checkbox" id="c-live" ${c.live ? 'checked' : ''}> Run the code from my project folder</label>
        <label class="stack" style="gap:4px"><span class="stat-label">Project folder ${c.problem ? `<span class="badge red">${esc(c.problem)}</span>` : c.folder ? '<span class="badge green">found</span>' : ''}</span>
          <input type="text" id="c-folder" data-keep value="${esc(c.folder || '')}" placeholder="C:\\Users\\you\\…\\PredatuhLeoniduhEdituh"></label>
        <div class="row"><button class="btn" data-act="c-save">Save</button><button class="btn primary" data-act="c-restart">Restart the app</button></div>
        <p class="muted small">Changes to the start-up code (engine/desktop.py), the build script or the Python packages still need one rebuild.</p>
      </div></div>`;
  }
  async function loadCode() { if (DESK() && DESK().code_status) { try { S.code = await DESK().code_status(); } catch { return; } if (S.code.error) toast(S.code.error, 'red', 15000); render(); } }

  // ================================================================ CREDITS
  const MINE = [
    ['The neon interface', 'A new dashboard with a sidebar in place of the old step-by-step pages: Home with the PS5 and this PC side by side, Overview, Money, Ammo, Garage, Copy parts, Save & download, Settings. Glowing tube signs, words and outlines like the old Vice City neon, on dark brick.'],
    ['The desktop app', 'Opens in its own window instead of a browser tab, holds one copy at a time, and closes its helpers when you close it.'],
    ['The installer', 'A normal Windows setup: Start menu and desktop shortcuts and an uninstaller, installed for your user without an admin prompt.'],
    ['The Mac app (coming soon)', 'A Mac app for Apple Silicon and Intel Macs is in development and coming in the next couple days.'],
    ['Download the encrypted save', 'Every saved save can be downloaded as a file: encrypted and edited (to resign on GarlicSaves for another account), its decrypted folder, or the original from the PS5, with its title ID and account ID shown to copy. A save opened from an encrypted image can be encrypted again for any account and downloaded.'],
    ['Live code', 'The installed app runs its engine and pages straight from the project folder, so a change shows up after a restart (Settings → Restart the app) with no rebuild or reinstall. If the folder’s code won’t start, the app falls back to its built-in copy and says why.'],
    ['Updates from GitHub', 'Checks the app’s own GitHub releases on every start and installs a newer version by itself. GitHub Actions builds and publishes a release when the version goes up.'],
    ['The Garage screen', 'Every car with its photo, plate, tracker and edits at a glance; plates, performance upgrades, tracker removal, body parts and liveries, and adding cars from a searchable list.'],
    ['Look and name', 'The name Garage Studio, the wordmark and app icon, the teal and pink colours, and the six backgrounds (beach, city, keys, mountains, port and neon).'],
    ['Squat research', 'Looking into what a save can change about how a truck sits, toward a squatted truck you can drive in the game.'],
    ['Try the other’s clothes', 'Put Lucia’s own pieces on Jason (or his on her) just to see what the game does: they go into the wardrobe and a saved outfit anyway, as an experiment.'],
    ['Suspension setups', 'Lift, slam or lower any car with the mod shops’ own suspension setups, and stack kits for an extra lift, an extra drop or the biggest rims a car allows.'],
    ['Rim sizes, front-and-rear and dually rims', 'Every rim shows how much of the tyre it fills and its size on your car (measured from the 3D models), with a biggest-first sort; a new rim also replaces a separate rear rim so it goes on all four wheels, and dually trucks are shown the rims that fit all six.'],
    ['Parts from your own cars', 'Mod shop lists the part each of your other cars has in a slot (rims, tyres, bumpers…) to put on this one, and Copy parts replaces the car’s own part of that slot instead of adding beside it.'],
    ['Keep editing this result', 'After saving, the saved result opens as the save to edit, on the PC, so cars just added can get plates, mods and parts without a trip through the PS5.'],
    ['Every classic tool in the neon editor', 'Lucia & Jason, World & map, Teleport with its map, Weapons & gear, Wardrobe extras, Garage extras, 100% completion, Stats, Trophies and Save data, all ported from the classic editor so nothing needs it any more (other-platform saves aside).'],
    ['Outfit builder and share codes', 'Build an outfit from pieces a character owns into any outfit slot, and turn outfits into share codes or a code into an outfit.'],
    ['Take everything off', 'Strips Lucia or Jason down to nothing: every piece they have on comes off in the save (piercings stay), nothing leaves the wardrobe.'],
    ['Empty wardrobe', 'Takes every clothing item out of a character’s wardrobe in one go (what they wear, saved-outfit pieces and story clothes stay), so shops and missions have them again.'],
    ['Dress one like the other', 'Lucia’s clothes are made for her body and Jason’s for his, so this finds each piece’s twin (the same shop item and colour, or another colour of it) in the other’s catalogue, adds it to their wardrobe and saves the set as an outfit they can wear.'],
    ['Reset car to stock', 'One button puts a parked car back to its model’s stock parts: lifts, copied and swapped parts, mod-shop parts and upgrades off, the plate kept. Mods picked after it go on top.'],
    ['Mod shop', 'A 3D mod shop for any car parked in your garages: every rim, tyre, bumper, bull bar, exhaust and more from every car the Save Garage 3D models have, previewed on your car before you save. Own-model parts go in the game’s way; other cars’ parts are swapped in as part words.'],
    ['Part finder', 'Tells what it can about each part (shop slot, which models it was made for, known names), lets you name parts and mark them works / looks wrong, and runs the halving test for you so one look comes down to its one part in a few tests.'],
    ['Make it yours', 'For a car found in the world that can’t be registered (like the lifted ’95 Bison 900): swaps it for an owned copy in the same garage spot, with every part and its plate, written like a bought car, minus any tracker.'],
    ['Copy parts from another vehicle', 'Finds the parts that make a special build special (like the Cultivator Sandking’s lift) and copies them onto another car, with a halving helper to pin down the one part that does it.']];
  const MADE = [
    ['gta6-save-editor', 'https://github.com/CoreyLyu76/gta6-save-editor', 'CoreyLyu76', 'The local service, the money editor and the GarlicSaves client this app started from.', 'GNU GPL v3'],
    ['GarlicTransfer', 'https://github.com/earthonion/GarlicTransfer', 'earthonion', 'The PS5 Data Transfer code (downloading saves and sending them back) and the GarlicSaves sign-in.', 'GNU GPL v3'],
    ['GTA-VI-61-CheatCodes-Unlocker', 'https://github.com/Eizovoid/GTA-VI-61-CheatCodes-Unlocker', 'EizoVoid', 'Where the save keeps each of the 61 story cheats.', 'GNU GPL v3'],
    ['gta6-ps5-to-victory', 'https://github.com/Noamb15/gta6-ps5-to-victory', 'Noamb15', 'The save container code for saves from an Xbox, VIctory and Whiplash.', 'MIT'],
    ['gta6-hash-database', 'https://github.com/NotHGM/gta6-hash-database', 'NotHGM', 'Garment names and their models.', 'MIT']];
  const PEOPLE = [['bacedgod', 'the Garlic Manager export and the first Xbox save loaded on a PS5'], ['DKSus17', 'the Standout vehicles, their recipes, PS5 tests and photos'],
    ['drip.zk', 'the donor save for the Widebody Dubsta'], ['expcodes', 'the idea of tuning a car with other cars’ handling options (Save Garage 1.57.0, his fork); the Tuning page’s stat estimate follows Save Garage’s vehicle stats and uses its handling data'], ['HelloMoon-1', 'PS5 Pro send-back support, reusing downloads, saves on this computer and the plate ideas'],
    ['ImNotTom', 'the PS5 Pro findings behind the send-back fix'], ['LotteWS', 'the Xbox cloud transfer on Windows'], ['marczukmichal', 'the outfit editor and Equip item by hash'],
    ['NexusRisen', 'fixes for cash stats, edit ordering and GarlicSaves outages, and the plate idea'], ['ShujiJaeger', 'the strength, cardio and focus levels'],
    ['slaysohard', 'the fully unlocked save behind the garage, clothing and property research']];
  function viewCredits() {
    return `<div class="page">${pageHead('Credits', 'purple')}
      <div class="card tube pink credit"><div class="row"><span class="sign-script neon pink" style="font-size:64px">Predatuh</span><span class="badge pink">creator</span></div>
        <p class="lead">Made this version: the look, the app and everything below.</p>
        <div class="grid" style="margin-top:12px">${MINE.map(([n, d]) => `<div class="card"><h3 class="neon pink soft">${esc(n)}</h3><p class="muted small" style="margin:0">${esc(d)}</p></div>`).join('')}</div></div>
      <div class="card tube yellow"><h2 class="neon yellow soft">Save Garage</h2><p>Based on Save Garage by NotHGM (<a href="https://github.com/NotHGM/save-garage" target="_blank" rel="noopener">https://github.com/NotHGM/save-garage</a>).</p>
        <p class="muted">A modified version of Save Garage, not the official one; NotHGM doesn’t make, check or support it. Save Garage is under the GNU GPL v3 with the additional terms in its NOTICE, and so is this version. Its save engine here is Save Garage 1.59.5, with this version’s own changes: the GarlicSaves decrypt, encrypt and signing, and sending saves back to the PS5, are Save Garage’s.</p></div>
      <div class="card tube cyan"><h2 class="neon cyan soft">Built on</h2><div class="grid">${MADE.map(([n, url, by, what, lic]) => `<div class="card credit"><h3><button class="link" data-act="open" data-url="${esc(url)}">${esc(n)}</button></h3><div class="by">${esc(by)} · ${esc(lic)}</div><p class="muted small">${esc(what)}</p></div>`).join('')}</div></div>
      <div class="card tube purple"><h2 class="neon purple soft">People</h2><ul class="list">${PEOPLE.map(([n, w]) => `<li><div class="grow"><div class="t">${esc(n)}</div><div class="s">${esc(w)}</div></div></li>`).join('')}</ul></div>
      <div class="card"><h3>Fonts, pictures and code</h3><p class="muted small">Neonderthaw, Monoton and Tilt Neon (the neon signs), Archivo and Onest: SIL Open Font License 1.1. Weapon and vehicle pictures from GTA Wiki; GTA VI artwork © Rockstar Games. This is a fan-made tool, not made, approved or endorsed by Rockstar Games or Take-Two Interactive. three.js and meshoptimizer: MIT.</p></div></div>`;
  }

  // ================================================================ WHAT'S NEW
  // WHAT'S NEW (Dec 14, Tanner: "a pop up only for when the app is updated that only shows on the first open of the
  // updated app that shows a changelog of everything that was updated"). The version whose changes were last shown is
  // kept in this PC's data folder (community.json seenVersion). A first install shows none (it records its version and
  // the tutorial pop-up comes instead); a copy updated from before 1.1.2 (its data folder was used before this start,
  // ST.dataUsedBefore, but no version was ever recorded) gets this version's changes. Newest first; add each release here.
  const CHANGES = [
    ['1.3.4', 'Dec 15, 2026', [
      'Updated to <b>Save Garage 1.63.1</b> under the hood.',
      'PS5 pairing now uses the network your PS5 is on, which helps PCs with a VPN or virtual network adapters.',
      'Sending back over IPv6 only happens when this PC has an IPv6 address, and a save no longer gets stuck on GarlicSaves when its backup server is busy.',
      'Xbox: the backup folder picker opens in front instead of hiding behind the app.',
      'Classic editor: trunk and plate fixes, stats up to 255, more character looks and Vietnamese.']],
    ['1.3.3', 'Dec 15, 2026', [
      'New installs start with a <b>Choose your theme</b> pop-up, with a picture of the app in every theme. It only shows on the very first open. Everyone else can still pick with the <b>Theme</b> button at the top.']],
    ['1.3.2', 'Dec 15, 2026', [
      'Tutorial: a new <b>Xbox</b> section (Windows, experimental): getting your Xbox cloud saves, sending them back, Restore backup, how the sign-in works and what players have tested on Xbox.']],
    ['1.3.1', 'Dec 15, 2026', [
      'Tuning → Ride height: the lift warning now shows <b>right in the truck picture</b>, above the roof, so you see it while you drag.']],
    ['1.3.0', 'Dec 15, 2026', [
      'Tuning: a <b>warning</b> when Ride height goes past +20 (the tires may float off the ground on some vehicles) and when Tire / wheel width goes past 10 (the width may go back to the default width).']],
    ['1.2.9', 'Dec 15, 2026', [
      'New: <b>Join the Discord</b> in the left menu, under Home. Get help, show off your builds and see new versions first.',
      'The pop-ups when the app opens have a Join the Discord button too.']],
    ['1.2.8', 'Dec 15, 2026', [
      '<b>Mac version</b>: in development. A Mac app for Apple Silicon and Intel Macs is coming in the next couple days.']],
    ['1.2.7', 'Dec 15, 2026', [
      'Mod shop → Head &amp; tail lights → Lights &amp; glass: <b>Clears</b> under Tail lights turns red tail lights clear on any car (tested on a PS5).',
      'Tuning: <b>one Wheel size slider</b> again (1–42), with a <b>Tire look</b>: Thin, Normal or Meaty. It picks how much of the wheel is rim and how much is tire, so you can have a big wheel with a tall, meaty tire. Drag setup uses Meaty.',
      'Left menu: <b>Open save</b> under Home and Tutorial opens a save file from any page.']],
    ['1.2.6', 'Dec 15, 2026', [
      'Mod shop: the parts list is split into <b>categories</b> (Wheels, Body parts, Head &amp; tail lights, Paint &amp; finishes, Interior, Engine &amp; exhaust, Remove parts). <b>Classic all parts list</b> shows the old long list.',
      'Mod shop: clicking a part type now <b>opens its choices right under it</b>, instead of jumping to the top of the page.',
      'Mod shop: options listed twice are gone from the categories (headlight and tail light tint are in Lights &amp; glass; engine, turbo and transmission are on Tuning). The shop’s <b>Wheel size</b> list is gone: use the Rim size and Wheel size sliders on Tuning, which go past 27.',
      'Mod shop: Game configurations are under Body parts.']],
    ['1.2.5', 'Dec 15, 2026', [
      'Tuning → Tires &amp; wheels: <b>Rim size</b> and <b>Wheel size</b> are now two sliders. Wheel size makes the whole wheel and tire taller (or smaller, down to −15), and the rim size stays where you put it, so a <b>small rim with a big wheel size</b> gives a tall tire. Before, one slider did both and a size past 27 always put the biggest rim on.',
      'Tuning: a <b>Drag setup</b> button: the drag slick, skinny fronts and big wide rears in one click (the game’s own drag kit, or Big meaty rears). Tire width can go below 0 for skinnier fronts.',
      'Mod shop: <b>Game configurations</b>: every version of the model the game itself spawns (police and emergency ones marked), to put on your car as a starting point.']],
    ['1.2.4', 'Dec 15, 2026', [
      'Mod shop → Lights &amp; glass: <b>Tail lights</b> tint on every car (smoked 10–90% and 8 colors), not only the 45 the shop sells it on.',
      'Tuning → Wheels → Staggered → Rear wheels: says why the list is short (the game has 56 rear-only rims), and no more wrong “front wheels only” tag on duallies.',
      'Updates: <b>alpha testers</b> who install an alpha test build now get every new alpha automatically too (Settings → Updates).']],
    ['1.2.3', 'Dec 14, 2026', [
      'Garage: every car has <b>Mod shop</b> and <b>Tuning</b> buttons, on its card and big ones at the top of its page, that open with that car picked.',
      'Garage: picking another garage closes the car you had open.']],
    ['1.2.2', 'Dec 14, 2026', [
      'New in Garage → pick a car: <b>Bulletproof</b> (bulletproof windows, run-flat tires and body armor, or both grades stacked), <b>Paint finish</b> (Flip, the Glitter Flips, Pearlescent and the color shifts the shop never sells), <b>Full carbon</b> in one click, <b>Police</b> (police spec, light bar, livery, lights, siren sound), <b>Registered to</b> Jason, Lucia or both, <b>Trunk</b> (size and stash bags of loot) and <b>Condition</b> (repair, refuel, clean).',
      'Plates: pick from <b>all 94 plate designs</b> with pictures, and <b>Change plates on many cars</b> at once on the Garage page.',
      '<b>Presets</b> on a car’s page: save its Mod shop parts, put them on another car in one click, or share them as a code (Save Garage’s SGP codes work too). Plus <b>Back to factory</b>.',
      'Tuning → Alignment: <b>Grip and drag</b> and <b>Tire grip type</b>, handling taken from other cars.',
      'Updated to Save Garage 1.62.0 under the hood.']],
    ['1.2.1', 'Dec 14, 2026', [
      'Bug fixes.']],
    ['1.2.0', 'Dec 14, 2026', [
      'New: <b>Xbox</b>. Pick <b>PS5</b> or <b>Xbox</b> on Home. For Xbox: sign in with the Xbox app on this PC, use that account, then <b>Get my Xbox saves</b> downloads your GTA VI cloud saves and opens them in the editor in one click. Edit as usual, then <b>Save & download → Send to Xbox</b> (a backup is kept first, and Restore backup puts it back). Experimental, Windows only.']],
    ['1.1.9', 'Dec 14, 2026', [
      'Tuning → Tires & wheels: <b>Tires</b> is a menu now. It shows the tire on the car; click it for the tire types, then pick a type to see its tires.',
      '<b>Wheels</b> works the same way on the same screen, so there’s no trip to the Mod shop for rims: the shop’s rim types (Donk, Off-road, Lowrider, Street…), each with pictures and rough sizes.',
      'Wheels has <b>Same front &amp; rear</b> or <b>Staggered</b>. Staggered adds a <b>Front wheels / Rear wheels</b> choice, so the back can take a rim of its own (works on any car).',
      'Tuning → <b>Wheel / Rim Size</b>: front and rear can now be different sizes anywhere on the slider (before, the rear followed the front up to 27), for staggered rims.']],
    ['1.1.8', 'Dec 14, 2026', [
      'New <b>Roll coal</b> in Tuning → Upgrades → Exhaust smoke: the game’s black diesel smoke (Coal Roll), for any car.',
      'New <b>Staggered wheels</b> in Tuning → Tires & wheels: buttons that open the front rim and the rear rim (and the rear tire, on cars that take one) for that car, so it can run a different rim on the back. It works on any car.']],
    ['1.1.7', 'Dec 14, 2026', [
      '10 new <b>Clean</b> themes in Settings → Look, with no neon: Basic Dark, Basic Light, AMOLED Black, Slate, Graphite, Midnight Blue, Forest, Crimson, Sand and High Contrast. The four neon themes are still there.',
      'A <b>Theme</b> button at the top of every page to change the look in one click.',
      'The theme you pick now stays picked when you close and open the app.',
      'Tuning: the width slider is now called <b>Tire / wheel width</b> (it makes the wheels and tires fatter).']],
    ['1.1.6', 'Dec 14, 2026', [
      '<b>Ride height</b> now goes up to <b>+50</b>, tested on a PS5 on lifted trucks.',
      '<b>Mod shop highest lift</b>: the Extra slider always works, even after you set the height by hand, and <b>Install</b> starts clean from the kit’s +20. With the kit on, the Ride height sliders keep it on, so you can squat or rake a lifted truck.']],
    ['1.1.5', 'Dec 14, 2026', [
      'New <b>Mod shop highest lift</b> button in Tuning → Ride height: one click puts on the off-road shop’s whole lift kit (+20 ride height, +10 offset, +2 tire width, the big wheel and its grip parts) and takes any drop or air suspension off.',
      'Beside it, an <b>Extra</b> height slider adds up to +30 more on top of the kit (up to +50 in all), for trucks that need to sit higher than the shop goes.',
      'Fixed: with a lift kit on, moving the Ride height slider could save the truck at a lower height than it showed.']],
    ['1.1.4', 'Dec 14, 2026', [
      'New <b>Steering angle</b> in Tuning → Alignment, for drift cars: <b>Stock</b>, <b>54°</b> or <b>75° drift</b>, the game’s own steering options (75° is what its special ’90 Elegy drift build carries). Most cars turn about 40° stock.']],
    ['1.1.3', 'Dec 14, 2026', [
      'The 3D view puts rims where they go: a rim picked from another car now sits on your car’s own wheels, sized to its tire the way the game sizes it (before, it could pop up in the wrong spot or inside the body).',
      'The 3D view shows your <b>ride height</b>, <b>camber</b>, <b>wheel offset</b> and <b>Wheel / Rim Size</b>: lifts, drops, squats and rakes tilt the car, and the tires stay on the ground.',
      'The <b>Tuning</b> page has the 3D view on top too: let go of a slider and the car redraws. Under it, a rough estimate of the rim and tire size in inches.',
      'Test builds of the app show <b>ALPHA</b> and a red strip on every page, so a copy that isn’t released to everyone yet is easy to tell apart.']],
    ['1.1.2', 'Dec 14, 2026', [
      'New <b>Tutorial</b> tab in the left menu: every step from finding your PS5 to loading your edited save in GTA VI, with pictures that circle what to press. A pop-up offers it when the app opens; tick “Don’t show the tutorial again” to stop it (Settings can turn it back on).',
      'New <b>GarlicSaves light</b> at the top of every page: whether GarlicSaves is up, whether its queue is open or closed, and when a closed queue reopens. Click it for the details.',
      'When something fails because GarlicSaves is down or its queue is closed (a download that won’t decrypt, a save that won’t get ready to send, a send-back), the app now says so plainly: it isn’t you or the app, and what to wait for.',
      'Jobs waiting on GarlicSaves show what GarlicSaves is doing right now.',
      'The pairing hint names the right entry on the PS5: <b>Save Garage Pairing</b>.',
      'This window: what changed, once, the first time you open the app after an update.']],
    ['1.1.1', 'Dec 13, 2026', [
      'When the save refuses a mod, the app names the car, the slot and the part.',
      'Save &amp; download checks your Mod shop picks before saving. A pick the save would refuse shows <b>Take it out</b>, or <b>Write it anyway</b> (experimental: keep a backup).']],
    ['1.1.0', 'Dec 13, 2026', [
      'Updated to the Save Garage 1.60.1 engine.',
      'Choosing the PS5 account during a download shows when each account last saved, and marks the newest (it used to say “0 saves”).',
      'Fixed files missing from the downloaded app, such as the body sliders.']],
    ['1.0.3', 'Dec 13, 2026', [
      '<b>Send this file to my PS5</b> finds your PS5 by itself, shows what’s missing (sign-in, pairing or a download) and carries on after the download.']]];
  const vNum = v => String(v || '').split('.').map(n => parseInt(n, 10) || 0);
  const vCmp = (a, b) => { const x = vNum(a), y = vNum(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  const newsList = items => `<ul class="tut-list news-list">${items.map(t => `<li>${t}</li>`).join('')}</ul>`;
  // since: the version last seen ('' = not known: this version's changes only); all: every entry (from Settings)
  function newsModal(since, all, then) {
    const cur = ST.appVersion || CHANGES[0][0];
    const fresh = CHANGES.filter(([v]) => vCmp(v, cur) <= 0 && (all ? v === cur : since ? vCmp(v, since) > 0 : v === cur));
    const older = CHANGES.filter(c => vCmp(c[0], cur) <= 0 && !fresh.includes(c));
    if (!fresh.length) return false;
    const block = ([v, d, items]) => `<div class="news-ver"><h3 class="neon cyan soft">Version ${esc(v)} <span class="muted small">${esc(d)}</span></h3>${newsList(items)}</div>`;
    modal(`<div class="box tube green news-box" style="width:min(640px,94vw)"><h2 class="neon green soft" style="margin-top:0">${all ? 'What’s new' : 'Updated! Here’s what’s new'}</h2>
      ${all ? '' : `<p class="muted small" style="margin-top:-4px">You’re on version ${esc(cur)} now${since && vCmp(since, cur) < 0 ? ` (from ${esc(since)})` : ''}.</p>`}
      ${fresh.map(block).join('')}
      ${older.length ? `<details class="news-older"><summary class="muted small">Earlier updates</summary>${older.map(block).join('')}</details>` : ''}
      <div class="row" style="margin-top:14px"><button class="btn primary lit" data-choice="ok">Got it</button>${all ? '' : '<button class="btn small" data-choice="tut">Show the tutorial</button>'}${discordBtn()}</div></div>`);
    $('#modal').onclick = e => {
      const b = e.target.closest('[data-choice]'); if (!b) return;
      $('#modal').onclick = null; modal('');
      if (b.dataset.choice === 'tut') { S.tutAsked = true; location.hash = '#/tutorial'; return; }
      if (then) then();
    };
    return true;
  }
  // on open: the changes since the version last seen, once; then the tutorial pop-up
  async function startPrompts(tries = 0) {
    if (!S.cs) { if (tries < 20) setTimeout(() => startPrompts(tries + 1), 500); return; }
    const cur = ST.appVersion, seen = S.cs.seenVersion || '';
    let show = false, since = seen, first = false;
    if (cur && (!seen || vCmp(cur, seen) > 0)) {
      if (seen || ST.dataUsedBefore) show = true;              // an update (or a copy from before this window existed)
      else first = true;                                       // a first install: Choose your theme, once
      try { S.cs = await api('/api/community/settings', {body: {seenVersion: cur}}); } catch { /* shows again next time */ }
    }
    if (first && $('#modal').hidden) { themeIntro(() => tutPrompt()); return; }
    if (!(show && $('#modal').hidden && newsModal(since, false, () => tutPrompt()))) tutPrompt();
  }

  // ================================================================ TUTORIAL
  // TUTORIAL (Dec 14, Tanner: "add a tutorial tab on the left so they can open it anytime"): every step from finding the
  // PS5 to loading the edited save in GTA VI, with pictures (ui/ple/tutorial, red rings on what to press). The same words
  // as the tutorial doc. The pop-up that offers it when the app opens is tutPrompt below.
  const tutPic = (f, alt, narrow) => `<button class="tut-pic${narrow ? ' narrow' : ''}" data-act="tut-pic" data-src="ple/tutorial/${f}" data-alt="${esc(alt)}" title="Click to see it bigger"><img src="ple/tutorial/${f}" alt="${esc(alt)}" loading="lazy"></button>`;
  const tutGo = (href, label) => `<div class="row" style="margin-top:12px"><a class="btn small primary lit" href="${href}">${label}</a></div>`;
  const TUT_STEPS = [['tut-1', 'Find your PS5'], ['tut-2', 'Sign in'], ['tut-3', 'Pair'], ['tut-4', 'Download'], ['tut-5', 'Edit'], ['tut-6', 'Save'], ['tut-7', 'Send back'], ['tut-xbox', 'Xbox'], ['tut-more', 'Other ways'], ['tut-help', 'Problems']];
  function tutStep(id, n, tone, title, body) {
    return `<div class="card tube ${tone} tut-step" id="${id}"><h2 class="neon ${tone} soft">${n ? `<span class="tut-n">Step ${n}</span>` : ''}${title}</h2>${body}</div>`;
  }
  function viewTutorial() {
    const P = [['garage', 'Garage', 'See every garage and what’s parked in it. Click a car to edit it.'],
      ['mods', 'Mod shop', 'Change a car’s parts (rims, bumpers, hoods, lights and more) with a 3D view.'],
      ['tune', 'Tuning', 'Sliders for ride height, camber, wheel and rim size, plus tires, engine and upgrades, with estimated stats.'],
      ['addcar', 'Add a car', 'Add any car to a free garage spot. The wrench button adds it and opens Tuning so you can set it up first.'],
      ['showroom', 'Showroom', 'Builds from the Community and your own My Builds, ready to add to your garage.'],
      ['parts', 'Copy parts', 'Put the parts that make one car special (a lift, a blacked-out windshield) onto another car. Experimental.'],
      ['money', 'Money', 'Set your bank account, cash and savings, up to the game’s limits.']];
    const HELP = [['<b>Find my PS5</b> finds nothing', 'Check the PS5 is on and both are on your home network, not a guest Wi-Fi. Type the PS5’s IP and press <b>Use this IP</b>. If Windows Firewall asks, allow the app on private networks. On a Mac: System Settings → Privacy &amp; Security → <b>Local Network</b> → turn on Garage Studio, and allow incoming connections if the Mac’s firewall asks.'],
      ['The PS5 doesn’t list <b>Save Garage Pairing</b>, or shows CE-112025-1', 'Press <b>Start pairing</b> first, then open Data Transfer within 5 minutes. Set your Windows network to Private and turn on Network discovery and File and printer sharing (Settings → Network &amp; internet → Advanced network settings → Advanced sharing settings). On a Mac: allow the app under System Settings → Privacy &amp; Security → Local Network, and if the firewall is on, allow incoming connections for it (System Settings → Network → Firewall → Options). Turn off any VPN. Still stuck: pair over your phone’s hotspot once.'],
      ['Nothing happens after the power button', 'Make sure GTA VI is closed and the PS5 is on its home screen. Press the button once more for one second. Still nothing: press <b>Cancel</b>, restart the PS5 (Control Center → Power → Restart PS5) and download again.'],
      ['GarlicSaves is busy or has a queue', 'Let the app wait its turn. Don’t delete the save on your PS5 while it waits.'],
      ['The PS5 shows a network error right after you pick <b>Save Garage</b>', 'Open <b>If the PS5 shows a network error</b> under the send card and tick <b>Send over IPv4</b>, then send again.'],
      ['The send didn’t finish', 'Your edited save is safe on your PC. If the PS5 save is already deleted, press <b>Send it again</b>. Or press <b>Undo all edits</b> to put your original saves back, and send those. Some PS5s on system software 14.40 don’t finish a send-back yet; this comes from the Save Garage engine.'],
      ['The game starts a new game or your edits are missing', 'Load the edited save from Story Mode → Load Game; <b>Continue</b> loads the Autosave. Check you downloaded from, and sent to, the account you play on.'],
      ['The save won’t load', 'Delete the GTA VI save on the PS5 again, press <b>Put the originals back</b>, then send again.']];
    return `<div class="page tut">${pageHead('Tutorial', 'yellow', 'Every step, from finding your PS5 to loading your edited save in GTA VI. The red rings in the pictures show what to press; click a picture to see it bigger.')}
      <div class="row tut-jumps">${TUT_STEPS.map(([id, l], i) => `<button class="chipbtn" data-act="tut-jump" data-id="${id}">${i < 7 ? `${i + 1} · ` : ''}${l}</button>`).join('')}</div>
      ${tutStep('tut-start', 0, 'cyan', 'Before you start', `<p>This app edits your GTA VI story saves on a Windows PC (a Mac version is coming in the next couple days) and sends them straight back to your PS5. The whole trip happens inside the app: you don’t need the GarlicSaves website or GarlicTransfer.</p>
        <p><b>What you need</b></p><ul class="tut-list"><li>A PS5 with GTA VI and at least one story save.</li><li>This PC on the same home network as the PS5 (Wi-Fi or cable).</li>
          <li>A GarlicSaves account. GarlicSaves decrypts your saves so they can be edited, then encrypts and signs them again for your PS5.</li><li>About 15 minutes the first time. After that, an edit takes a few minutes.</li></ul>
        <p>Everything starts on the <b>Home</b> page, in the card <b>Get saves from your PS5</b>. Its four lights turn on as you go: <b>PS5 found</b>, <b>Signed in</b>, <b>Paired</b> and <b>Saves downloaded</b>. Steps 1 to 4 light them up one by one. Then you edit, save, and send the save back.</p>
        ${tutPic('1-home.webp', 'The Get saves from your PS5 card on Home, with the buttons for steps 1 to 4 circled', true)}
        <p><b>Playing on Xbox?</b> Steps 1 to 4 and 7 are for a PS5. Read <button class="link" data-act="tut-jump" data-id="tut-xbox">Xbox</button> instead; steps 5 and 6 work the same.</p>`)}
      ${tutStep('tut-1', 1, 'pink', 'Find your PS5', `<p>The app looks for your PS5 on your network and remembers it. This lights up <b>PS5 found</b>.</p>
        <ol class="tut-list"><li>Turn the PS5 on. Rest mode works too if <b>Stay Connected to the Internet</b> is on (PS5: Settings → System → Power Saving → Features Available in Rest Mode).</li>
          <li>On <b>Home</b>, under <b>1 · Your PS5</b>, press <b>Find my PS5</b>.</li><li>Your PS5 shows up in a list. Press <b>Use this PS5</b>.</li></ol>
        <p>If no PS5 answers, type its IP address in the box and press <b>Use this IP</b>. You find the IP on the PS5 under Settings → Network → Connection Status → View Connection Status.</p>
        <p class="muted small">When you close and reopen the app, it may ask you to pick the PS5 again. Your sign-in and pairing are remembered.</p>${tutGo('#/home', 'Go to Home')}`)}
      ${tutStep('tut-2', 2, 'purple', 'Sign in to GarlicSaves', `<p>You sign in with a code, so your GarlicSaves password never goes into the app. This lights up <b>Signed in</b>.</p>
        <ol class="tut-list"><li>Under <b>2 · GarlicSaves</b>, press <b>Sign in to GarlicSaves</b>.</li><li>The app shows a link and a code. Press <b>Open GarlicSaves</b>, or copy the link into your browser. Use that exact page, not the GarlicSaves home page.</li>
          <li>Sign in to your GarlicSaves account there if it asks.</li><li>Type the code where it asks for one, and approve.</li><li>Go back to the app. It carries on by itself and shows <b>Signed in as</b> your GarlicSaves name.</li></ol>
        <p class="muted small">The code only works for a few minutes. If it runs out, press <b>Sign in to GarlicSaves</b> again for a new one. Your GarlicSaves name is also the name your builds show under on the Community page.</p>${tutGo('#/home', 'Go to Home')}`)}
      ${tutStep('tut-3', 3, 'cyan', 'Pair with your PS5', `<p>Pairing lets your PS5 and your PC swap saves. You do it once per PS5, and again only after a PS5 system update. This lights up <b>Paired</b>.</p>
        <ol class="tut-list"><li>Under <b>3 · Pair</b>, press <b>Start pairing</b>.</li><li>Within 5 minutes, on the PS5 open Settings → System → System Software → <b>Data Transfer</b>.</li>
          <li>Pick <b>Save Garage Pairing</b> from the list. This app uses Save Garage’s engine, so your PS5 lists your PC under that name.</li>
          <li>The PS5 then says it can’t transfer data. That’s expected: the pairing already happened. Press back on the PS5.</li></ol>
        ${tutPic('2-pair.webp', 'Pairing: press Start pairing, then on the PS5 pick Save Garage Pairing in Data Transfer', true)}
        <p>The app shows <b>Paired</b>. If the app asks you to pick <b>Save Garage Pairing</b> again, do it; the app keeps listening.</p>${tutGo('#/home', 'Go to Home')}`)}
      ${tutStep('tut-4', 4, 'green', 'Download your saves', `<p>The app copies your GTA VI saves from the PS5 to your PC, and GarlicSaves decrypts them. This lights up <b>Saves downloaded</b>.</p>
        <p><b>Get ready first</b></p><ul class="tut-list"><li>In GTA VI, save to a manual slot (pause menu → Game → Save). A manual save keeps your edits best.</li><li>Close GTA VI, so the PS5 is on its home screen (not in rest mode).</li></ul>
        <p><b>Download</b></p><ol class="tut-list"><li>Under <b>4 · Download</b>, press <b>Download my saves</b>.</li>
          <li>When the app says <b>Press the PS5 power button</b>, press the power button on the console for about one second, then let go. It beeps. Holding it longer turns the PS5 off.</li>
          <li>Wait. The PS5 restarts into transfer mode during the download and restarts again when it’s done.</li>
          <li>If more than one PS5 account has GTA VI saves, the app asks which one. Pick the account you play on: each button shows when that account last saved, and the newest is marked.</li>
          <li>The app says <b>Your saves are ready to edit</b>.</li></ol>
        <div class="tut-pics">${tutPic('3-download.webp', 'Downloading: press Download my saves, then the PS5 power button when the app asks', true)}${tutPic('4-account.webp', 'Choosing the PS5 account: pick the one you play on', true)}</div>
        <p class="muted small">One save is decrypted right away. Each other save is decrypted the first time you open it, which takes a moment. The app keeps your original saves on your PC, so you can always put them back.</p>${tutGo('#/home', 'Go to Home')}`)}
      ${tutStep('tut-5', 5, 'yellow', 'Edit your save', `<p>Pick the save at the top of the page, then use the pages in the left menu. Nothing is written into the save yet: every change waits in a list until you save it in step 6, so you can try things freely.</p>
        <ul class="list tut-pages">${P.map(([r, l, d]) => `<li><a class="t" href="#/${r}">${l}</a><div class="s">${d}</div></li>`).join('')}
          <li><span class="t">Everything else</span><div class="s">Ammo, Wardrobe, Weapons &amp; gear, Lucia &amp; Jason, World &amp; map, Teleport, 100% completion, Stats and more: one page each.</div></li></ul>
        ${tutPic('5-tuning.webp', 'The Tuning page: pick a car, pick a tab, then pick a part or drag a slider')}
        <p><b>Good to know</b></p><ul class="tut-list"><li>Cars you add show <b>adding on save</b> in the Mod shop and Tuning, and you can change them before saving.</li>
          <li>New cars only go into indoor garage spots. The app never parks a car outside, because cars parked outside can crash the game when they spawn.</li>
          <li>The 3D views are a guide, not an exact picture of how the car looks in the game.</li><li>Options marked experimental may not work in every save. Keep that in mind before you send.</li></ul>`)}
      ${tutStep('tut-6', 6, 'pink', 'Save your edits', `<p>Saving writes your whole edit list into the save on your PC. Open <b>Save &amp; download</b> at the bottom of the left menu.</p>
        <ol class="tut-list"><li>Each save you changed has a card with your edit list and the badge <b>unsaved changes</b>. Read the list to check it’s what you want.</li>
          <li>Press <b>Save these edits</b>. The app applies them and gets the save ready to send.</li><li>The badge turns to <b>saved</b>.</li></ol>
        ${tutPic('6-save.webp', 'A save with unsaved changes: press Save these edits')}
        <ul class="tut-list"><li>Changed your mind? <b>Throw the changes away</b> empties the list before you save.</li>
          <li>Want to change a car you just added? After saving, press <b>Keep editing this result</b>. The saved save opens for more edits, with no trip to the PS5.</li>
          <li>If a card says <b>A pick the save will refuse</b>, a part you picked doesn’t belong to that car. Press <b>Take it out</b>, then save. <b>Write it anyway</b> is experimental: keep a backup if you use it.</li></ul>${tutGo('#/save', 'Go to Save &amp; download')}`)}
      ${tutStep('tut-7', 7, 'green', 'Send it back to your PS5', `<p>The card <b>Send it back to your PS5</b> on the Save &amp; download page does the rest: GarlicSaves encrypts and signs your save, and the PS5 takes it over its own Data Transfer.</p>
        <div class="note red"><b>The order matters: don’t delete anything on the PS5 until the app says your save is ready to send.</b></div>
        <ol class="tut-list"><li>Wait for <b>Your save is ready to send</b>. The app starts this by itself after you save. If it says GarlicSaves couldn’t get it ready, press <b>Try again</b>; nothing is lost.</li>
          <li>Delete the GTA VI save on the PS5: Settings → Saved Data and Game/App Settings → Saved Data (PS5) → Upload or Delete from Console Storage → Delete → Grand Theft Auto VI. The PS5 only takes a save back once its old one is gone, and your original is backed up on your PC.</li>
          <li>In the app, tick <b>I deleted the GTA VI save on my PS5</b>.</li><li>Press <b>Send save to PS5</b>.</li>
          <li>On the PS5, open Settings → System → System Software → <b>Data Transfer</b>, pick <b>Save Garage</b>, then <b>Start Transfer</b>.</li>
          <li>Keep the app open until it says <b>Your save is back on the PS5</b>.</li></ol>
        ${tutPic('7-send.webp', 'Send it back: tick the box after deleting the PS5 save, then Send save to PS5')}
        <p><b>Load it in GTA VI</b></p><p>Start GTA VI and go to Story Mode → Load Game. Load the save you edited, not the Autosave: <b>Continue</b> loads the Autosave. Check your edits before you play on.</p>
        <p><b>Sending to another account</b></p><p>If the PS5 has more than one account, <b>Send it to</b> lets you pick one. The app signs the save for that account first. On the PS5, switch to that account before you delete its GTA VI save.</p>${tutGo('#/save', 'Go to Save &amp; download')}`)}
      ${tutStep('tut-xbox', 0, 'green', 'Xbox (Windows, experimental)', `<p>On a Windows PC the app can download GTA VI’s cloud saves from your Xbox account and send edited ones back. Your Xbox then syncs them. This comes from Save Garage’s engine (the Xbox cloud transfer by LotteWS).</p>
        <div class="note yellow"><b>Experimental.</b> Tested on Xbox by players (on an Xbox Series X and an Xbox Series S), not by us. It needs Windows: not a Mac. Microsoft doesn’t offer this to other apps and doesn’t support replacing cloud saves this way, so it may stop working at any time. Use it at your own risk, with a copy of your save.</div>
        <p><b>What you need</b></p><ul class="tut-list"><li>A Windows 10 or 11 PC with the <b>Xbox app</b>, signed in with the account you play GTA VI on.</li><li>GTA VI on an Xbox Series X|S, with cloud saves.</li></ul>
        <p><b>Get your saves</b></p><ol class="tut-list"><li>On the Xbox, save your game, close GTA VI and wait for it to finish syncing.</li>
          <li>On <b>Home</b>, set <b>My console</b> to <b>Xbox</b>. The card <b>Get saves from your Xbox</b> takes the place of the PS5 card.</li>
          <li>Read <b>Before you start</b> and tick <b>I understand it’s experimental</b> (have a copy of your save first).</li>
          <li>Under <b>1 · Your Xbox account</b>: press <b>Open the Xbox app</b> and sign in there if it asks, then <b>Check my Xbox account</b>. Check the gamertag and press <b>Use this account</b>.</li>
          <li>Under <b>2 · Your saves</b>, press <b>Get my Xbox saves</b>. The app keeps a complete copy of GTA VI’s cloud saves on this PC, untouched, with an editable copy next to it, and opens them in the editor. <b>More Xbox tools</b> → <b>Open the download folder</b> shows them; the <b>Classic Xbox page</b> there can also save a timestamped backup copy to a folder you choose.</li></ol>
        <p><b>Edit and send back</b></p>
        <div class="note red"><b>Sending makes Microsoft close GTA VI if it’s running on your Xbox, and you lose anything unsaved.</b> Save and close the game first.</div>
        <ol class="tut-list"><li>Edit as in step 5, then save your edits on <b>Save &amp; download</b> as in step 6.</li>
          <li>On <b>Save &amp; download</b>, in <b>Send it back to your Xbox</b>, press <b>Send to Xbox</b> and confirm.</li>
          <li>The app checks the cloud saves haven’t changed since your download, downloads a fresh backup of them, replaces only the saves you edited, and reads them back to check them. It says <b>Sent and checked</b>.</li>
          <li>On the Xbox, start GTA VI and load the edited save from <b>Load Game</b>.</li>
          <li>Changed your mind? <b>Restore backup</b> puts back the saves from before the send (until you close the app; the backup stays in the app’s data folder).</li></ol>
        <p><b>How it works</b></p><p>It uses the Xbox app’s own sign-in on this PC. A PowerShell script runs inside the Xbox app’s package, as you and never as administrator, signs each request there and sends it. No password, token or cookie reaches this app or is written to disk, and the script installs and downloads nothing. It reads only your gamertag and your game history (to find GTA VI), and reads or writes only GTA VI’s own cloud storage.</p>
        <p><b>Good to know</b></p><ul class="tut-list"><li>Players’ tests on Xbox: money edits, the BuckMe balance, Strength level 5, Focus and Cardio level 4, outfits, added cars and re-offering the 1010 x Grotti Collab worked. <b>9,999 sticky bombs and storing a police vehicle didn’t.</b></li>
          <li>Restoring a backup and editing an earlier download again aren’t tested yet.</li>
          <li>It isn’t tested on Windows on ARM (an ARM laptop). If the Xbox sign-in can’t start there, the app says so.</li>
          <li>When a step fails, open the details under the message to see what happened.</li></ul>${tutGo('#/home', 'Go to Home')}`)}
      ${tutStep('tut-more', 0, 'purple', 'Other ways to use it', `<p><b>A save file from your PC</b></p><p>For a decrypted save you already have, like one a friend sent you:</p>
        <ol class="tut-list"><li>On <b>Home</b>, under <b>Saves on this PC</b>, click <b>Open a decrypted save file</b> and pick it (SARC0001 to SARC0010, or memory.dat for the Autosave).</li>
          <li>Edit it and save it as in steps 5 and 6.</li><li>On <b>Save &amp; download</b>, press <b>Send this file to my PS5</b>.</li>
          <li>Your file goes into one of the saves of a download from your PS5, so it gets your own account and game copy. If something is missing (PS5, sign-in, pairing or a download), Home shows <b>Your file is waiting to go to your PS5</b> with the next step lit.</li>
          <li>Pick the save your file replaces, press <b>Put my file in this save</b>, then send it back as in step 7.</li></ol>
        <p><b>Build cars without a save open</b></p><p>The car pages (Garage, Mod shop, Tuning, Add a car, Showroom) also work with no save open. Pick cars, set them up, and keep them in <b>My Builds</b>. Later, add a build to any save from the Showroom.</p>
        <p><b>My Builds and Community</b></p><p>On the <b>Showroom</b>, <b>My Builds</b> holds the builds you saved, and you can edit them. <b>Community</b> shows builds other players posted: rate them, favorite them and add them to your garage. <b>Post a build</b> shares yours under your GarlicSaves name, with a description and up to 4 in-game photos.</p>`)}
      ${tutStep('tut-help', 0, 'red', 'If something goes wrong', `<p>Your original saves stay on your PC the whole time, so a failed step never loses them.</p>
        <ul class="list tut-help">${HELP.map(([q, a]) => `<li><div class="t">${q}</div><div class="s">${a}</div></li>`).join('')}</ul>
        <p class="muted small">Still stuck? Ask in <button class="link" data-act="open" data-url="${DISCORD_URL}">our Discord</button> (#setup-help), or open an issue on the <button class="link" data-act="open" data-url="https://github.com/Predatuh/Predatuh-Leoniduh-Edituh/issues">GitHub page</button>, and say which step you were on and what the app showed.</p>`)}
      <p class="muted small">You can turn the tutorial pop-up on or off in <a href="#/settings">Settings</a>.</p></div>`;
  }
  // the pop-up when the app opens, until the player ticks "Don't show the tutorial again" (kept in this PC's data folder,
  // community.json tutorialPopup: the window's own storage is lost each start, as the app picks a new port every time)
  function tutPrompt(tries = 0) {
    if (S.tutAsked) return;
    if (!S.cs) { if (tries < 20) setTimeout(() => tutPrompt(tries + 1), 500); return; }
    if (S.cs.tutorialPopup === false || S.route === 'tutorial' || !$('#modal').hidden) return;
    S.tutAsked = true;
    modal(`<div class="box tube yellow tut-pop" style="width:min(540px,94vw)"><h2 class="neon yellow soft" style="margin-top:0">Show the tutorial?</h2>
      <p>It walks you through every step, with pictures: finding your PS5, signing in to GarlicSaves, pairing, downloading your saves, editing, saving and sending them back to your PS5.</p>
      <p class="muted small">You can open it any time from <b>Tutorial</b> in the left menu.</p>
      <div class="pop-discord"><p style="margin:0"><b>Join the Discord</b> for help, to show off your builds and to see new versions first.</p>${discordBtn()}</div>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="tut-never"> Don’t show the tutorial again</label>
      <div class="row" style="margin-top:16px"><button class="btn primary lit" data-choice="show">Show tutorial</button><button class="btn small" data-choice="">Not now</button></div></div>`);
    $('#modal').onclick = async e => {
      const b = e.target.closest('[data-choice]'); if (!b) return;
      const never = !!$('#tut-never')?.checked;
      $('#modal').onclick = null; modal('');
      if (b.dataset.choice === 'show') location.hash = '#/tutorial';
      if (never) {
        try { S.cs = await api('/api/community/settings', {body: {tutorialPopup: false}}); toast('The tutorial won’t pop up again. It’s always under Tutorial in the left menu.', 'cyan', 7000); }
        catch (er) { toast(errText(er), 'red'); }
      }
    };
  }

  // ================================================================ dialogs
  function modal(html) { const m = $('#modal'); m.innerHTML = html; m.hidden = !html; }
  function ask(title, body, choices) {
    return new Promise(res => {
      modal(`<div class="box tube purple"><h2 class="neon purple soft">${title}</h2>${body}<div class="row">${choices.map(([v, t]) => `<button class="btn small" data-choice="${esc(v)}">${esc(t)}</button>`).join('')}<button class="btn small danger" data-choice="">Cancel</button></div></div>`);
      $('#modal').onclick = e => { const b = e.target.closest('[data-choice]'); if (!b) return; $('#modal').onclick = null; modal(''); res(b.dataset.choice || null); };
    });
  }
  // a dialog with a text box: resolves {choice, text} (the box's text read before the dialog closes), or null
  function askText(title, body, value, choices, multi) {
    return new Promise(res => {
      modal(`<div class="box tube cyan" style="width:min(560px,92vw)"><h2 class="neon cyan soft">${title}</h2>${body}
        ${multi ? `<textarea id="ask-text" rows="5" style="width:100%">${esc(value || '')}</textarea>` : `<input type="text" id="ask-text" maxlength="60" value="${esc(value || '')}" style="width:100%">`}
        <div class="row" style="margin-top:12px">${choices.map(([v, t]) => `<button class="btn small${v ? ' primary lit' : ''}" data-choice="${esc(v)}">${esc(t)}</button>`).join('')}</div></div>`);
      setTimeout(() => $('#ask-text')?.focus(), 30);
      $('#modal').onclick = e => { const b = e.target.closest('[data-choice]'); if (!b) return; const text = $('#ask-text')?.value || ''; $('#modal').onclick = null; modal(''); res(b.dataset.choice ? {choice: b.dataset.choice, text} : null); };
    });
  }
  async function mbSave(file, v) {
    const G = S.garage[file], pending = isDirty(file);
    const r = await askText('Save as My Build', `<p class="muted">Saves this ${esc(v.label)} as a build of your own, kept on this PC: add it to any save from Add a car → Builds → My Builds, or put it in place of another car. It takes the car as it was <b>last saved</b>${pending ? ': <b>save your edits first</b> (Save &amp; download) so the build has them' : ''}.</p><label class="small muted">Name</label>`,
      `${v.appName || v.label}${v.plate ? ' ' + v.plate.replace(/\s+/g, ' ') : ''}`, [['save', 'Save build'], ['', 'Cancel']]);
    if (!r) return;
    const out = await api('/api/builds/save', {body: {file, key: v.key, label: r.text}}).catch(e => ({refused: errText(e)}));
    if (out.refused) { toast(`Couldn’t save the build: ${ERR[out.refused] || out.refused}${out.detail ? ' (' + out.detail + ')' : ''}`, 'red', 9000); return; }
    S.mb = out.builds || []; S.pmPic = {}; render(true);
    toast(`Saved to My Builds. Find it on Add a car → Builds.`, 'green');
  }
  window.PLE = {closeBlocked() { modal('<div class="box tube red"><h2 class="neon red soft">Not yet</h2><p>A save is being sent to your PS5. Closing now could leave the PS5 without it. Wait until it says your save is back.</p><div class="row end"><button class="btn small" data-act="modal-close">OK</button><button class="btn small danger" data-act="force-quit">Close anyway</button></div></div>'); }};

  // ================================================================ events
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, s = slot();
    if (b.tagName === 'INPUT' || b.tagName === 'SELECT') return;     // handled on change
    e.preventDefault();
    if (MORE().click && await MORE().click(a, b, e)) return;
    if (a === 'go-car') { (S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true}).key = b.dataset.key; S.mx.slot = null; S.mx.shop = null; S.mx.prev = null; location.hash = b.dataset.to === 'tune' ? '#/tune' : '#/mods'; return; }
    if (a === 'cx-goshop') { (S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true}).key = b.dataset.key; S.mx.slot = null; S.mx.shop = null; location.hash = '#/mods'; return; }
    if (a.startsWith('cx-') && s && cxAct(a, b, s)) return;
    switch (a) {
      case 'discover': S.finding = true; render(); try { S.consoles = (await api('/api/discover', {body: {}})).consoles || []; } catch (er) { toast(errText(er), 'red'); } S.finding = false; render(); break;
      case 'console': await act(() => api('/api/console', {body: {host: b.dataset.host}}), 'PS5 selected.'); S.consoles = null; loadLists(); break;
      case 'ip': { const ip = ($('#ip')?.value || '').trim(); S.ip = ip; if (ip) await act(() => api('/api/console', {body: {host: ip}}), 'PS5 selected.'); loadLists(); break; }
      case 'signin': await act(() => api('/api/signin', {body: {}})); break;
      case 'signin-cancel': await act(() => api('/api/signin/cancel', {body: {}})); break;
      case 'signout': await act(() => api('/api/signout', {body: {}}), 'Signed out.'); break;
      case 'pair': await act(() => api('/api/pair', {body: {}})); break;
      case 'unpair': await act(() => api('/api/pair/forget', {body: {}}), 'Pairing forgotten.'); break;
      case 'download': await act(() => api('/api/download', {body: {}})); break;
      case 'account': await act(() => api('/api/choose-account', {body: {owner: b.dataset.id, ...(b.dataset.title ? {title: b.dataset.title} : {})}})); break;
      case 'cancel': await act(() => api('/api/cancel', {body: {}})); break;
      case 'send-prep': await sendPrep(); break;
      case 'key-check': keyCheck(true); render(true); break;
      case 'upload': { if (jobRunning()) break; const to = sendTo(), body = {}; if (to) body.to = to.id; if (S.sendIpv4) body.ipv4 = true; if (S.sendGlobalIpv6) body.globalIpv6 = true;
        await act(() => api('/api/upload', {body})); break; }
      case 'ret-start': await retStart(); break;
      case 'ret-attach': await retAttach(b.dataset.file); break;
      case 'ret-cancel': S.ret = null; S.retTo = null; render(true); toast('Not sending it. Your file is still under Edited on this PC on Home.', 'cyan', 7000); break;
      case 'ret-use-old': if (S.ret) { S.ret.useOld = true; await retNext(); } break;
      case 'ret-next': await retNext(); break;
      case 'decrypt-slot': { const x = slots().find(y => y.file === b.dataset.file); if (x) decryptAsk(x, true); render(true); break; }
      case 'news': newsModal('', true); break;
      case 'gs-details': gsModal(); if (!gsNow() || gsAge(GS.data) > 60) gsWant(true); break;
      case 'gs-refresh': gsWant(true); gsModal(); break;
      case 'tut-jump': document.getElementById(b.dataset.id)?.scrollIntoView({behavior: 'smooth', block: 'start'}); break;
      case 'tut-pic': modal(`<div class="box tube yellow tut-big"><div class="row" style="margin-bottom:10px"><span class="muted small grow">${esc(b.dataset.alt || '')}</span><button class="btn small" data-act="modal-close">Close</button></div><img src="${esc(b.dataset.src)}" alt="${esc(b.dataset.alt || '')}"></div>`); break;
      case 'open': try { if (DESK()) { await DESK().open_url(b.dataset.url); break; } } catch { /* fall through */ } window.open(b.dataset.url, '_blank', 'noopener'); break;
      case 'copy': try { await navigator.clipboard.writeText(b.dataset.text); toast('Copied.', 'green', 2000); }
        catch { const t = document.createElement('textarea'); t.value = b.dataset.text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); toast('Copied.', 'green', 2000); } break;
      case 'reopen': if (ST.localEdit) await api('/api/local-close', {body: {selectionId: ST.selectionId}}).catch(() => {}); await act(() => api('/api/local-reopen', {body: {id: b.dataset.id}}), 'Save opened.'); location.hash = '#/overview'; break;
      case 'history': await act(() => api('/api/open-history', {body: {session: b.dataset.id}}), 'Download opened.'); location.hash = '#/overview'; break;
      case 'backup-slots': try { S.backupSlots[b.dataset.id] = await api('/api/offline-backups?backup=' + encodeURIComponent(b.dataset.id)); } catch (er) { toast(errText(er), 'red'); } render(); break;
      case 'backup-open': if (ST.localEdit) await api('/api/local-close', {body: {selectionId: ST.selectionId}}).catch(() => {}); await act(() => api('/api/open-backup-slot', {body: {backup: b.dataset.id, name: b.dataset.name}}), 'Save opened.'); location.hash = '#/overview'; break;
      case 'local-close': await act(() => api('/api/local-close', {body: {selectionId: ST.selectionId}}), 'File closed.'); break;
      case 'money-max': { const x = (s.items || []).find(i => `${i.inv}:${i.idx}` === b.dataset.key); const st = draft(s.file).money[b.dataset.key]?.stacks; setMoney(b.dataset.key, st ? x.maxStacks : x.max); render(true); break; }
      case 'money-undo': delete draft(s.file).money[b.dataset.key]; saveDraft(); render(true); break;
      case 'money-all-max': for (const x of (s.items || []).filter(i => i.kind !== 'other' && !i.experimental)) setMoney(`${x.inv}:${x.idx}`, x.max); render(true); toast('Every tested account set to its maximum. Experimental ones are left for you to set.', 'green'); break;
      case 'ammo-set': setAmmo(b.dataset.key, +b.dataset.v); render(true); break;
      case 'ammo-fill': for (const x of (s.ammo || []).filter(i => String(i.inv) === b.dataset.inv)) setAmmo(`${x.inv}:${x.idx}`, x.full ?? x.max); render(true); break;
      case 'car': S.sel = b.dataset.id || null; render(); if (S.sel) $('#view').scrollTo({top: 0, behavior: 'smooth'}); break;
      case 'plate': {
        const G = S.garage[s.file], v = G.vehicles.find(x => x.key === b.dataset.key), to = ($('#plate')?.value || '').trim().toUpperCase();
        if (!/^[A-Z0-9]{1,3}( {1,2}[A-Z0-9]{1,3})?$|^[A-Z0-9]{1,6}$/.test(to)) { toast('Use A–Z and 0–9: up to 3, a space, up to 3 more.', 'red'); break; }
        draft(s.file).garage.plates[v.key] = {key: v.key, from: v.plateState === 'placeholder' ? '' : (v.plate || ''), to}; saveDraft(); render(true); toast('Plate set. Save it on Save & download.', 'green'); break; }
      case 'plate-undo': delete draft(s.file).garage.plates[b.dataset.key]; saveDraft(); render(true); break;
      case 'add-open': location.hash = '#/addcar'; break;
      case 'car-name-undo': delete draft(s.file).garage.names[b.dataset.key]; saveDraft(); render(true); break;
      case 'ac-cat': S.ac.cat = b.dataset.cat; S.ac.sub = ''; render(true); break;
      case 'ac-sub': S.ac.sub = b.dataset.sub; render(true); break;
      case 'ac-add': { const g = draft(s.file).garage, x = b.dataset, a = {model: x.model};
        if (x.police === 'spec') a.policeSpec = true; else if (x.police) { a.police = true; if (x.variant) a.variant = x.variant; }
        if (x.special) a.special = true;
        a.uid = newUid(); g.add.push(a); saveDraft();
        if (x.edit) { (S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true}).key = 'new:' + a.uid; S.mx.slot = null; S.tnTab = 'wheels'; location.hash = '#/tune';
          toast('Picked. Tune it here: it goes in with everything you set when you save.', 'green', 6000); break; }
        render(true); toast('Added to your picks.', 'green'); break; }
      case 'ac-pm-add': { const p = allBuilds().find(x => x.id === b.dataset.id); if (!p) break;
        draft(s.file).garage.shared.push({pid: p.id, label: p.label, car: p.car, name: [...p.car.name], uid: newUid()}); saveDraft(); render(true); toast(`${p.label} goes in when you save.`, 'green');
        if (p.kind === 'com') api('/api/community/act', {body: {id: p.cid, act: 'added'}}).catch(() => {}); break; }
      case 'ac-pm-3d': { const p = allBuilds().find(x => x.id === b.dataset.id); if (p) acPreview3d(p); break; }
      case 'ac-undo': { const g = draft(s.file).garage, id = b.dataset.id; const [gone] = (id[0] === 's' ? g.shared : g.add).splice(+id.slice(1), 1); pendingDrop(g, gone); saveDraft(); render(true); break; }
      case 'theme': themeSet(b.dataset.t || ''); if (!$('#modal').hidden && $('#modal .theme-box')) themeBox(); render(true); break;
      case 'theme-open': themeBox(); break;
      case 'theme-close': modal(''); break;
      case 'fav': await favToggle(b.dataset.kind, b.dataset.key); break;
      case 'home-favs': S.gFav = true; location.hash = '#/garage'; break;
      case 'untrack-all': { const G = S.garage[s.file]; if (!G) break; const u = draft(s.file).garage.untrack; for (const v of G.vehicles || []) if (v.key && v.trackerKind && (v.trackerEdit || v.trackerExp)) u[v.key] = true; saveDraft(); render(true); break; }
      case 'home-car': { if (b.dataset.key) { (S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true}).key = b.dataset.key; S.mx.slot = null; location.hash = '#/mods'; } else { S.sel = b.dataset.id; location.hash = '#/garage'; } break; }
      case 'post-build': { const G = S.garage[s.file]; if (!G) break; loadCs(); loadMyBuilds();
        const cars = (G.vehicles || []).filter(v => v.key && v.where === 'garage');
        modal(`<div class="box tube green" style="width:min(820px,94vw)"><h2 class="neon green soft">Post a build</h2>
          ${S.cs && !S.cs.url ? '<div class="note yellow small">The community server isn’t set up in this copy of the app yet: you can still save the car as one of your builds.</div>' : ''}
          <p class="muted">Pick the car to post. It goes up the way it was <b>last saved</b>${isDirty(s.file) ? ' (save your unsaved edits on Save & download first to include them)' : ''}. Next you give it a name and a description, then add in-game photos if you have them (not required).</p>
          <div class="pb-list">${cars.map(v => `<button class="gcar" data-act="post-car" data-key="${esc(v.key)}"><span class="pic" ${homePic(G, v)}></span><b>${esc(v.appName || v.label)}</b><span class="muted small">${esc(v.label)}${v.plate ? ' · ' + esc(v.plate.replace(/\s+/g, ' ')) : ''}</span></button>`).join('')}</div>
          ${(S.mb || []).length ? `<h3 style="margin:16px 0 8px">Or one of My Builds</h3><div class="row">${S.mb.map(x => `<button class="btn small" data-act="post-mb" data-id="${esc(x.id)}">${esc(x.label)}</button>`).join('')}</div>` : ''}
          <div class="row end" style="margin-top:14px"><button class="btn small" data-act="modal-close">Cancel</button></div></div>`); break; }
      case 'post-car': { const G = S.garage[s.file], v = (G?.vehicles || []).find(c => c.key === b.dataset.key); if (!v) break; modal('');
        const out = await api('/api/builds/save', {body: {file: s.file, key: v.key, label: `${v.appName || v.label}${v.plate ? ' ' + v.plate.replace(/\s+/g, ' ') : ''}`}}).catch(er => ({refused: errText(er)}));
        if (out.refused) { toast(`Couldn’t take that car: ${ERR[out.refused] || out.refused}`, 'red', 8000); break; }
        S.mb = out.builds || []; const p = allBuilds().find(x => x.id === 'mb-' + S.mb[0]?.id); render(true);
        if (p) { if (S.cs?.url) await comShare(p); else toast('Saved to My Builds. Sharing works once the community server is set up.', 'green', 7000); } break; }
      case 'post-mb': { modal(''); const p = allBuilds().find(x => x.id === 'mb-' + b.dataset.id); if (p) await comShare(p); break; }
      case 'com-pic': { const p = allBuilds().find(x => x.cid === b.dataset.cid); if (!p) break; const n = p.photos || 1;
        (S.comPic ||= {})[p.cid] = ((S.comPic[p.cid] || 0) + +b.dataset.d + n) % n; render(true); break; }
      case 'car-fav': await favToggle('cars', b.dataset.key); break;
      case 'g-fav': S.gFav = !!b.dataset.on; render(true); break;
      case 'bp-set': { const file = await pickImage(); if (!file) break;
        try { const j = await toJpeg(file, 1600, .88), r = await api('/api/build-art?key=' + encodeURIComponent(b.dataset.key), {raw: j});
          if (r.refused) throw Object.assign(new Error(r.refused), {code: r.refused});
          S.art = r; render(true); toast('Photo set. It shows on the build’s card, and goes with it when you share it.', 'green'); }
        catch (er) { toast(`Couldn’t use that picture: ${errText(er)}`, 'red'); } break; }
      case 'bp-del': { const r = await api('/api/build-art/remove', {body: {key: b.dataset.key}}).catch(() => null); if (r?.items) { S.art = r; render(true); } break; }
      case 'com-share': { const p = allBuilds().find(x => x.id === b.dataset.id); if (p) await comShare(p); break; }
      case 'com-sort': (S.com ||= {q: ''}).sort = b.dataset.sort; await loadCom(true); break;
      case 'com-reload': await loadCom(true); break;
      case 'com-more': await loadCom(false, true); break;
      case 'com-rate': { const cid = b.dataset.cid, sc = +b.dataset.score, cur = comRaw(cid)[0];
        const r = await api('/api/community/act', {body: {id: cid, act: 'rate', score: cur?.myScore === sc ? null : sc}}).catch(er => ({refused: er.code || errText(er)}));
        if (r.refused) { toast(`Couldn’t rate it: ${comErr(r.refused)}.`, 'red'); break; }
        for (const x of comRaw(cid)) Object.assign(x, {avg: r.avg, n: r.n, myScore: r.myScore}); render(true); break; }
      case 'com-report': { const r = await askText('Report this build', '<p class="muted">What’s wrong with it? (a bad picture, it doesn’t work in the game, someone else’s build…) Three reports hide a build until it’s looked at.</p>', '', [['send', 'Report'], ['', 'Cancel']]); if (!r) break;
        const out = await api('/api/community/act', {body: {id: b.dataset.cid, act: 'report', reason: r.text}}).catch(er => ({refused: er.code || errText(er)}));
        toast(out.refused ? `Couldn’t report it: ${comErr(out.refused)}.` : 'Reported. Thanks.', out.refused ? 'red' : 'green'); break; }
      case 'com-del': { if (!await askYes('Delete this build?', '<p class="muted">It comes off the Community page for everyone, with its ratings. Cars players already put in a garage stay.</p>', 'Delete')) break;
        const out = await api('/api/community/act', {body: {id: b.dataset.cid, act: 'delete'}}).catch(er => ({refused: er.code || errText(er)}));
        if (out.refused) { toast(`Couldn’t delete it: ${comErr(out.refused)}.`, 'red'); break; }
        if (S.comFav) delete S.comFav[b.dataset.cid]; await loadCom(true); toast('Deleted.', 'green'); break; }
      case 'com-save': { const out = await api('/api/community/save', {body: {id: b.dataset.cid}}).catch(er => ({refused: er.code || errText(er)}));
        if (out.refused) { toast(`Couldn’t save it: ${comErr(out.refused)}.`, 'red'); break; } S.mb = out.builds || S.mb; render(true); toast('Saved to My Builds.', 'green'); break; }
      case 'com-hide': case 'com-botw': { let reason = '';
        if (a === 'com-hide' && b.dataset.hidden === '1') {      // a take-down says why in the log (optional)
          const r = await askText('Remove this build?', '<p class="muted">It comes off the Community page for everyone (nothing is deleted: it can be brought back). Why? It shows in the owner’s log. Optional.</p>', '', [['go', 'Remove'], ['', 'Cancel']]);
          if (!r) break; reason = r.text.trim(); }
        const out = await api('/api/community/admin', {body: {act: a === 'com-hide' ? 'hide' : 'botw', id: b.dataset.cid, hidden: b.dataset.hidden === '1', reason}}).catch(er => ({refused: er.code || errText(er)}));
        if (out.refused) { toast(`Couldn’t do that: ${comErr(out.refused)}.`, 'red'); break; }
        modal(''); if (S.adm) S.adm.at = 0; await loadCom(true); toast(a === 'com-botw' ? 'That’s the build of the week now.' : b.dataset.hidden === '1' ? 'Removed from the Community page.' : 'It shows again.', 'green'); break; }
      case 'kt-vote': { const works = b.dataset.works === '1', model = b.dataset.model, kit = b.dataset.kit, was = (S.compat?.mine || []).find(x => x[0] === model && x[1] === kit), undo = !!was && was[2] === works;
        const r = await api('/api/community/compat', {body: {model, kit, works: undo ? null : works}}).catch(er => ({refused: er.code || errText(er)}));
        if (r.refused) { toast(`Couldn’t send that: ${comErr(r.refused)}.`, 'red'); break; }
        S.compat ||= {models: {}, mine: []}; (S.compat.models[model] ||= {})[kit] = r.votes;
        S.compat.mine = (S.compat.mine || []).filter(x => !(x[0] === model && x[1] === kit)); if (!undo) S.compat.mine.push([model, kit, works]);
        render(true); toast(undo ? 'Your answer is taken back.' : 'Thanks: other players see it on this car.', 'green'); break; }
      case 'cs-save': case 'cs-save-adv': { const body = a === 'cs-save' ? {maker: $('#cs-maker')?.value || ''} : {...($('#cs-admin')?.value ? {adminKey: $('#cs-admin').value.trim()} : {}), url: $('#cs-url')?.value || ''};
        const out = await api('/api/community/settings', {body}).catch(er => ({refused: er.code || errText(er)}));
        if (out.refused) { toast(`Couldn’t save: ${comErr(out.refused)}.`, 'red'); break; }
        S.cs = out; S.com = null; S.compat = undefined; render(true); toast('Saved.', 'green'); break; }
      case 'cs-mod-save': case 'cs-mod-clear': { const k = a === 'cs-mod-clear' ? '' : ($('#cs-mod')?.value || '').trim();
        if (a === 'cs-mod-save' && !k) { toast('Paste the mod key first.', 'yellow'); break; }
        const out = await api('/api/community/settings', {body: {modKey: k}}).catch(er => ({refused: er.code || errText(er)}));
        if (out.refused) { toast(`Couldn’t save it: ${comErr(out.refused)}.`, 'red'); break; }
        S.cs = out; S.com = null; S.adm = null; render(true); toast(k ? `You’re a mod${out.modName ? ` (as ${out.modName})` : ''}. Mod tools is in the menu.` : 'This PC isn’t a mod any more.', 'green'); break; }
      case 'adm-days': S.adm.days = +b.dataset.days; S.adm.at = 0; loadAdmin(true); render(true); break;
      case 'adm-metric': S.adm.metric = b.dataset.m; render(true); break;
      case 'adm-refresh': loadAdmin(true); break;
      case 'adm-kind': S.adm.kind = b.dataset.k; S.adm.log = null; loadAdminLog(); render(true); break;
      case 'adm-more': loadAdminLog(true); break;
      case 'adm-csv': { const k = ADM_KINDS.find(x => x[0] === S.adm.kind)?.[2] || [];
        saveDownload('/api/community/admin-log.csv' + (k.length ? '?kind=' + k.join(',') : ''), `community log ${new Date().toISOString().slice(0, 10)}.csv`); break; }
      case 'adm-mod-add': { const r = await askText('Make someone a mod', '<p class="muted">Their name, so you know who did what in the log (they don’t need a GarlicSaves account for it). You’ll get a key to send them.</p>', '', [['go', 'Make a mod key'], ['', 'Cancel']]);
        if (!r || !r.text.trim()) break;
        const out = await api('/api/community/admin', {body: {act: 'mod_add', name: r.text.trim()}}).catch(er => ({refused: er.code || errText(er)}));
        if (out.refused) { toast(`Couldn’t make it: ${comErr(out.refused)}.`, 'red'); break; }
        S.adm.at = 0; loadAdmin(true);
        modal(`<div class="box tube pink" style="width:min(620px,94vw)"><h2 class="neon pink soft">${esc(out.mod?.name || 'New mod')}’s mod key</h2>
          <p>Send this to <b>${esc(out.mod?.name || 'them')}</b> in a private message (not a public channel). They paste it in <b>Settings → Community → Mod key</b>, and <b>Mod tools</b> shows up in their menu.</p>
          <div class="row" style="gap:8px"><input type="text" id="mod-key" readonly value="${esc(out.key)}" style="flex:1;font-family:ui-monospace,monospace"><button class="btn small primary lit" data-act="adm-copy">Copy</button></div>
          <p class="muted small">Shown only this once: the server keeps only a scrambled copy it can check, not the key. If it gets lost or shared, remove ${esc(out.mod?.name || 'them')} and make a new key.</p>
          <div class="row end" style="margin-top:12px"><button class="btn small" data-act="modal-close">Done</button></div></div>`); break; }
      case 'adm-copy': { const t = $('#mod-key'); if (!t) break; t.select(); try { await navigator.clipboard.writeText(t.value); } catch { document.execCommand('copy'); } toast('Copied.', 'green'); break; }
      case 'adm-mod-remove': { if (!await askYes(`Remove ${b.dataset.name} as a mod?`, '<p class="muted">Their key stops working right away. Builds they removed stay removed (bring any back from the log’s Removals or the list below).</p>', 'Remove mod')) break;
        const out = await api('/api/community/admin', {body: {act: 'mod_remove', id: b.dataset.id}}).catch(er => ({refused: er.code || errText(er)}));
        if (out.refused) { toast(`Couldn’t: ${comErr(out.refused)}.`, 'red'); break; }
        loadAdmin(true); toast(`${b.dataset.name} isn’t a mod any more.`, 'green'); break; }
      case 'cs-admin-clear': { const out = await api('/api/community/settings', {body: {adminKey: ''}}).catch(() => null); if (out?.url !== undefined) { S.cs = out; render(true); } break; }
      case 'cs-reported': { const out = await api('/api/community/admin', {body: {act: 'reported'}}).catch(er => ({refused: er.code || errText(er)}));
        if (out.refused) { toast(`Couldn’t load them: ${comErr(out.refused)}.`, 'red'); break; }
        modal(`<div class="box tube red" style="width:min(760px,94vw)"><h2 class="neon red soft">Reported builds</h2>${(out.builds || []).map(x => `<div class="row" style="gap:10px;margin-top:10px;align-items:center"><div class="grow"><b>${esc(x.name)}</b> <span class="muted small">by ${esc(x.maker)} · ${esc(x.modelLabel)} · ${x.reports} report${x.reports === 1 ? '' : 's'}${x.hidden ? ` · ${x.hidden === 2 ? 'taken down' : 'hidden'}` : ''}</span><div class="muted small">${(x.reasons || []).map(esc).join(' · ')}</div></div>
          ${x.hidden === 2 ? `<button class="btn small" data-act="com-hide" data-cid="${x.id}" data-hidden="0">Bring back</button>` : `<button class="btn small" data-act="com-hide" data-cid="${x.id}" data-hidden="1">Take down</button>${x.hidden === 1 ? `<button class="btn small" data-act="com-hide" data-cid="${x.id}" data-hidden="0">Show again</button>` : ''}`}<button class="btn small danger" data-act="com-del" data-cid="${x.id}">Delete</button></div>`).join('') || '<p class="muted">Nothing reported.</p>'}
          <div class="row end" style="margin-top:14px"><button class="btn small" data-act="modal-close">Close</button></div></div>`); break; }
      case 'mb-save': { const v = (S.garage[s.file]?.vehicles || []).find(c => c.key === b.dataset.key); if (v) await mbSave(s.file, v); break; }
      case 'mb-edit': { const x = (S.mb || []).find(y => y.id === b.dataset.id); if (!x) break;
        const g = draft(s.file).garage, had = g.shared.find(y => y.mbId === x.id);
        const uid = had ? had.uid : newUid();
        if (!had) g.shared.push({pid: 'mb-' + x.id, label: x.label, car: x.car, name: [...x.car.name], uid, mbId: x.id});
        saveDraft(); (S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true}).key = 'new:' + uid; S.mx.slot = null; S.tnTab = 'wheels'; location.hash = '#/tune';
        toast(s.workbench ? `Editing ${x.label}. Press Update build when you're done.` : `Editing ${x.label}. Press Update build when you're done. It's also in your picks for this save: remove it there if you don't want it added.`, 'green', 7000); break; }
      case 'wb-update': { const v = carOf(s.file, b.dataset.key); if (!v?.mbId) break;
        try { const out = await api('/api/builds/update', {body: {id: v.mbId, words: wbWords(s.file, v)}}); S.mb = out.builds || S.mb;
          toast(`Updated ${(S.mb || []).find(y => y.id === v.mbId)?.label || 'your build'} in My Builds.`, 'green'); render(true); } catch (e) { toast(errText(e), 'red', 8000); } break; }
      case 'mb-rename': { const x = (S.mb || []).find(y => y.id === b.dataset.id); if (!x) break;
        const r = await askText('Rename build', '', x.label, [['save', 'Rename'], ['', 'Cancel']]); if (!r) break;
        const out = await api('/api/builds/update', {body: {id: x.id, label: r.text}}).catch(() => null); if (out?.builds) { S.mb = out.builds; render(true); } break; }
      case 'mb-delete': { const x = (S.mb || []).find(y => y.id === b.dataset.id); if (!x) break;
        if (await ask('Delete this build?', `<p>${esc(x.label)} comes out of My Builds on this PC. Cars you already put in a save stay.</p>`, [['yes', 'Delete'], ['', 'Keep it']]) !== 'yes') break;
        const out = await api('/api/builds/update', {body: {id: x.id, delete: true}}).catch(() => null); if (out?.builds) { S.mb = out.builds; render(true); } break; }
      case 'mb-code': { const x = (S.mb || []).find(y => y.id === b.dataset.id); if (!x?.code) break;
        try { await navigator.clipboard.writeText(x.code); toast('Share code copied. Paste it to a friend: they import it under Add a car → Builds.', 'green'); }
        catch { await askText('Share code', '<p class="muted">Copy this code and paste it to a friend.</p>', x.code, [['', 'Done']], true); } break; }
      case 'mb-import': { const r = await askText('Import a build code', '<p class="muted">Paste a build code (it starts with SGV1-) or the text of a .sgvehicle.json file. It goes into My Builds.</p>', '', [['go', 'Import'], ['', 'Cancel']], true); if (!r || !r.text.trim()) break;
        const out = await api('/api/builds/import', {body: {code: r.text.trim()}}).catch(e => ({refused: errText(e)}));
        if (out.refused) { toast(`That code couldn’t be read: ${ERR[out.refused] || out.refused}`, 'red', 9000); break; }
        S.mb = out.builds || []; S.ac.cat = 'ready'; S.ac.sub = 'mine'; render(true); toast('Imported into My Builds.', 'green'); break; }
      case 'ac-cust': S.acOpen = S.acOpen === b.dataset.id ? null : b.dataset.id; render(true); break;
      case 'ac-kit': { const p = acPick(draft(s.file).garage, b.dataset.pick), id = b.dataset.id; if (!p || !ADDONS[id]) break;
        p.cust ||= {}; p.cust.kits ||= {};
        if (!p.cust.kits[id]) { const by = pickBlocked(p, id); if (by) { toast(`Turn off “${ADDONS[by].short}” first.`, 'orange'); break; } }
        p.cust.kits[id] = !p.cust.kits[id]; saveDraft(); render(true); break; }
      case 'ac-kit-setup': { const p = acPick(draft(s.file).garage, b.dataset.pick), P = ADDON_SETUPS[b.dataset.id]; if (!p || !P) break;
        p.cust ||= {}; const want = new Set(P.ids), kits = {};
        for (const [k, on] of Object.entries(p.cust.kits || {})) if (on) { kits[k] = true; }
        for (const k of Object.keys(kits)) if (!want.has(k) && P.ids.some(x => { const p2 = {cust: {kits: {[k]: true}}}; return pickBlocked(p2, x); })) delete kits[k];
        for (const k of P.ids) kits[k] = true; p.cust.kits = kits; saveDraft(); render(true); break; }
      case 'ac-chrome': { const p = acPick(draft(s.file).garage, b.dataset.pick); if (!p) break; p.cust ||= {}; p.cust.chrome = !p.cust.chrome; saveDraft(); render(true); break; }
      case 'ac-rim': { const p = acPick(draft(s.file).garage, b.dataset.pick); if (!p) break; p.cust ||= {}; p.cust.rim = b.dataset.part || null;
        if (p.cust.rim) p.cust.rimAll = rimWordsAll(); else delete p.cust.rimAll; saveDraft(); render(true); break; }
      case 'ac-rimtype': (S.acRim ||= {t: '', q: ''}).t = b.dataset.t; render(true); break;
      case 'ac-autoname': { const G = S.garage[s.file]; acAutoName(G, draft(s.file).garage); saveDraft(); render(true); break; }
      case 'add': { const g = draft(s.file).garage, G = S.garage[s.file];
        if (g.add.length >= (G.freeSpots || 0)) { toast('No free garage spot left for another car.', 'red'); break; }
        g.add.push({model: b.dataset.model}); saveDraft(); modal(''); render(true); toast('Car added to your edits.', 'green'); break; }
      case 'add-undo': { const g = draft(s.file).garage, [gone] = g.add.splice(+b.dataset.i, 1); pendingDrop(g, gone); saveDraft(); render(true); break; }
      case 'modal-close': S.ac3d?.dispose?.(); S.ac3d = null; modal(''); break;
      case 'own': { const g = draft(s.file).garage; g.own[b.dataset.key] = {model: b.dataset.model, spot: b.dataset.spot}; saveDraft(); render(true);
        toast('Added to your edits. Save it on Save & download.', 'green'); break; }
      case 'own-loose': { const v = ($('#own-' + b.dataset.key)?.value || '').split('|'); if (!v[0]) break;
        if (v[1] && !await ask('Replace that car?', `<p>Your ${esc((S.garage[s.file]?.vehicles || []).find(c => c.key === v[1])?.label || 'car')} will be taken out of the save so the ${esc(b.dataset.label)} can have its spot.</p>`, [['yes', 'Replace it']])) break;
        draft(s.file).garage.own[b.dataset.key] = {model: b.dataset.model, spot: v[0], replace: v[1] || null, loose: true, label: b.dataset.label}; saveDraft(); render(true);
        toast('Added to your edits. Save it on Save & download.', 'green'); break; }
      case 'own-undo': delete draft(s.file).garage.own[b.dataset.key]; saveDraft(); render(true); break;
      case 'cp-open': if (b.dataset.from) { S.cp.from = b.dataset.from; if (S.cp.to === b.dataset.from.slice(5)) S.cp.to = null; } if (b.dataset.to) { S.cp.to = b.dataset.to; if (S.cp.from === 'save:' + b.dataset.to) S.cp.from = null; }
        location.hash = '#/parts'; break;
      case 'm3-retry': M3MSG = ''; m3Load(); render(true); break;
      case 'm3-reset': M3V?.reset(); break;
      case 'wd-apply': wdApply(s.file); break;
      case 'wd-rm-all': { const w = b.dataset.who;
        if (!await ask(`Empty ${WHO_NAME[w]}’s wardrobe?`, `<p>Every clothing item comes out of ${WHO_NAME[w]}’s wardrobe when you save, so shops and missions have them to sell and give again.</p><p>Kept: what ${w === 'lucia' ? 'she' : 'he'} has on, the pieces of ${w === 'lucia' ? 'her' : 'his'} saved outfits, story and mission clothes, and the armour vest.</p><p class="muted small">Experimental: not tested on a PS5 yet. Keep a backup save.</p>`, [['yes', 'Empty it']])) break;
        const d = draft(s.file); d.removeClothing ||= {}; d.removeClothing.all = [...new Set([...(d.removeClothing.all || []), w])]; saveDraft(); render(true); break; }
      case 'wd-naked': { const d = draft(s.file); d.naked = [...new Set([...(d.naked || []), b.dataset.who])]; saveDraft(); render(true); break; }
      case 'wd-naked-undo': { const d = draft(s.file); d.naked = (d.naked || []).filter(x => x !== b.dataset.who); saveDraft(); render(true); break; }
      case 'wd-rm-undo': { const d = draft(s.file); d.removeClothing.all = (d.removeClothing.all || []).filter(x => x !== b.dataset.who); saveDraft(); render(true); break; }
      case 'wd-undo': { const d = draft(s.file), w = b.dataset.who; delete d.outfitEditor[w]; for (const k of Object.keys(d.items || {})) if (k.startsWith(w + ':')) delete d.items[k]; saveDraft(); render(true); break; }
      case 'reset-undo': delete draft(s.file).garage.reset[b.dataset.key]; saveDraft(); M3SIG = ''; render(true); break;
      case 'mx-car': S.mx.key = b.dataset.key; S.mx.slot = null; S.mx.prev = null; render(true); break;
      case 'tn-tab': S.tnTab = b.dataset.t; render(true); break;
      case 'wb-save': wbSave(b.dataset.key); break;
      case 'viz-paint': vizPaintSet(b.dataset.kind, b.dataset.c); break;
      case 'wb-mods': (S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true}).key = b.dataset.key; S.mx.slot = null; location.hash = '#/mods'; break;
      case 'tn-cust': S.acOpen = b.dataset.pick; location.hash = b.dataset.pick[0] === 's' ? '#/showroom' : '#/addcar'; break;
      case 'mx-open': (S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true}).key = b.dataset.key; S.mx.slot = null; S.mx.shop = null; S.mx.prev = null; location.hash = '#/mods'; break;
      case 'tn-open': (S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true}).key = b.dataset.key; S.mx.slot = null; location.hash = '#/tune'; break;
      case 'g-garage': S.gGarage = b.dataset.id || ''; S.sel = null; render(true); break;   // Dec 14: another garage closes the open car
      case 'tn-step': case 'tn-same': case 'tn-undo': { const G = S.garage[s.file], v = carOf(s.file, b.dataset.key), f = b.dataset.f; if (!v || !TN[f]) break;
        if (a === 'tn-undo') { const g = draft(s.file).garage; if (g.swap[v.key]) { for (const x of f === 'size' ? ['rim', 'wheel'] : [f]) delete g.swap[v.key]['tune:' + x]; if (!Object.keys(g.swap[v.key]).length) delete g.swap[v.key]; } if (f === 'size' && S.tnLook) delete S.tnLook[v.key]; saveDraft(); render(true); break; }
        const T = TN[f], now = tnNow(s.file, v, f), clamp = n => Math.max(T.min, Math.min(T.max, n)), dd = +b.dataset.d, ax = b.dataset.ax;
        if (a === 'tn-same') tnSet(s.file, v, f, now.F, now.F);
        else if (ax === 'side') tnSet(s.file, v, f, now.F, now.R, Math.max(TN_SIDE.min, Math.min(TN_SIDE.max, (now.S || 0) + dd)));
        else if (ax === 'rear') tnSet(s.file, v, f, now.F, clamp(now.R + dd)); else tnSet(s.file, v, f, clamp(now.F + dd), now.R);
        render(true); break; }
      case 'tn-engine': { const G = S.garage[s.file], v = carOf(s.file, b.dataset.key); if (v) { engineSet(s.file, v, b.dataset.w || ''); render(true); } break; }
      case 'tn-menu': { const m = S.tnm; if (!m) break; const w = b.dataset.m; m.open = m.open === w ? null : w; m.cat = null; m.n = TNM_N; render(true); break; }
      case 'tn-mcat': { const m = S.tnm; if (!m) break; m.cat = b.dataset.c || null; m.n = TNM_N; render(true); break; }
      case 'tn-mmore': { const m = S.tnm; if (!m) break; m.n += TNM_N; render(true); break; }
      case 'tn-stagmode': { const m = S.tnm; if (!m) break; m.stag = b.dataset.on === '1'; m.end = 'front'; m.cat = null; render(true); break; }
      case 'tn-end': { const m = S.tnm; if (!m) break; m.end = b.dataset.end === 'rear' ? 'rear' : 'front'; m.cat = null; render(true); break; }
      case 'tn-rim': { const v = carOf(s.file, b.dataset.key), C = M3S?.ready?.(); if (!v || !C || !M3()) { toast('The wheels are still loading. Try again in a moment.', 'orange'); break; }
        const m = tnMenu(v.key), rear = b.dataset.end === 'rear', sl = C.slotByName[rear ? 'rims_rear' : 'rims'];
        const stag = !!C.slotByName.rims_rear && (m.stag ?? !!mxNow(s.file, v, C.slotByName.rims_rear).part);
        if (!rear) S.mxRear = !stag;                     // staggered: the back keeps its own rim; same: it goes on all four
        mxUse(s.file, v, sl.hash, b.dataset.part); M3SIG = '';
        toast(`${rear ? 'Rear wheels' : stag ? 'Front wheels' : 'Wheels'} picked. Save it on Save & download.`, 'green'); render(true); break; }
      case 'plat': platSet(b.dataset.p === 'xbox' ? 'xbox' : 'ps5'); break;
      case 'xb-app': api('/api/xbox-cloud/app', {body: {}}).then(() => toast('The Xbox app is opening. Sign in there, then come back and check your account.', 'cyan', 7000)).catch(e => { S.xbErr = {code: e.code, text: errText(e)}; render(true); }); break;
      case 'xb-signin': xbRun('Checking your Xbox account', () => xbJob('signin')); break;
      case 'xb-confirm': { const id = $('#xb-game')?.value || xc().games?.[0]?.id; xbRun('Connecting to your GTA VI cloud saves', () => xbJob('confirm', {titleId: id})); break; }
      case 'xb-get': xbGet(); break;
      case 'xb-open': xbOpen(); break;
      case 'xb-send': xbSend(false); break;
      case 'xb-restore': xbSend(true); break;
      case 'xb-folder': api('/api/xbox-cloud/folder', {body: {which: 'download'}}).catch(e => toast(errText(e), 'red')); break;
      case 'cfg-use': { const v = carOf(s.file, b.dataset.key); if (!v) break; const n = S.cfgSel?.[v.key] ?? $('select[data-act="cfg-sel"]')?.value; if (n == null) break;
        cfgSet(s.file, v, String(n)); M3SIG = ''; render(true); toast(`Configuration ${n} is on your ${v.label}. Save to put it in the game.`); break; }
      case 'cfg-undo': { const v = carOf(s.file, b.dataset.key); if (!v) break; const g = draft(s.file).garage; delete g.swap[v.key]?.cfg; if (g.swap[v.key] && !Object.keys(g.swap[v.key]).length) delete g.swap[v.key]; saveDraft(); M3SIG = ''; render(true); break; }
      // Open save in the left menu: its file box lives outside the menu (the menu is redrawn while the picker is open)
      case 'side-open': { let f = document.getElementById('side-file');
        if (!f) { f = document.createElement('input'); f.type = 'file'; f.id = 'side-file'; f.hidden = true; document.body.appendChild(f); }
        f.click(); break; }
      case 'tn-look': { const v = carOf(s.file, b.dataset.key); if (!v) break; const z = tnSizeNow(s.file, v); tnSizeSet(s.file, v, z.F, z.R, b.dataset.l); render(true); break; }
      case 'tn-drag': { const v = carOf(s.file, b.dataset.key); if (!v) break; tnDragSet(s.file, v, b.dataset.d); render(true); toast('Drag setup on: drag slick, skinny fronts, big rears.'); break; }
      case 'tn-coal': { const v = carOf(s.file, b.dataset.key); if (!v) break; coalSet(s.file, v, b.dataset.on === '1'); render(true); break; }
      case 'tn-stagger': { const v = carOf(s.file, b.dataset.key), C = M3S?.ready?.(), sl = C?.slotByName?.[b.dataset.slot]; if (!v || !sl) { toast('The parts are still loading. Try again in a moment.', 'orange'); break; }
        const X = S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true};
        X.key = v.key; X.slot = sl.hash; X.shop = null; X.prev = null; X.n = 60; if (b.dataset.slot === 'rims') S.mxRear = false;
        location.hash = '#/mods'; break; }
      case 'tn-kit': { const v = carOf(s.file, b.dataset.key); if (!v) break; const on = b.dataset.on === '1';
        kitLiftSet(s.file, v, on); M3SIG = ''; toast(on ? 'Highest lift installed. Add more with Extra, then Save & download.' : 'Lift kit taken off.', 'green'); render(true); break; }
      case 'tn-kitx-step': { const v = carOf(s.file, b.dataset.key); if (!v || !kitLiftOn(s.file, v)) break; const h = tnNow(s.file, v, 'height'), n = kitExtraNow(s.file, v) ?? Math.max(0, Math.min(KIT_X_MAX, Math.round((h.F + h.R) / 2) - 20));
        kitExtraSet(s.file, v, n + +b.dataset.d); M3SIG = ''; render(true); break; }
      case 'tn-up': { const u = draft(s.file).garage.upgrades, k = b.dataset.key, id = b.dataset.up; const on = (u[k] || []).includes(id);
        u[k] = (u[k] || []).filter(x => x !== id); if (!on) u[k].push(id); if (!u[k].length) delete u[k]; saveDraft(); render(true); break; }
      case 'tn-hmv': { const v = carOf(s.file, b.dataset.key), tk = b.dataset.tk; if (!v || !HMV_KINDS[tk]) break; const g = draft(s.file).garage;
        delete g.swap[v.key]?.['tune:' + tk]; if (g.swap[v.key] && !Object.keys(g.swap[v.key]).length) delete g.swap[v.key]; saveDraft(); M3SIG = ''; render(true); break; }
      case 'tn-steer': case 'tn-steer-undo': { const v = carOf(s.file, b.dataset.key); if (!v) break;
        if (a === 'tn-steer-undo') { const g = draft(s.file).garage; delete g.swap[v.key]?.['tune:steer']; if (g.swap[v.key] && !Object.keys(g.swap[v.key]).length) delete g.swap[v.key]; saveDraft(); }
        else tnSteerSet(s.file, v, b.dataset.w || ''); render(true); break; }
      case 'tn-ind': { const G = S.garage[s.file], v = carOf(s.file, b.dataset.key); if (v) { tnInductionSet(s.file, v, b.dataset.k || ''); render(true); } break; }
      case 'tn-tire': { const G = S.garage[s.file], v = carOf(s.file, b.dataset.key), w = b.dataset.w || ''; if (!v) break;
        const mt = w && mxTireOf(s.file, v);
        if (mt && mt.part !== w) { tireAsk({kind: 'tn', file: s.file, key: v.key, part: w}, mt.name, 'Mod shop', tireName(w, v.model)); break; }
        tnTireSet(s.file, v, w); render(true); break; }
      case 'tire-ok': { const P = S.tirePend; S.tirePend = null; modal(''); if (!P) break;
        const v = (S.garage[P.file]?.vehicles || []).find(c => c.key === P.key); if (!v) break;
        if (P.kind === 'tn') { mxTireClear(P.file, v); tnTireSet(P.file, v, P.part); }
        else if (P.kind === 'shop') { tnTireClear(P.file, v); const x = shopSlots(P.file, v).find(y => y.slot === P.slot); if (x) shopUse(P.file, v, x, P.part); }
        else { tnTireClear(P.file, v); mxUse(P.file, v, P.slot, P.part); S.mx.prev = null; }
        M3SIG = ''; toast('Tire replaced. Save it on Save & download.', 'green'); render(true); break; }

      // 1.2.6: a slot opens right under its row; the page stays where it is, with the row in view
      case 'mx-slot': S.mx.slot = S.mx.slot === b.dataset.slot ? null : b.dataset.slot; S.mx.shop = null; S.mx.prev = null; S.mx.n = 60; S.mx.q = ''; render(true); mxKeepRow(); break;
      case 'mx-close': { const was = S.mx.slot || S.mx.shop; S.mx.slot = null; S.mx.shop = null; S.mx.prev = null; render(true); mxKeepRow(was); break; }
      case 'mx-cat': S.mxCat = b.dataset.c; S.mx.slot = null; S.mx.shop = null; S.mx.prev = null; try { localStorage.setItem('ple-mxcat', S.mxCat); } catch { /* fine */ } render(true); break;
      case 'mx-go-up': S.tnTab = 'up'; location.hash = '#/tune'; break;
      case 'mx-goto': { const C = M3S?.ready?.(), sl = C?.slotByName?.[b.dataset.slot], has3d = sl?.parts?.some(p => p.pieces);
        S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true};
        Object.assign(S.mx, {key: b.dataset.key, slot: has3d ? sl.hash : null, shop: has3d ? null : b.dataset.slot, prev: null, n: 60, q: ''});
        location.hash = '#/mods'; break; }
      case 'mx-shop': S.mx.shop = S.mx.shop === b.dataset.slot ? null : b.dataset.slot; S.mx.slot = null; S.mx.prev = null; render(true); mxKeepRow(); break;
      case 'mx-rimtype': S.mx.rimType = b.dataset.t; S.mx.n = 60; render(); break;
      case 'mx-shop-use': { const v = carOf(s.file, S.mx.key), x = v && shopSlots(s.file, v).find(y => y.slot === S.mx.shop);
        const tn = v && draft(s.file).garage.swap[v.key]?.['tune:tire'], part = b.dataset.part || null;
        if (v && x && tn && MX_TIRE_SLOTS.includes(x.slot) && part !== tn.keep) { tireAsk({kind: 'shop', file: s.file, key: v.key, slot: x.slot, part}, tn.name, 'Tuning', shopName(part) || tireName(part, v.model)); break; }
        if (v && x) { shopUse(s.file, v, x, part); M3SIG = ''; render(true); } break; }
      case 'mx-more': S.mx.n += 60; render(); break;
      case 'bad-out': { const f = b.dataset.file, n = takeOutPick(f, b.dataset.key, b.dataset.slot || null, b.dataset.part || null);
        if (!n) { toast('That pick isn’t in your edit list any more. Open the car in the Mod shop and use Undo this car’s changes.', 'yellow', 9000); render(true); break; }
        toast('Taken out of your edits.', 'green'); render(true);
        if (b.dataset.again && !jobRunning()) { S.lastJob = {kind: 'patch', file: f, sig: sigOf(f), snap: plainDraft(f)}; await act(() => api('/api/patch', {body: patchBody(f)})); }
        break; }
      case 'bad-force': { const f = b.dataset.file; if (!await forceAsk(f, b.dataset.key, b.dataset.car || 'this car')) break; render(true);
        if (b.dataset.again && !jobRunning()) { S.lastJob = {kind: 'patch', file: f, sig: sigOf(f), snap: plainDraft(f)}; await act(() => api('/api/patch', {body: patchBody(f)})); }
        break; }
      case 'bad-unforce': { delete draft(b.dataset.file).garage.force[b.dataset.key]; saveDraft(); render(true); break; }
      case 'mx-prev': S.mx.prev = b.dataset.part; render(); break;
      case 'mx-unprev': S.mx.prev = null; render(); break;
      case 'mx-use': case 'mx-none': { const v = carOf(s.file, S.mx.key);
        const part = a === 'mx-none' ? null : b.dataset.part, tn = v && draft(s.file).garage.swap[v.key]?.['tune:tire'], sln = v && S.mx.slot && M3().ready().slots[S.mx.slot]?.name;
        if (tn && MX_TIRE_SLOTS.includes(sln) && part !== tn.keep) { tireAsk({kind: 'mx', file: s.file, key: v.key, slot: S.mx.slot, part}, tn.name, 'Tuning', tireName(part, v.model)); break; }
        if (v && S.mx.slot) { mxUse(s.file, v, S.mx.slot, a === 'mx-none' ? null : b.dataset.part); S.mx.prev = null; toast('Added to your edits. Save it on Save & download.', 'green'); render(); } break; }
      case 'mx-kit': { const G = S.garage[s.file], v = carOf(s.file, b.dataset.key), id = b.dataset.id; if (!v || !ADDONS[id]) break;
        const on = addonOn(s.file, v, id), by = on ? null : addonBlockedBy(s.file, v, id);
        if (by) { toast(`Turn off “${ADDONS[by].short}” first: those two can’t go on together.`, 'orange'); break; }
        addonSet(s.file, v, id, !on); M3SIG = ''; render(true); break; }
      case 'mx-kit-setup':
      case 'mx-setup': { const G = S.garage[s.file], v = carOf(s.file, b.dataset.key);
        if (v && ADDON_SETUPS[b.dataset.id]) { addonSetup(s.file, v, b.dataset.id); M3SIG = ''; render(true); toast(`${ADDON_SETUPS[b.dataset.id].label} goes on when you save.`, 'green'); } break; }
      case 'mx-stockheight': { const G = S.garage[s.file], v = carOf(s.file, b.dataset.key);
        if (v) { const sw = draft(s.file).garage.swap[v.key]; if (sw) delete sw.susp;
          for (const k of [...ADDON_GROUPS.up, ...ADDON_GROUPS.down]) if (addonOn(s.file, v, k)) addonSet(s.file, v, k, false);
          M3SIG = ''; render(true); toast('Lifts and lowerings come off when you save.', 'green'); }
        break; }
      case 'mx-maxrim': { const G = S.garage[s.file], v = carOf(s.file, b.dataset.key), id = b.dataset.id, other = id === 'hugerim' ? 'hugemud' : 'hugerim';
        if (v && ADDONS[id]) { const was = addonOn(s.file, v, id); const sw = draft(s.file).garage.swap[v.key]; if (!was && sw) delete sw['addon:' + other]; addonSet(s.file, v, id, !was); M3SIG = ''; render(true);
          toast(was ? 'Max rim taken off. Save it on Save & download.' : 'Max rim set. Save it on Save & download.', 'green'); }
        break; }
      case 'mx-rm': case 'mx-unrm': { const g = draft(s.file).garage, k = S.mx.key, w = b.dataset.w;
        if (!k || !/^[0-9a-f]{8}$/.test(w || '')) break;
        if (a === 'mx-rm') { (g.swap[k] ||= {})['rm:' + w] = {part: null, add: [], remove: [w], slot: 'remove', label: b.dataset.label || 'Part', name: b.dataset.name || w}; toast('It comes off when you save. Save it on Save & download.', 'green'); }
        else { if (g.swap[k]) { delete g.swap[k]['rm:' + w]; if (!Object.keys(g.swap[k]).length) delete g.swap[k]; } }
        saveDraft(); M3SIG = ''; render(); break; }
      case 'mx-undo-car': { const g = draft(s.file).garage; delete g.swap[S.mx.key]; delete g.mods[S.mx.key]; delete g.force[S.mx.key]; delete g.reset[S.mx.key]; saveDraft(); M3SIG = ''; render(); break; }
      case 'car-reset': { const k = b.dataset.key, v = (S.garage[s.file]?.vehicles || []).find(c => c.key === k);
        if (!await ask('Reset to stock?', `<p>Every part of your ${esc(v?.label || 'car')} goes back to a stock one when you save: lifts, copied parts, swapped rims and bumpers, mod-shop parts and upgrades all come off. The plate stays. You can still change parts after this; they go on top.</p><p class="muted small">Experimental: not tested on a PS5 yet.</p>`, [['yes', 'Reset it']])) break;
        const g = draft(s.file).garage; delete g.parts[k]; delete g.swap[k]; delete g.mods[k]; delete g.upgrades[k]; g.reset[k] = true; saveDraft(); M3SIG = ''; render(true);
        toast('Reset added to your edits. Save it on Save & download.', 'green'); break; }
      case 'cp-3d': S.mx ||= {key: null, slot: null, q: '', prev: null, n: 60, only3d: true}; S.mx.key = b.dataset.key; location.hash = '#/mods'; break;
      case 'pn-edit': await nameDialog(b.dataset.w); render(true); break;
      case 'hunt-start': { const R = cpList(), cur = cpSelected(), cands = cur.length > 1 ? R.list.filter(w => cur.includes(w)) : R.list;
        const goal = await new Promise(res => { modal(`<div class="box tube green" style="max-width:520px"><h2 class="neon green soft">Find the part</h2>
          <p class="sub">The app copies half of the ${cands.length} parts${cur.length > 1 ? ' you picked' : ''}, you test it in the game and say if the look is there, and it halves again. About ${Math.ceil(Math.log2(cands.length))} tests.</p>
          <label class="stack" style="gap:4px"><span class="stat-label">What are you looking for?</span><input type="text" id="hunt-goal" maxlength="60" placeholder="e.g. the rake lift, the blacked-out windshield, the floating bumper"></label>
          <div class="row end" style="margin-top:12px"><button class="btn small" data-h="0">Cancel</button><button class="btn small primary lit" data-h="1">Start</button></div></div>`);
          $('#modal').onclick = e => { const x = e.target.closest('[data-h]'); if (!x) return; const v = $('#hunt-goal').value.trim(); $('#modal').onclick = null; modal(''); res(x.dataset.h === '1' ? v : null); }; });
        if (goal === null) break;
        await huntStep({from: S.cp.from, to: S.cp.to, goal, round: 0}, cands); break; }
      case 'hunt-yes': { const h = huntOn(); if (h) await huntStep(h, h.test); break; }
      case 'hunt-no': { const h = huntOn(); if (h) { const t = new Set(h.test); await huntStep(h, h.cands.filter(w => !t.has(w))); } break; }
      case 'hunt-stop': await saveNotes({hunt: null}); render(true); break;
      case 'cp-find-clear': S.cp.find = ''; render(); break;
      case 'cp-all': cpSet([...new Set([...cpSelected(), ...cpList().list])]); render(true); break;
      case 'cp-clear': cpSet([]); render(true); break;
      case 'cp-half': { const src = sourceById(S.cp.from), cur = cpSelected(), ord = src.parts.filter(w => cur.includes(w)), h = Math.ceil(ord.length / 2);
        cpSet(b.dataset.h === '0' ? ord.slice(0, h) : ord.slice(h)); render(true); break; }
      case 'force-quit': if (DESK()) DESK().quit(); break;
      case 'patch': { const bad = wheelProblems(b.dataset.file); if (bad.length) { toast(`Not saved: these cars would be left without a wheel part. Pick a rim or tire for them first. ${bad.join(' · ')}`, 'red'); break; }
        const bp = badPicks(b.dataset.file).filter(x => !x.forced);
        if (bp.length) { if (location.hash !== '#/save') location.hash = '#/save'; render(true); toast(`Not saved: ${bp.length === 1 ? 'a pick isn’t' : `${bp.length} picks aren’t`} on the car’s parts list (${bp.map(x => `${x.car}, ${x.label}`).join(' · ')}). Take it out or write it anyway on Save & download.`, 'red', 12000); break; } }
        S.lastJob = {kind: 'patch', file: b.dataset.file, sig: sigOf(b.dataset.file), snap: plainDraft(b.dataset.file)}; await act(() => api('/api/patch', {body: patchBody(b.dataset.file)})); break;
      case 'draft-drop': if (await ask('Throw the unsaved changes away?', '<p class="muted">The list goes back to what you saved last. Nothing in the save changes.</p>', [['yes', 'Throw away']])) { const d = DRAFT[b.dataset.file]; if (d?._savedDraft) DRAFT[b.dataset.file] = Object.assign(JSON.parse(JSON.stringify(d._savedDraft)), {_saved: d._saved, _savedDraft: d._savedDraft}); else clearDraft(b.dataset.file); saveDraft(); render(true); } break;
      case 'restore': if (await ask('Undo all saved edits?', '<p class="muted">The saves go back to how they were downloaded.</p>', [['yes', 'Undo all']])) { const r = await act(() => api('/api/restore', {body: {selectionId: ST.selectionId}})); if (r && !r.job) { DRAFT = {}; saveDraft(); toast('The original is back.', 'green'); render(true); } } break;
      case 'u-save': { const token = $('#u-token')?.value || '', al = $('#u-alpha'); const r = await DESK().update_settings($('#u-repo')?.value || '', token ? token : null, $('#u-auto')?.checked, al ? al.checked : null);
        if (r.ok) { toast('Saved.', 'green'); await DESK().update_check(); } else toast(r.error, 'red'); setTimeout(loadUpd, 300); break; }
      case 'u-check': await DESK().update_check(); setTimeout(loadUpd, 400); break;
      case 'exp-open': exportModal(b.dataset.file); break;
      case 'exp-get': saveDownload(b.dataset.path, b.dataset.name); break;
      case 'exp-show': if (DESK() && S.savedFile) DESK().show_file(S.savedFile); break;
      case 'keep-editing': {
        if (!await ask('Keep editing this result?', `<p>The save as you just saved it opens as the save to edit. Cars you added show up in the Garage like any other car, ready for plates, mods, parts and upgrades.</p><p class="muted small">Your edit list starts empty (it’s all in the save now). The save before stays under <b>Saves edited on this computer</b> on the home page. Download the new result from this page when you’re done, as usual.</p>`, [['yes', 'Keep editing']])) break;
        await act(() => api('/api/keep-editing', {body: {selectionId: ST.selectionId, file: b.dataset.file}}), 'The saved result is open. Everything you added is part of the save now: edit away.');
        location.hash = '#/garage'; break; }
      case 'enc-attach': await act(() => api('/api/local-enc/attach-ps5', {body: {selectionId: ST.selectionId}}), 'Encrypting set up with the PS5 parts of your newest download. Now press Encrypt.'); break;
      case 'enc-export': { const acct = ($('#enc-acct')?.value || '').trim();
        if (acct && !/^[0-9a-fA-F]{16}$/.test(acct)) { toast('An account ID is 16 hex digits (0-9, a-f).', 'red'); break; }
        await act(() => api('/api/local-enc/export', {body: {selectionId: ST.selectionId, account: acct || null}})); break; }
      case 'c-save': { const r = await DESK().code_settings($('#c-folder')?.value ?? '', $('#c-live')?.checked);
        if (r.ok) { S.code = r.code; toast('Saved. Restart the app to switch.', 'green'); render(); } else toast(r.error, 'red'); break; }
      case 'c-restart': { const r = await DESK().restart(); if (r && r.ok === false) toast(r.error, 'red'); else toast('Restarting…', 'cyan', 9000); break; }
      case 'u-now': { const r = await DESK().update_now(); if (!r.ok) toast(r.error, 'red'); else toast('Updating… the app restarts by itself.', 'cyan', 9000); break; }
    }
  });
  const later = () => setTimeout(() => render(true), 0);
  document.addEventListener('change', e => {
    if (e.target.dataset?.act === 'viz-paint-c') { vizPaintSet(e.target.dataset.kind, e.target.value); return; }
    const t = e.target, s = slot();
    if (MORE().change && MORE().change(t, e)) return;
    if (s && cxChange(t, s, false)) return;
    if (t.dataset?.act === 'pin3d') { try { localStorage.setItem('ple-pin3d', t.checked ? '1' : '0'); } catch { /* storage off */ } render(true); return; }
    if (t.dataset?.act === 'tn-hmv' && s) { const v = carOf(s.file, t.dataset.key); if (v && HMV_KINDS[t.dataset.tk]) { hmvSet(s.file, v, t.dataset.tk, t.value); render(true); } return; }
    if (t.id === 'slotpick') { S.file = t.value; S.sel = null; later(); return; }
    if (t.dataset?.act === 'tut-popup') { api('/api/community/settings', {body: {tutorialPopup: t.checked}}).then(out => { S.cs = out; render(true); toast(t.checked ? 'The tutorial pops up when the app opens.' : 'The tutorial won’t pop up. It’s always under Tutorial in the left menu.', 'green'); }).catch(er => toast(errText(er), 'red')); return; }
    if (t.dataset?.act === 'cs-count') { api('/api/community/settings', {body: {count: t.checked}}).then(out => { S.cs = out; render(true); toast(t.checked ? 'This PC is counted in the usage numbers.' : 'This PC isn’t counted any more.', 'green'); }).catch(er => toast(errText(er), 'red')); return; }
    if (t.dataset?.act === 'send-deleted') { S.sendDeleted = t.checked; render(true); return; }
    if (t.dataset?.act === 'send-to') { S.sendTo = t.value || null; S.sendDeleted = false; render(true); return; }
    if (t.dataset?.act === 'send-ipv4') { S.sendIpv4 = t.checked; return; }
    if (t.dataset?.act === 'send-ipv6') { S.sendGlobalIpv6 = t.checked; return; }
    if (t.dataset?.act === 'ret-to') { S.retTo = t.value; render(true); return; }
    if (t.id === 'file' || t.id === 'side-file') { if (t.files[0]) openFile(t.files[0]); t.value = ''; return; }
    if (t.id === 'parts-file') { const f = t.files[0]; t.value = ''; if (f) act(() => api('/api/local-enc/parts?selectionId=' + encodeURIComponent(ST.selectionId || ''), {raw: f}), 'PS5 parts added. Now press “Decrypted PS5 folder (.zip)”.'); return; }
    if (t.dataset.money) { setMoney(t.dataset.money, t.value); later(); }
    else if (t.dataset.ammo) { setAmmo(t.dataset.ammo, t.value); later(); }
    else if (t.dataset.act === 'stacks') { const x = (s.items || []).find(i => `${i.inv}:${i.idx}` === t.dataset.key); setMoney(t.dataset.key, draft(s.file).money[t.dataset.key]?.newValue ?? x.value, t.checked); later(); }
    else if (t.dataset.act === 'upgrade') { const u = draft(s.file).garage.upgrades, k = t.dataset.key; u[k] = (u[k] || []).filter(x => x !== t.dataset.up); if (t.checked) u[k].push(t.dataset.up); if (!u[k].length) delete u[k]; saveDraft(); later(); }
    else if (t.dataset.act === 'car-name') { const g = draft(s.file).garage, k = t.dataset.key, v = (S.garage[s.file]?.vehicles || []).find(c => c.key === k);
      const w = [...(g.names[k] || v?.nameWords || ['00000000', '00000000'])]; w[+t.dataset.which] = t.value;
      if (v && w.join() === (v.nameWords || ['00000000', '00000000']).join()) delete g.names[k]; else g.names[k] = w; saveDraft(); later(); }
    else if (t.dataset.act === 'ac-pm-replace') { const p = allBuilds().find(x => x.id === t.dataset.id); if (p && t.value) { draft(s.file).garage.shared.push({pid: p.id, label: p.label, car: p.car, replace: t.value, name: [...p.car.name]}); saveDraft(); toast(`${p.label} replaces that car when you save.`, 'green'); if (p.kind === 'com') api('/api/community/act', {body: {id: p.cid, act: 'added'}}).catch(() => {}); } later(); }
    else if (t.dataset.act === 'ac-standout') { if (t.value) { draft(s.file).garage.add.push({model: t.dataset.model, standout: t.dataset.preset, spot: t.value}); saveDraft(); } later(); }
    else if (t.dataset.act === 'ac-name') { const p = acPick(draft(s.file).garage, t.dataset.id); if (p) { p.name ||= ['00000000', '00000000']; p.name[+t.dataset.which] = t.value; if (p.name.every(h => h === '00000000')) delete p.name; saveDraft(); } later(); }
    else if (t.dataset.act === 'ac-plate') { const p = acPick(draft(s.file).garage, t.dataset.id); if (p) { const v = t.value.trim().toUpperCase().replace(/\s+/g, ' '); if (v) p.plate = v; else delete p.plate; saveDraft(); } later(); }
    else if (t.dataset.act === 'cp-from') { S.cp.from = t.value || null; S.cp.minus = 'auto'; S.cp.also = null; later(); }
    else if (t.dataset.act === 'cp-to') { S.cp.to = t.value || null; later(); }
    else if (t.dataset.act === 'cp-minus') { S.cp.minus = t.value || null; later(); }
    else if (t.dataset.act === 'cp-also') { S.cp.also = t.value || null; later(); }
    else if (t.dataset.act === 'cp-rare') { S.cp.rare = Number(t.value); later(); }
    else if (t.dataset.act === 'wd-from') { S.wx = {from: t.value, src: 'current', pick: {}, slot: null}; render(); }
    else if (t.dataset.act === 'wd-src') { S.wx.src = t.value; S.wx.pick = {}; render(); }
    else if (t.dataset.act === 'wd-pick') { S.wx.pick[t.dataset.i] = t.value || null; render(); }
    else if (t.dataset.act === 'wd-force') { S.wx.force = t.checked; S.wx.pick = {}; render(); }
    else if (t.dataset.act === 'wd-slot') { S.wx.slot = t.value; render(); }
    else if (t.dataset.act === 'mx-only3d') { S.mx.only3d = t.checked; render(); }
    else if (t.dataset.act === 'cp-foreign') { S.cp.hideForeign = t.checked; later(); }
    else if (t.dataset.act === 'cp-hidebad') { S.cp.hideBad = t.checked; later(); }
    else if (t.dataset.act === 'wmax-on') { wheelMaxSet({on: t.checked}); toast(t.checked ? 'Always max rim is on.' : 'Always max rim is off.', 'green'); }
    else if (t.dataset.act === 'wmax-tyre') { wheelMaxSet({tyre: t.value}); toast(`Max rim will use the ${t.value === 'mud' ? 'mud' : 'thin street'} tyre.`, 'green'); }
    else if (t.dataset.act === 'mx-addon') { const G = S.garage[s.file], v = carOf(s.file, t.dataset.key); if (v && ADDONS[t.dataset.id]) { const id = t.dataset.id, by = t.checked ? addonBlockedBy(s.file, v, id) : null; if (by) { t.checked = false; toast(`Untick “${ADDONS[by].short}” first: those two can’t go on together.`, 'orange'); return; } addonSet(s.file, v, id, t.checked); M3SIG = ''; render(true); } }
    else if (t.dataset.act === 'tn-preset') { const G = S.garage[s.file], v = carOf(s.file, t.dataset.key); if (v && t.value) {
      const p = t.value === 'stock' ? {vals: {}, only: ['height', 'camber', 'spacing', 'width']} : tnPresets(v.model).find(x => x.id === t.value); if (p) { tnPresetApply(s.file, v, p); toast(`Sliders moved to ${t.value === 'stock' ? 'stock stance' : p.name.replace(/ \(.*$/, '')}. Edit from there, then Save & download.`, 'green'); } render(true); } }
    else if (t.dataset.act === 'xb-ack') { S.xbAck = t.checked; render(true); api('/api/community/settings', {body: {xboxAck: t.checked}}).then(out => { S.cs = out; }).catch(() => {}); }
    else if (t.dataset.act === 'tn-kitx') { const v = carOf(s.file, t.dataset.key); if (v && kitLiftOn(s.file, v)) { kitExtraSet(s.file, v, +t.value); M3SIG = ''; t.blur(); render(true); } }
    else if (t.dataset.act === 'tn-range') { const G = S.garage[s.file], v = carOf(s.file, t.dataset.key), f = t.dataset.f; if (v && TN[f]) { const n = +t.value, now = tnNow(s.file, v, f), ax = t.dataset.ax;
      if (ax === 'side') tnSet(s.file, v, f, now.F, now.R, n); else if (ax === 'rear') tnSet(s.file, v, f, now.F, n); else tnSet(s.file, v, f, n, now.R); t.blur(); render(true); } }
    else if (t.dataset.act === 'mx-engine') { const G = S.garage[s.file], v = carOf(s.file, t.dataset.key); if (v) { engineSet(s.file, v, t.value || ''); M3SIG = ''; render(true); } }
    else if (t.dataset.act === 'mx-light') { const G = S.garage[s.file], v = carOf(s.file, t.dataset.key); if (v && LIGHTS[t.dataset.kind]) { lightSet(s.file, v, t.dataset.kind, t.value || ''); M3SIG = ''; render(true); } }
    else if (t.dataset.act === 'cfg-sel') { (S.cfgSel ||= {})[t.dataset.key] = t.value; render(true); }
    else if (t.dataset.act === 'mx-rimcol') { const G = S.garage[s.file], v = carOf(s.file, t.dataset.key); if (v) { rimColourSet(s.file, v, t.value || null); M3SIG = ''; render(true); } }
    else if (t.dataset.act === 'mx-susp') { const G = S.garage[s.file], v = carOf(s.file, t.dataset.key); if (v) { suspSet(s.file, v, t.value || null); M3SIG = ''; render(true); } }
    else if (t.dataset.act === 'mx-dually') { (S.mx ||= {}).dually = t.checked; render(true); }
    else if (t.dataset.act === 'mx-big') { (S.mx ||= {}).big = t.checked; render(true); }
    else if (t.dataset.act === 'mx-rear') { S.mxRear = t.checked; render(true); }
    else if (t.dataset.act === 'cp-named') { S.cp.onlyNamed = t.checked; later(); }
    else if (t.dataset.act === 'cp-replace') { const x = draft(s.file).garage.parts[S.cp.to]; if (x) { x.replace = t.checked; saveDraft(); } else toast('Pick parts first; this applies to them.', 'yellow'); render(true); }
    else if (t.dataset.act === 'cp-part') { const cur = new Set(cpSelected()); if (t.checked) cur.add(t.dataset.w); else cur.delete(t.dataset.w); cpSet([...cur]); later(); }
    else if (t.dataset.act === 'untrack') { const u = draft(s.file).garage.untrack; if (t.checked) u[t.dataset.key] = true; else delete u[t.dataset.key]; saveDraft(); later(); }
    else if (t.dataset.act === 'mod') {
      const G = S.garage[s.file], v = G.vehicles.find(x => x.key === t.dataset.key), cur = v.mods?.slots?.[t.dataset.slot]?.part ?? null;
      const g = draft(s.file).garage, m = g.mods, val = t.value || null;
      if (val === '__swap') return;
      // the last pick wins: a Garage mods pick for this slot (and the rear part it took out with it) goes
      for (const [h, x] of Object.entries(g.swap[v.key] || {})) if (x.slot === t.dataset.slot || x.rearOf === t.dataset.slot) delete g.swap[v.key][h];
      if (g.swap[v.key] && !Object.keys(g.swap[v.key]).length) delete g.swap[v.key];
      m[v.key] ||= {}; if (val === cur) delete m[v.key][t.dataset.slot]; else m[v.key][t.dataset.slot] = val;
      if (!Object.keys(m[v.key]).length) delete m[v.key]; saveDraft(); M3SIG = ''; later();
    }
  });
  document.addEventListener('toggle', e => { const k = e.target?.dataset?.cxfold; if (k) S[k] = e.target.open; }, true);   // 1.2.2: plate fold-outs stay open
  document.addEventListener('input', e => {
    if (MORE().input && MORE().input(e.target, e)) return;
    if (slot() && cxChange(e.target, slot(), true)) return;
    if (e.target.id === 'ac-rimq') { (S.acRim ||= {t: '', q: ''}).q = e.target.value; clearTimeout(S.acRT); S.acRT = setTimeout(() => render(), 250); }
    if (e.target.id === 'acq') { (S.ac ||= {cat: 'ready', sub: '', q: ''}).q = e.target.value; clearTimeout(S.acT); S.acT = setTimeout(() => render(), 250); }
    if (e.target.id === 'ip') S.ip = e.target.value;
    if (e.target.id === 'cp-find') { S.cp.find = e.target.value; clearTimeout(S.cpT); S.cpT = setTimeout(() => render(), 250); }
    if (e.target.dataset?.act === 'tn-kitx') { const t = e.target, n = +t.value, row = t.closest('.tn-kitrow'), out = row?.querySelector('.tn-val'), tot = row?.querySelector('.tn-kittot');
      if (out) { out.textContent = '+' + n; out.className = 'tn-val test'; }
      if (tot) tot.innerHTML = `Ride height: lift kit +20${n ? ` + extra +${n}` : ''} = <b>+${20 + n}</b> front and rear.`;
      const warn = row?.querySelector('.tn-warn'); if (warn) warn.hidden = !(20 + n > TN.height.warn.over); }
    if (e.target.dataset?.act === 'tn-range') { const t = e.target, T = t.dataset.ax === 'side' ? TN_SIDE : TN[t.dataset.f], n = +t.value, out = t.closest('.tn-sl')?.querySelector('.tn-val');
      if (out && T) { out.textContent = t.dataset.ax === 'side' ? (n ? '+' + n : '0') : tnTxt(t.dataset.f, n); out.className = 'tn-val ' + (n >= T.game[0] && n <= T.game[1] ? 'game' : n >= T.tested[0] && n <= T.tested[1] ? 'test' : 'un'); }
      const row = t.closest('.tn-row'), viz = row?.querySelector('.tn-viz');   // the live picture follows the slider while it's dragged
      if (viz) vizRefresh(row);
      const warn = row?.querySelector('.tn-warn');
      if (warn && T?.warn) warn.hidden = !([...row.querySelectorAll('input.tn-range[data-act="tn-range"]')].some(i => +i.value > T.warn.over)); }
    if (e.target.dataset?.act === 'viz-paint-c') vizPaintSet(e.target.dataset.kind, e.target.value, true);
    if (e.target.id === 'mx-q') { S.mx.q = e.target.value; S.mx.n = 60; clearTimeout(S.mxT); S.mxT = setTimeout(() => render(), 250); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('#modal').hidden) modal('');
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('div.car[role="button"]')) { e.preventDefault(); e.target.click(); }
    if (e.key === 'Enter' && e.target.matches('input[data-money], input[data-ammo]')) e.target.blur();   // blur commits it (change)
  });
  // drop a save file anywhere on Home
  document.addEventListener('dragover', e => { if (S.route === 'home') { e.preventDefault(); $('#drop')?.classList.add('over'); } });
  document.addEventListener('dragleave', () => $('#drop')?.classList.remove('over'));
  document.addEventListener('drop', e => { if (S.route !== 'home') return; e.preventDefault(); $('#drop')?.classList.remove('over'); openFile(e.dataTransfer.files[0]); });

  // ALPHA (Dec 14): a TEST BUILD (the updater found this copy newer than GitHub's latest release: a pre-release, not
  // released to everyone yet) shows ALPHA in place of BETA, and a strip on top of every page. Once the build is
  // promoted it's the latest release, and both go. Never on the DEV COPY (it has its own sign) or the browser page
  function alphaSign(u) {
    const on = !!u?.testBuild && !ST?.devCopy;
    document.body.classList.toggle('is-alpha', on);
    if (on && !$('#alpha-sign')) {
      $('.logo')?.insertAdjacentHTML('beforeend', '<span class="alpha-sign flicker-b" id="alpha-sign" title="Alpha: a test build, not released to everyone yet">ALPHA</span>');
      $('#banner')?.insertAdjacentHTML('beforebegin', `<div class="alpha-strip" id="alpha-strip" role="note"><b>ALPHA TEST BUILD</b> · v${esc(u.current || '')} isn’t released to everyone yet. Things may break: keep a backup of your save.</div>`);
    } else if (!on) { $('#alpha-sign')?.remove(); $('#alpha-strip')?.remove(); }
  }
  // ---- the desktop app's updater: a banner while it updates
  async function updBanner() {
    if (!DESK()) return;
    try { S.upd = await DESK().update_status(); } catch { return; }
    alphaSign(S.upd);
    const u = S.upd, b = $('#banner');
    const show = ['downloading', 'downloaded', 'installing'].includes(u.status) || (u.status === 'available' && u.settings?.auto === false);
    b.hidden = !show;
    if (show) {
      const pct = u.total ? Math.round(100 * (u.progress || 0) / u.total) : null;
      b.innerHTML = u.status === 'available' ? `<span class="neon cyan soft">Version ${esc(u.latest)}${u.prerelease ? ' (alpha)' : ''} is available.</span><button class="btn small go lit" data-act="u-now">Update now</button>`
        : `<span class="spin"></span><span class="neon cyan soft">Updating to ${esc(u.latest)}${pct != null ? ` · ${pct}%` : ''}… the app restarts by itself.</span>`;
    }
    if (S.route === 'settings') render();
  }

  // ---- for ple/more.js
  window.PLE = {api, esc, nf, money, toast, errText, ERR, render, slot, slots, draft, saveDraft, pageHead, ask, modal, act, poll, hasSave,
    S, get ST() { return ST; }, AUTOSAVE, slotName, jobRunning, WHO_NAME, loadGarage};

  // ---- start
  S.route = route();
  window.addEventListener('pywebviewready', () => { loadUpd(); loadCode(); updBanner(); });
  poll().then(() => { loadLists(); loadCs(); render(true); setTimeout(startPrompts, 600); });
  startPolling();
  setInterval(updBanner, 2000);
  setInterval(() => { if (S.route === 'home' && !jobRunning()) loadLists(); }, 15000);
})();
