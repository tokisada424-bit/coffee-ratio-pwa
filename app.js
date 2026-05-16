/* ============================================
   CoffeeRatio — app.js
   ============================================ */

'use strict';

// ── Config ────────────────────────────────
// ★ 本番時はここを自分のWorker/Function URLに変える
const API_ENDPOINT = 'https://your-worker.your-subdomain.workers.dev/save';
// テスト用にAPIをスキップしたい場合は true にする（Notion保存をスキップ）
const SKIP_API = false;

// ── State ─────────────────────────────────
const state = {
  type: 'HOT',       // 'HOT' | 'ICE'
  ratio: 17,
  beans: null,
  water: null,
  ice: null,
  lastEdited: 'beans', // 'beans' | 'water'
  history: [],
};

// ── DOM refs ──────────────────────────────
const $ = id => document.getElementById(id);

const els = {
  btnHot:         $('btnHot'),
  btnIce:         $('btnIce'),
  ratioInput:     $('ratioInput'),
  beansInput:     $('beansInput'),
  waterInput:     $('waterInput'),
  iceInput:       $('iceInput'),
  iceRow:         $('iceRow'),
  resultSummary:  $('resultSummary'),
  resultLine:     $('resultLine'),
  dateInput:      $('dateInput'),
  beansNameInput: $('beansNameInput'),
  grindInput:     $('grindInput'),
  bloomInput:     $('bloomInput'),
  extractInput:   $('extractInput'),
  memoInput:      $('memoInput'),
  saveBtn:        $('saveBtn'),
  clearBtn:       $('clearBtn'),
  historyToggleBtn: $('historyToggleBtn'),
  historyBadge:   $('historyBadge'),
  historySection: $('historySection'),
  historyList:    $('historyList'),
  clearAllBtn:    $('clearAllBtn'),
  toast:          $('toast'),
  offlineBanner:  $('offlineBanner'),
};

// ── Init ──────────────────────────────────
function init() {
  setDefaultDate();
  loadHistory();
  updateHistoryBadge();
  checkOnlineStatus();
  bindEvents();
  recalc();
}

function setDefaultDate() {
  const now = new Date();
  // datetime-local value format: YYYY-MM-DDTHH:MM
  const pad = n => String(n).padStart(2, '0');
  const local = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  els.dateInput.value = local;
}

// ── Events ────────────────────────────────
function bindEvents() {
  // HOT / ICE toggle
  els.btnHot.addEventListener('click', () => setType('HOT'));
  els.btnIce.addEventListener('click', () => setType('ICE'));

  // Ratio
  els.ratioInput.addEventListener('input', () => {
    state.ratio = parseFloat(els.ratioInput.value) || 17;
    updatePresetHighlight();
    recalc();
  });

  // Preset buttons
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.ratio = parseFloat(btn.dataset.ratio);
      els.ratioInput.value = state.ratio;
      updatePresetHighlight();
      recalc();
    });
  });

  // Beans
  els.beansInput.addEventListener('input', () => {
    state.lastEdited = 'beans';
    state.beans = parseFloat(els.beansInput.value) || null;
    document.querySelectorAll('.calc-card').forEach(c => c.classList.remove('editing'));
    els.beansInput.closest('.calc-card')?.classList.add('editing');
    recalc();
  });

  // Water
  els.waterInput.addEventListener('input', () => {
    state.lastEdited = 'water';
    state.water = parseFloat(els.waterInput.value) || null;
    document.querySelectorAll('.calc-card').forEach(c => c.classList.remove('editing'));
    els.waterInput.closest('.calc-card')?.classList.add('editing');
    recalc();
  });

  // Ice — ICEモードでは 総水量(豆×比率) から氷を引いてお湯を自動計算
  els.iceInput.addEventListener('input', () => {
    state.ice = parseFloat(els.iceInput.value) || null;
    if (state.type === 'ICE') recalcIceWater();
    updateResultLine();
  });

  // Save
  els.saveBtn.addEventListener('click', handleSave);

  // Clear
  els.clearBtn.addEventListener('click', handleClear);

  // History toggle
  els.historyToggleBtn.addEventListener('click', () => {
    const visible = els.historySection.style.display !== 'none';
    els.historySection.style.display = visible ? 'none' : 'block';
    els.historyToggleBtn.classList.toggle('active', !visible);
  });

  // Clear all history
  els.clearAllBtn.addEventListener('click', () => {
    if (confirm('履歴をすべて削除しますか？')) {
      state.history = [];
      saveHistory();
      renderHistory();
      updateHistoryBadge();
    }
  });

  // Online/offline
  window.addEventListener('online',  () => { checkOnlineStatus(); });
  window.addEventListener('offline', () => { checkOnlineStatus(); });
}

// ── Type Toggle ───────────────────────────
function setType(type) {
  state.type = type;
  els.btnHot.classList.toggle('active', type === 'HOT');
  els.btnIce.classList.toggle('active', type === 'ICE');
  els.iceRow.style.display = type === 'ICE' ? 'block' : 'none';
  document.body.classList.toggle('ice-mode', type === 'ICE');
  recalc();
}

// ── Calculation ───────────────────────────
function recalc() {
  const ratio = state.ratio || 17;

  if (state.lastEdited === 'beans' && state.beans !== null) {
    // 総水量 = 豆 × 比率
    const total = Math.round(state.beans * ratio);
    if (state.type === 'ICE') {
      // ICE: お湯 = 総水量 − 氷（氷未入力なら総水量をそのままお湯に）
      const ice = state.ice !== null ? state.ice : 0;
      state.water = Math.max(0, total - ice);
    } else {
      state.water = total;
    }
    els.waterInput.value = state.water;
  } else if (state.lastEdited === 'water' && state.water !== null) {
    if (state.type === 'ICE') {
      // ICE: 総水量 = お湯 + 氷 → 豆 = 総水量 ÷ 比率
      const ice = state.ice !== null ? state.ice : 0;
      const total = state.water + ice;
      state.beans = Math.round((total / ratio) * 10) / 10;
    } else {
      state.beans = Math.round((state.water / ratio) * 10) / 10;
    }
    els.beansInput.value = state.beans;
  }

  updateResultLine();
}

// ICEモード専用：氷が変わったとき、豆または総水量を基準にお湯を再計算
function recalcIceWater() {
  const ratio = state.ratio || 17;
  if (state.beans !== null) {
    // 豆が起点：総水量を固定してお湯を更新
    const total = Math.round(state.beans * ratio);
    const ice = state.ice !== null ? state.ice : 0;
    state.water = Math.max(0, total - ice);
    els.waterInput.value = state.water;
  } else if (state.water !== null) {
    // お湯が起点：お湯＋氷の総水量から豆を逆算
    const ice = state.ice !== null ? state.ice : 0;
    const total = state.water + ice;
    state.beans = Math.round((total / ratio) * 10) / 10;
    els.beansInput.value = state.beans;
  }
}

function updateResultLine() {
  if (state.beans === null && state.water === null) {
    els.resultSummary.style.display = 'none';
    return;
  }

  els.resultSummary.style.display = 'block';

  const b = state.beans !== null ? state.beans.toFixed(1) : '?';
  const w = state.water !== null ? state.water : '?';
  const r = state.ratio || 17;

  if (state.type === 'ICE') {
    const ice = state.ice !== null ? state.ice : 0;
    const total = (state.water || 0) + ice;
    const iceStr = ice > 0 ? ` + 氷 ${ice}g` : '';
    els.resultLine.textContent = `❄ 豆 ${b}g → お湯 ${w}g${iceStr}（合計 ${total}g / 1:${r}）`;
  } else {
    els.resultLine.textContent = `♨ ${b}g → ${w}g（1:${r}）`;
  }
}

// ── Preset Highlight ──────────────────────
function updatePresetHighlight() {
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.classList.toggle('active', parseFloat(btn.dataset.ratio) === state.ratio);
  });
}

// ── Auto Name ─────────────────────────────
function buildAutoName() {
  const label = state.type;
  const beanName = els.beansNameInput.value.trim();
  const beans = state.beans;
  const water = state.water;
  const ice = state.type === 'ICE' ? (state.ice || 0) : 0;

  let name = label + ': ';
  if (beanName) name += beanName + ' / ';
  if (beans !== null) {
    if (state.type === 'ICE' && ice > 0) {
      const total = (water || 0) + ice;
      name += `${beans.toFixed(1)}g → お湯${water}g + 氷${ice}g（合計${total}g）`;
    } else {
      name += `${beans.toFixed(1)}g → ${water}g`;
    }
  }
  return name || '新しいレシピ';
}

// ── Save ──────────────────────────────────
async function handleSave() {
  // Validation
  if (!els.dateInput.value) {
    showToast('日時を入力してください', 'error');
    return;
  }
  if (state.beans === null || state.water === null) {
    showToast('豆またはお湯を入力してください', 'error');
    return;
  }

  const ice = state.type === 'ICE' ? (state.ice || null) : null;

  const record = {
    name:      buildAutoName(),
    date:      new Date(els.dateInput.value).toISOString(),
    label:     state.type,
    beansName: els.beansNameInput.value.trim() || null,
    grind:     els.grindInput.value || null,
    beans:     state.beans,
    water:     state.water,
    ice:       ice,
    ratio:     state.ratio,
    bloom:     parseFloat(els.bloomInput.value) || null,
    extract:   parseFloat(els.extractInput.value) || null,
    memo:      els.memoInput.value.trim() || null,
    savedAt:   new Date().toISOString(),
  };

  // Save to local history
  state.history.unshift({ ...record, id: Date.now() });
  if (state.history.length > 50) state.history.pop(); // 最大50件
  saveHistory();
  renderHistory();
  updateHistoryBadge();

  // Save to Notion (if online)
  if (!navigator.onLine) {
    showToast('⚠️ オフラインのため、Notion保存をスキップしました（ローカルには保存済み）', 'error');
    return;
  }

  if (SKIP_API) {
    showToast('✓ ローカル履歴に保存しました（API未設定）', 'success');
    return;
  }

  els.saveBtn.disabled = true;
  els.saveBtn.textContent = '保存中...';

  try {
    const res = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(err || `HTTP ${res.status}`);
    }

    showToast('✓ Notionに保存しました！', 'success');
  } catch (e) {
    console.error('Notion save failed:', e);
    showToast(`❌ Notion保存に失敗しました: ${e.message}`, 'error');
  } finally {
    els.saveBtn.disabled = false;
    els.saveBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"/>
      </svg>
      Notionに保存`;
  }
}

// ── Clear ─────────────────────────────────
function handleClear() {
  els.beansInput.value = '';
  els.waterInput.value = '';
  els.iceInput.value = '';
  els.beansNameInput.value = '';
  els.grindInput.value = '';
  els.bloomInput.value = '';
  els.extractInput.value = '';
  els.memoInput.value = '';
  state.beans = null;
  state.water = null;
  state.ice = null;
  state.lastEdited = 'beans';
  setDefaultDate();
  document.querySelectorAll('.calc-card').forEach(c => c.classList.remove('editing'));
  els.resultSummary.style.display = 'none';
}

// ── History ───────────────────────────────
function loadHistory() {
  try {
    state.history = JSON.parse(localStorage.getItem('coffeeRatioHistory') || '[]');
  } catch {
    state.history = [];
  }
  renderHistory();
}

function saveHistory() {
  try {
    localStorage.setItem('coffeeRatioHistory', JSON.stringify(state.history));
  } catch (e) {
    console.warn('localStorage save failed:', e);
  }
}

function renderHistory() {
  if (state.history.length === 0) {
    els.historyList.innerHTML = '<div class="history-empty">まだ履歴がありません</div>';
    return;
  }

  els.historyList.innerHTML = state.history.map((item, idx) => {
    const d = new Date(item.date);
    const pad = n => String(n).padStart(2, '0');
    const dateStr = `${d.getFullYear()}/${pad(d.getMonth()+1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const iceStr = item.ice ? ` + ❄${item.ice}g` : '';
    const meta = `${item.beans?.toFixed(1)}g → ${item.water}g${iceStr}  1:${item.ratio}`;

    return `
      <div class="history-item ${item.label === 'ICE' ? 'ice-item' : 'hot-item'}" data-idx="${idx}">
        <div class="history-item-main">
          <div class="history-item-name">${escHtml(item.name)}</div>
          <div class="history-item-meta">${escHtml(meta)}</div>
          <div class="history-item-date">${dateStr}</div>
        </div>
        <button class="history-delete-btn" data-del="${idx}" aria-label="削除">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 18L18 6M6 6l12 12"/>
          </svg>
        </button>
      </div>
    `;
  }).join('');

  // Tap to restore
  els.historyList.querySelectorAll('.history-item').forEach(el => {
    el.addEventListener('click', e => {
      if (e.target.closest('.history-delete-btn')) return;
      const idx = parseInt(el.dataset.idx);
      restoreFromHistory(idx);
    });
  });

  // Delete
  els.historyList.querySelectorAll('.history-delete-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.del);
      state.history.splice(idx, 1);
      saveHistory();
      renderHistory();
      updateHistoryBadge();
    });
  });
}

function restoreFromHistory(idx) {
  const item = state.history[idx];
  if (!item) return;

  setType(item.label);
  state.ratio = item.ratio || 17;
  els.ratioInput.value = state.ratio;
  updatePresetHighlight();

  state.beans = item.beans;
  state.water = item.water;
  state.lastEdited = 'beans';
  els.beansInput.value = item.beans?.toFixed(1) || '';
  els.waterInput.value = item.water || '';

  if (item.ice) els.iceInput.value = item.ice;
  els.beansNameInput.value = item.beansName || '';
  els.grindInput.value = item.grind || '';
  els.bloomInput.value = item.bloom || '';
  els.extractInput.value = item.extract || '';
  els.memoInput.value = item.memo || '';

  // Restore date
  if (item.date) {
    const d = new Date(item.date);
    const pad = n => String(n).padStart(2, '0');
    els.dateInput.value = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  updateResultLine();
  showToast('履歴からフォームに復元しました', 'success');

  // Close history panel on mobile
  if (window.innerWidth < 500) {
    els.historySection.style.display = 'none';
    els.historyToggleBtn.classList.remove('active');
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateHistoryBadge() {
  const count = state.history.length;
  els.historyBadge.textContent = count;
  els.historyBadge.style.display = count > 0 ? 'inline' : 'none';
}

// ── Online Status ─────────────────────────
function checkOnlineStatus() {
  els.offlineBanner.style.display = navigator.onLine ? 'none' : 'flex';
}

// ── Toast ─────────────────────────────────
let toastTimer = null;
function showToast(msg, type = 'success') {
  els.toast.textContent = msg;
  els.toast.className = `toast ${type} show`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.remove('show');
  }, 3500);
}

// ── Utils ─────────────────────────────────
function escHtml(str) {
  return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── SW Registration ───────────────────────
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js')
      .then(reg => console.log('SW registered:', reg.scope))
      .catch(err => console.warn('SW registration failed:', err));
  });
}

// ── Start ─────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
