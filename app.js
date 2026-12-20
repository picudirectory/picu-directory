(function () {
  'use strict';

  var API = (window.PICU_CONFIG && window.PICU_CONFIG.apiUrl) || '';
  var KEY_PW = 'picu.pw';
  var KEY_ITEMS = 'picu.items';
  var KEY_RECENT = 'picu.recent';

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    lock: $('lock'), lockForm: $('lock-form'), pw: $('pw'), lockError: $('lock-error'), lockBtn: $('lock-btn'),
    app: $('app'), q: $('q'), clear: $('clear'), status: $('status'),
    recentWrap: $('recent-wrap'), recent: $('recent'), results: $('results'), listTitle: $('list-title'),
    empty: $('empty'), emptyQ: $('empty-q'), addBtn: $('add-btn'), historyBtn: $('history-btn'),
    edit: $('edit'), editForm: $('edit-form'), editTitle: $('edit-title'),
    fName: $('f-name'), fNumber: $('f-number'), fNotes: $('f-notes'),
    editError: $('edit-error'), saveBtn: $('save-btn'), cancelBtn: $('cancel-btn'), deleteBtn: $('delete-btn'),
    history: $('history'), historyList: $('history-list'), historyStatus: $('history-status'), historyClose: $('history-close'),
    toast: $('toast'),
    install: $('install'), installHow: $('install-how'), installClose: $('install-close'), installLink: $('install-link'),
    installSheet: $('install-sheet'), installDone: $('install-done'), installNow: $('install-now'),
    stepsIos: $('steps-ios'), stepsAndroid: $('steps-android')
  };

  var state = { items: [], editingId: null, password: '' };

  /* ---------- storage ---------- */
  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full or blocked */ }
  }

  /* ---------- server ---------- */
  function apiGet(action, pw) {
    var url = API + (API.indexOf('?') === -1 ? '?' : '&') + 'action=' + encodeURIComponent(action) +
      '&pw=' + encodeURIComponent(pw) + '&t=' + Date.now();
    return fetch(url, { method: 'GET', redirect: 'follow' }).then(readJson);
  }
  function apiPost(body) {
    body.pw = state.password;
    // text/plain keeps this a "simple" request, which Google Apps Script accepts from another site.
    return fetch(API, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }).then(readJson);
  }
  function readJson(res) {
    return res.json().then(function (data) {
      if (!data || !data.ok) throw new Error((data && data.error) || 'Something went wrong');
      return data;
    });
  }

  /* ---------- numbers ---------- */
  function digits(s) { return String(s || '').replace(/\D/g, ''); }

  function kindOf(number) {
    var d = digits(number);
    if (/^02\d{7,9}$/.test(d) || /^\+?642\d{7,9}$/.test(d)) return 'Mobile';
    if (d.length <= 5) return 'Ext';
    return 'Phone';
  }

  function prettyNumber(number) {
    var raw = String(number || '').trim();
    var d = digits(raw);
    if (/[a-z]/i.test(raw)) return raw;
    if (/^02\d{7,9}$/.test(d)) return d.slice(0, 3) + ' ' + d.slice(3, 6) + ' ' + d.slice(6);
    if (/^0[3-9]\d{7}$/.test(d)) return d.slice(0, 2) + ' ' + d.slice(2, 5) + ' ' + d.slice(5);
    if (/^0800\d{6}$/.test(d)) return d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7);
    return raw;
  }

  function telHref(number) {
    var raw = String(number || '').trim();
    return 'tel:' + (raw.charAt(0) === '+' ? '+' : '') + digits(raw);
  }

  /* ---------- search ---------- */
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }

  function matches(item, words) {
    var hay = norm(item.name + ' ' + item.notes) + ' ' + digits(item.number);
    for (var i = 0; i < words.length; i++) {
      if (hay.indexOf(words[i]) === -1) return false;
    }
    return true;
  }

  function score(item, words, phrase) {
    var name = norm(item.name);
    if (name === phrase) return 0;
    if (name.indexOf(phrase) === 0) return 1;
    var wordStart = String(item.name).toLowerCase().split(/[^a-z0-9]+/).some(function (w) { return w.indexOf(words[0]) === 0; });
    if (wordStart) return 2;
    if (name.indexOf(words[0]) !== -1) return 3;
    return 4;
  }

  function byName(a, b) { return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }); }

  /* ---------- rendering ---------- */
  function highlight(el, text, words) {
    el.textContent = '';
    if (!words.length) { el.textContent = text; return; }
    var lower = text.toLowerCase();
    var marks = [];
    words.forEach(function (w) {
      var i = lower.indexOf(w);
      if (i !== -1) marks.push([i, i + w.length]);
    });
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var pos = 0;
    marks.forEach(function (m) {
      if (m[0] < pos) return;
      el.appendChild(document.createTextNode(text.slice(pos, m[0])));
      var mark = document.createElement('mark');
      mark.textContent = text.slice(m[0], m[1]);
      el.appendChild(mark);
      pos = m[1];
    });
    el.appendChild(document.createTextNode(text.slice(pos)));
  }

  var PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/></svg>';

  function renderItem(item, words) {
    var li = document.createElement('li');
    li.className = 'item';

    var text = document.createElement('div');
    text.className = 'item-text';
    var name = document.createElement('p');
    name.className = 'item-name';
    highlight(name, item.name, words);
    text.appendChild(name);
    if (item.notes) {
      var notes = document.createElement('p');
      notes.className = 'item-notes';
      highlight(notes, item.notes, words);
      text.appendChild(notes);
    }

    var pretty = prettyNumber(item.number);
    var call = document.createElement('a');
    call.className = 'call' + (pretty.length > 8 ? ' long' : '');
    call.href = telHref(item.number);
    call.setAttribute('aria-label', 'Call ' + item.name + ', ' + kindOf(item.number) + ' ' + pretty);
    var kind = document.createElement('span');
    kind.className = 'call-kind';
    kind.textContent = kindOf(item.number);
    var num = document.createElement('span');
    num.className = 'call-num';
    num.textContent = pretty;
    call.appendChild(kind);
    call.appendChild(num);
    call.addEventListener('click', function () { rememberCall(item.id); });

    var edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'edit-btn';
    edit.setAttribute('aria-label', 'Fix or remove ' + item.name);
    edit.innerHTML = PENCIL;
    edit.addEventListener('click', function () { openEdit(item); });

    li.appendChild(text);
    li.appendChild(call);
    li.appendChild(edit);
    return li;
  }

  function render() {
    var raw = els.q.value.trim();
    var words = raw.toLowerCase().split(/\s+/).map(norm).filter(Boolean);
    var phrase = norm(raw);
    els.clear.hidden = !raw;
    document.body.classList.toggle('searching', !!raw);

    var list;
    if (words.length) {
      list = state.items.filter(function (it) { return matches(it, words); });
      list.sort(function (a, b) { return (score(a, words, phrase) - score(b, words, phrase)) || byName(a, b); });
      els.listTitle.textContent = list.length === 1 ? '1 match' : list.length + ' matches';
    } else {
      list = state.items.slice().sort(byName);
      els.listTitle.textContent = 'All numbers A to Z';
    }

    // Recently called only shows when the search box is empty.
    var recentIds = load(KEY_RECENT, []);
    var recent = words.length ? [] : recentIds.map(function (id) {
      return state.items.filter(function (it) { return it.id === id; })[0];
    }).filter(Boolean).slice(0, 3);
    els.recentWrap.hidden = !recent.length;
    els.recent.textContent = '';
    recent.forEach(function (it) { els.recent.appendChild(renderItem(it, [])); });

    var frag = document.createDocumentFragment();
    list.forEach(function (it) { frag.appendChild(renderItem(it, words)); });
    els.results.textContent = '';
    els.results.appendChild(frag);

    els.empty.hidden = !(words.length && !list.length);
    els.emptyQ.textContent = raw;
    els.listTitle.hidden = !list.length && !!words.length;
    if (!state.items.length && !words.length) {
      els.listTitle.textContent = 'No numbers yet';
    }
  }

  function rememberCall(id) {
    var ids = load(KEY_RECENT, []).filter(function (x) { return x !== id; });
    ids.unshift(id);
    save(KEY_RECENT, ids.slice(0, 5));
  }

  function setItems(items) {
    state.items = (items || []).filter(function (it) { return it && (it.name || it.number); });
    save(KEY_ITEMS, state.items);
    render();
  }

  var toastTimer;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, 3500);
  }

  /* ---------- loading ---------- */
  function refresh(quiet) {
    if (!quiet) els.status.textContent = 'Checking for updates…';
    return apiGet('list', state.password).then(function (data) {
      setItems(data.items);
      els.status.textContent = '';
    }).catch(function (err) {
      if (/password/i.test(err.message)) { lockOut('The password has changed. Please enter the new one.'); return; }
      els.status.textContent = state.items.length
        ? 'Offline: showing the numbers saved on this phone.'
        : 'Could not reach the directory. Check your connection and try again.';
    });
  }

  function lockOut(message) {
    try { localStorage.removeItem(KEY_PW); } catch (e) { /* ignore */ }
    state.password = '';
    els.app.hidden = true;
    els.lock.hidden = false;
    els.lockError.textContent = message || '';
    els.pw.value = '';
    els.pw.focus();
  }

  function showApp() {
    els.lock.hidden = true;
    els.app.hidden = false;
    render();
  }

  els.lockForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var pw = els.pw.value;
    if (!API) { els.lockError.textContent = 'The app is not connected to its Google Sheet yet (see setup guide).'; return; }
    els.lockBtn.disabled = true;
    els.lockError.textContent = '';
    els.lockBtn.textContent = 'Checking…';
    apiGet('list', pw).then(function (data) {
      state.password = pw;
      save(KEY_PW, pw);
      setItems(data.items);
      showApp();
      els.q.focus();
    }).catch(function (err) {
      els.lockError.textContent = /password/i.test(err.message)
        ? 'That password did not work. Check with a colleague.'
        : 'Could not connect. Check your internet and try again.';
    }).then(function () {
      els.lockBtn.disabled = false;
      els.lockBtn.textContent = 'Open directory';
    });
  });

  /* ---------- search box ---------- */
  els.q.addEventListener('input', render);
  els.q.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { els.q.value = ''; render(); }
  });
  els.clear.addEventListener('click', function () { els.q.value = ''; render(); els.q.focus(); });

  /* ---------- add / edit ---------- */
  function openEdit(item) {
    state.editingId = item ? item.id : null;
    els.editTitle.textContent = item ? 'Fix a number' : 'Add a number';
    els.fName.value = item ? item.name : capitalise(els.q.value.trim());
    els.fNumber.value = item ? item.number : '';
    els.fNotes.value = item ? item.notes : '';
    els.deleteBtn.hidden = !item;
    els.editError.textContent = '';
    els.edit.showModal();
    (item ? els.fNumber : (els.fName.value ? els.fNumber : els.fName)).focus();
  }
  function capitalise(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }

  function busy(on) {
    els.saveBtn.disabled = on;
    els.deleteBtn.disabled = on;
    els.saveBtn.textContent = on ? 'Saving…' : 'Save';
  }

  els.addBtn.addEventListener('click', function () { openEdit(null); });
  els.cancelBtn.addEventListener('click', function () { els.edit.close(); });

  els.editForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var item = {
      id: state.editingId || '',
      name: els.fName.value.trim(),
      number: els.fNumber.value.trim(),
      notes: els.fNotes.value.trim()
    };
    if (!item.name) { els.editError.textContent = 'Please add who or what this number is for.'; return; }
    if (!/\d/.test(item.number)) { els.editError.textContent = 'Please add the number.'; return; }
    busy(true);
    apiPost({ action: 'save', item: item }).then(function (data) {
      setItems(data.items);
      els.edit.close();
      toast(state.editingId ? 'Saved. Thanks for fixing it.' : 'Added. Thanks!');
    }).catch(function (err) {
      els.editError.textContent = /fetch|network|load/i.test(err.message)
        ? 'Could not save: no connection. Try again when you have signal.'
        : err.message;
    }).then(function () { busy(false); });
  });

  els.deleteBtn.addEventListener('click', function () {
    if (!state.editingId) return;
    busy(true);
    var name = els.fName.value.trim();
    apiPost({ action: 'delete', id: state.editingId }).then(function (data) {
      setItems(data.items);
      els.edit.close();
      toast('Removed ' + name + '. You can undo this under Recent changes.');
    }).catch(function (err) {
      els.editError.textContent = err.message;
    }).then(function () { busy(false); });
  });

  /* ---------- recent changes ---------- */
  function describe(h) {
    var it = h.after || h.before || {};
    var label = it.name || 'a number';
    if (h.change === 'added') return 'Added ' + label + ' (' + prettyNumber(it.number) + ')';
    if (h.change === 'removed') return 'Removed ' + label;
    if (h.change === 'edited') {
      var b = h.before || {}, a = h.after || {};
      if (b.number !== a.number) return 'Changed ' + label + ' from ' + prettyNumber(b.number) + ' to ' + prettyNumber(a.number);
      if (b.name !== a.name) return 'Renamed ' + (b.name || '') + ' to ' + (a.name || '');
      return 'Updated notes for ' + label;
    }
    if (h.change.indexOf('undo') === 0) return 'Undid a change to ' + label;
    return h.change + ' ' + label;
  }

  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }

  function loadHistory() {
    els.historyStatus.textContent = 'Loading…';
    els.historyList.textContent = '';
    apiGet('history', state.password).then(function (data) {
      var items = data.items || [];
      els.historyStatus.textContent = items.length ? 'Newest first. Undo puts back what was there before.' : 'No changes yet.';
      items.forEach(function (h) {
        var li = document.createElement('li');
        var text = document.createElement('div');
        text.className = 'h-text';
        var what = document.createElement('div');
        what.textContent = describe(h);
        var whenEl = document.createElement('div');
        whenEl.className = 'h-when';
        whenEl.textContent = when(h.when);
        text.appendChild(what);
        text.appendChild(whenEl);
        li.appendChild(text);
        if (h.undone) {
          var u = document.createElement('span');
          u.className = 'undone';
          u.textContent = 'Undone';
          li.appendChild(u);
        } else if (h.change === 'added' || h.change === 'edited' || h.change === 'removed') {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn';
          btn.textContent = 'Undo';
          btn.setAttribute('aria-label', 'Undo: ' + describe(h));
          btn.addEventListener('click', function () {
            btn.disabled = true;
            btn.textContent = 'Undoing…';
            apiPost({ action: 'undo', row: h.row }).then(function (d) {
              setItems(d.items);
              toast('Change undone.');
              loadHistory();
            }).catch(function (err) {
              btn.disabled = false;
              btn.textContent = 'Undo';
              els.historyStatus.textContent = err.message;
            });
          });
          li.appendChild(btn);
        }
        els.historyList.appendChild(li);
      });
    }).catch(function () {
      els.historyStatus.textContent = 'Could not load recent changes. Check your connection.';
    });
  }

  els.historyBtn.addEventListener('click', function () { els.history.showModal(); loadHistory(); });
  els.historyClose.addEventListener('click', function () { els.history.close(); });

  /* ---------- add to home screen ---------- */
  var KEY_TIP = 'picu.installTipHidden';
  var installPrompt = null;
  var ua = navigator.userAgent || '';
  var isIos = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/.test(ua);
  function isInstalled() {
    return navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }
  function updateInstallTip() {
    els.install.hidden = isInstalled() || !!load(KEY_TIP, false) || !(isIos || isAndroid);
    els.installLink.parentNode.hidden = isInstalled();
  }
  function openInstall() {
    // Show the steps for this phone first; show both if we can't tell.
    els.stepsIos.hidden = isAndroid && !isIos;
    els.stepsAndroid.hidden = isIos;
    els.installNow.hidden = !installPrompt;
    els.installSheet.showModal();
  }
  // Chrome on Android can offer its own "Install" box.
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installPrompt = e;
  });
  window.addEventListener('appinstalled', function () {
    installPrompt = null;
    save(KEY_TIP, true);
    updateInstallTip();
    if (els.installSheet.open) els.installSheet.close();
  });
  els.installNow.addEventListener('click', function () {
    if (!installPrompt) return;
    installPrompt.prompt();
    installPrompt.userChoice.then(function () { installPrompt = null; els.installNow.hidden = true; });
  });
  els.installHow.addEventListener('click', openInstall);
  els.installLink.addEventListener('click', openInstall);
  els.installDone.addEventListener('click', function () { els.installSheet.close(); });
  els.installClose.addEventListener('click', function () {
    save(KEY_TIP, true);
    updateInstallTip();
    toast('Tip hidden. The steps are at the bottom of the page.');
  });
  updateInstallTip();

  // Tapping the dark area outside a sheet closes it.
  [els.edit, els.history, els.installSheet].forEach(function (d) {
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
  });

  /* ---------- start ---------- */
  state.password = load(KEY_PW, '');
  state.items = load(KEY_ITEMS, []);
  if (state.password) {
    showApp();
    refresh(state.items.length > 0);
  } else {
    lockOut('');
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && state.password) refresh(true);
  });

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* app still works without it */ });
  }
})();
