const BINGO_STORAGE_KEY = 'ttorong_bingo_v2';

let bingoState = {
    rows: 5,
    cols: 5,
    isPlaying: false,
    tileColor: '#ffe4ec',
    imageDataUrl: '',
    imageName: '',
    cells: []
};

let bingoClearResetTimer = null;

function calcDynamicBingoFontSize(text, rows, cols) {
    const len = String(text || '').trim().length;
    const maxDim = Math.max(rows || 5, cols || 5);
    const dimScale = maxDim >= 8 ? 0.65 : maxDim >= 6 ? 0.82 : maxDim === 5 ? 0.92 : 1.0;

    let baseRem = 1.25;
    if (len >= 26) baseRem = 0.68;
    else if (len >= 18) baseRem = 0.76;
    else if (len >= 12) baseRem = 0.86;
    else if (len >= 7) baseRem = 0.98;
    else if (len >= 4) baseRem = 1.12;

    return (baseRem * dimScale).toFixed(2) + 'rem';
}

function createDefaultBingoCells25() {
    return Array.from({ length: 25 }, (_, idx) => ({
        text: String(idx + 1),
        flipped: false
    }));
}

function initBingo() {
    const saved = localStorage.getItem(BINGO_STORAGE_KEY);
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            bingoState = { ...bingoState, ...parsed };
        } catch (e) {}
    }

    const total = (bingoState.rows || 5) * (bingoState.cols || 5);
    if (!Array.isArray(bingoState.cells) || bingoState.cells.length !== total) {
        bingoState.rows = 5;
        bingoState.cols = 5;
        bingoState.cells = createDefaultBingoCells25();
    }

    if (typeof window.registerCloudSync === 'function') {
        window.registerCloudSync('mission_bingo', (remote) => {
            const wasAllFlipped = Array.isArray(bingoState.cells) && bingoState.cells.length > 0 && bingoState.cells.every(c => c.flipped);
            bingoState = {
                ...bingoState,
                ...remote,
                isPlaying: Boolean(remote.isPlaying),
                imageDataUrl: remote.imageDataUrl || '',
                imageName: remote.imageName || '',
                cells: Array.isArray(remote.cells) ? remote.cells : createDefaultBingoCells25()
            };
            const isNowAllFlipped = bingoState.cells.length > 0 && bingoState.cells.every(c => c.flipped);

            populateBingoSizeSelects();
            renderBingo();

            if (!wasAllFlipped && isNowAllFlipped) {
                triggerBingoClearCelebration();
            }
        });
    }

    populateBingoSizeSelects();
    renderBingo();
}

function populateBingoSizeSelects() {
    const colsSel = document.getElementById('bingo-cols');
    const rowsSel = document.getElementById('bingo-rows');
    if (!colsSel || !rowsSel) return;

    const optionsHtml = Array.from({ length: 10 }, (_, i) => {
        const n = i + 1;
        return `<option value="${n}">${n}칸</option>`;
    }).join('');

    colsSel.innerHTML = optionsHtml;
    rowsSel.innerHTML = optionsHtml;
    colsSel.value = String(bingoState.cols);
    rowsSel.value = String(bingoState.rows);
}

function saveBingoState() {
    try {
        localStorage.setItem(BINGO_STORAGE_KEY, JSON.stringify(bingoState));
    } catch (e) {
        try {
            const lightState = { ...bingoState, imageDataUrl: '' };
            localStorage.setItem(BINGO_STORAGE_KEY, JSON.stringify(lightState));
        } catch (err) {}
    }

    if (typeof window.saveCloudState === 'function') {
        window.saveCloudState('mission_bingo', {
            ...bingoState,
            imageDataUrl: bingoState.imageDataUrl || ''
        });
    }
}

function setBingoTileColor(hexColor) {
    if (!window.state.isAdmin) return;
    bingoState.tileColor = hexColor;
    const picker = document.getElementById('bingo-tile-color-picker');
    if (picker) picker.value = hexColor;
    saveBingoState();
    renderBingo();
}

function resizeBingoGrid() {
    if (!window.state.isAdmin) return;
    const cols = parseInt(document.getElementById('bingo-cols').value) || 5;
    const rows = parseInt(document.getElementById('bingo-rows').value) || 5;
    const total = cols * rows;

    bingoState.cols = cols;
    bingoState.rows = rows;
    bingoState.isPlaying = false;
    bingoState.cells = Array.from({ length: total }, (_, idx) => ({
        text: String(idx + 1),
        flipped: false
    }));

    saveBingoState();
    renderBingo();
}

function fillBingoRandomNumbers() {
    if (!window.state.isAdmin) return;
    const total = bingoState.rows * bingoState.cols;
    const pool = Array.from({ length: 100 }, (_, i) => i + 1);

    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    bingoState.cells = Array.from({ length: total }, (_, idx) => ({
        text: String(pool[idx]),
        flipped: false
    }));

    saveBingoState();
    renderBingo();
}

function fillBingoSequentialNumbers() {
    if (!window.state.isAdmin) return;
    const total = bingoState.rows * bingoState.cols;

    bingoState.cells = Array.from({ length: total }, (_, idx) => ({
        text: String(idx + 1),
        flipped: false
    }));

    saveBingoState();
    renderBingo();
}

function fillBingoSequentialLetters() {
    if (!window.state.isAdmin) return;
    const total = bingoState.rows * bingoState.cols;
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    const alphabets25 = [
        'A', 'B', 'C', 'D', 'E',
        'F', 'G', 'H', 'I', 'J',
        'K', 'L', 'M', 'N', 'O',
        'P', 'Q', 'R', 'S', 'T',
        'U/V', 'W', 'X', 'Y', 'Z'
    ];

    if (total === 25) {
        bingoState.cells = alphabets25.map(ch => ({ text: ch, flipped: false }));
    } else {
        bingoState.cells = Array.from({ length: total }, (_, idx) => ({
            text: alphabet[idx % alphabet.length],
            flipped: false
        }));
    }

    saveBingoState();
    renderBingo();
}

function fillBingoRandomLetters() {
    if (!window.state.isAdmin) return;
    const total = bingoState.rows * bingoState.cols;
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    let pool = [];

    while (pool.length < total) {
        const copy = [...alphabet];
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        pool = pool.concat(copy);
    }

    bingoState.cells = Array.from({ length: total }, (_, idx) => ({
        text: pool[idx],
        flipped: false
    }));

    saveBingoState();
    renderBingo();
}

function clearBingoTexts() {
    if (!window.state.isAdmin) return;
    const total = bingoState.rows * bingoState.cols;
    bingoState.isPlaying = false;
    bingoState.cells = Array.from({ length: total }, () => ({
        text: '',
        flipped: false
    }));
    saveBingoState();
    renderBingo();
}

function handleBingoImageUpload(event) {
    if (!window.state.isAdmin) return;
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        bingoState.imageDataUrl = e.target.result;
        bingoState.imageName = file.name;
        saveBingoState();
        renderBingo();
    };
    reader.readAsDataURL(file);
    event.target.value = '';
}

function toggleBingoPlayMode() {
    if (!window.state.isAdmin) return;

    if (!bingoState.isPlaying) {
        bingoState.cells.forEach((cell, idx) => {
            if (!String(cell.text || '').trim()) {
                cell.text = String(idx + 1);
            }
        });
    }

    bingoState.isPlaying = !bingoState.isPlaying;
    saveBingoState();
    renderBingo();
}

function applyDefaultBingo5x5() {
    if (bingoClearResetTimer) {
        clearTimeout(bingoClearResetTimer);
        bingoClearResetTimer = null;
    }
    bingoState.rows = 5;
    bingoState.cols = 5;
    bingoState.isPlaying = false;
    bingoState.imageDataUrl = '';
    bingoState.imageName = '';
    bingoState.cells = createDefaultBingoCells25();
    populateBingoSizeSelects();
    saveBingoState();
    renderBingo();
}

function resetBingoAll() {
    if (!window.state.isAdmin) return;
    if (!confirm('빙고판을 5×5 (1~25) 기본 세팅으로 전체 초기화하시겠습니까?')) return;
    applyDefaultBingo5x5();
}

function handleBingoEditableInput(idx, el) {
    if (!bingoState.cells[idx]) return;
    const val = el.innerText.replace(/\r/g, '');
    bingoState.cells[idx].text = val;
    el.style.fontSize = calcDynamicBingoFontSize(val, bingoState.rows, bingoState.cols);
    saveBingoState();
}

function triggerBingoClearCelebration() {
    const board = document.getElementById('bingo-board');
    if (board) {
        const oldBanner = board.querySelector('.bingo-clear-banner');
        if (oldBanner) oldBanner.remove();

        const banner = document.createElement('div');
        banner.className = 'bingo-clear-banner';
        banner.innerHTML = `
            <div class="bingo-clear-badge">🎉 CLEAR! 🎉</div>
            <div class="bingo-clear-sub">100% 완성! 4초 후 5×5 기본 판으로 초기화됩니다...</div>
        `;
        board.appendChild(banner);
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

    if (window.state.isAdmin) {
        if (bingoClearResetTimer) clearTimeout(bingoClearResetTimer);
        bingoClearResetTimer = setTimeout(() => {
            applyDefaultBingo5x5();
        }, 4000);
    }
}

function handleBingoCellClick(idx) {
    if (!bingoState.isPlaying) return;

    const wasAllFlipped = bingoState.cells.every(c => c.flipped);
    bingoState.cells[idx].flipped = !bingoState.cells[idx].flipped;
    const isNowAllFlipped = bingoState.cells.length > 0 && bingoState.cells.every(c => c.flipped);

    saveBingoState();
    renderBingo();

    if (!wasAllFlipped && isNowAllFlipped) {
        triggerBingoClearCelebration();
    } else if (!isNowAllFlipped && bingoClearResetTimer) {
        clearTimeout(bingoClearResetTimer);
        bingoClearResetTimer = null;
    }
}

function renderBingo() {
    const grid = document.getElementById('bingo-grid');
    const board = document.getElementById('bingo-board');
    const bgImg = document.getElementById('bingo-bg-image');
    if (!grid || !board || !bgImg) return;

    const isAdmin = window.state.isAdmin;
    const total = bingoState.rows * bingoState.cols;
    const flippedCount = bingoState.cells.filter(c => c.flipped).length;
    const remainCount = total - flippedCount;
    const percent = total > 0 ? Math.round((flippedCount / total) * 100) : 0;

    const countEl = document.getElementById('bingo-count-text');
    const pctEl = document.getElementById('bingo-percent-text');
    const barEl = document.getElementById('bingo-progress-bar');
    if (countEl) countEl.textContent = `뒤집힌 칸 ${flippedCount} / ${total} (남은 칸 ${remainCount})`;
    if (pctEl) pctEl.textContent = `${percent}%`;
    if (barEl) barEl.style.width = `${percent}%`;

    const modeBtn = document.getElementById('bingo-mode-btn');
    if (modeBtn) {
        if (bingoState.isPlaying) {
            modeBtn.textContent = '✏️ 칸 편집하기';
            modeBtn.classList.remove('btn-rose');
        } else {
            modeBtn.textContent = '▶ 빙고 시작';
            modeBtn.classList.add('btn-rose');
        }
    }

    const currentColor = bingoState.tileColor || '#ffe4ec';
    board.style.setProperty('--bingo-tile-bg', currentColor);
    document.querySelectorAll('.palette-swatch').forEach(btn => {
        const bg = btn.getAttribute('style') || '';
        btn.classList.toggle('active', bg.toLowerCase().includes(currentColor.toLowerCase()));
    });

    const uploadLabel = document.getElementById('bingo-upload-label');
    const uploadText = document.getElementById('bingo-upload-text');
    if (uploadLabel && uploadText) {
        if (bingoState.imageDataUrl) {
            uploadLabel.classList.remove('btn-gold');
            uploadLabel.classList.add('btn-uploaded');
            uploadText.textContent = '✅ 이미지 적용됨';
        } else {
            uploadLabel.classList.remove('btn-uploaded');
            uploadLabel.classList.add('btn-gold');
            uploadText.textContent = '🖼️ 이미지 파일 선택';
        }
    }

    if (bingoState.imageDataUrl) {
        bgImg.src = bingoState.imageDataUrl;
        bgImg.style.display = 'block';
        board.classList.add('has-image');
        board.classList.remove('no-image');
    } else {
        bgImg.removeAttribute('src');
        bgImg.style.display = 'none';
        board.classList.remove('has-image');
        board.classList.add('no-image');
    }

    grid.style.gridTemplateColumns = `repeat(${bingoState.cols}, 1fr)`;
    grid.style.gridTemplateRows = `repeat(${bingoState.rows}, 1fr)`;
    grid.classList.toggle('all-cleared', flippedCount === total && total > 0 && Boolean(bingoState.imageDataUrl));

    const canEdit = !bingoState.isPlaying && isAdmin;

    grid.innerHTML = bingoState.cells.map((cell, idx) => {
        const dynamicFont = calcDynamicBingoFontSize(cell.text, bingoState.rows, bingoState.cols);

        if (canEdit) {
            return `
                <div class="bingo-cell">
                    <div contenteditable="true"
                         class="bingo-editable-cell"
                         data-placeholder="${idx + 1}"
                         style="font-size: ${dynamicFont};"
                         oninput="handleBingoEditableInput(${idx}, this)">${escapeHtml(cell.text)}</div>
                </div>
            `;
        }

        return `
            <div class="bingo-cell ${cell.flipped ? 'flipped' : ''}"
                 onclick="handleBingoCellClick(${idx})">
                <span class="cell-text" style="font-size: ${dynamicFont}; word-break: keep-all; overflow-wrap: break-word; white-space: pre-wrap;">${escapeHtml(cell.text)}</span>
            </div>
        `;
    }).join('');

    /* 비로그인 시청자 화면: 빙고 시작 전 대기 안내 오버레이 */
    const oldWait = board.querySelector('.bingo-wait-overlay');
    if (oldWait) oldWait.remove();

    if (!isAdmin && !bingoState.isPlaying) {
        const waitOverlay = document.createElement('div');
        waitOverlay.className = 'bingo-wait-overlay';
        waitOverlay.style.cssText = 'position:absolute; inset:0; z-index:20; background:rgba(15,23,42,0.68); backdrop-filter:blur(5px); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; border-radius:inherit; color:#ffffff; text-align:center; padding:20px;';
        waitOverlay.innerHTML = `
            <div style="font-size:2rem;">⏳</div>
            <div style="font-size:1.15rem; font-weight:900;">빙고가 시작 대기 중입니다.</div>
            <div style="font-size:0.82rem; opacity:0.85;">관리자가 세팅을 완료하고 빙고를 시작하면 자동으로 열립니다.</div>
        `;
        board.appendChild(waitOverlay);
    }
}

initBingo();