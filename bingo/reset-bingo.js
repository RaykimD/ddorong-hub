const RESET_BINGO_STORAGE_KEY = 'ttorong_reset_bingo_v5';

const RESET_ALPHABETS_25 = [
    'A', 'B', 'C', 'D', 'E',
    'F', 'G', 'H', 'I', 'J',
    'K', 'L', 'M', 'N', 'O',
    'P', 'Q', 'R', 'S', 'T',
    'U/V', 'W', 'X', 'Y', 'Z'
];

function createDefaultResetNumbers25() {
    return Array.from({ length: 25 }, (_, i) => String(i + 1));
}

let resetBingoState = {
    rows: 5,
    cols: 5,
    isPlaying: false,
    letters: createDefaultResetNumbers25(),
    checked: Array(25).fill(false),
    accentColor: '#d64566',
    cellResetCount: 0,
    lineResetCount: 0,
    allResetCount: 0,
    clearAt: null,
    prices: {
        cell: '100개',
        line: '500개',
        all: '1,000개'
    },
    logs: []
};

let resetBingoTimer = null;

function calcDynamicResetFontSize(text, rows, cols) {
    const len = String(text || '').trim().length;
    const maxDim = Math.max(rows || 5, cols || 5);
    const dimScale = maxDim >= 8 ? 0.65 : maxDim >= 6 ? 0.82 : maxDim === 5 ? 0.95 : 1.05;

    let baseRem = 1.3;
    if (len >= 26) baseRem = 0.66;
    else if (len >= 18) baseRem = 0.74;
    else if (len >= 12) baseRem = 0.84;
    else if (len >= 7) baseRem = 0.96;
    else if (len >= 4) baseRem = 1.1;

    return (baseRem * dimScale).toFixed(2) + 'rem';
}

function resetBoardToDefault5x5Numbers() {
    resetBingoState.rows = 5;
    resetBingoState.cols = 5;
    resetBingoState.letters = createDefaultResetNumbers25();
    resetBingoState.checked = Array(25).fill(false);
    resetBingoState.clearAt = null;
}

function initResetBingo() {
    const saved = localStorage.getItem(RESET_BINGO_STORAGE_KEY);
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            resetBingoState = {
                ...resetBingoState,
                ...parsed,
                prices: { ...resetBingoState.prices, ...(parsed.prices || {}) }
            };
        } catch (e) {}
    }

    const total = (resetBingoState.rows || 5) * (resetBingoState.cols || 5);
    if (!Array.isArray(resetBingoState.letters) || resetBingoState.letters.length !== total) {
        resetBingoState.rows = 5;
        resetBingoState.cols = 5;
        resetBingoState.letters = createDefaultResetNumbers25();
    }
    if (!Array.isArray(resetBingoState.checked) || resetBingoState.checked.length !== total) {
        resetBingoState.checked = Array(total).fill(false);
    }
    if (!Array.isArray(resetBingoState.logs)) {
        resetBingoState.logs = [];
    }

    if (typeof window.registerCloudSync === 'function') {
        window.registerCloudSync('mission_reset', (remote) => {
            const wasAllChecked = Array.isArray(resetBingoState.checked) && resetBingoState.checked.length > 0 && resetBingoState.checked.every(Boolean);
            const nextRows = remote.rows || 5;
            const nextCols = remote.cols || 5;
            const rTotal = nextRows * nextCols;

            resetBingoState = {
                ...resetBingoState,
                ...remote,
                rows: nextRows,
                cols: nextCols,
                isPlaying: Boolean(remote.isPlaying),
                cellResetCount: Number(remote.cellResetCount || 0),
                lineResetCount: Number(remote.lineResetCount || 0),
                allResetCount: Number(remote.allResetCount || 0),
                clearAt: remote.clearAt ?? null,
                prices: { ...resetBingoState.prices, ...(remote.prices || {}) },
                letters: (Array.isArray(remote.letters) && remote.letters.length === rTotal) ? remote.letters : createDefaultResetNumbers25(),
                checked: (Array.isArray(remote.checked) && remote.checked.length === rTotal) ? remote.checked : Array(rTotal).fill(false),
                logs: Array.isArray(remote.logs) ? remote.logs : []
            };
            const isNowAllChecked = resetBingoState.checked.length > 0 && resetBingoState.checked.every(Boolean);

            checkResetBingoAutoSchedule();
            renderResetBingo();

            if (!wasAllChecked && isNowAllChecked) {
                triggerResetBingoClearCelebration();
            }
        });
    }

    checkResetBingoAutoSchedule();
    renderResetBingo();
}

function saveResetBingo() {
    localStorage.setItem(RESET_BINGO_STORAGE_KEY, JSON.stringify(resetBingoState));
    if (typeof window.saveCloudState === 'function') {
        window.saveCloudState('mission_reset', resetBingoState);
    }
}

function checkResetBingoAutoSchedule() {
    if (resetBingoTimer) {
        clearInterval(resetBingoTimer);
        resetBingoTimer = null;
    }
    if (!resetBingoState.clearAt) return;

    if (Date.now() >= resetBingoState.clearAt) {
        resetBoardToDefault5x5Numbers();
        saveResetBingo();
        renderResetBingo();
        return;
    }

    resetBingoTimer = setInterval(() => {
        const remainSec = Math.ceil((resetBingoState.clearAt - Date.now()) / 1000);
        const cdEl = document.getElementById('reset-clear-countdown');
        if (cdEl) cdEl.textContent = `${Math.max(0, remainSec)}초 후 5×5 기본 판으로 초기화됩니다...`;

        if (remainSec <= 0) {
            clearInterval(resetBingoTimer);
            resetBingoTimer = null;
            resetBoardToDefault5x5Numbers();
            addResetBingoLog('reset', '1분 경과 자동 5×5 (1~25) 초기화 완료');
            saveResetBingo();
            renderResetBingo();
        }
    }, 500);
}

function addResetBingoLog(type, message) {
    const d = new Date();
    const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    resetBingoState.logs.unshift({
        type,
        text: `[${timeStr}] ${message}`
    });
    if (resetBingoState.logs.length > 80) {
        resetBingoState.logs.length = 80;
    }
}

function resizeResetBingoGrid(dim, val) {
    if (!window.state.isAdmin) return;
    const nextVal = Math.min(10, Math.max(2, parseInt(val) || 5));
    if (dim === 'cols') resetBingoState.cols = nextVal;
    if (dim === 'rows') resetBingoState.rows = nextVal;

    const total = resetBingoState.rows * resetBingoState.cols;
    resetBingoState.isPlaying = false;
    resetBingoState.clearAt = null;
    checkResetBingoAutoSchedule();

    resetBingoState.letters = Array.from({ length: total }, (_, idx) => String(idx + 1));
    resetBingoState.checked = Array(total).fill(false);

    saveResetBingo();
    renderResetBingo();
}

function fillResetBingoRandomNumbers() {
    if (!window.state.isAdmin) return;
    const total = resetBingoState.rows * resetBingoState.cols;
    const pool = Array.from({ length: 100 }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    resetBingoState.letters = Array.from({ length: total }, (_, idx) => String(pool[idx]));
    resetBingoState.checked = Array(total).fill(false);
    saveResetBingo();
    renderResetBingo();
}

function fillResetBingoSequentialNumbers() {
    if (!window.state.isAdmin) return;
    const total = resetBingoState.rows * resetBingoState.cols;
    resetBingoState.letters = Array.from({ length: total }, (_, idx) => String(idx + 1));
    resetBingoState.checked = Array(total).fill(false);
    saveResetBingo();
    renderResetBingo();
}

function fillResetBingoSequentialLetters() {
    if (!window.state.isAdmin) return;
    const total = resetBingoState.rows * resetBingoState.cols;
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    if (total === 25) {
        resetBingoState.letters = [...RESET_ALPHABETS_25];
    } else {
        resetBingoState.letters = Array.from({ length: total }, (_, idx) => alphabet[idx % alphabet.length]);
    }
    resetBingoState.checked = Array(total).fill(false);
    saveResetBingo();
    renderResetBingo();
}

function fillResetBingoRandomLetters() {
    if (!window.state.isAdmin) return;
    const total = resetBingoState.rows * resetBingoState.cols;
    const basePool = total === 25 ? [...RESET_ALPHABETS_25] : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    let pool = [];
    while (pool.length < total) {
        const copy = [...basePool];
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        pool = pool.concat(copy);
    }
    resetBingoState.letters = pool.slice(0, total);
    resetBingoState.checked = Array(total).fill(false);
    saveResetBingo();
    renderResetBingo();
}

function clearResetBingoForCustom() {
    if (!window.state.isAdmin) return;
    const total = resetBingoState.rows * resetBingoState.cols;
    resetBingoState.isPlaying = false;
    resetBingoState.letters = Array(total).fill('');
    resetBingoState.checked = Array(total).fill(false);
    saveResetBingo();
    renderResetBingo();
}

function handleResetEditableInput(idx, el) {
    if (!window.state.isAdmin) return;
    const val = el.innerText.replace(/\r/g, '');
    resetBingoState.letters[idx] = val;
    el.style.fontSize = calcDynamicResetFontSize(val, resetBingoState.rows, resetBingoState.cols);
    saveResetBingo();
}

function toggleResetBingoPlayMode() {
    if (!window.state.isAdmin) return;
    if (!resetBingoState.isPlaying) {
        resetBingoState.letters.forEach((txt, idx) => {
            if (!String(txt || '').trim()) {
                resetBingoState.letters[idx] = String(idx + 1);
            }
        });
    }
    resetBingoState.isPlaying = !resetBingoState.isPlaying;
    saveResetBingo();
    renderResetBingo();
}

function setResetBingoAccentColor(hexColor) {
    if (!window.state.isAdmin) return;
    resetBingoState.accentColor = hexColor;
    saveResetBingo();
    renderResetBingo();
}

function triggerResetBingoClearCelebration() {
    const boardWrap = document.getElementById('reset-board-wrap');
    if (boardWrap) {
        const oldBanner = boardWrap.querySelector('.bingo-clear-banner');
        if (oldBanner) oldBanner.remove();

        const banner = document.createElement('div');
        banner.className = 'bingo-clear-banner';
        banner.innerHTML = `
            <div class="bingo-clear-badge">🎉 CLEAR! 🎉</div>
            <div class="bingo-clear-sub" id="reset-clear-countdown">60초 후 5×5 기본 판으로 초기화됩니다...</div>
        `;
        boardWrap.appendChild(banner);
    }

    const colors = ['#ff4d79', '#ffbe0b', '#3a86ff', '#06d6a0', '#8338ec', '#fb5607', '#ff85a1'];
    for (let i = 0; i < 95; i++) {
        const piece = document.createElement('div');
        piece.className = 'confetti-piece';
        piece.style.left = `${Math.random() * 100}vw`;
        piece.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
        piece.style.width = `${6 + Math.random() * 7}px`;
        piece.style.height = `${10 + Math.random() * 10}px`;
        piece.style.setProperty('--drift', `${(Math.random() - 0.5) * 240}px`);

        const duration = 2.0 + Math.random() * 1.6;
        const delay = Math.random() * 0.45;
        piece.style.animationDuration = `${duration}s`;
        piece.style.animationDelay = `${delay}s`;

        document.body.appendChild(piece);
        setTimeout(() => piece.remove(), (duration + delay) * 1000 + 100);
    }
}

function toggleResetBingoCell(idx) {
    if (!resetBingoState.isPlaying) return;

    const label = resetBingoState.letters[idx] || String(idx + 1);
    const wasChecked = resetBingoState.checked[idx];
    const wasAllChecked = resetBingoState.checked.every(Boolean);

    resetBingoState.checked[idx] = !wasChecked;
    const isNowAllChecked = resetBingoState.checked.every(Boolean);

    if (!wasChecked) {
        addResetBingoLog('open', `[${label}] 칸 뒤집기 (오픈)`);
    } else {
        resetBingoState.cellResetCount += 1;
        addResetBingoLog('reset', `[${label}] 1개 리셋 적용`);
    }

    if (!wasAllChecked && isNowAllChecked) {
        resetBingoState.clearAt = Date.now() + 60000;
        saveResetBingo();
        renderResetBingo();
        triggerResetBingoClearCelebration();
        checkResetBingoAutoSchedule();
        return;
    } else if (!isNowAllChecked && resetBingoState.clearAt) {
        resetBingoState.clearAt = null;
        checkResetBingoAutoSchedule();
    }

    saveResetBingo();
    renderResetBingo();
}

function resetBingoRow(rowIdx) {
    if (!window.state.isAdmin) return alert('관리자 로그인 후 줄 리셋을 실행할 수 있습니다.');
    if (!resetBingoState.isPlaying) return alert('먼저 [▶ 빙고 시작] 버튼을 눌러 진행 모드로 전환해주세요.');

    let clearedAny = false;
    const cols = resetBingoState.cols;
    for (let c = 0; c < cols; c++) {
        const idx = rowIdx * cols + c;
        if (resetBingoState.checked[idx]) {
            resetBingoState.checked[idx] = false;
            clearedAny = true;
        }
    }
    if (!clearedAny) return;

    resetBingoState.lineResetCount += 1;
    resetBingoState.clearAt = null;
    checkResetBingoAutoSchedule();
    addResetBingoLog('reset', `가로 ${rowIdx + 1}줄 리셋 실행`);
    saveResetBingo();
    renderResetBingo();
}

function resetBingoCol(colIdx) {
    if (!window.state.isAdmin) return alert('관리자 로그인 후 줄 리셋을 실행할 수 있습니다.');
    if (!resetBingoState.isPlaying) return alert('먼저 [▶ 빙고 시작] 버튼을 눌러 진행 모드로 전환해주세요.');

    let clearedAny = false;
    const rows = resetBingoState.rows;
    const cols = resetBingoState.cols;
    for (let r = 0; r < rows; r++) {
        const idx = r * cols + colIdx;
        if (resetBingoState.checked[idx]) {
            resetBingoState.checked[idx] = false;
            clearedAny = true;
        }
    }
    if (!clearedAny) return;

    resetBingoState.lineResetCount += 1;
    resetBingoState.clearAt = null;
    checkResetBingoAutoSchedule();
    addResetBingoLog('reset', `세로 ${colIdx + 1}줄 리셋 실행`);
    saveResetBingo();
    renderResetBingo();
}

function resetAllBingoBoard() {
    if (!window.state.isAdmin) return alert('관리자 로그인 후 전체 리셋을 실행할 수 있습니다.');
    if (!confirm('전체 리셋 후원을 적용해 빙고판을 모두 덮으시겠습니까?')) return;

    const total = resetBingoState.rows * resetBingoState.cols;
    resetBingoState.checked = Array(total).fill(false);
    resetBingoState.allResetCount += 1;
    resetBingoState.clearAt = null;
    checkResetBingoAutoSchedule();
    addResetBingoLog('reset', '전체 리셋 후원 발동!');
    saveResetBingo();
    renderResetBingo();
}

function restartResetBingoFresh() {
    if (!window.state.isAdmin) return;
    if (!confirm('누적 리셋 횟수, 로그, 빙고판을 모두 초기화하고 5×5 (1~25) 기본 세팅으로 새로 시작하시겠습니까?')) return;

    resetBingoState.isPlaying = false;
    resetBoardToDefault5x5Numbers();
    resetBingoState.cellResetCount = 0;
    resetBingoState.lineResetCount = 0;
    resetBingoState.allResetCount = 0;
    resetBingoState.logs = [];
    checkResetBingoAutoSchedule();
    saveResetBingo();
    renderResetBingo();
}

function updateResetPrice(key, value) {
    if (!window.state.isAdmin) return;
    resetBingoState.prices[key] = value;
    saveResetBingo();
}

function renderResetBingo() {
    const container = document.getElementById('mission-panel-reset');
    if (!container) return;

    const isAdmin = window.state.isAdmin;
    const rows = resetBingoState.rows || 5;
    const cols = resetBingoState.cols || 5;
    const total = rows * cols;
    const checkedCount = resetBingoState.checked.filter(Boolean).length;
    const percent = total > 0 ? Math.round((checkedCount / total) * 100) : 0;
    const totalResets = (resetBingoState.cellResetCount || 0) + (resetBingoState.lineResetCount || 0) + (resetBingoState.allResetCount || 0);
    const accent = resetBingoState.accentColor || '#d64566';
    const canEdit = isAdmin && !resetBingoState.isPlaying;

    let gridHtml = `<div class="reset-corner-badge">줄 리셋</div>`;
    for (let c = 0; c < cols; c++) {
        gridHtml += `
            <button class="reset-line-btn ${isAdmin && resetBingoState.isPlaying ? '' : 'readonly'}" onclick="resetBingoCol(${c})" title="세로 ${c + 1}열 리셋">
                ↓ ${c + 1}열
            </button>
        `;
    }

    for (let r = 0; r < rows; r++) {
        gridHtml += `
            <button class="reset-line-btn ${isAdmin && resetBingoState.isPlaying ? '' : 'readonly'}" onclick="resetBingoRow(${r})" title="가로 ${r + 1}행 리셋">
                → ${r + 1}행
            </button>
        `;
        for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            const label = resetBingoState.letters[idx] ?? '';
            const isFlipped = resetBingoState.checked[idx];
            const dynamicFont = calcDynamicResetFontSize(label, rows, cols);

            if (canEdit) {
                gridHtml += `
                    <div class="reset-card editing">
                        <div contenteditable="true"
                             class="bingo-editable-cell"
                             data-placeholder="${idx + 1}"
                             style="font-size: ${dynamicFont};"
                             oninput="handleResetEditableInput(${idx}, this)">${escapeHtml(label)}</div>
                    </div>
                `;
            } else {
                const backFont = calcDynamicResetFontSize(label, rows + 1, cols + 1);
                gridHtml += `
                    <div class="reset-card ${isFlipped ? 'flipped' : ''}" onclick="toggleResetBingoCell(${idx})">
                        <div class="reset-card-inner">
                            <div class="reset-card-front" style="font-size: ${dynamicFont}; padding: 4px; word-break: keep-all; overflow-wrap: break-word; white-space: pre-wrap; text-align: center; line-height: 1.2;">
                                ${escapeHtml(label)}
                            </div>
                            <div class="reset-card-back">
                                <span class="back-letter" style="font-size: ${backFont}; padding: 0 4px; word-break: keep-all; overflow-wrap: break-word; white-space: pre-wrap; text-align: center; line-height: 1.15;">
                                    ${escapeHtml(label)}
                                </span>
                                <span class="back-check">✔ 완료</span>
                            </div>
                        </div>
                    </div>
                `;
            }
        }
    }

    const sizeOptionsCols = Array.from({ length: 9 }, (_, i) => {
        const n = i + 2;
        return `<option value="${n}" ${n === cols ? 'selected' : ''}>${n}칸</option>`;
    }).join('');
    const sizeOptionsRows = Array.from({ length: 9 }, (_, i) => {
        const n = i + 2;
        return `<option value="${n}" ${n === rows ? 'selected' : ''}>${n}칸</option>`;
    }).join('');

    const logsHtml = resetBingoState.logs.length > 0
        ? resetBingoState.logs.map(item => `
            <div class="reset-log-item ${item.type === 'reset' ? 'log-reset-action' : 'log-open'}">
                ${escapeHtml(item.text)}
            </div>
        `).join('')
        : `<div style="text-align:center; color:var(--text-muted); font-size:0.76rem; padding:24px 8px;">아직 기록된 로그가 없습니다.</div>`;

    const waitOverlayHtml = (!isAdmin && !resetBingoState.isPlaying)
        ? `<div class="bingo-wait-overlay" style="position:absolute; inset:0; z-index:20; background:rgba(15,23,42,0.68); backdrop-filter:blur(5px); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; border-radius:inherit; color:#ffffff; text-align:center; padding:20px;">
               <div style="font-size:2rem;">⏳</div>
               <div style="font-size:1.15rem; font-weight:900;">빙고가 시작 대기 중입니다.</div>
               <div style="font-size:0.82rem; opacity:0.85;">관리자가 세팅을 완료하고 빙고를 시작하면 자동으로 열립니다.</div>
           </div>`
        : '';

    container.innerHTML = `
        ${isAdmin ? `
            <section class="panel bingo-controls topbar-hide-obs">
                <div class="bingo-control-row">
                    <div class="control-unit">
                        <label>가로(열)</label>
                        <select class="clean-select" onchange="resizeResetBingoGrid('cols', this.value)">
                            ${sizeOptionsCols}
                        </select>
                    </div>
                    <div class="control-unit">
                        <label>세로(행)</label>
                        <select class="clean-select" onchange="resizeResetBingoGrid('rows', this.value)">
                            ${sizeOptionsRows}
                        </select>
                    </div>

                    <div class="control-divider"></div>

                    <div class="control-unit">
                        <label>칸 채우기 (숫자 → 알파벳 → 커스텀)</label>
                        <div class="btn-group">
                            <button class="btn btn-sm" onclick="fillResetBingoRandomNumbers()">🎲 숫자 랜덤</button>
                            <button class="btn btn-sm" onclick="fillResetBingoSequentialNumbers()">🔢 숫자 순서대로</button>
                            <button class="btn btn-sm" onclick="fillResetBingoSequentialLetters()">🔤 알파벳 순 (A~Z)</button>
                            <button class="btn btn-sm" onclick="fillResetBingoRandomLetters()">🔀 알파벳 랜덤</button>
                            <button class="btn btn-sm" onclick="clearResetBingoForCustom()">✏️ 커스텀 (직접 작성)</button>
                        </div>
                    </div>

                    <div class="control-divider"></div>

                    <div class="control-unit">
                        <label>진행 제어</label>
                        <div class="btn-group">
                            <button class="btn btn-sm ${resetBingoState.isPlaying ? '' : 'btn-rose'}" onclick="toggleResetBingoPlayMode()">
                                ${resetBingoState.isPlaying ? '✏️ 칸 편집하기' : '▶ 빙고 시작'}
                            </button>
                        </div>
                    </div>
                </div>
            </section>
        ` : ''}

        <div class="reset-layout-3col" style="--reset-accent: ${accent};">
            <aside class="panel reset-side-panel">
                <div class="reset-stat-box">
                    <div class="reset-stat-title">TOTAL RESETS (누적 리셋)</div>
                    <div class="reset-stat-total">${totalResets}회</div>

                    <div class="reset-stat-breakdown">
                        <div class="reset-sub-stat">
                            <div class="reset-sub-label">1개 리셋</div>
                            <div class="reset-sub-val">${resetBingoState.cellResetCount || 0}회</div>
                        </div>
                        <div class="reset-sub-stat">
                            <div class="reset-sub-label">1줄 리셋</div>
                            <div class="reset-sub-val">${resetBingoState.lineResetCount || 0}회</div>
                        </div>
                        <div class="reset-sub-stat">
                            <div class="reset-sub-label">전체 리셋</div>
                            <div class="reset-sub-val">${resetBingoState.allResetCount || 0}회</div>
                        </div>
                    </div>
                </div>

                <div class="reset-log-box">
                    <div class="reset-log-header">
                        <span>📜 진행 및 리셋 로그</span>
                        ${isAdmin ? `<button class="btn btn-xs reset-log-header-btn" onclick="restartResetBingoFresh()" title="횟수·로그·빙고판 전체 초기화">🔄 기록 초기화 및 재시작</button>` : ''}
                    </div>
                    <div class="reset-log-list">
                        ${logsHtml}
                    </div>
                </div>
            </aside>

            <section class="panel reset-center-panel">
                <div class="bingo-progress-header">
                    <div class="bingo-progress-info">
                        <span class="bingo-counts">완료 ${checkedCount} / ${total}칸 (남은 ${total - checkedCount}칸)</span>
                        ${isAdmin ? `
                            <span class="mode-pill ${resetBingoState.isPlaying ? 'playing' : ''}">
                                ${resetBingoState.isPlaying ? '▶ 진행 중' : '✏️ 세팅/편집 중'}
                            </span>
                        ` : ''}
                    </div>
                    <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                        ${isAdmin ? `
                            <label class="topbar-hide-obs" style="display:inline-flex; align-items:center; gap:5px; font-size:0.78rem; font-weight:700; color:var(--text-secondary); cursor:pointer;">
                                🎨 색상:
                                <input type="color" value="${accent}" onchange="setResetBingoAccentColor(this.value)" style="width:28px; height:22px; border:1px solid var(--border-strong); border-radius:4px; padding:0; background:transparent; cursor:pointer;">
                            </label>
                        ` : ''}
                        <span class="bingo-percent" style="color: ${accent};">${percent}%</span>
                        ${isAdmin ? `
                            <button class="btn btn-sm btn-reset-all-vivid topbar-hide-obs" onclick="resetAllBingoBoard()">🔄 전체 리셋</button>
                        ` : ''}
                    </div>
                </div>

                <div class="progress-track">
                    <div class="progress-fill" style="width: ${percent}%; background: ${accent};"></div>
                </div>

                <div class="reset-board-wrap" id="reset-board-wrap" style="position: relative;">
                    <div class="reset-grid-dynamic" style="grid-template-columns: 68px repeat(${cols}, 1fr); grid-template-rows: 36px repeat(${rows}, 1fr);">
                        ${gridHtml}
                    </div>
                    ${waitOverlayHtml}
                </div>
            </section>

            <aside class="panel reset-side-panel">
                <div class="reset-price-header">
                    <span style="font-size: 0.95rem; font-weight: 900;">🎈 리셋 단가표</span>
                </div>

                <div class="reset-price-list">
                    <div class="reset-menu-card tier-cell">
                        <div class="reset-menu-row-top">
                            <span class="reset-menu-name">1개 리셋</span>
                            <span class="reset-menu-badge">선택 1칸</span>
                        </div>
                        <div class="reset-menu-price-box">
                            <span>🎈</span>
                            ${isAdmin
                                ? `<input type="text" class="reset-menu-input" style="width: ${Math.max(4, (resetBingoState.prices.cell || '100개').length + 1)}ch;" value="${escapeHtml(resetBingoState.prices.cell)}" oninput="this.style.width = Math.max(4, this.value.length + 1) + 'ch'; updateResetPrice('cell', this.value);" placeholder="100개">`
                                : `<span class="reset-menu-price-text">${escapeHtml(resetBingoState.prices.cell)}</span>`
                            }
                        </div>
                    </div>

                    <div class="reset-menu-card tier-line">
                        <div class="reset-menu-row-top">
                            <span class="reset-menu-name">1줄 리셋</span>
                            <span class="reset-menu-badge">가로·세로 1줄</span>
                        </div>
                        <div class="reset-menu-price-box">
                            <span>🎈</span>
                            ${isAdmin
                                ? `<input type="text" class="reset-menu-input" style="width: ${Math.max(4, (resetBingoState.prices.line || '500개').length + 1)}ch;" value="${escapeHtml(resetBingoState.prices.line)}" oninput="this.style.width = Math.max(4, this.value.length + 1) + 'ch'; updateResetPrice('line', this.value);" placeholder="500개">`
                                : `<span class="reset-menu-price-text">${escapeHtml(resetBingoState.prices.line)}</span>`
                            }
                        </div>
                    </div>

                    <div class="reset-menu-card tier-all">
                        <div class="reset-menu-row-top">
                            <span class="reset-menu-name">전체 리셋</span>
                            <span class="reset-menu-badge" style="color: #e11d48;">${total}칸 전체</span>
                        </div>
                        <div class="reset-menu-price-box">
                            <span>🎈</span>
                            ${isAdmin
                                ? `<input type="text" class="reset-menu-input" style="width: ${Math.max(4, (resetBingoState.prices.all || '1,000개').length + 1)}ch;" value="${escapeHtml(resetBingoState.prices.all)}" oninput="this.style.width = Math.max(4, this.value.length + 1) + 'ch'; updateResetPrice('all', this.value);" placeholder="1,000개">`
                                : `<span class="reset-menu-price-text">${escapeHtml(resetBingoState.prices.all)}</span>`
                            }
                        </div>
                    </div>
                </div>
            </aside>
        </div>
    `;
}

initResetBingo();