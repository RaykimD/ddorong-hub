const BOMB_BINGO_STORAGE_KEY = 'ttorong_bomb_bingo_v2';

let bombState = {
    bombs: [],
    logs: [],
    color: '#d64566',
    clearAt: null
};

let bombAutoResetTimer = null;

function initBombBingo() {
    const saved = localStorage.getItem(BOMB_BINGO_STORAGE_KEY);
    if (saved) {
        try {
            bombState = { ...bombState, ...JSON.parse(saved) };
        } catch (e) {}
    }
    if (!Array.isArray(bombState.bombs)) bombState.bombs = [];
    if (!Array.isArray(bombState.logs)) bombState.logs = [];

    if (typeof window.registerCloudSync === 'function') {
        window.registerCloudSync('mission_bomb', (remote) => {
            const wasCleared = getBombAffectedSet(bombState.bombs).size === 100;
            bombState = {
                ...bombState,
                ...remote,
                bombs: Array.isArray(remote.bombs) ? remote.bombs : [],
                logs: Array.isArray(remote.logs) ? remote.logs : [],
                clearAt: remote.clearAt ?? null
            };
            const isNowCleared = getBombAffectedSet(bombState.bombs).size === 100;

            checkBombAutoResetSchedule();
            renderBombBingo();

            if (!wasCleared && isNowCleared) {
                triggerBombClearCelebration();
            }
        });
    }

    checkBombAutoResetSchedule();
    renderBombBingo();
}

function saveBombBingo() {
    localStorage.setItem(BOMB_BINGO_STORAGE_KEY, JSON.stringify(bombState));
    if (typeof window.saveCloudState === 'function') {
        window.saveCloudState('mission_bomb', bombState);
    }
}

function checkBombAutoResetSchedule() {
    if (bombAutoResetTimer) {
        clearInterval(bombAutoResetTimer);
        bombAutoResetTimer = null;
    }
    if (!bombState.clearAt) return;

    if (Date.now() >= bombState.clearAt) {
        executeBombSilentReset();
        return;
    }

    bombAutoResetTimer = setInterval(() => {
        const remainSec = Math.ceil((bombState.clearAt - Date.now()) / 1000);
        const cdEl = document.getElementById('bomb-clear-countdown');
        if (cdEl) cdEl.textContent = `${Math.max(0, remainSec)}초 후 자동 초기화됩니다...`;

        if (remainSec <= 0) {
            clearInterval(bombAutoResetTimer);
            bombAutoResetTimer = null;
            executeBombSilentReset();
        }
    }, 500);
}

function executeBombSilentReset() {
    bombState.bombs = [];
    bombState.logs = [];
    bombState.clearAt = null;
    saveBombBingo();
    renderBombBingo();
}

function getBombAffectedSet(bombList) {
    const affected = new Set();
    bombList.forEach(num => {
        const idx = num - 1;
        const r = Math.floor(idx / 10);
        const c = idx % 10;
        const coords = [
            [r, c],
            [r - 1, c],
            [r + 1, c],
            [r, c - 1],
            [r, c + 1]
        ];
        coords.forEach(([nr, nc]) => {
            if (nr >= 0 && nr < 10 && nc >= 0 && nc < 10) {
                affected.add(nr * 10 + nc + 1);
            }
        });
    });
    return affected;
}

function triggerBombClearCelebration() {
    const boardPanel = document.getElementById('bomb-board-panel');
    if (boardPanel) {
        const oldBanner = boardPanel.querySelector('.bingo-clear-banner');
        if (oldBanner) oldBanner.remove();

        const banner = document.createElement('div');
        banner.className = 'bingo-clear-banner';
        banner.innerHTML = `
            <div class="bingo-clear-badge">🎉 CLEAR! 🎉</div>
            <div class="bingo-clear-sub" id="bomb-clear-countdown">60초 후 자동 초기화됩니다...</div>
        `;
        boardPanel.appendChild(banner);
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

function handleBombCellClick(index) {
    const cellNum = index + 1;
    const prevAffected = getBombAffectedSet(bombState.bombs);
    const wasCleared = prevAffected.size === 100;

    const existingIdx = bombState.bombs.indexOf(cellNum);
    const d = new Date();
    const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;

    if (existingIdx !== -1) {
        bombState.bombs.splice(existingIdx, 1);
        bombState.logs.unshift({ type: 'remove', text: `[${timeStr}] ${cellNum}번 폭탄 해제` });
    } else {
        bombState.bombs.push(cellNum);
        bombState.logs.unshift({ type: 'install', text: `[${timeStr}] ${cellNum}번 폭탄 설치` });
    }

    if (bombState.logs.length > 80) bombState.logs.length = 80;

    const nextAffected = getBombAffectedSet(bombState.bombs);
    const isNowCleared = nextAffected.size === 100;

    if (!wasCleared && isNowCleared) {
        bombState.clearAt = Date.now() + 60000;
        saveBombBingo();
        renderBombBingo();
        triggerBombClearCelebration();
        checkBombAutoResetSchedule();
        return;
    } else if (!isNowCleared && bombState.clearAt) {
        bombState.clearAt = null;
        checkBombAutoResetSchedule();
    }

    saveBombBingo();
    renderBombBingo();
}

function setBombColor(color) {
    if (!window.state.isAdmin) return;
    bombState.color = color;
    saveBombBingo();
    renderBombBingo();
}

function resetBombBingoAll() {
    if (!window.state.isAdmin) return;
    if (!confirm('폭탄 빙고판을 모두 초기화하시겠습니까?')) return;
    executeBombSilentReset();
    checkBombAutoResetSchedule();
}

function renderBombBingo() {
    const container = document.getElementById('mission-panel-bomb');
    if (!container) return;

    const isAdmin = window.state.isAdmin;
    const affected = getBombAffectedSet(bombState.bombs);
    const remaining = 100 - affected.size;
    const percent = affected.size;
    const color = bombState.color || '#d64566';

    const cellsHtml = Array.from({ length: 100 }, (_, i) => {
        const num = i + 1;
        const isOrigin = bombState.bombs.includes(num);
        const isHit = affected.has(num);
        const style = isHit ? `background-color: ${color}; border-color: ${color}; color: #ffffff;` : '';

        return `
            <div class="bomb-cell" style="${style}" onclick="handleBombCellClick(${i})">
                ${isOrigin ? `<span class="bomb-origin-icon">💣</span>` : ''}
                <span>${num}</span>
            </div>
        `;
    }).join('');

    const logsHtml = bombState.logs.length > 0
        ? bombState.logs.map(l => `<div class="bomb-log-item ${l.type}">${escapeHtml(l.text)}</div>`).join('')
        : `<div class="bomb-log-empty">설치/해제 내역이 여기에 기록됩니다.</div>`;

    container.innerHTML = `
        <div class="bomb-layout">
            <aside class="panel bomb-sidebar">
                <div class="bomb-score-box">
                    <div class="bomb-score-label">REMAINING (남은 칸)</div>
                    <div class="bomb-score-num" style="color: ${color};">${remaining}</div>
                    <div class="bomb-score-sub">제거 완료 ${affected.size} / 100칸</div>
                </div>

                <div class="bomb-log-box">
                    <div class="bomb-log-header">📜 폭탄 설치 / 해제 로그</div>
                    <div class="bomb-log-list">${logsHtml}</div>
                </div>
            </aside>

            <section class="panel bomb-board-panel" id="bomb-board-panel" style="position: relative;">
                <div class="bomb-topbar">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span class="bingo-counts">진행률 ${percent}% (설치된 폭탄 ${bombState.bombs.length}개)</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:10px;">
                        ${isAdmin ? `
                            <label class="topbar-hide-obs" style="display:inline-flex; align-items:center; gap:5px; font-size:0.78rem; font-weight:700; color:var(--text-secondary); cursor:pointer;">
                                🎨 색상:
                                <input type="color" value="${color}" onchange="setBombColor(this.value)" style="width:28px; height:22px; border:1px solid var(--border-strong); border-radius:4px; padding:0; background:transparent; cursor:pointer;">
                            </label>
                            <button class="btn btn-sm btn-rose topbar-hide-obs" onclick="resetBombBingoAll()">🔄 초기화</button>
                        ` : ''}
                    </div>
                </div>

                <div class="progress-track">
                    <div class="progress-fill" style="width: ${percent}%; background: ${color};"></div>
                </div>

                <div class="bomb-grid-10x10">
                    ${cellsHtml}
                </div>
            </section>
        </div>
    `;
}

initBombBingo();