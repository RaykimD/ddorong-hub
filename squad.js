const ADMIN_PW = "ddr2026";
const ADMIN_STORAGE_KEY = "ttorong_admin_persist_v1";
const MAX_PARTY_STORAGE_KEY = "ttorong_max_party_v1";
const ROTATE_THRESHOLD_SEC = 3600;

window.state = {
    viewers: [],
    isAdmin: localStorage.getItem(ADMIN_STORAGE_KEY) === '1',
    selectedId: null,
    pendingDeleteId: null,
    memoTargetId: null,
    obsMode: false,
    activeTab: 'home', // 첫 입장 메뉴 로비로 시작
    activeMissionSubTab: 'bingo',
    maxPartySize: parseInt(localStorage.getItem(MAX_PARTY_STORAGE_KEY)) || 3
};

/* ================= [0] 5초 로딩 인트로 제어 ================= */
let introTimerInterval = null;

/* 외곽 모서리와 연결된 배경색만 제거(Flood-Fill) + 캐릭터 영역만 타이트하게 크롭 */
/* 원본 하늘색 단색 배경만 정밀하게 제거(Flood-Fill) + 캐릭터 영역 타이트 크롭 */
function removeSolidBgAndCrop(imgEl) {
    if (!imgEl) return;

    const process = () => {
        try {
            const w = imgEl.naturalWidth;
            const h = imgEl.naturalHeight;
            if (!w || !h) return;

            const maxDim = 1600;
            const scale = Math.min(1, maxDim / Math.max(w, h));
            const cw = Math.round(w * scale);
            const ch = Math.round(h * scale);

            const canvas = document.createElement('canvas');
            canvas.width = cw;
            canvas.height = ch;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(imgEl, 0, 0, cw, ch);

            const imgData = ctx.getImageData(0, 0, cw, ch);
            const data = imgData.data;

            const bgR = data[0], bgG = data[1], bgB = data[2];
            const tolerance = 12; // 하늘색 단색 배경만 정밀 제거 (의상/버클 손상 방지)

            const visited = new Uint8Array(cw * ch);
            const stack = [
                [0, 0],
                [cw - 1, 0],
                [0, ch - 1],
                [cw - 1, ch - 1]
            ];

            function isOuterBg(pIdx) {
                const i4 = pIdx * 4;
                if (data[i4 + 3] === 0) return true;
                return Math.abs(data[i4] - bgR) <= tolerance &&
                       Math.abs(data[i4 + 1] - bgG) <= tolerance &&
                       Math.abs(data[i4 + 2] - bgB) <= tolerance;
            }

            while (stack.length > 0) {
                const [x, y] = stack.pop();
                if (x < 0 || x >= cw || y < 0 || y >= ch) continue;

                const pIdx = y * cw + x;
                if (visited[pIdx]) continue;
                visited[pIdx] = 1;

                if (!isOuterBg(pIdx)) continue;

                data[pIdx * 4 + 3] = 0;
                stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
            }

            let minX = cw, minY = ch, maxX = 0, maxY = 0;
            for (let y = 0; y < ch; y++) {
                for (let x = 0; x < cw; x++) {
                    if (data[(y * cw + x) * 4 + 3] > 0) {
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }

            if (maxX <= minX || maxY <= minY) {
                imgEl.style.opacity = '1';
                return;
            }

            ctx.putImageData(imgData, 0, 0);

            const pad = 12;
            const cropX = Math.max(0, minX - pad);
            const cropY = Math.max(0, minY - pad);
            const cropW = Math.min(cw - cropX, (maxX - minX) + pad * 2);
            const cropH = Math.min(ch - cropY, (maxY - minY) + pad * 2);

            const outCanvas = document.createElement('canvas');
            outCanvas.width = cropW;
            outCanvas.height = cropH;
            outCanvas.getContext('2d').drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

            imgEl.src = outCanvas.toDataURL('image/png');
            imgEl.style.opacity = '1';
        } catch (e) {
            imgEl.style.opacity = '1';
        }
    };

    if (imgEl.complete && imgEl.naturalWidth > 0) {
        process();
    } else {
        imgEl.addEventListener('load', process, { once: true });
    }
}

function startIntroSequence() {
    const overlay = document.getElementById('intro-overlay');
    const fill = document.getElementById('intro-loader-fill');
    const text = document.getElementById('intro-loader-text');
    if (!overlay || !fill || !text) return;

    // 인트로 양쪽 캐릭터 외곽 배경만 제거 + 여백 크롭 실행
    document.querySelectorAll('.intro-char-img').forEach(img => removeSolidBgAndCrop(img));

    const durationMs = 5000;
    const startTime = Date.now();

    introTimerInterval = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(100, Math.round((elapsed / durationMs) * 100));

        fill.style.width = `${progress}%`;
        text.textContent = `시스템 및 데이터 불러오는 중... ${progress}%`;

        if (progress >= 100) {
            finishIntroNow();
        }
    }, 50);
}

function finishIntroNow() {
    if (introTimerInterval) {
        clearInterval(introTimerInterval);
        introTimerInterval = null;
    }
    const overlay = document.getElementById('intro-overlay');
    if (overlay) {
        overlay.classList.add('fade-out');
        setTimeout(() => { overlay.style.display = 'none'; }, 700);
    }
}

/* ================= 메인 탭 & 서브 탭 전환 ================= */
function switchMainTab(tabName) {
    if (tabName === 'squad' && !window.state.isAdmin) {
        alert('권한이 없습니다.');
        return;
    }

    window.state.activeTab = tabName;

    ['home', 'squad', 'mission', 'stats'].forEach(key => {
        const view = document.getElementById(`view-${key}`);
        const btn = document.getElementById(`tab-btn-${key}`);
        if (view) view.style.display = key === tabName ? '' : 'none';
        if (btn) btn.classList.toggle('active', key === tabName);
    });

    if (tabName === 'mission') {
        backToMissionHub();
    }
    if (tabName === 'stats') {
        renderStatsView();
    }
}

/* 미션 시트지 첫 선택 화면(4개 박스)으로 복귀 */
function backToMissionHub() {
    const hub = document.getElementById('mission-hub-selector');
    const activeWrap = document.getElementById('mission-active-wrapper');
    if (hub) hub.style.display = 'block';
    if (activeWrap) activeWrap.style.display = 'none';
}

/* 선택한 미션 시트지 열기 */
function openMissionSheet(subName) {
    window.state.activeMissionSubTab = subName;

    const hub = document.getElementById('mission-hub-selector');
    const activeWrap = document.getElementById('mission-active-wrapper');
    if (hub) hub.style.display = 'none';
    if (activeWrap) activeWrap.style.display = 'flex';

    ['bingo', 'reset', 'bomb', 'wallkill', 'territory'].forEach(key => {
        const panel = document.getElementById(`mission-panel-${key}`);
        const btn = document.getElementById(`subtab-btn-${key}`);
        if (panel) panel.style.display = key === subName ? 'flex' : 'none';
        if (btn) btn.classList.toggle('active', key === subName);
    });

    if (subName === 'bingo' && typeof renderBingo === 'function') renderBingo();
    if (subName === 'reset' && typeof renderResetBingo === 'function') renderResetBingo();
    if (subName === 'bomb' && typeof renderBombBingo === 'function') renderBombBingo();
    if (subName === 'wallkill' && typeof renderWallKill === 'function') renderWallKill();
    if (subName === 'territory' && typeof renderTerritory === 'function') renderTerritory();
}

/* ================= 데이터 로드 및 마이그레이션 ================= */
function loadInitialData() {
    const v3Data = localStorage.getItem('ttorong_squad_v3');
    if (v3Data) {
        try {
            window.state.viewers = JSON.parse(v3Data);
            return;
        } catch (e) {}
    }

    const legacyData = localStorage.getItem('timeManagerTimers');
    if (legacyData) {
        try {
            const parsed = JSON.parse(legacyData);
            window.state.viewers = migrateLegacyTimers(parsed);
            saveState();
        } catch (e) {}
    }
}

function migrateLegacyTimers(legacyList) {
    return legacyList.map((t, idx) => {
        const baseSec = ((t.totalHours || 0) * 3600) + ((t.totalMinutes || 0) * 60) + (t.totalSeconds || 0);
        return {
            id: String(t.id ?? Date.now() + idx),
            name: t.name || '익명 시청자',
            remainingSeconds: Math.max(0, baseSec - (t.currentTime || 0)),
            isRunning: false,
            startedAt: null,
            isFixed4H: false,
            memo: "",
            lastUsed: t.lastUsed || Date.now(),
            logs: Array.isArray(t.usageLog) ? t.usageLog : []
        };
    });
}

function saveState() {
    if (typeof window.pushToCloud === 'function') {
        window.pushToCloud(window.state.viewers);
    } else {
        localStorage.setItem('ttorong_squad_v3', JSON.stringify(window.state.viewers));
    }
}

/* ================= 타이머 계산 & 상태 판별 ================= */
function getLiveRemaining(viewer) {
    if (!viewer.isRunning || !viewer.startedAt) {
        return Math.max(0, viewer.remainingSeconds);
    }
    const elapsed = Math.floor((Date.now() - viewer.startedAt) / 1000);
    return Math.max(0, viewer.remainingSeconds - elapsed);
}

function getSessionElapsed(viewer) {
    if (!viewer.isRunning || !viewer.startedAt) return 0;
    return Math.max(0, Math.floor((Date.now() - viewer.startedAt) / 1000));
}

function getViewerStatusBadge(viewer) {
    if (viewer.isFixed4H) {
        return `<span class="badge-status badge-fixed">고정 4시간</span>`;
    }
    if (!viewer.isRunning) {
        return `<span class="badge-status badge-standby">대기 중</span>`;
    }
    const elapsed = getSessionElapsed(viewer);
    if (elapsed >= ROTATE_THRESHOLD_SEC) {
        return `<span class="badge-status badge-rotate">로테 가능</span>`;
    }
    return `<span class="badge-status badge-playing">진행 중</span>`;
}

function getSquadOrbClass(viewer) {
    if (viewer.isFixed4H) return 'orb-fixed';
    if (getSessionElapsed(viewer) >= ROTATE_THRESHOLD_SEC) return 'orb-rotate';
    return 'orb-playing';
}

function formatHMS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

setInterval(() => {
    let needFullRender = false;

    window.state.viewers.forEach(v => {
        if (v.isRunning) {
            const liveSec = getLiveRemaining(v);
            const elapsedSec = getSessionElapsed(v);
            const formatted = formatHMS(liveSec);

            document.querySelectorAll(`[data-live-timer="${v.id}"]`).forEach(el => {
                el.textContent = formatted;
                if (liveSec <= 600) el.classList.add('warning');
                else el.classList.remove('warning');
            });

            const orbEl = document.querySelector(`[data-live-orb="${v.id}"]`);
            if (orbEl) {
                orbEl.className = `status-orb ${getSquadOrbClass(v)}`;
            }

            if (!v.isFixed4H && elapsedSec === ROTATE_THRESHOLD_SEC) {
                needFullRender = true;
            }

            if (liveSec <= 0) {
                v.isRunning = false;
                v.startedAt = null;
                v.remainingSeconds = 0;
                v.lastUsed = Date.now();
                v.logs.unshift(`${nowStr()} | 시간 모두 소진 (자동 종료)`);
                needFullRender = true;
            }
        }
    });

    if (needFullRender) {
        saveState();
        renderAll();
    }
}, 1000);

/* ================= 시참 제어 액션 ================= */
function changeMaxPartySize(val) {
    if (!window.state.isAdmin) return;
    const nextSize = Math.min(10, Math.max(1, parseInt(val) || 3));
    window.state.maxPartySize = nextSize;
    localStorage.setItem(MAX_PARTY_STORAGE_KEY, String(nextSize));
    renderSquad();
}

function startViewer(id) {
    if (!window.state.isAdmin) return alert('관리자 로그인 후 제어할 수 있습니다.');

    const maxSize = window.state.maxPartySize;
    const activeSquad = window.state.viewers.filter(v => v.isRunning);
    if (activeSquad.length >= maxSize) {
        return alert(`현재 설정된 동시 시참 인원은 최대 ${maxSize}명입니다!\n인원을 늘리거나 기존 인원을 먼저 STOP 해주세요.`);
    }

    const v = window.state.viewers.find(item => item.id === id);
    if (!v) return;
    if (v.remainingSeconds <= 0) return alert('보유 시간이 없습니다. 먼저 시간을 충전해주세요!');

    v.isRunning = true;
    v.startedAt = Date.now();
    v.lastUsed = Date.now();

    saveState();
    renderAll();
}

function stopViewer(id) {
    if (!window.state.isAdmin) return alert('관리자 로그인 후 제어할 수 있습니다.');

    const v = window.state.viewers.find(item => item.id === id);
    if (!v || !v.isRunning) return;

    const usedSec = Math.floor((Date.now() - v.startedAt) / 1000);
    const finalRemaining = Math.max(0, v.remainingSeconds - usedSec);

    v.remainingSeconds = finalRemaining;
    v.isRunning = false;
    v.startedAt = null;
    v.lastUsed = Date.now();

    const usedMin = Math.max(1, Math.round(usedSec / 60));
    v.logs.unshift(`${nowStr()} | 플레이 종료 (${usedMin}분 차감 → 잔여 ${formatHMS(finalRemaining)})`);
    if (v.logs.length > 50) v.logs.length = 50;

    saveState();
    renderAll();
}

function toggleFixed4H(id) {
    if (!window.state.isAdmin) return;
    const v = window.state.viewers.find(item => item.id === id);
    if (!v) return;

    v.isFixed4H = !v.isFixed4H;
    v.logs.unshift(`${nowStr()} | ${v.isFixed4H ? '고정 4시간 지정' : '고정 4시간 해제'}`);
    if (v.logs.length > 50) v.logs.length = 50;

    saveState();
    renderAll();
}

function addHours(id, hours) {
    if (!window.state.isAdmin) return alert('관리자 로그인 후 충전할 수 있습니다.');

    const v = window.state.viewers.find(item => item.id === id);
    if (!v) return;

    v.remainingSeconds += hours * 3600;
    v.logs.unshift(`${nowStr()} | +${hours}시간 충전 완료`);
    if (v.logs.length > 50) v.logs.length = 50;

    saveState();

    const liveSec = getLiveRemaining(v);
    const formatted = formatHMS(liveSec);
    document.querySelectorAll(`[data-live-timer="${v.id}"]`).forEach(el => {
        el.textContent = formatted;
        el.classList.toggle('time-low', liveSec <= 600 && liveSec > 0);
    });
}

function addNewViewer() {
    if (!window.state.isAdmin) return;
    const nameInput = document.getElementById('new-name');
    const hoursInput = document.getElementById('new-hours');
    const name = nameInput.value.trim();
    const hours = Math.max(0, parseInt(hoursInput.value) || 0);

    if (!name) return alert('시청자 닉네임을 입력해주세요.');

    const existing = window.state.viewers.find(v => v.name.toLowerCase() === name.toLowerCase());
    if (existing) {
        if (confirm(`이미 등록된 '${existing.name}'님이 있습니다. ${hours}시간을 추가할까요?`)) {
            existing.remainingSeconds += hours * 3600;
            existing.logs.unshift(`${nowStr()} | +${hours}시간 추가 충전`);
            nameInput.value = '';
            saveState();
            renderAll();
        }
        return;
    }

    window.state.viewers.unshift({
        id: String(Date.now()),
        name,
        remainingSeconds: hours * 3600,
        isRunning: false,
        startedAt: null,
        isFixed4H: false,
        memo: "",
        lastUsed: Date.now(),
        logs: [`${nowStr()} | 신규 등록 (${hours}시간)`]
    });

    nameInput.value = '';
    saveState();
    renderAll();
}

function openDeleteModal(id) {
    if (!window.state.isAdmin) return alert('관리자 로그인 후 삭제할 수 있습니다.');
    const v = window.state.viewers.find(item => item.id === id);
    if (!v) return;

    window.state.pendingDeleteId = id;
    document.getElementById('delete-modal-message').textContent = `${v.name}님의 데이터를 삭제하시겠습니까?`;
    document.getElementById('delete-modal').classList.add('open');
}

function confirmDeleteViewer() {
    const id = window.state.pendingDeleteId;
    if (!id || !window.state.isAdmin) return;

    window.state.viewers = window.state.viewers.filter(item => item.id !== id);
    if (window.state.selectedId === id) closeDrawer();

    window.state.pendingDeleteId = null;
    closeModal('delete-modal');
    saveState();
    renderAll();
}

/* ================= 화면 전체 렌더링 ================= */
window.renderAll = function () {
    updateAdminUI();
    renderSquad();
    renderRoster();
    if (window.state.activeTab === 'stats') renderStatsView();
    if (typeof renderBingo === 'function') renderBingo();
    if (typeof renderResetBingo === 'function') renderResetBingo();
    if (typeof renderBombBingo === 'function') renderBombBingo();
    if (typeof renderTerritory === 'function') renderTerritory();
};

function renderSquad() {
    const container = document.getElementById('squad-slots-container');
    const badgeEl = document.getElementById('squad-count-badge');
    const maxSize = window.state.maxPartySize;

    const activeList = window.state.viewers
        .filter(v => v.isRunning)
        .sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0));

    if (window.state.isAdmin && !window.state.obsMode) {
        const options = Array.from({ length: 10 }, (_, idx) => {
            const num = idx + 1;
            return `<option value="${num}" ${num === maxSize ? 'selected' : ''}>${num}</option>`;
        }).join('');

        badgeEl.innerHTML = `
            참여 ${activeList.length} / 
            <select class="squad-max-select" onchange="changeMaxPartySize(this.value)" title="최대 시참 인원 설정">
                ${options}
            </select>
        `;
    } else {
        badgeEl.textContent = `참여 ${activeList.length} / ${maxSize}`;
    }

    const slotCount = Math.max(maxSize, activeList.length);
    let html = '';

    for (let i = 0; i < slotCount; i++) {
        const viewer = activeList[i];

        if (viewer) {
            const liveSec = getLiveRemaining(viewer);
            const isWarn = liveSec <= 600;
            const orbClass = getSquadOrbClass(viewer);

            html += `
                <div class="squad-card">
                    <div class="squad-player-info">
                        <span class="status-orb ${orbClass}" data-live-orb="${viewer.id}"></span>
                        <span class="squad-player-name">${escapeHtml(viewer.name)}</span>
                    </div>
                    <div class="squad-right">
                        <span class="squad-timer ${isWarn ? 'warning' : ''}" data-live-timer="${viewer.id}">
                            ${formatHMS(liveSec)}
                        </span>
                        ${window.state.isAdmin ? `
                            <button class="btn btn-xs btn-rose" onclick="stopViewer('${viewer.id}')">STOP</button>
                        ` : ''}
                    </div>
                </div>
            `;
        } else {
            html += `
                <div class="empty-slot">
                    <span>시참 대기 슬롯 (비어 있음)</span>
                </div>
            `;
        }
    }

    container.innerHTML = html;
}

function renderRoster() {
    const tbody = document.getElementById('roster-tbody');
    const query = (document.getElementById('search-input')?.value || '').trim().toLowerCase();
    const sortBy = document.getElementById('sort-select')?.value || 'recent';

    let list = window.state.viewers.filter(v => v.name.toLowerCase().includes(query));

    list.sort((a, b) => {
        if (a.isRunning !== b.isRunning) return a.isRunning ? -1 : 1;
        if (sortBy === 'time') return getLiveRemaining(b) - getLiveRemaining(a);
        if (sortBy === 'name') return a.name.localeCompare(b.name, 'ko');
        return (b.lastUsed || 0) - (a.lastUsed || 0);
    });

    document.getElementById('roster-count').textContent = `총 ${list.length}명`;

    if (list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding: 40px; color: var(--text-muted);">등록된 시청자가 없습니다.</td></tr>`;
        return;
    }

    tbody.innerHTML = list.map(v => {
        const liveSec = getLiveRemaining(v);
        const isFixed = Boolean(v.isFixed4H);

        return `
            <tr class="roster-row ${v.isRunning ? 'in-squad' : ''}">
                <td>${getViewerStatusBadge(v)}</td>
                <td>
                    <span class="viewer-name-cell" onclick="openDrawer('${v.id}')">
                        ${escapeHtml(v.name)}
                    </span>
                </td>
                <td>
                    <span class="time-mono ${liveSec <= 600 && liveSec > 0 ? 'time-low' : ''}" data-live-timer="${v.id}">
                        ${formatHMS(liveSec)}
                    </span>
                </td>
                <td>
                    <div class="manage-actions">
                        ${window.state.isAdmin ? `
                            <button class="btn btn-sm btn-gold" onclick="addHours('${v.id}', 1)">+1시간</button>
                            <button class="btn btn-sm btn-gold" onclick="addHours('${v.id}', 3)">+3시간</button>
                            ${v.isRunning
                                ? `<button class="btn btn-sm" onclick="stopViewer('${v.id}')">STOP</button>`
                                : `<button class="btn btn-sm btn-rose" onclick="startViewer('${v.id}')">▶ START</button>`}
                            <label class="fixed-check-label ${isFixed ? 'checked' : ''}">
                                <input type="checkbox" ${isFixed ? 'checked' : ''} onchange="toggleFixed4H('${v.id}')">
                                고정 4시간
                            </label>
                            <button class="btn btn-sm" onclick="openDrawer('${v.id}')">⏱ 시간 조절</button>
                            <button class="btn btn-sm ${v.memo && v.memo.trim() ? 'btn-memo-has' : ''}" 
                                    onclick="openMemoModal('${v.id}')" 
                                    title="${v.memo ? escapeHtml(v.memo) : '메모 작성'}">
                                📝 메모${v.memo && v.memo.trim() ? ' ●' : ''}
                            </button>
                        ` : `
                            <button class="btn btn-sm" onclick="openDrawer('${v.id}')">기록</button>
                        `}
                    </div>
                </td>
                <td style="text-align: right;">
                    ${window.state.isAdmin ? `
                        <button class="btn btn-delete-x" onclick="openDeleteModal('${v.id}')" title="삭제">✕</button>
                    ` : ''}
                </td>
            </tr>
        `;
    }).join('');
}

/* 로그 내용에 따라 3가지 색상 클래스 반환 */
function getLogColorClass(logText) {
    const text = String(logText || '');
    if (text.includes('고정 4시간')) {
        return 'log-fixed';
    }
    if (text.includes('충전') || text.includes('신규 등록')) {
        return 'log-charge';
    }
    if (text.includes('차감') || text.includes('소진') || text.includes('플레이 종료')) {
        return 'log-spend';
    }
    return '';
}

function renderLogItemsHtml(logs) {
    if (!logs || logs.length === 0) {
        return `<div class="log-item" style="color:var(--text-muted);">기록이 없습니다.</div>`;
    }
    return logs.map(l => {
        const cls = getLogColorClass(l);
        return `<div class="log-item ${cls}">${escapeHtml(l)}</div>`;
    }).join('');
}

/* [탭 3] 시청자용 시참 데이터 조회 렌더링 (대기 중 배지 제거, 닉네임·남은 시간만 표시) */
function renderStatsView() {
    const container = document.getElementById('stats-list-container');
    if (!container) return;

    const query = (document.getElementById('stats-search-input')?.value || '').trim().toLowerCase();
    const list = window.state.viewers
        .filter(v => v.name.toLowerCase().includes(query))
        .sort((a, b) => getLiveRemaining(b) - getLiveRemaining(a));

    if (list.length === 0) {
        container.innerHTML = `<div style="color:var(--text-muted); padding:20px;">검색된 시청자 데이터가 없습니다.</div>`;
        return;
    }

    container.innerHTML = list.map(v => {
        const liveSec = getLiveRemaining(v);
        const recentLog = (v.logs && v.logs.length > 0) ? v.logs[0] : '기록 없음';

        return `
            <div class="stat-viewer-card" onclick="openStatsDetailModal('${v.id}')">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <span style="font-weight:800; font-size:0.98rem;">${escapeHtml(v.name)}</span>
                    <span style="font-size:0.74rem; font-weight:700; color:var(--text-muted);">상세 기록 ›</span>
                </div>
                <div class="time-mono" style="font-size:1.3rem; color:var(--rose-point); margin-bottom:6px;" data-live-timer="${v.id}">
                    ${formatHMS(liveSec)}
                </div>
                <div style="font-size:0.76rem; color:var(--text-secondary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    최근: ${escapeHtml(recentLog)}
                </div>
            </div>
        `;
    }).join('');
}

/* 시청자 전용 기록 조회 모달 열기 (편집 UI 없이 닉네임·남은 시간·컬러 로그만 표시) */
function openStatsDetailModal(id) {
    const v = window.state.viewers.find(item => item.id === id);
    if (!v) return;

    const liveSec = getLiveRemaining(v);
    document.getElementById('stats-modal-name').textContent = v.name;

    const timeEl = document.getElementById('stats-modal-time');
    timeEl.textContent = formatHMS(liveSec);
    timeEl.setAttribute('data-live-timer', v.id);

    document.getElementById('stats-modal-logs').innerHTML = renderLogItemsHtml(v.logs);
    document.getElementById('stats-detail-modal').classList.add('open');
}

/* ================= 드로어 및 모달 제어 ================= */
function openDrawer(id) {
    const v = window.state.viewers.find(item => item.id === id);
    if (!v) return;

    window.state.selectedId = id;
    const liveSec = getLiveRemaining(v);
    const isAdmin = window.state.isAdmin;

    const nameInput = document.getElementById('edit-name');
    const hInput = document.getElementById('edit-h');
    const mInput = document.getElementById('edit-m');
    const sInput = document.getElementById('edit-s');

    nameInput.value = v.name;
    hInput.value = Math.floor(liveSec / 3600);
    mInput.value = Math.floor((liveSec % 3600) / 60);
    sInput.value = liveSec % 60;

    // 관리자가 아니면 입력칸 커서 진입 및 수정 원천 차단
    nameInput.disabled = !isAdmin;
    hInput.disabled = !isAdmin;
    mInput.disabled = !isAdmin;
    sInput.disabled = !isAdmin;

    const logsEl = document.getElementById('drawer-logs');
    logsEl.innerHTML = renderLogItemsHtml(v.logs);

    document.getElementById('drawer-backdrop').style.display = 'block';
    document.getElementById('detail-drawer').classList.add('open');
}

function closeDrawer() {
    document.getElementById('drawer-backdrop').style.display = 'none';
    document.getElementById('detail-drawer').classList.remove('open');
    window.state.selectedId = null;
}

function saveEditedName() {
    if (!window.state.isAdmin) return;
    const v = window.state.viewers.find(item => item.id === window.state.selectedId);
    const newName = document.getElementById('edit-name').value.trim();
    if (v && newName) {
        v.name = newName;
        saveState();
        renderAll();
        alert('닉네임이 변경되었습니다.');
    }
}

function adjustDrawerMinutes(diffMin) {
    const h = parseInt(document.getElementById('edit-h').value) || 0;
    const m = parseInt(document.getElementById('edit-m').value) || 0;
    const s = parseInt(document.getElementById('edit-s').value) || 0;
    const nextTotal = Math.max(0, (h * 3600 + m * 60 + s) + (diffMin * 60));

    document.getElementById('edit-h').value = Math.floor(nextTotal / 3600);
    document.getElementById('edit-m').value = Math.floor((nextTotal % 3600) / 60);
    document.getElementById('edit-s').value = nextTotal % 60;
}

function saveEditedTime() {
    if (!window.state.isAdmin) return;
    const v = window.state.viewers.find(item => item.id === window.state.selectedId);
    if (!v) return;

    const h = Math.max(0, parseInt(document.getElementById('edit-h').value) || 0);
    const m = Math.max(0, parseInt(document.getElementById('edit-m').value) || 0);
    const s = Math.max(0, parseInt(document.getElementById('edit-s').value) || 0);
    const newTotal = h * 3600 + m * 60 + s;

    v.remainingSeconds = newTotal;
    if (v.isRunning) v.startedAt = Date.now();
    v.logs.unshift(`${nowStr()} | 남은 시간 수동 조정 (${formatHMS(newTotal)})`);

    saveState();
    renderAll();
    openDrawer(v.id);
}

function handleAuthClick() {
    if (window.state.isAdmin) {
        window.state.isAdmin = false;
        localStorage.removeItem(ADMIN_STORAGE_KEY);
        if (window.state.activeTab === 'squad') {
            switchMainTab('home');
        }
        renderAll();
    } else {
        document.getElementById('login-modal').classList.add('open');
        setTimeout(() => document.getElementById('admin-pw-input').focus(), 50);
    }
}

function submitLogin() {
    const pw = document.getElementById('admin-pw-input').value;
    if (pw === ADMIN_PW) {
        window.state.isAdmin = true;
        localStorage.setItem(ADMIN_STORAGE_KEY, '1');
        document.getElementById('admin-pw-input').value = '';
        closeModal('login-modal');
        renderAll();
    } else {
        alert('비밀번호가 일치하지 않습니다.');
    }
}

function updateAdminUI() {
    const authBtn = document.getElementById('auth-btn');
    const quickBar = document.getElementById('quick-add-bar');

    authBtn.textContent = window.state.isAdmin ? '🔓 로그아웃' : '🔐 관리자 로그인';
    quickBar.style.display = window.state.isAdmin ? 'flex' : 'none';

    document.querySelectorAll('.admin-only-block').forEach(el => {
        el.style.display = window.state.isAdmin ? 'block' : 'none';
    });

    document.querySelectorAll('.admin-only').forEach(el => {
        el.style.display = window.state.isAdmin ? '' : 'none';
    });
}

function toggleTheme() {
    const html = document.documentElement;
    const isDark = html.getAttribute('data-theme') === 'dark';
    html.setAttribute('data-theme', isDark ? 'light' : 'dark');
    document.getElementById('theme-btn').textContent = isDark ? '🌙 다크' : '☀️ 라이트';
}

function toggleObsMode() {
    window.state.obsMode = !window.state.obsMode;
    document.body.classList.toggle('obs-mode', window.state.obsMode);
    const btn = document.getElementById('obs-toggle-btn');
    btn.classList.toggle('active', window.state.obsMode);
    btn.textContent = window.state.obsMode ? '📋 전체 관리 뷰' : '📺 송출 뷰';
    renderSquad();
}

function openBackupModal() { document.getElementById('backup-modal').classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

function openMemoModal(id) {
    if (!window.state.isAdmin) return alert('관리자 로그인 후 메모를 관리할 수 있습니다.');
    const v = window.state.viewers.find(item => item.id === id);
    if (!v) return;

    window.state.memoTargetId = id;
    document.getElementById('memo-modal-title').textContent = `📝 ${v.name}님 메모`;
    document.getElementById('viewer-memo-input').value = v.memo || '';
    document.getElementById('memo-modal').classList.add('open');
    setTimeout(() => document.getElementById('viewer-memo-input').focus(), 50);
}

function saveViewerMemo() {
    if (!window.state.isAdmin) return;
    const v = window.state.viewers.find(item => item.id === window.state.memoTargetId);
    if (!v) return;

    v.memo = document.getElementById('viewer-memo-input').value.trim();
    window.state.memoTargetId = null;
    closeModal('memo-modal');
    saveState();
    renderRoster();
}

function clearViewerMemo() {
    document.getElementById('viewer-memo-input').value = '';
    document.getElementById('viewer-memo-input').focus();
}

function importJsonFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            const data = JSON.parse(ev.target.result);
            if (Array.isArray(data.timers)) {
                window.state.viewers = migrateLegacyTimers(data.timers);
            } else if (Array.isArray(data.viewers)) {
                window.state.viewers = data.viewers;
            } else {
                return alert('올바른 백업 JSON 형식이 아닙니다.');
            }
            saveState();
            renderAll();
            closeModal('backup-modal');
            alert(`총 ${window.state.viewers.length}명의 시청자 데이터를 불러왔습니다!`);
        } catch (err) {
            alert('파일 읽기 오류: ' + err.message);
        }
    };
    reader.readAsText(file);
}

function exportJsonFile() {
    const blob = new Blob([JSON.stringify({ version: '3.0', viewers: window.state.viewers }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ttorong-squad-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
}

function nowStr() {
    const d = new Date();
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = String(str ?? '');
    return div.innerHTML;
}

loadInitialData();
renderAll();
startIntroSequence();