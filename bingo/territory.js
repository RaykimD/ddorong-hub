const TERRITORY_STORAGE_KEY = 'ttorong_territory_v1';
const TERRITORY_MY_TEAM_KEY = 'ttorong_territory_my_team';

function createDefaultTerritoryState() {
    return {
        teamCount: 4,
        teams: [
            { name: '1팀', color: '#ffc9c9' },
            { name: '2팀', color: '#ffec99' },
            { name: '3팀', color: '#d3f9d8' },
            { name: '4팀', color: '#d0ebff' }
        ],
        // 0: 미점령, 1~4: 해당 팀 번호
        cells: Array(100).fill(0),
        // true: 치킨 방어칸(다른 팀이 절대 빼앗을 수 없는 잠금 칸)
        chickenLocks: Array(100).fill(false),
        timer: {
            durationSec: 1800, // 기본 30분
            remainSec: 1800,
            isRunning: false,
            endAt: null
        },
        logs: []
    };
}

let territoryState = createDefaultTerritoryState();
let mySelectedTerritoryTeam = Number(localStorage.getItem(TERRITORY_MY_TEAM_KEY) || 1);
let isTerritoryChickenMode = false;
let territoryTickInterval = null;
let territoryWinnerShown = false;

function normalizeTerritoryState(raw) {
    const def = createDefaultTerritoryState();
    const teamCount = Math.min(4, Math.max(2, Number(raw?.teamCount || 4)));
    const cells = Array.isArray(raw?.cells) && raw.cells.length === 100
        ? raw.cells.map(v => Number(v) || 0)
        : Array(100).fill(0);
    const chickenLocks = Array.isArray(raw?.chickenLocks) && raw.chickenLocks.length === 100
        ? raw.chickenLocks.map((v, i) => Boolean(v) && cells[i] >= 1 && cells[i] <= teamCount)
        : Array(100).fill(false);

    return {
        ...def,
        ...raw,
        teamCount,
        teams: Array.isArray(raw?.teams) && raw.teams.length === 4 ? raw.teams : def.teams,
        cells,
        chickenLocks,
        timer: { ...def.timer, ...(raw?.timer || {}) },
        logs: Array.isArray(raw?.logs) ? raw.logs : []
    };
}

function initTerritory() {
    const saved = localStorage.getItem(TERRITORY_STORAGE_KEY);
    if (saved) {
        try {
            territoryState = normalizeTerritoryState(JSON.parse(saved));
        } catch (e) {}
    }

    if (mySelectedTerritoryTeam < 1 || mySelectedTerritoryTeam > territoryState.teamCount) {
        mySelectedTerritoryTeam = 1;
    }

    if (typeof window.registerCloudSync === 'function') {
        window.registerCloudSync('mission_territory', (remote) => {
            const wasRunning = territoryState.timer && territoryState.timer.isRunning;
            territoryState = normalizeTerritoryState(remote);

            if (mySelectedTerritoryTeam > territoryState.teamCount) {
                mySelectedTerritoryTeam = 1;
                localStorage.setItem(TERRITORY_MY_TEAM_KEY, '1');
            }

            syncTerritoryTimerLoop();
            renderTerritory();

            if (wasRunning && !territoryState.timer.isRunning && territoryState.timer.remainSec === 0) {
                showTerritoryWinnerCelebration();
            }
        });
    }

    syncTerritoryTimerLoop();
    renderTerritory();
}

function saveTerritory() {
    localStorage.setItem(TERRITORY_STORAGE_KEY, JSON.stringify(territoryState));
    if (typeof window.saveCloudState === 'function') {
        window.saveCloudState('mission_territory', territoryState);
    }
}

function selectMyTerritoryTeam(teamNum) {
    mySelectedTerritoryTeam = teamNum;
    localStorage.setItem(TERRITORY_MY_TEAM_KEY, String(teamNum));
    renderTerritory();
}

function toggleTerritoryChickenMode() {
    isTerritoryChickenMode = !isTerritoryChickenMode;
    renderTerritory();
}

function setTerritoryTeamCount(count) {
    if (!window.state.isAdmin) return;
    const nextCount = Math.min(4, Math.max(2, Number(count) || 4));
    territoryState.teamCount = nextCount;
    territoryState.cells = territoryState.cells.map((owner, idx) => {
        if (owner > nextCount) {
            territoryState.chickenLocks[idx] = false;
            return 0;
        }
        return owner;
    });
    if (mySelectedTerritoryTeam > nextCount) {
        mySelectedTerritoryTeam = 1;
        localStorage.setItem(TERRITORY_MY_TEAM_KEY, '1');
    }
    saveTerritory();
    renderTerritory();
}

function updateTerritoryTeamName(idx, name) {
    if (!window.state.isAdmin) return;
    territoryState.teams[idx].name = name;
    saveTerritory();
    renderTerritory();
}

function updateTerritoryTeamColor(idx, hex) {
    if (!window.state.isAdmin) return;
    territoryState.teams[idx].color = hex;
    saveTerritory();
    renderTerritory();
}

function addTerritoryLog(teamNum, text) {
    const d = new Date();
    const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    territoryState.logs.unshift({
        team: teamNum,
        text: `[${timeStr}] ${text}`
    });
    if (territoryState.logs.length > 80) territoryState.logs.length = 80;
}

function handleTerritoryCellClick(idx) {
    const activeTeam = Math.min(territoryState.teamCount, Math.max(1, mySelectedTerritoryTeam || 1));
    const currentOwner = territoryState.cells[idx] || 0;
    const isLocked = Boolean(territoryState.chickenLocks[idx]);
    const cellNum = idx + 1;
    const teamName = territoryState.teams[activeTeam - 1]?.name || `${activeTeam}팀`;

    // 1. 치킨 칸 지정 버튼이 켜져 있을 때
    if (isTerritoryChickenMode) {
        // 이미 우리 팀 치킨 칸을 누른 경우 -> 해제
        if (isLocked && currentOwner === activeTeam) {
            territoryState.chickenLocks[idx] = false;
            territoryState.cells[idx] = 0;
            isTerritoryChickenMode = false;
            addTerritoryLog(0, `${teamName} — ${cellNum}번 🍗 치킨 칸 해제`);
            saveTerritory();
            renderTerritory();
            return;
        }

        // 다른 팀의 치킨 칸인 경우
        if (isLocked && currentOwner !== activeTeam) {
            const ownerName = territoryState.teams[currentOwner - 1]?.name || `${currentOwner}팀`;
            alert(`${cellNum}번 칸은 ${ownerName}의 🍗 치킨 칸입니다.`);
            return;
        }

        // 빈 칸이거나 우리 팀 일반 칸을 치킨 칸으로 지정 (1칸 지정 후 버튼 자동 해제)
        territoryState.cells[idx] = activeTeam;
        territoryState.chickenLocks[idx] = true;
        isTerritoryChickenMode = false;
        addTerritoryLog(activeTeam, `🍗 ${teamName} — ${cellNum}번 치킨 칸 지정!`);
        saveTerritory();
        renderTerritory();
        return;
    }

    // 2. 일반 상태일 때 치킨 칸을 클릭한 경우
    if (isLocked) {
        const ownerName = territoryState.teams[currentOwner - 1]?.name || `${currentOwner}팀`;
        if (currentOwner === activeTeam) {
            // 우리 팀이 다시 누르면 체크 해제 (잘못 눌렀을 때 바로 취소 가능)
            territoryState.chickenLocks[idx] = false;
            territoryState.cells[idx] = 0;
            addTerritoryLog(0, `${teamName} — ${cellNum}번 🍗 치킨 칸 해제`);
            saveTerritory();
            renderTerritory();
        } else {
            // 다른 팀은 절대 못 바꿈
            addTerritoryLog(currentOwner, `🛡️ ${cellNum}번은 ${ownerName}의 🍗 치킨 칸이라 바꿀 수 없습니다.`);
            saveTerritory();
            renderTerritory();
        }
        return;
    }

    // 3. 일반 칸 점령 / 해제 / 뺏기
    if (currentOwner === activeTeam) {
        territoryState.cells[idx] = 0;
        addTerritoryLog(0, `${cellNum}번 칸 체크 해제 (${teamName})`);
    } else if (currentOwner === 0) {
        territoryState.cells[idx] = activeTeam;
        addTerritoryLog(activeTeam, `${teamName} — ${cellNum}번 획득!`);
    } else {
        const prevTeamName = territoryState.teams[currentOwner - 1]?.name || `${currentOwner}팀`;
        territoryState.cells[idx] = activeTeam;
        addTerritoryLog(activeTeam, `${teamName} — ${cellNum}번 뺏기! (${prevTeamName} → ${teamName})`);
    }

    saveTerritory();
    renderTerritory();
}

/* 타이머 제어 */
function setTerritoryMinutes(mins) {
    if (!window.state.isAdmin) return;
    const m = Math.max(1, Math.min(300, Number(mins) || 30));
    territoryState.timer.durationSec = m * 60;
    territoryState.timer.remainSec = m * 60;
    territoryState.timer.isRunning = false;
    territoryState.timer.endAt = null;
    territoryWinnerShown = false;
    syncTerritoryTimerLoop();
    saveTerritory();
    renderTerritory();
}

function toggleTerritoryTimer() {
    if (!window.state.isAdmin) return;
    const t = territoryState.timer;

    if (t.isRunning) {
        const left = t.endAt ? Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000)) : t.remainSec;
        t.remainSec = left;
        t.isRunning = false;
        t.endAt = null;
    } else {
        if (t.remainSec <= 0) t.remainSec = t.durationSec || 1800;
        t.isRunning = true;
        t.endAt = Date.now() + (t.remainSec * 1000);
        territoryWinnerShown = false;
    }

    syncTerritoryTimerLoop();
    saveTerritory();
    renderTerritory();
}

function resetTerritoryTimerOnly() {
    if (!window.state.isAdmin) return;
    const t = territoryState.timer;
    t.remainSec = t.durationSec || 1800;
    t.isRunning = false;
    t.endAt = null;
    territoryWinnerShown = false;
    syncTerritoryTimerLoop();
    saveTerritory();
    renderTerritory();
}

function resetTerritoryAll() {
    if (!window.state.isAdmin) return;
    if (!confirm('땅따먹기 100칸 점령 현황, 치킨 칸, 로그, 타이머를 모두 초기화하시겠습니까?')) return;
    territoryState.cells = Array(100).fill(0);
    territoryState.chickenLocks = Array(100).fill(false);
    territoryState.logs = [];
    territoryState.timer.remainSec = territoryState.timer.durationSec || 1800;
    territoryState.timer.isRunning = false;
    territoryState.timer.endAt = null;
    isTerritoryChickenMode = false;
    territoryWinnerShown = false;
    syncTerritoryTimerLoop();
    saveTerritory();
    renderTerritory();
}

function formatTerritoryClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
}

function syncTerritoryTimerLoop() {
    if (territoryTickInterval) {
        clearInterval(territoryTickInterval);
        territoryTickInterval = null;
    }

    const t = territoryState.timer;
    if (!t || !t.isRunning || !t.endAt) return;

    territoryTickInterval = setInterval(() => {
        const left = Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000));
        t.remainSec = left;

        const clockEl = document.getElementById('territory-clock-display');
        if (clockEl) {
            clockEl.textContent = formatTerritoryClock(left);
            clockEl.style.color = left <= 30 ? '#e11d48' : 'var(--text-primary)';
        }

        if (left <= 0) {
            clearInterval(territoryTickInterval);
            territoryTickInterval = null;
            t.isRunning = false;
            t.endAt = null;
            t.remainSec = 0;

            if (window.state.isAdmin) {
                saveTerritory();
            }
            renderTerritory();
            showTerritoryWinnerCelebration();
        }
    }, 300);
}

function getTerritoryCounts() {
    const counts = [0, 0, 0, 0];
    territoryState.cells.forEach(owner => {
        if (owner >= 1 && owner <= 4) counts[owner - 1] += 1;
    });
    return counts;
}

function showTerritoryWinnerCelebration() {
    if (territoryWinnerShown) return;
    territoryWinnerShown = true;

    const counts = getTerritoryCounts().slice(0, territoryState.teamCount);
    const maxScore = Math.max(...counts);
    const wrap = document.getElementById('territory-board-wrap');

    if (wrap) {
        const old = wrap.querySelector('.bingo-clear-banner');
        if (old) old.remove();

        let titleText = '무승부!';
        if (maxScore > 0) {
            const winners = [];
            counts.forEach((cnt, idx) => {
                if (cnt === maxScore) {
                    winners.push(territoryState.teams[idx]?.name || `${idx + 1}팀`);
                }
            });
            titleText = `🏆 ${winners.join(' & ')} 우승! (${maxScore}칸) 🏆`;
        }

        const banner = document.createElement('div');
        banner.className = 'bingo-clear-banner';
        banner.innerHTML = `
            <div class="bingo-clear-badge" style="font-size:1.35rem;">${escapeHtml(titleText)}</div>
            <div class="bingo-clear-sub">제한 시간이 종료되었습니다!</div>
        `;
        wrap.appendChild(banner);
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

function renderTerritory() {
    const container = document.getElementById('mission-panel-territory');
    if (!container) return;

    const isAdmin = window.state.isAdmin;
    const teamCount = territoryState.teamCount || 4;
    const counts = getTerritoryCounts();
    const totalClaimed = counts.slice(0, teamCount).reduce((a, b) => a + b, 0);
    const t = territoryState.timer;
    const currentRemain = (t.isRunning && t.endAt)
        ? Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000))
        : (t.remainSec ?? 1800);

    // 1. 내 소속 팀 선택 체크판
    const teamCheckCardsHtml = Array.from({ length: teamCount }, (_, i) => {
        const teamNum = i + 1;
        const tm = territoryState.teams[i];
        const isSelected = mySelectedTerritoryTeam === teamNum;
        const lockedCnt = territoryState.chickenLocks.filter((locked, idx) => locked && territoryState.cells[idx] === teamNum).length;

        return `
            <label onclick="selectMyTerritoryTeam(${teamNum})"
                   style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 12px; border-radius:10px; cursor:pointer; background:${tm.color}; color:#111827; font-weight:900; border:3px solid ${isSelected ? '#111827' : 'rgba(0,0,0,0.12)'}; box-shadow:${isSelected ? '0 4px 12px rgba(0,0,0,0.16)' : 'none'}; transition:all 0.15s ease;">
                <span style="display:flex; align-items:center; gap:8px; font-size:0.92rem;">
                    <input type="checkbox" ${isSelected ? 'checked' : ''} onclick="event.stopPropagation(); selectMyTerritoryTeam(${teamNum});" style="width:17px; height:17px; accent-color:#111827; cursor:pointer;">
                    <span>${escapeHtml(tm.name)}</span>
                </span>
                <span style="display:flex; align-items:center; gap:4px; font-size:0.78rem; background:rgba(255,255,255,0.8); padding:2px 8px; border-radius:999px;">
                    ${lockedCnt > 0 ? `<span>🍗${lockedCnt} ·</span>` : ''}
                    <span>${counts[i]}칸</span>
                </span>
            </label>
        `;
    }).join('');

    // 2. 상단 팀별 칸 수 스코어 헤더
    const topScoreHeadersHtml = Array.from({ length: teamCount }, (_, i) => {
        const tm = territoryState.teams[i];
        return `
            <div style="background:${tm.color}; color:#111827; border:2px solid #111827; border-radius:8px; padding:8px 6px; text-align:center; display:flex; flex-direction:column; justify-content:center; gap:2px;">
                <div style="font-size:0.76rem; font-weight:800; opacity:0.85;">${escapeHtml(tm.name)}</div>
                <div style="font-size:1.35rem; font-weight:900; line-height:1.1;">${counts[i]}칸</div>
            </div>
        `;
    }).join('');

    // 3. 10x10 100칸 그리드
    const cellsHtml = Array.from({ length: 100 }, (_, i) => {
        const num = i + 1;
        const owner = territoryState.cells[i] || 0;
        const isLocked = Boolean(territoryState.chickenLocks[i]) && owner >= 1 && owner <= teamCount;
        const ownerTeam = (owner >= 1 && owner <= teamCount) ? territoryState.teams[owner - 1] : null;

        let cellStyle = '';
        if (ownerTeam && isLocked) {
            cellStyle = `background-color:${ownerTeam.color}; color:#111827; border:2.5px solid #d97706; box-shadow:inset 0 0 0 1.5px #fef3c7, 0 2px 6px rgba(217,119,6,0.28);`;
        } else if (ownerTeam) {
            cellStyle = `background-color:${ownerTeam.color}; color:#111827; border:1.5px solid #111827;`;
        } else {
            cellStyle = `background-color:var(--bg-card, #ffffff); color:var(--text-primary); border:1.5px solid var(--border-strong, #cbd5e1);`;
        }

        const titleText = isLocked
            ? `🍗 ${ownerTeam.name} 치킨 칸 (우리 팀 클릭 시 해제 가능)`
            : (ownerTeam ? `${ownerTeam.name} 점령 중` : '미점령 (클릭 시 내 팀으로 체크)');

        return `
            <div onclick="handleTerritoryCellClick(${i})"
                 title="${titleText}"
                 style="${cellStyle} position:relative; aspect-ratio:1/1; display:flex; align-items:center; justify-content:center; font-size:1.08rem; font-weight:900; border-radius:6px; cursor:pointer; user-select:none; transition:transform 0.08s ease, background-color 0.15s ease;">
                <span>${num}</span>
                ${isLocked ? `
                    <span style="position:absolute; top:1px; right:2px; font-size:0.68rem; line-height:1; filter:drop-shadow(0 1px 1px rgba(0,0,0,0.25));">🍗</span>
                ` : ''}
            </div>
        `;
    }).join('');

    // 4. 점령 로그
    const logsHtml = territoryState.logs.length > 0
        ? territoryState.logs.map(l => {
            const tm = (l.team >= 1 && l.team <= teamCount) ? territoryState.teams[l.team - 1] : null;
            const dot = tm ? `<span style="display:inline-block; width:9px; height:9px; border-radius:50%; background:${tm.color}; border:1px solid #111827; margin-right:5px;"></span>` : '';
            return `<div class="bomb-log-item">${dot}${escapeHtml(l.text)}</div>`;
        }).join('')
        : `<div class="bomb-log-empty">팀 선택 후 번호를 클릭하면 점령 기록이 표시됩니다.</div>`;

    container.innerHTML = `
        ${isAdmin ? `
            <section class="panel bingo-controls topbar-hide-obs" style="margin-bottom:14px;">
                <div class="bingo-control-row">
                    <div class="control-unit">
                        <label>참여 팀 수</label>
                        <select class="clean-select" onchange="setTerritoryTeamCount(this.value)">
                            <option value="2" ${teamCount === 2 ? 'selected' : ''}>2팀</option>
                            <option value="3" ${teamCount === 3 ? 'selected' : ''}>3팀</option>
                            <option value="4" ${teamCount === 4 ? 'selected' : ''}>4팀</option>
                        </select>
                    </div>

                    <div class="control-divider"></div>

                    <div class="control-unit">
                        <label>팀 이름 및 색상 설정</label>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            ${Array.from({ length: teamCount }, (_, i) => {
                                const tm = territoryState.teams[i];
                                return `
                                    <div style="display:inline-flex; align-items:center; gap:4px; background:${tm.color}; padding:3px 7px; border-radius:8px; border:1px solid rgba(0,0,0,0.2);">
                                        <input type="text" value="${escapeHtml(tm.name)}" onchange="updateTerritoryTeamName(${i}, this.value)" style="width:58px; border:none; background:rgba(255,255,255,0.75); border-radius:4px; padding:2px 5px; font-size:0.78rem; font-weight:800; color:#111827;">
                                        <input type="color" value="${tm.color}" onchange="updateTerritoryTeamColor(${i}, this.value)" style="width:22px; height:22px; border:none; padding:0; background:transparent; cursor:pointer;" title="팀 색상 변경">
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>

                    <div class="control-divider"></div>

                    <div class="control-unit">
                        <label>제한 시간(분) & 전체 제어</label>
                        <div class="btn-group">
                            <input type="number" min="1" max="300" value="${Math.round((t.durationSec || 1800) / 60)}" onchange="setTerritoryMinutes(this.value)" style="width:58px; text-align:center; padding:4px 6px; border:1px solid var(--border-strong); border-radius:6px; font-weight:800;" title="제한 시간(분)">
                            <button class="btn btn-sm ${t.isRunning ? '' : 'btn-rose'}" onclick="toggleTerritoryTimer()">
                                ${t.isRunning ? '⏸ 일시정지' : '▶ 타이머 시작'}
                            </button>
                            <button class="btn btn-sm" onclick="resetTerritoryTimerOnly()">⏱ 시간 리셋</button>
                            <button class="btn btn-sm" style="color:var(--pubg-red); border-color:rgba(220,38,38,0.3);" onclick="resetTerritoryAll()">🔄 판 전체 초기화</button>
                        </div>
                    </div>
                </div>
            </section>
        ` : ''}

        <div class="bomb-layout">
            <!-- 좌측: 타이머 + 내 팀 선택 체크판 + 치킨 칸 지정 + 로그 -->
            <aside class="panel bomb-sidebar">
                <div class="bomb-score-box">
                    <div class="bomb-score-label">TIME REMAINING (남은 시간)</div>
                    <div class="bomb-score-num" id="territory-clock-display" style="font-variant-numeric:tabular-nums; color:${currentRemain <= 30 ? '#e11d48' : 'var(--text-primary)'};">
                        ${formatTerritoryClock(currentRemain)}
                    </div>
                    <div class="bomb-score-sub">점령 현황 ${totalClaimed} / 100칸 (남은 ${100 - totalClaimed}칸)</div>
                </div>

                <div style="display:flex; flex-direction:column; gap:7px; margin-bottom:10px;">
                    <div style="font-size:0.78rem; font-weight:900; color:var(--text-secondary);">
                        ✅ 내 소속 팀 체크 (클릭 시 해당 색으로 칠해짐)
                    </div>
                    ${teamCheckCardsHtml}
                </div>

                <!-- 치킨 칸 지정 버튼 -->
                <div style="margin-bottom:12px;">
                    <button type="button"
                            onclick="toggleTerritoryChickenMode()"
                            style="width:100%; padding:10px 12px; border-radius:10px; font-weight:900; font-size:0.86rem; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; white-space:nowrap; transition:all 0.15s ease; border:2px solid ${isTerritoryChickenMode ? '#b45309' : 'var(--border-strong)'}; background:${isTerritoryChickenMode ? 'linear-gradient(135deg, #fef08a, #f59e0b)' : 'var(--bg-subtle)'}; color:${isTerritoryChickenMode ? '#111827' : 'var(--text-primary)'}; box-shadow:${isTerritoryChickenMode ? '0 4px 12px rgba(245,158,11,0.35)' : 'none'};">
                        <span>🍗</span>
                        <span>${isTerritoryChickenMode ? '치킨 칸 선택 중 (클릭 시 취소)' : '치킨 칸 지정'}</span>
                    </button>
                    <div style="font-size:0.74rem; color:var(--text-muted); margin-top:6px; line-height:1.45;">
                        치킨 칸은 다른 팀이 뺏을 수 없게 지정합니다.<br>
                        원하는 칸을 선택하세요.
                    </div>
                </div>

                <div class="bomb-log-box">
                    <div class="bomb-log-header">📜 실시간 땅따먹기 로그</div>
                    <div class="bomb-log-list">${logsHtml}</div>
                </div>
            </aside>

            <!-- 우측: 상단 팀별 칸 수 헤더 + 10x10 100칸 보드 -->
            <section class="panel bomb-board-panel" id="territory-board-wrap" style="position:relative;">
                <div style="display:grid; grid-template-columns: 0.9fr repeat(${teamCount}, 1fr); gap:6px; margin-bottom:10px;">
                    <div style="background:var(--bg-subtle); border:2px solid var(--border-strong); border-radius:8px; display:flex; align-items:center; justify-content:center; font-size:0.8rem; font-weight:900; color:var(--text-secondary);">
                        점령 현황
                    </div>
                    ${topScoreHeadersHtml}
                </div>

                <div style="display:grid; grid-template-columns: repeat(10, 1fr); gap:5px; max-width:560px; margin:0 auto;">
                    ${cellsHtml}
                </div>
            </section>
        </div>
    `;
}

initTerritory();