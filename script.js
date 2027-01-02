// 상태 변수
const state = {
    instrument: 'guitar',
    root: 'C',
    type: 'major',
    capo: 0,
    lefty: false,
    showNotes: true,
    currentPosition: 0
};

// DOM 요소
const fretLinesGroup = document.getElementById('fret-lines');
const stringsGroup = document.getElementById('strings');
const fingerGroup = document.getElementById('finger-positions');
const fretNumGroup = document.getElementById('fret-numbers');
const fretMarkersGroup = document.getElementById('fret-markers');
const nutElement = document.getElementById('nut');
const chordNameDisplay = document.getElementById('chord-name-display');
const chordNotesDisplay = document.getElementById('chord-notes');
const chordSoundingDisplay = document.getElementById('chord-sounding');
const capoMinus = document.getElementById('capo-minus');
const capoPlus = document.getElementById('capo-plus');
const capoValue = document.getElementById('capo-value');
const leftyToggle = document.getElementById('lefty-toggle');
const fretboardSvg = document.getElementById('fretboard');
const playBtn = document.getElementById('play-btn');
const prevPosBtn = document.getElementById('prev-pos-btn');
const nextPosBtn = document.getElementById('next-pos-btn');
const positionLabel = document.getElementById('position-label');
const relatedGrid = document.getElementById('related-chords-grid');
const fretboardGlass = document.querySelector('.fretboard-glass');
const themeToggle = document.getElementById('theme-toggle');

let currentChordData = null;
let currentPositions = [];
let audioCtx = null;
let masterBus = null;
let lastStrum = null;

const MAX_CAPO = 12;
const SETTINGS_KEY = 'chordfinder-settings';

// 초기화
document.addEventListener('DOMContentLoaded', () => {
    setupTheme();
    loadSettings();
    setupChoiceButtons();
    setupCapoControls();
    setupPositionNavigation();
    playBtn.addEventListener('click', playChord);
    updateChord();
});

// 마지막으로 쓰던 악기·코드·카포·표시 설정 복원 (잘못된 값은 무시하고 기본값 사용)
function loadSettings() {
    let saved;
    try {
        saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    } catch (e) { /* 저장소를 쓸 수 없거나 값이 깨진 경우 */ }
    if (!saved || typeof saved !== 'object') return;

    if (Object.keys(instrumentData).includes(saved.instrument)) state.instrument = saved.instrument;
    if (noteNames.includes(saved.root)) state.root = saved.root;
    if (Object.keys(chordNotes).includes(saved.type)) state.type = saved.type;
    if (Number.isInteger(saved.capo) && saved.capo >= 0 && saved.capo <= MAX_CAPO) state.capo = saved.capo;
    if (typeof saved.lefty === 'boolean') state.lefty = saved.lefty;
    if (typeof saved.showNotes === 'boolean') state.showNotes = saved.showNotes;
}

function saveSettings() {
    const { instrument, root, type, capo, lefty, showNotes } = state;
    try {
        localStorage.setItem(SETTINGS_KEY,
            JSON.stringify({ instrument, root, type, capo, lefty, showNotes }));
    } catch (e) { /* 저장 불가 시 무시 */ }
}

// 테마 설정 (자동 → 라이트 → 다크 순환, 선택값 저장)
function setupTheme() {
    const THEME_KEY = 'theme';
    const order = ['auto', 'light', 'dark'];
    const icon = {
        auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/></svg>',
        light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>',
        dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>'
    };
    const name = { auto: '자동', light: '라이트', dark: '다크' };
    const media = window.matchMedia
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    let pref;
    try {
        pref = localStorage.getItem(THEME_KEY) || 'auto';
    } catch (e) {
        pref = 'auto';
    }
    if (!order.includes(pref)) pref = 'auto';

    function resolve(p) {
        if (p === 'light' || p === 'dark') return p;
        return media && media.matches ? 'dark' : 'light';
    }

    function apply() {
        document.documentElement.setAttribute('data-theme', resolve(pref));
        if (themeToggle) {
            themeToggle.innerHTML = icon[pref];
            themeToggle.title = `테마: ${name[pref]}`;
            themeToggle.setAttribute('aria-label', `테마 전환 (현재: ${name[pref]})`);
        }
    }

    apply();

    if (themeToggle) {
        themeToggle.addEventListener('click', () => {
            pref = order[(order.indexOf(pref) + 1) % order.length];
            try {
                localStorage.setItem(THEME_KEY, pref);
            } catch (e) { /* 저장 불가 시 무시 */ }
            apply();
        });
    }

    // 자동 모드일 때 OS 테마 변경을 실시간 반영
    if (media) {
        const onChange = () => { if (pref === 'auto') apply(); };
        if (media.addEventListener) media.addEventListener('change', onChange);
        else if (media.addListener) media.addListener(onChange);
    }
}

// 악기·루트음·코드 타입·표시 방식·왼손잡이 버튼 설정
function setupChoiceButtons() {
    onClickAll('.tab-btn', btn => selectChord({ instrument: btn.dataset.instrument }));
    onClickAll('.root-btn', btn => selectChord({ root: btn.dataset.root }));
    onClickAll('.type-btn', btn => selectChord({ type: btn.dataset.type }));
    onClickAll('.label-btn', btn => {
        state.showNotes = btn.dataset.labels === 'notes';
        updateChord();
    });
    leftyToggle.addEventListener('click', () => {
        state.lefty = !state.lefty;
        updateChord();
    });
}

function onClickAll(selector, handler) {
    document.querySelectorAll(selector).forEach(btn => {
        btn.addEventListener('click', () => handler(btn));
    });
}

// 다른 코드를 고르면 첫 포지션부터 표시
function selectChord(changes) {
    Object.assign(state, changes);
    state.currentPosition = 0;
    updateChord();
}

// 카포 컨트롤 설정
function setupCapoControls() {
    const changeCapo = (step) => {
        const next = state.capo + step;
        if (next < 0 || next > MAX_CAPO) return;
        state.capo = next;
        updateChord();
    };
    capoMinus.addEventListener('click', () => changeCapo(-1));
    capoPlus.addEventListener('click', () => changeCapo(1));
}

// 모든 버튼의 선택 표시를 현재 상태에 맞춤
function syncControls() {
    const sync = (selector, isActive) => {
        document.querySelectorAll(selector).forEach(btn => setPressed(btn, isActive(btn)));
    };
    sync('.tab-btn', btn => btn.dataset.instrument === state.instrument);
    sync('.root-btn', btn => btn.dataset.root === state.root);
    sync('.type-btn', btn => btn.dataset.type === state.type);
    sync('.label-btn', btn => (btn.dataset.labels === 'notes') === state.showNotes);
    setPressed(leftyToggle, state.lefty);
    fretboardGlass.classList.toggle('lefty', state.lefty);

    capoValue.textContent = state.capo;
    // disabled로 바꾸면 키보드 포커스를 잃으므로 aria-disabled로 한계만 표시
    capoMinus.setAttribute('aria-disabled', String(state.capo === 0));
    capoPlus.setAttribute('aria-disabled', String(state.capo === MAX_CAPO));
}

function setPressed(btn, isActive) {
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
}

// 포지션 네비게이션 설정 (마지막 다음은 처음으로 순환)
function setupPositionNavigation() {
    const move = (step) => {
        const total = currentPositions.length;
        if (total < 2) return;
        state.currentPosition = (state.currentPosition + step + total) % total;
        updateChord();
    };
    prevPosBtn.addEventListener('click', () => move(-1));
    nextPosBtn.addEventListener('click', () => move(1));
}

// 코드 업데이트
function updateChord() {
    const { instrument, root, type } = state;

    syncControls();
    saveSettings();

    const instConfig = instrumentData[instrument];
    const chordData = instConfig.chords[root] && instConfig.chords[root][type];

    if (!chordData || chordData.length === 0) {
        chordNameDisplay.textContent = `${root} ${formatTypeName(type)}`;
        updateSoundingInfo(root, formatTypeName(type));
        chordNotesDisplay.textContent = '데이터 준비중';
        clearBoard();
        currentChordData = null;
        currentPositions = [];
        updatePositionNav();
        // 이전 코드 기준의 관련 코드가 남지 않도록 현재 선택으로 갱신
        updateRelatedChords();
        return;
    }

    currentPositions = chordData;
    
    // 포지션 범위 체크
    if (state.currentPosition >= currentPositions.length) {
        state.currentPosition = 0;
    }

    currentChordData = currentPositions[state.currentPosition];

    // 코드명 표시 (카포 적용 시 실제 울리는 코드도 옆에 표시)
    const typeName = formatTypeName(type);
    chordNameDisplay.textContent = `${root} ${typeName}`;
    updateSoundingInfo(root, typeName);

    // 구성음 표시 (카포 적용 시 실제 울리는 구성음도 표시)
    const notes = getChordNoteNames(root, type);
    let notesText = notes.join(' ');
    if (state.capo > 0) {
        const soundingNotes = notes.map(n => noteNames[(noteNames.indexOf(n) + state.capo) % 12]);
        notesText += ` → ${soundingNotes.join(' ')}`;
    }
    chordNotesDisplay.textContent = notesText;

    // 프렛보드 그리기
    clearBoard();
    drawBoard(instrument, instConfig, currentChordData);
    // 화면을 볼 수 없는 사용자를 위해 줄 순서대로 프렛을 읽어 줌
    const fretText = currentChordData.frets.map(f => f === -1 ? '뮤트' : f === 0 ? '개방' : `${f}프렛`);
    fretboardSvg.setAttribute('aria-label', `${root} ${typeName} 운지, 낮은 줄부터: ${fretText.join(', ')}`);

    // 포지션 네비게이션 업데이트
    updatePositionNav();

    // 관련 코드 업데이트
    updateRelatedChords();
}

// 카포 사용 시 실제로 울리는 코드 안내 (카포 0이면 숨김)
function updateSoundingInfo(root, typeName) {
    if (state.capo > 0) {
        const soundingRoot = noteNames[(noteNames.indexOf(root) + state.capo) % 12];
        chordSoundingDisplay.textContent = `실음 ${soundingRoot} ${typeName}`;
        chordSoundingDisplay.hidden = false;
    } else {
        chordSoundingDisplay.textContent = '';
        chordSoundingDisplay.hidden = true;
    }
}

// 포지션 네비게이션 UI 업데이트
function updatePositionNav() {
    const total = currentPositions.length;
    const current = total === 0 ? 0 : state.currentPosition + 1;

    positionLabel.textContent = `포지션 ${current}/${total}`;

    // 포지션이 하나뿐이면 누를 일이 없는 화살표를 숨김 (자리는 유지)
    prevPosBtn.classList.toggle('is-hidden', total < 2);
    nextPosBtn.classList.toggle('is-hidden', total < 2);
}

// 코드 타입명 포맷
function formatTypeName(type) {
    const typeNames = {
        'major': 'Major', 'minor': 'minor', '7': '7', 'm7': 'm7',
        'maj7': 'Maj7', 'sus2': 'sus2', 'sus4': 'sus4',
        'dim': 'dim', 'aug': 'aug', 'add9': 'add9', '6': '6', '9': '9'
    };
    return typeNames[type] || type;
}

// 프렛보드 그리기
function drawBoard(instrument, instConfig, data) {
    const stringCount = instConfig.strings;
    const startX = instrument === 'guitar' ? 50 : 82;
    const nutWidth = (stringCount - 1) * 32;

    nutElement.setAttribute("x", startX);
    nutElement.setAttribute("width", nutWidth);

    // 프렛 라인
    for (let i = 0; i < 6; i++) {
        const y = 30 + (i * 40);
        createSVG('line', { 
            x1: startX, y1: y, 
            x2: startX + nutWidth, y2: y, 
            class: 'fret' 
        }, fretLinesGroup);
    }

    // 줄
    for (let i = 0; i < stringCount; i++) {
        const x = startX + (i * 32);
        const thickness = instrument === 'guitar' 
            ? 2.5 - (i * 0.3) 
            : 2;
        createSVG('line', { 
            x1: x, y1: 30, 
            x2: x, y2: 230, 
            class: 'string',
            'stroke-width': thickness
        }, stringsGroup);
    }

    // 시작 프렛 계산
    const activeFrets = data.frets.filter(f => f > 0);
    const maxFret = activeFrets.length > 0 ? Math.max(...activeFrets) : 1;
    // 5프렛 창 안에 가장 높은 프렛이 항상 들어오도록 시작 위치를 정함
    const startFret = Math.max(1, maxFret - 4);

    // 너트 표시
    nutElement.setAttribute("visibility", startFret === 1 ? "visible" : "hidden");

    // 프렛 마커
    const markerFrets = [3, 5, 7, 9, 12, 15, 17, 19, 21];
    markerFrets.forEach(fret => {
        const relativeFret = fret - startFret + 1;
        if (relativeFret >= 1 && relativeFret <= 5) {
            const y = 30 + (relativeFret * 40) - 20;
            const centerX = startX + nutWidth / 2;
            
            if (fret === 12) {
                // 12프렛은 더블 마커
                createSVG('circle', {
                    cx: centerX - 20, cy: y, r: 4, class: 'fret-marker'
                }, fretMarkersGroup);
                createSVG('circle', {
                    cx: centerX + 20, cy: y, r: 4, class: 'fret-marker'
                }, fretMarkersGroup);
            } else {
                createSVG('circle', {
                    cx: centerX, cy: y, r: 4, class: 'fret-marker'
                }, fretMarkersGroup);
            }
        }
    });

    // 프렛 번호
    for (let i = 0; i < 5; i++) {
        const num = startFret + i;
        createSVG('text', {
            x: startX - 20, y: 50 + (i * 40),
            class: 'fret-num',
            'text-anchor': 'middle',
            'dominant-baseline': 'middle'
        }, fretNumGroup).textContent = num;
    }

    // 튜닝 기준 음이름
    const tuning = instConfig.tuning;

    // 점에 표시되는 음이름은 카포가 반영된 실음이므로 루트 강조도 실음 루트와 비교
    const soundingRoot = noteNames[(noteNames.indexOf(state.root) + state.capo) % 12];

    // 손가락 위치
    data.frets.forEach((fret, idx) => {
        if (idx >= stringCount) return;
        const finger = data.fingers[idx];
        const x = startX + (idx * 32);

        // 실제 음 계산 (카포 고려)
        const stringNote = tuning[idx];
        const noteIndex = noteNames.indexOf(stringNote);
        const actualFret = fret === -1 ? -1 : fret + state.capo;
        const playedNoteIndex = fret === -1 ? -1 : (noteIndex + actualFret) % 12;
        const playedNote = fret === -1 ? '' : noteNames[playedNoteIndex];

        if (fret === -1) {
            // 뮤트
            const t = createSVG('text', { 
                x: x, y: 15, 
                'text-anchor': 'middle', 
                class: 'finger-text' 
            }, fingerGroup);
            t.textContent = 'X';
        } else if (fret === 0) {
            // 개방현
            drawCircle(x, 15, false, '', playedNote, playedNote === soundingRoot);
        } else {
            // 프렛 누름
            const relativeFret = fret - startFret + 1;
            if (relativeFret >= 1 && relativeFret <= 5) {
                const y = 30 + (relativeFret * 40) - 20;

                drawCircle(x, y, true, finger, playedNote, playedNote === soundingRoot);
            }
        }
    });
}

// 원 그리기 (손가락 위치)
function drawCircle(x, y, isFilled, fingerNum, noteName, isRoot = false) {
    const group = createSVG('g', {}, fingerGroup);

    if (isFilled) {
        createSVG('circle', {
            cx: x, cy: y, r: 13,
            class: isRoot ? 'finger-dot root' : 'finger-dot filled'
        }, group);

        if (state.showNotes && noteName) {
            const text = createSVG('text', {
                x: x, y: y + 4,
                'text-anchor': 'middle',
                class: 'note-name-text'
            }, group);
            text.textContent = noteName;
        } else if (fingerNum > 0) {
            const text = createSVG('text', {
                x: x, y: y + 4,
                'text-anchor': 'middle',
                class: 'finger-num-text'
            }, group);
            text.textContent = fingerNum;
        }
    } else {
        // 개방현
        createSVG('circle', {
            cx: x, cy: y, r: 10,
            class: isRoot ? 'finger-dot open root' : 'finger-dot open'
        }, group);

        if (state.showNotes && noteName) {
            const text = createSVG('text', {
                x: x, y: y + 3.5,
                'text-anchor': 'middle',
                class: isRoot ? 'note-name-text open root' : 'note-name-text open'
            }, group);
            text.textContent = noteName;
        }
    }
}

// 관련 코드 업데이트
function updateRelatedChords() {
    relatedGrid.innerHTML = '';

    getRelatedChords(state.root, state.type).forEach((rel, index) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'related-chord-btn';
        btn.innerHTML = `${rel.root}${rel.suffix}<span class="chord-label">${rel.label}</span>`;
        btn.addEventListener('click', () => {
            selectChord({ root: rel.root, type: rel.type });
            // 목록이 새로 그려지므로 키보드 포커스를 같은 자리에 되돌림
            const buttons = relatedGrid.children;
            buttons[Math.min(index, buttons.length - 1)].focus({ preventScroll: true });
        });
        relatedGrid.appendChild(btn);
    });
}

// 관련 코드 계산
function getRelatedChords(root, type) {
    const rootIndex = noteNames.indexOf(root);
    const related = [];

    // 평행조 (메이저 ↔ 마이너)
    if (type === 'major') {
        const minorRoot = noteNames[(rootIndex + 9) % 12]; // 단3도 아래 = 관계 단조
        related.push({ root: minorRoot, type: 'minor', suffix: 'm', label: '관계단조' });
    } else if (type === 'minor') {
        const majorRoot = noteNames[(rootIndex + 3) % 12]; // 단3도 위 = 관계 장조
        related.push({ root: majorRoot, type: 'major', suffix: '', label: '관계장조' });
    }

    // 같은 루트의 다른 코드
    if (type === 'major') {
        related.push({ root, type: '7', suffix: '7', label: '도미넌트7' });
        related.push({ root, type: 'maj7', suffix: 'M7', label: '메이저7' });
    } else if (type === 'minor') {
        related.push({ root, type: 'm7', suffix: 'm7', label: '마이너7' });
    }

    // 4도/5도 관계
    const fourthRoot = noteNames[(rootIndex + 5) % 12];
    const fifthRoot = noteNames[(rootIndex + 7) % 12];
    
    related.push({ root: fourthRoot, type: type === 'minor' ? 'minor' : 'major', 
                   suffix: type === 'minor' ? 'm' : '', label: '4도' });
    related.push({ root: fifthRoot, type: type === 'minor' ? 'minor' : 'major', 
                   suffix: type === 'minor' ? 'm' : '', label: '5도' });

    return related;
}

// 코드 재생
function playChord() {
    if (!currentChordData) return;
    
    if (!audioCtx) {
        try {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        } catch (e) {
            console.error('AudioContext를 초기화할 수 없습니다:', e);
            playBtn.disabled = true;
            return;
        }
    }
    // 버튼 애니메이션
    playBtn.style.transform = 'scale(0.95)';
    setTimeout(() => playBtn.style.transform = '', 100);

    const strum = () => {
        // resume() 대기 중 코드가 바뀌어 데이터가 사라졌을 수 있으므로 재확인
        if (!currentChordData) return;
        const instrument = state.instrument;
        const instConfig = instrumentData[instrument];
        const baseFreqs = instConfig.tuningFreq;
        const frets = currentChordData.frets;
        let delay = 0;

        // 이전 스트럼의 여운을 빠르게 줄여 코드끼리 소리가 섞이지 않게 함
        const now = audioCtx.currentTime;
        if (lastStrum) lastStrum.gain.setTargetAtTime(0, now, 0.03);
        const strumGain = audioCtx.createGain();
        strumGain.connect(getMasterBus());
        lastStrum = strumGain;

        frets.forEach((fret, index) => {
            if (fret !== -1) {
                const actualFret = fret + state.capo;
                const frequency = baseFreqs[index] * Math.pow(2, actualFret / 12);
                playTone(frequency, now + delay, strumGain);
                delay += 0.04;
            }
        });
    };

    // suspended(또는 iOS 통화 등으로 인한 interrupted) 상태에서는 오디오 시계가
    // 멈춰 있어 resume 완료 후 예약해야 스트럼이 정확하고 소리도 남
    if (audioCtx.state !== 'running') {
        audioCtx.resume().then(strum).catch(e => {
            console.error('AudioContext를 재개할 수 없습니다:', e);
        });
    } else {
        strum();
    }
}

// 톤 재생
function playTone(freq, startTime, output) {
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    const filter = audioCtx.createBiquadFilter();

    // 기타/우쿨렐레 소리 시뮬레이션
    osc.type = 'triangle';
    osc.frequency.value = freq;

    filter.type = 'lowpass';
    filter.frequency.value = 2000;
    filter.Q.value = 1;

    gainNode.gain.setValueAtTime(0, startTime);
    gainNode.gain.linearRampToValueAtTime(0.35, startTime + 0.02);
    gainNode.gain.exponentialRampToValueAtTime(0.15, startTime + 0.3);
    gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + 2);

    osc.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(output);

    osc.start(startTime);
    osc.stop(startTime + 2);
}

// 모든 음이 거쳐 가는 출력단: 여러 줄이 겹치거나 버튼을 연타해도 합산 음량이
// 1.0을 넘어 소리가 찢어지지(클리핑) 않도록 살짝 낮춘 뒤 리미터로 막음
function getMasterBus() {
    if (!masterBus || masterBus.context !== audioCtx) {
        const limiter = audioCtx.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.2;
        limiter.connect(audioCtx.destination);

        const gain = audioCtx.createGain();
        gain.gain.value = 0.8;
        gain.connect(limiter);

        masterBus = { context: audioCtx, input: gain };
    }
    return masterBus.input;
}

// 보드 초기화
function clearBoard() {
    fretLinesGroup.innerHTML = '';
    stringsGroup.innerHTML = '';
    fingerGroup.innerHTML = '';
    fretNumGroup.innerHTML = '';
    fretMarkersGroup.innerHTML = '';
}

// SVG 요소 생성
function createSVG(type, attributes, parent) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", type);
    for (const key in attributes) {
        el.setAttribute(key, attributes[key]);
    }
    if (parent) parent.appendChild(el);
    return el;
}