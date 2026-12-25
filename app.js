/* ==========================================================================
   Интерактивная логика квеста «Лабиринты женской прозы: код времени»
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'labyrinths_prose_quest_v1';
  const JOURNAL_KEY = 'labyrinths_prose_results_log_v1';
  const JOURNAL_PASSWORD = '123';
  const DATA = window.QUEST_DATA;

  const defaultState = () => ({
    screen: 'cover', // 'cover' | 'station' | 'results' | 'journal'
    studentName: '',
    studentClass: '',
    currentStationIndex: 0,
    startedAt: null,
    remainingSeconds: DATA.durationMinutes * 60,
    finished: false,
    loggedResult: false,
    answers: {
      s1: {}, // { portraitId: { author: '', bio: '' } }
      s2: {}, // { quoteId: workId }
      s3: {}, // { questionId: text }
      s4: {}, // { detailId: optionId }
      s5: {}  // { statementId: { choice: 'true'|'false'|'', correction: '' } }
    },
    checked: {
      'station-1': false,
      'station-2': false,
      'station-3': false,
      'station-4': false,
      'station-5': false
    },
    scores: {
      'station-1': 0,
      'station-2': 0,
      'station-3': 0,
      'station-4': 0,
      'station-5': 0
    }
  });

  let state = loadState();
  let timerInterval = null;

  // DOM refs
  const els = {
    header: document.getElementById('quest-header'),
    stationTabs: document.getElementById('station-tabs'),
    timerDisplay: document.getElementById('timer-display'),
    timerText: document.getElementById('timer-text'),
    scoreText: document.getElementById('score-text'),
    btnBackHome: document.getElementById('btn-back-home'),

    screenCover: document.getElementById('screen-cover'),
    screenStation: document.getElementById('screen-station'),
    screenResults: document.getElementById('screen-results'),
    screenJournal: document.getElementById('screen-journal'),

    startForm: document.getElementById('start-form'),
    studentName: document.getElementById('student-name'),
    studentClass: document.getElementById('student-class'),
    startError: document.getElementById('start-error'),
    btnResume: document.getElementById('btn-resume'),
    btnOpenJournal: document.getElementById('btn-open-journal'),

    passwordModal: document.getElementById('password-modal'),
    passwordForm: document.getElementById('password-form'),
    journalPassword: document.getElementById('journal-password'),
    passwordError: document.getElementById('password-error'),
    btnCancelPassword: document.getElementById('btn-cancel-password'),

    stationHeader: document.getElementById('station-header'),
    stationBody: document.getElementById('station-body'),
    stationFooter: document.getElementById('station-footer'),
    resultsContent: document.getElementById('results-content'),
    journalContent: document.getElementById('journal-content')
  };

  /* ------------------------------------------------------------------------
     Persistence
     ------------------------------------------------------------------------ */

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed);
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  function loadJournal() {
    try {
      const raw = localStorage.getItem(JOURNAL_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveJournal(entries) {
    try {
      localStorage.setItem(JOURNAL_KEY, JSON.stringify(entries));
    } catch {
      // Ignore storage quota errors
    }
  }

  function appendResultToJournal() {
    if (state.loggedResult) return;
    const total = getTotalScore();
    const gradeInfo = getGradeInfo(total);
    const spentSec = DATA.durationMinutes * 60 - state.remainingSeconds;
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      finishedAt: new Date().toISOString(),
      studentName: state.studentName || 'Без имени',
      studentClass: state.studentClass || '—',
      scores: {
        s1: state.scores['station-1'] || 0,
        s2: state.scores['station-2'] || 0,
        s3: state.scores['station-3'] || 0,
        s4: state.scores['station-4'] || 0,
        s5: state.scores['station-5'] || 0
      },
      total,
      maxScore: DATA.maxScore,
      percent: Math.round((total / DATA.maxScore) * 100),
      grade: gradeInfo.grade,
      spentSeconds: Math.max(0, spentSec)
    };
    const entries = loadJournal();
    entries.unshift(entry);
    saveJournal(entries);
    state.loggedResult = true;

    // Отправка результата в Google Таблицу (если URL указан в data.js)
    sendResultToGoogleSheet(entry);
  }

  function sendResultToGoogleSheet(entry) {
    const url = (DATA.googleScriptUrl || '').trim();
    if (!url) return;
    try {
      fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(entry)
      }).catch(() => {});
    } catch {
      // Ignore network errors — local copy is already saved
    }
  }

  let remoteJournalCache = null;
  let remoteJournalStatus = ''; // '' | 'loading' | 'ok' | 'error'

  function fetchRemoteJournal() {
    const url = (DATA.googleScriptUrl || '').trim();
    if (!url) return;
    remoteJournalStatus = 'loading';
    renderJournal();
    const sep = url.includes('?') ? '&' : '?';
    fetch(`${url}${sep}key=${encodeURIComponent(JOURNAL_PASSWORD)}`)
      .then((res) => res.json())
      .then((json) => {
        if (json && json.ok && Array.isArray(json.entries)) {
          remoteJournalCache = json.entries;
          remoteJournalStatus = 'ok';
        } else {
          remoteJournalStatus = 'error';
        }
        if (state.screen === 'journal') renderJournal();
      })
      .catch(() => {
        remoteJournalStatus = 'error';
        if (state.screen === 'journal') renderJournal();
      });
  }

  /* ------------------------------------------------------------------------
     Scoring Utilities
     ------------------------------------------------------------------------ */

  function normalizeText(str) {
    return (str || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^а-яa-z0-9\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function evaluateStation1() {
    const st = DATA.stations[0];
    let pts = 0;
    const details = {};
    st.portraits.forEach((p) => {
      const ans = state.answers.s1[p.id] || {};
      const authorOk = ans.author === p.correctAuthor;
      const bioOk = ans.bio === p.correctBio;
      const itemPts = (authorOk ? 1 : 0) + (bioOk ? 1 : 0);
      pts += itemPts;
      details[p.id] = { authorOk, bioOk, pts: itemPts };
    });
    return { pts, max: st.maxPoints, details };
  }

  function evaluateStation2() {
    const st = DATA.stations[1];
    let pts = 0;
    const details = {};
    st.quotes.forEach((q) => {
      const ok = state.answers.s2[q.id] === q.correctWork;
      if (ok) pts += 1;
      details[q.id] = { ok };
    });
    return { pts, max: st.maxPoints, details };
  }

  function evaluateStation3() {
    const st = DATA.stations[2];
    let pts = 0;
    const details = {};
    st.questions.forEach((q) => {
      const norm = normalizeText(state.answers.s3[q.id]);
      let matchedGroups = 0;
      if (norm.length >= 4) {
        q.keywordGroups.forEach((group) => {
          const hit = group.some((stem) => norm.includes(normalizeText(stem)));
          if (hit) matchedGroups += 1;
        });
      }
      let qPts = matchedGroups;
      // Give 1 point if student wrote a substantive answer (>35 chars) that didn't hit exact stems
      if (qPts === 0 && norm.length >= 45) {
        qPts = 1;
      }
      pts += qPts;
      details[q.id] = { pts: qPts };
    });
    return { pts, max: st.maxPoints, details };
  }

  function evaluateStation4() {
    const st = DATA.stations[3];
    let pts = 0;
    const details = {};
    st.items.forEach((item) => {
      const ok = state.answers.s4[item.id] === item.correctOption;
      if (ok) pts += 1;
      details[item.id] = { ok };
    });
    return { pts, max: st.maxPoints, details };
  }

  function evaluateStation5() {
    const st = DATA.stations[4];
    let pts = 0;
    const details = {};
    st.statements.forEach((s) => {
      const ans = state.answers.s5[s.id] || { choice: '', correction: '' };
      const expectedChoice = s.isTrue ? 'true' : 'false';
      const choiceOk = ans.choice === expectedChoice;
      let corrOk = false;
      let itemPts = choiceOk ? 1 : 0;

      if (!s.isTrue && choiceOk) {
        const norm = normalizeText(ans.correction);
        if (norm.length >= 6) {
          corrOk = s.keywords.some((stem) => norm.includes(normalizeText(stem)));
          if (corrOk) itemPts += 1;
        }
      }
      pts += itemPts;
      details[s.id] = { choiceOk, corrOk, pts: itemPts, maxPts: s.isTrue ? 1 : 2 };
    });
    return { pts, max: st.maxPoints, details };
  }

  function getStationEffectiveScore(stationId) {
    return state.scores[stationId] || 0;
  }

  function getTotalScore() {
    return DATA.stations.reduce((sum, st) => sum + getStationEffectiveScore(st.id), 0);
  }

  function getGradeInfo(total) {
    return (
      DATA.gradingScale.find((g) => total >= g.min && total <= g.max) ||
      DATA.gradingScale[DATA.gradingScale.length - 1]
    );
  }

  /* ------------------------------------------------------------------------
     Timer
     ------------------------------------------------------------------------ */

  function formatTime(sec) {
    const safe = Math.max(0, sec);
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateTimerUI() {
    els.timerText.textContent = formatTime(state.remainingSeconds);
    els.timerDisplay.classList.toggle('is-low', state.remainingSeconds <= 180);
  }

  function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    if (state.finished) return;
    timerInterval = setInterval(() => {
      if (state.screen !== 'station') return;
      if (state.remainingSeconds > 0) {
        state.remainingSeconds -= 1;
        updateTimerUI();
        if (state.remainingSeconds % 5 === 0) saveState();
      } else {
        clearInterval(timerInterval);
        finishQuest();
      }
    }, 1000);
  }

  /* ------------------------------------------------------------------------
     Navigation & Header Rendering
     ------------------------------------------------------------------------ */

  function renderHeader() {
    const showHeader = state.screen === 'station' || state.screen === 'results';
    els.header.hidden = !showHeader;
    if (!showHeader) return;

    els.scoreText.textContent = `${getTotalScore()} / ${DATA.maxScore}`;
    updateTimerUI();

    els.stationTabs.innerHTML = '';
    DATA.stations.forEach((st, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'station-tab';
      if (state.screen === 'station' && state.currentStationIndex === idx) {
        btn.classList.add('is-active');
      }
      if (state.checked[st.id]) {
        btn.classList.add('is-checked');
      }
      btn.innerHTML = `${st.shortTitle}${state.checked[st.id] ? ' <span class="tab-check" aria-hidden="true">✓</span>' : ''}`;
      btn.addEventListener('click', () => {
        state.screen = 'station';
        state.currentStationIndex = idx;
        saveState();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      els.stationTabs.appendChild(btn);
    });

    // Results tab if finished or all checked
    const allChecked = DATA.stations.every((s) => state.checked[s.id]);
    if (state.finished || allChecked) {
      const resBtn = document.createElement('button');
      resBtn.type = 'button';
      resBtn.className = 'station-tab' + (state.screen === 'results' ? ' is-active' : '');
      resBtn.textContent = 'Итог';
      resBtn.addEventListener('click', () => {
        state.screen = 'results';
        saveState();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      els.stationTabs.appendChild(resBtn);
    }
  }

  /* ------------------------------------------------------------------------
     Cover Screen
     ------------------------------------------------------------------------ */

  function renderCover() {
    els.studentName.value = state.studentName || '';
    els.studentClass.value = state.studentClass || '';
    const hasProgress = Boolean(state.startedAt && !state.finished);
    els.btnResume.hidden = !hasProgress;
  }

  /* ------------------------------------------------------------------------
     Station Rendering
     ------------------------------------------------------------------------ */

  function renderStation() {
    const idx = state.currentStationIndex;
    const st = DATA.stations[idx];
    const isChecked = state.checked[st.id];
    const progressPct = Math.round(((idx + 1) / DATA.stations.length) * 100);

    if (st.bannerImage) {
      els.stationHeader.style.padding = '0';
      els.stationHeader.innerHTML = `
        <div class="station-progress-track" aria-hidden="true">
          <div class="station-progress-fill" style="width:${progressPct}%"></div>
        </div>
        <div class="station-banner-wrap">
          <img class="station-banner-img" src="${st.bannerImage}" alt="${st.bannerAlt || st.title}">
          <div class="station-banner-scrim">
            <div class="station-meta-row">
              <span class="station-number">${st.numberLabel} · ${st.subtitle}</span>
              <div class="station-badges">
                <span class="meta-badge">Ориентир: ${st.timeLabel}</span>
                <span class="meta-badge">Максимум: ${st.maxPoints} ${pluralPoints(st.maxPoints)}</span>
              </div>
            </div>
            <h2 class="station-title">${st.title}</h2>
          </div>
        </div>
        <div class="station-instruction-bar">
          <p class="station-instruction">${st.instruction}</p>
        </div>
      `;
    } else {
      els.stationHeader.style.padding = '';
      els.stationHeader.innerHTML = `
        <div class="station-progress-track" style="position:absolute;top:0;left:0;right:0;" aria-hidden="true">
          <div class="station-progress-fill" style="width:${progressPct}%"></div>
        </div>
        <div class="station-meta-row">
          <span class="station-number">${st.numberLabel} · ${st.subtitle}</span>
          <div class="station-badges">
            <span class="meta-badge">Ориентир: ${st.timeLabel}</span>
            <span class="meta-badge">Максимум: ${st.maxPoints} ${pluralPoints(st.maxPoints)}</span>
          </div>
        </div>
        <h2 class="station-title">${st.title}</h2>
        <p class="station-instruction">${st.instruction}</p>
      `;
    }

    els.stationBody.innerHTML = '';

    if (isChecked) {
      const earned = getStationEffectiveScore(st.id);
      const banner = document.createElement('div');
      banner.className = 'station-feedback-banner' + (earned === st.maxPoints ? ' is-perfect' : '');
      banner.innerHTML = `
        <div>
          <strong>Станция проверена.</strong> Набрано <strong>${earned} из ${st.maxPoints}</strong> ${pluralPoints(st.maxPoints)}.
        </div>
        <span>Эталонные ответы показаны ниже.</span>
      `;
      els.stationBody.appendChild(banner);
    }

    if (st.id === 'station-1') renderStation1Body(st, isChecked);
    if (st.id === 'station-2') renderStation2Body(st, isChecked);
    if (st.id === 'station-3') renderStation3Body(st, isChecked);
    if (st.id === 'station-4') renderStation4Body(st, isChecked);
    if (st.id === 'station-5') renderStation5Body(st, isChecked);

    renderStationFooter(st, idx, isChecked);
  }

  function renderStation1Body(st, isChecked) {
    const evalRes = isChecked ? evaluateStation1() : null;
    const grid = document.createElement('div');
    grid.className = 'dossier-grid';

    const usedBios = new Set(
      Object.values(state.answers.s1)
        .map((v) => v && v.bio)
        .filter(Boolean)
    );

    st.portraits.forEach((p) => {
      const current = state.answers.s1[p.id] || { author: '', bio: '' };
      const card = document.createElement('article');
      card.className = 'dossier-card dossier-dropzone';
      card.dataset.portraitId = p.id;

      if (isChecked) {
        const d = evalRes.details[p.id];
        if (d.pts === 2) card.classList.add('is-correct');
        else if (d.pts === 1) card.classList.add('is-partial');
        else card.classList.add('is-wrong');
      }

      const selectedBioObj = st.bios.find((b) => b.id === current.bio);

      card.innerHTML = `
        <div class="dossier-top">
          <div class="dossier-portrait-wrap">
            <img class="dossier-portrait" src="${p.image}" alt="${p.label}">
          </div>
          <div>
            <span class="dossier-folder-tag">Архивное дело</span>
            <h3 class="dossier-label">${p.label}</h3>
            <div class="bio-select-group">
              <label for="s1-author-${p.id}">Писательница</label>
              <select id="s1-author-${p.id}" class="archival-select" ${isChecked ? 'disabled' : ''}>
                <option value="">Выберите автора…</option>
                ${st.authors
                  .map(
                    (a) =>
                      `<option value="${a.id}" ${current.author === a.id ? 'selected' : ''}>${a.name}</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>
        </div>
        <div class="bio-select-group">
          <label for="s1-bio-${p.id}">Факт биографии и произведения</label>
          <select id="s1-bio-${p.id}" class="archival-select" ${isChecked ? 'disabled' : ''}>
            <option value="">Выберите карточку биографии или перетащите её сюда…</option>
            ${st.bios
              .map(
                (b) =>
                  `<option value="${b.id}" ${current.bio === b.id ? 'selected' : ''}>Карточка ${b.code} — ${b.text.slice(0, 54)}…</option>`
              )
              .join('')}
          </select>
          <div class="bio-preview ${selectedBioObj ? 'is-filled' : ''}">
            ${
              selectedBioObj
                ? `<strong>Карточка ${selectedBioObj.code}.</strong> ${selectedBioObj.text}`
                : 'Перетащите карточку из банка биографий ниже или выберите её в списке.'
            }
          </div>
        </div>
      `;

      if (isChecked) {
        const d = evalRes.details[p.id];
        const correctAuthorName = st.authors.find((a) => a.id === p.correctAuthor).name;
        const correctBioObj = st.bios.find((b) => b.id === p.correctBio);
        const note = document.createElement('div');
        note.className = 'correction-note';
        note.innerHTML =
          d.pts === 2
            ? `Верно (+2 балла): <strong>${correctAuthorName}</strong>, карточка ${correctBioObj.code}.`
            : `Набрано ${d.pts} из 2. Верное соответствие: <strong>${correctAuthorName}</strong> — карточка ${correctBioObj.code}.`;
        card.appendChild(note);
      }

      if (!isChecked) {
        const authorSelect = card.querySelector(`#s1-author-${p.id}`);
        const bioSelect = card.querySelector(`#s1-bio-${p.id}`);

        authorSelect.addEventListener('change', (e) => {
          state.answers.s1[p.id] = Object.assign({}, state.answers.s1[p.id], {
            author: e.target.value
          });
          saveState();
        });

        bioSelect.addEventListener('change', (e) => {
          state.answers.s1[p.id] = Object.assign({}, state.answers.s1[p.id], {
            bio: e.target.value
          });
          saveState();
          renderStation();
        });

        // Drag-and-drop support
        card.addEventListener('dragover', (e) => {
          e.preventDefault();
          card.classList.add('is-dragover');
        });
        card.addEventListener('dragleave', () => {
          card.classList.remove('is-dragover');
        });
        card.addEventListener('drop', (e) => {
          e.preventDefault();
          card.classList.remove('is-dragover');
          const bioId = e.dataTransfer.getData('text/plain');
          if (bioId && st.bios.some((b) => b.id === bioId)) {
            state.answers.s1[p.id] = Object.assign({}, state.answers.s1[p.id], { bio: bioId });
            saveState();
            renderStation();
          }
        });
      }

      grid.appendChild(card);
    });

    els.stationBody.appendChild(grid);

    // Bio reference bank (draggable)
    const bank = document.createElement('div');
    bank.className = 'bio-bank';
    bank.innerHTML = `<h3 class="bio-bank-title">Банк биографических карточек (можно перетаскивать на досье)</h3>`;
    const list = document.createElement('div');
    list.className = 'bio-bank-list';

    st.bios.forEach((b) => {
      const item = document.createElement('div');
      item.className = 'bio-bank-item' + (usedBios.has(b.id) ? ' is-used' : '');
      item.draggable = !isChecked;
      item.innerHTML = `<span class="bio-bank-code">Карточка ${b.code}.</span>${b.text}`;
      if (!isChecked) {
        item.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', b.id);
        });
      }
      list.appendChild(item);
    });

    bank.appendChild(list);
    els.stationBody.appendChild(bank);
  }

  function renderStation2Body(st, isChecked) {
    const evalRes = isChecked ? evaluateStation2() : null;
    const list = document.createElement('div');
    list.className = 'match-list';

    st.quotes.forEach((q, i) => {
      const selected = state.answers.s2[q.id] || '';
      const row = document.createElement('div');
      row.className = 'match-row';
      if (isChecked) {
        row.classList.add(evalRes.details[q.id].ok ? 'is-correct' : 'is-wrong');
      }

      const correctLabel = st.works.find((w) => w.id === q.correctWork).label;

      row.innerHTML = `
        <blockquote class="quote-text">
          <span class="quote-index">Цитата ${i + 1}</span>${q.text}
        </blockquote>
        <div>
          <select aria-label="Произведение для цитаты ${i + 1}" class="archival-select" ${isChecked ? 'disabled' : ''}>
            <option value="">Выберите произведение…</option>
            ${st.works
              .map(
                (w) =>
                  `<option value="${w.id}" ${selected === w.id ? 'selected' : ''}>${w.label}</option>`
              )
              .join('')}
          </select>
          ${
            isChecked
              ? `<div class="detail-meaning-reveal">${
                  evalRes.details[q.id].ok
                    ? 'Верно (+1 балл).'
                    : `Верный ответ: <strong>${correctLabel}</strong>`
                }</div>`
              : ''
          }
        </div>
      `;

      if (!isChecked) {
        row.querySelector('select').addEventListener('change', (e) => {
          state.answers.s2[q.id] = e.target.value;
          saveState();
        });
      }

      list.appendChild(row);
    });

    els.stationBody.appendChild(list);
  }

  function renderStation3Body(st, isChecked) {
    const evalRes = isChecked ? evaluateStation3() : null;

    const videoCard = document.createElement('div');
    videoCard.className = 'video-card';
    videoCard.innerHTML = `
      <div class="video-card-info">
        <h3>Интервью с Людмилой Петрушевской</h3>
        <p>Откройте видеофрагмент телеканала «Москва 24» в соседней вкладке, внимательно послушайте размышления писательницы о языке и ответьте на 4 вопроса ниже.</p>
      </div>
      <a class="btn btn-primary" href="${st.videoUrl}" target="_blank" rel="noopener noreferrer">
        Открыть интервью на m24.ru
      </a>
    `;
    els.stationBody.appendChild(videoCard);

    const list = document.createElement('div');
    list.className = 'open-questions-list';

    st.questions.forEach((q) => {
      const val = state.answers.s3[q.id] || '';
      const card = document.createElement('div');
      card.className = 'open-question-card';
      let earned = 0;

      if (isChecked) {
        earned = evalRes.details[q.id].pts;
        if (earned === 2) card.classList.add('is-correct');
        else if (earned === 1) card.classList.add('is-partial');
        else card.classList.add('is-wrong');
      }

      card.innerHTML = `
        <div class="oq-head">
          <h3 class="oq-title">${q.title}</h3>
          <span class="oq-points">${isChecked ? `${earned} из 2 баллов` : 'до 2 баллов'}</span>
        </div>
        <p style="margin:0 0 0.75rem;color:var(--ink-secondary);font-size:0.94rem;">${q.prompt}</p>
        <textarea class="oq-textarea" aria-label="${q.title}" placeholder="Напишите развёрнутый ответ (1–3 предложения)…" ${
          isChecked ? 'disabled' : ''
        }>${escapeHtml(val)}</textarea>
        ${
          isChecked
            ? `<div class="etalon-box"><strong>Эталон ответа:</strong> ${q.etalon}</div>`
            : ''
        }
      `;

      if (!isChecked) {
        card.querySelector('textarea').addEventListener('input', (e) => {
          state.answers.s3[q.id] = e.target.value;
          saveState();
        });
      }

      list.appendChild(card);
    });

    els.stationBody.appendChild(list);
  }

  function renderStation4Body(st, isChecked) {
    const evalRes = isChecked ? evaluateStation4() : null;
    const list = document.createElement('div');
    list.className = 'artifact-list';

    st.items.forEach((item, i) => {
      const selected = state.answers.s4[item.id] || '';
      const card = document.createElement('article');
      card.className = 'artifact-card';
      if (isChecked) {
        card.classList.add(evalRes.details[item.id].ok ? 'is-correct' : 'is-wrong');
      }

      const correctOpt = st.options.find((o) => o.id === item.correctOption);

      card.innerHTML = `
        <div class="artifact-frame">
          <img class="artifact-img" src="${item.image}" alt="${item.detail}">
        </div>
        <div class="artifact-content">
          <span class="artifact-exhibit">${item.exhibit || `Экспонат ${i + 1}`}</span>
          <p class="detail-card-title">${item.detail}</p>
          <select aria-label="Произведение и смысл для детали ${i + 1}" class="archival-select" ${
            isChecked ? 'disabled' : ''
          }>
            <option value="">Выберите произведение и смысл…</option>
            ${st.options
              .map(
                (o) =>
                  `<option value="${o.id}" ${selected === o.id ? 'selected' : ''}>${o.label}</option>`
              )
              .join('')}
          </select>
          ${
            isChecked
              ? `<div class="detail-meaning-reveal">${
                  evalRes.details[item.id].ok
                    ? 'Верно (+1 балл).'
                    : `Верный код: <strong>${correctOpt.label}</strong>`
                }</div>`
              : ''
          }
        </div>
      `;

      if (!isChecked) {
        card.querySelector('select').addEventListener('change', (e) => {
          state.answers.s4[item.id] = e.target.value;
          saveState();
        });
      }

      list.appendChild(card);
    });

    els.stationBody.appendChild(list);
  }

  function renderStation5Body(st, isChecked) {
    const evalRes = isChecked ? evaluateStation5() : null;
    const list = document.createElement('div');
    list.className = 'myth-list';

    st.statements.forEach((s, i) => {
      const ans = state.answers.s5[s.id] || { choice: '', correction: '' };
      const card = document.createElement('div');
      card.className = 'myth-card';

      if (isChecked) {
        const d = evalRes.details[s.id];
        if (d.pts === d.maxPts) card.classList.add('is-correct');
        else if (d.pts > 0) card.classList.add('is-partial');
        else card.classList.add('is-wrong');
      }

      const showCorrectionInput = ans.choice === 'false';

      card.innerHTML = `
        <p class="myth-statement"><strong>${i + 1}.</strong> ${s.text}</p>
        <div class="myth-toggle-row">
          <button type="button" class="choice-pill ${ans.choice === 'true' ? 'is-selected' : ''}" data-val="true" ${
            isChecked ? 'disabled' : ''
          }><span aria-hidden="true">✓</span> Правда</button>
          <button type="button" class="choice-pill ${ans.choice === 'false' ? 'is-selected' : ''}" data-val="false" ${
            isChecked ? 'disabled' : ''
          }><span aria-hidden="true">✕</span> Миф (неправда)</button>
        </div>
        ${
          showCorrectionInput
            ? `<div class="myth-correction-wrap">
                 <label for="corr-${s.id}">Как было на самом деле? (1 короткое предложение)</label>
                 <input id="corr-${s.id}" type="text" class="myth-correction-input" placeholder="Впишите исправление…" value="${escapeAttr(
                   ans.correction
                 )}" ${isChecked ? 'disabled' : ''}>
               </div>`
            : ''
        }
        ${
          isChecked
            ? `<div class="etalon-box">
                 <strong>${s.isTrue ? 'Правда' : 'Миф'}</strong> (${evalRes.details[s.id].pts} из ${
                   evalRes.details[s.id].maxPts
                 } ${pluralPoints(evalRes.details[s.id].maxPts)}). ${s.etalon}
               </div>`
            : ''
        }
      `;

      if (!isChecked) {
        card.querySelectorAll('.choice-pill').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.answers.s5[s.id] = {
              choice: btn.dataset.val,
              correction: (state.answers.s5[s.id] && state.answers.s5[s.id].correction) || ''
            };
            saveState();
            renderStation();
          });
        });

        const corrInput = card.querySelector(`#corr-${s.id}`);
        if (corrInput) {
          corrInput.addEventListener('input', (e) => {
            state.answers.s5[s.id] = Object.assign({}, state.answers.s5[s.id], {
              correction: e.target.value
            });
            saveState();
          });
        }
      }

      list.appendChild(card);
    });

    els.stationBody.appendChild(list);
  }

  function renderStationFooter(st, idx, isChecked) {
    els.stationFooter.innerHTML = '';

    const leftGroup = document.createElement('div');
    leftGroup.style.display = 'flex';
    leftGroup.style.gap = '0.6rem';

    if (idx > 0) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'btn btn-secondary';
      prevBtn.textContent = 'Предыдущая станция';
      prevBtn.addEventListener('click', () => {
        state.currentStationIndex = idx - 1;
        saveState();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      leftGroup.appendChild(prevBtn);
    }

    const rightGroup = document.createElement('div');
    rightGroup.style.display = 'flex';
    rightGroup.style.gap = '0.6rem';
    rightGroup.style.flexWrap = 'wrap';

    if (!isChecked) {
      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'btn btn-primary';
      checkBtn.textContent = 'Проверить станцию';
      checkBtn.addEventListener('click', () => checkStation(st.id));
      rightGroup.appendChild(checkBtn);
    }

    if (idx < DATA.stations.length - 1) {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = isChecked ? 'btn btn-primary' : 'btn btn-secondary';
      nextBtn.textContent = 'Следующая станция';
      nextBtn.addEventListener('click', () => {
        state.currentStationIndex = idx + 1;
        saveState();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      rightGroup.appendChild(nextBtn);
    } else {
      const finishBtn = document.createElement('button');
      finishBtn.type = 'button';
      finishBtn.className = 'btn btn-teal';
      finishBtn.textContent = 'Завершить квест и получить оценку';
      finishBtn.addEventListener('click', () => finishQuest());
      rightGroup.appendChild(finishBtn);
    }

    els.stationFooter.appendChild(leftGroup);
    els.stationFooter.appendChild(rightGroup);
  }

  function checkStation(stationId) {
    let res;
    if (stationId === 'station-1') res = evaluateStation1();
    if (stationId === 'station-2') res = evaluateStation2();
    if (stationId === 'station-3') res = evaluateStation3();
    if (stationId === 'station-4') res = evaluateStation4();
    if (stationId === 'station-5') res = evaluateStation5();

    state.checked[stationId] = true;
    state.scores[stationId] = res.pts;
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function finishQuest() {
    DATA.stations.forEach((st) => {
      if (!state.checked[st.id]) {
        checkStationSilent(st.id);
      }
    });
    state.finished = true;
    appendResultToJournal();
    state.screen = 'results';
    if (timerInterval) clearInterval(timerInterval);
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function checkStationSilent(stationId) {
    let res;
    if (stationId === 'station-1') res = evaluateStation1();
    if (stationId === 'station-2') res = evaluateStation2();
    if (stationId === 'station-3') res = evaluateStation3();
    if (stationId === 'station-4') res = evaluateStation4();
    if (stationId === 'station-5') res = evaluateStation5();
    state.checked[stationId] = true;
    state.scores[stationId] = res.pts;
  }

  /* ------------------------------------------------------------------------
     Results Screen (Archival Protocol & Grade)
     ------------------------------------------------------------------------ */

  function renderResults() {
    const total = getTotalScore();
    const gradeInfo = getGradeInfo(total);
    const spentSec = DATA.durationMinutes * 60 - state.remainingSeconds;
    const spentFormatted = formatTime(spentSec);
    const percent = Math.round((total / DATA.maxScore) * 100);
    const dateStr = new Date().toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });

    els.resultsContent.innerHTML = `
      <div class="results-hero">
        <div>
          <span class="station-number">Протокол прохождения архива · ${dateStr}</span>
          <h2 id="results-heading" class="results-title">${DATA.title}</h2>
          <p class="results-student">
            Участник: <strong>${escapeHtml(state.studentName || 'Без имени')}</strong>${
              state.studentClass ? `, класс ${escapeHtml(state.studentClass)}` : ''
            }
          </p>
        </div>
        <div class="grade-seal-block grade-${gradeInfo.grade}" aria-label="Итоговая оценка ${gradeInfo.grade}, ${gradeInfo.word}">
          <div class="grade-seal">
            <span class="grade-seal-label">Оценка</span>
            <span class="grade-seal-value">${gradeInfo.grade}</span>
          </div>
          <span class="grade-seal-word">${gradeInfo.word}</span>
        </div>
      </div>

      <div class="results-summary-grid">
        <div class="summary-box">
          <div class="summary-box-label">Набрано баллов</div>
          <div class="summary-box-value">${total} из ${DATA.maxScore} (${percent}%)</div>
        </div>
        <div class="summary-box">
          <div class="summary-box-label">Затраченное время</div>
          <div class="summary-box-value">${spentFormatted}</div>
        </div>
        <div class="summary-box">
          <div class="summary-box-label">Уровень освоения</div>
          <div class="summary-box-value" style="font-size:0.95rem;font-weight:500;line-height:1.4;">${gradeInfo.description}</div>
        </div>
      </div>

      <h3 style="margin:0 0 0.75rem;font-family:var(--font-display);font-size:1.55rem;">Результаты по станциям</h3>
      <table class="breakdown-table">
        <thead>
          <tr>
            <th>Станция</th>
            <th>Набрано</th>
          </tr>
        </thead>
        <tbody>
          ${DATA.stations
            .map((st) => {
              const score = getStationEffectiveScore(st.id);
              return `
                <tr>
                  <td><strong>${st.title}</strong><br><span style="color:var(--ink-muted);font-size:0.84rem;">${st.subtitle}</span></td>
                  <td><strong>${score}</strong> / ${st.maxPoints}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>

      <h3 style="margin:0 0 0.5rem;font-family:var(--font-display);font-size:1.45rem;">Шкала перевода баллов в оценку</h3>
      <table class="scale-table">
        <thead>
          <tr>
            <th>Баллы</th>
            <th>Оценка</th>
            <th>Уровень освоения материала</th>
          </tr>
        </thead>
        <tbody>
          ${DATA.gradingScale
            .map(
              (g) => `
              <tr class="${g.grade === gradeInfo.grade ? 'is-current-grade' : ''}">
                <td>${g.rangeLabel}</td>
                <td>«${g.grade}» (${g.word})</td>
                <td>${g.description}</td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>

      <div class="results-actions">
        <button type="button" class="btn btn-primary" id="btn-print-protocol">Распечатать протокол</button>
        <button type="button" class="btn btn-secondary" id="btn-review-stations">Просмотреть ответы по станциям</button>
        <button type="button" class="btn btn-secondary" id="btn-restart-quest">Пройти квест заново</button>
      </div>
    `;

    document.getElementById('btn-print-protocol').addEventListener('click', () => {
      window.print();
    });

    document.getElementById('btn-review-stations').addEventListener('click', () => {
      state.screen = 'station';
      state.currentStationIndex = 0;
      saveState();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('btn-restart-quest').addEventListener('click', () => {
      const keepName = state.studentName;
      const keepClass = state.studentClass;
      state = defaultState();
      state.studentName = keepName;
      state.studentClass = keepClass;
      saveState();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* ------------------------------------------------------------------------
     Course Results Journal Screen
     ------------------------------------------------------------------------ */

  function renderJournal() {
    const hasGoogle = Boolean((DATA.googleScriptUrl || '').trim());
    const entries = hasGoogle && Array.isArray(remoteJournalCache) ? remoteJournalCache : loadJournal();
    const isRemoteView = hasGoogle && Array.isArray(remoteJournalCache);
    const count = entries.length;
    const avgScore = count
      ? (entries.reduce((sum, e) => sum + e.total, 0) / count).toFixed(1)
      : '0';
    const gradeCounts = { '5': 0, '4': 0, '3': 0, '2': 0 };
    entries.forEach((e) => {
      if (gradeCounts[e.grade] !== undefined) gradeCounts[e.grade] += 1;
    });

    let syncNote = 'Все завершённые прохождения квеста на этом устройстве.';
    if (hasGoogle) {
      if (remoteJournalStatus === 'loading') syncNote = 'Загрузка результатов из Google Таблицы…';
      else if (remoteJournalStatus === 'ok') syncNote = 'Синхронизировано с Google Таблицей (результаты со всех устройств).';
      else if (remoteJournalStatus === 'error') syncNote = 'Не удалось загрузить Google Таблицу — показаны локальные результаты.';
      else syncNote = 'Подключена Google Таблица.';
    }

    els.journalContent.innerHTML = `
      <div class="results-hero" style="margin-bottom:1.5rem;padding-bottom:1.5rem;">
        <div>
          <span class="station-number">Сводная ведомость архива</span>
          <h2 id="journal-heading" class="results-title">Итоговые результаты курса</h2>
          <p class="results-student">${syncNote}</p>
        </div>
        <div class="results-actions no-print">
          ${hasGoogle ? '<button type="button" class="btn btn-secondary" id="btn-journal-refresh">Обновить из Google</button>' : ''}
          <button type="button" class="btn btn-secondary" id="btn-journal-back">На обложку</button>
        </div>
      </div>

      <div class="results-summary-grid">
        <div class="summary-box">
          <div class="summary-box-label">Всего прохождений</div>
          <div class="summary-box-value">${count}</div>
        </div>
        <div class="summary-box">
          <div class="summary-box-label">Средний балл</div>
          <div class="summary-box-value">${avgScore} / ${DATA.maxScore}</div>
        </div>
        <div class="summary-box">
          <div class="summary-box-label">Распределение оценок</div>
          <div class="summary-box-value" style="font-size:0.98rem;">
            «5»: ${gradeCounts['5']} · «4»: ${gradeCounts['4']} · «3»: ${gradeCounts['3']} · «2»: ${gradeCounts['2']}
          </div>
        </div>
      </div>

      ${
        count === 0
          ? `<div class="journal-empty">
               Пока нет ни одного завершённого прохождения. Результаты появятся здесь автоматически, как только ученик нажмёт «Завершить квест и получить оценку».
             </div>`
          : `<div class="journal-table-wrap">
               <table class="journal-table">
                 <thead>
                   <tr>
                     <th>#</th>
                     <th>Участник</th>
                     <th>Класс</th>
                     <th>Дата и время</th>
                     <th>С1</th>
                     <th>С2</th>
                     <th>С3</th>
                     <th>С4</th>
                     <th>С5</th>
                     <th>Итого</th>
                     <th>Оценка</th>
                     <th>Время</th>
                     <th class="no-print"></th>
                   </tr>
                 </thead>
                 <tbody>
                   ${entries
                     .map((e, i) => {
                       const dt = new Date(e.finishedAt).toLocaleString('ru-RU', {
                         day: '2-digit',
                         month: '2-digit',
                         year: '2-digit',
                         hour: '2-digit',
                         minute: '2-digit'
                       });
                       return `
                         <tr>
                           <td>${i + 1}</td>
                           <td><strong>${escapeHtml(e.studentName)}</strong></td>
                           <td>${escapeHtml(e.studentClass)}</td>
                           <td>${dt}</td>
                           <td>${e.scores.s1}</td>
                           <td>${e.scores.s2}</td>
                           <td>${e.scores.s3}</td>
                           <td>${e.scores.s4}</td>
                           <td>${e.scores.s5}</td>
                           <td><strong>${e.total}</strong> / ${e.maxScore} (${e.percent}%)</td>
                           <td><span class="journal-grade-badge">${e.grade}</span></td>
                           <td>${formatTime(e.spentSeconds)}</td>
                           <td class="no-print">
                             ${
                               isRemoteView
                                 ? ''
                                 : `<button type="button" class="btn-delete-row" data-delete-id="${e.id}" title="Удалить запись">Удалить</button>`
                             }
                           </td>
                         </tr>
                       `;
                     })
                     .join('')}
                 </tbody>
               </table>
             </div>`
      }

      <div class="results-actions no-print">
        <button type="button" class="btn btn-primary" id="btn-export-csv" ${count === 0 ? 'disabled' : ''}>
          Скачать таблицу (Excel / CSV)
        </button>
        <button type="button" class="btn btn-secondary" id="btn-print-journal" ${count === 0 ? 'disabled' : ''}>
          Распечатать ведомость
        </button>
        <button type="button" class="btn btn-secondary" id="btn-clear-journal" ${count === 0 ? 'disabled' : ''}>
          Очистить журнал
        </button>
      </div>
    `;

    const refreshBtn = document.getElementById('btn-journal-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => fetchRemoteJournal());
    }

    document.getElementById('btn-journal-back').addEventListener('click', () => {
      state.screen = 'cover';
      saveState();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    els.journalContent.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deleteId;
        const updated = loadJournal().filter((item) => item.id !== id);
        saveJournal(updated);
        renderJournal();
      });
    });

    const exportBtn = document.getElementById('btn-export-csv');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => exportJournalCsv(entries));
    }

    const printBtn = document.getElementById('btn-print-journal');
    if (printBtn) {
      printBtn.addEventListener('click', () => window.print());
    }

    const clearBtn = document.getElementById('btn-clear-journal');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (window.confirm('Удалить все сохранённые результаты из таблицы?')) {
          saveJournal([]);
          renderJournal();
        }
      });
    }
  }

  function exportJournalCsv(entries) {
    const header = [
      'Участник',
      'Класс',
      'Дата и время',
      'Станция 1 (из 8)',
      'Станция 2 (из 6)',
      'Станция 3 (из 8)',
      'Станция 4 (из 5)',
      'Станция 5 (из 12)',
      'Итого баллов',
      'Процент',
      'Оценка',
      'Затраченное время'
    ];
    const rows = entries.map((e) => [
      e.studentName,
      e.studentClass,
      new Date(e.finishedAt).toLocaleString('ru-RU'),
      e.scores.s1,
      e.scores.s2,
      e.scores.s3,
      e.scores.s4,
      e.scores.s5,
      e.total,
      `${e.percent}%`,
      e.grade,
      formatTime(e.spentSeconds)
    ]);

    const csvEscape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvBody =
      '\uFEFF' +
      [header, ...rows].map((row) => row.map(csvEscape).join(';')).join('\r\n');

    const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rezultaty_kvesta_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */

  function pluralPoints(n) {
    const abs = Math.abs(n) % 100;
    const mod = abs % 10;
    if (abs > 10 && abs < 20) return 'баллов';
    if (mod === 1) return 'балл';
    if (mod >= 2 && mod <= 4) return 'балла';
    return 'баллов';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/"/g, '&quot;');
  }

  /* ------------------------------------------------------------------------
     Master Render & Init
     ------------------------------------------------------------------------ */

  function render() {
    els.screenCover.hidden = state.screen !== 'cover';
    els.screenStation.hidden = state.screen !== 'station';
    els.screenResults.hidden = state.screen !== 'results';
    els.screenJournal.hidden = state.screen !== 'journal';

    renderHeader();
    if (state.screen === 'cover') renderCover();
    if (state.screen === 'station') renderStation();
    if (state.screen === 'results') renderResults();
    if (state.screen === 'journal') renderJournal();
  }

  els.startForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = els.studentName.value.trim();
    const cls = els.studentClass.value.trim();
    if (!name) {
      els.startError.hidden = false;
      els.studentName.focus();
      return;
    }
    els.startError.hidden = true;

    state = defaultState();
    state.studentName = name;
    state.studentClass = cls;
    state.startedAt = Date.now();
    state.screen = 'station';
    state.currentStationIndex = 0;
    saveState();
    startTimer();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  els.btnResume.addEventListener('click', () => {
    state.screen = 'station';
    saveState();
    startTimer();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  els.btnBackHome.addEventListener('click', () => {
    state.screen = 'cover';
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Password modal for Course Results Journal
  function openPasswordModal() {
    els.journalPassword.value = '';
    els.passwordError.hidden = true;
    els.passwordModal.hidden = false;
    setTimeout(() => els.journalPassword.focus(), 20);
  }

  function closePasswordModal() {
    els.passwordModal.hidden = true;
    els.passwordError.hidden = true;
  }

  els.btnOpenJournal.addEventListener('click', openPasswordModal);
  els.btnCancelPassword.addEventListener('click', closePasswordModal);
  els.passwordModal.addEventListener('click', (e) => {
    if (e.target === els.passwordModal) closePasswordModal();
  });

  els.passwordForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (els.journalPassword.value.trim() === JOURNAL_PASSWORD) {
      closePasswordModal();
      state.screen = 'journal';
      saveState();
      render();
      if ((DATA.googleScriptUrl || '').trim()) {
        fetchRemoteJournal();
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      els.passwordError.hidden = false;
      els.journalPassword.select();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.passwordModal.hidden) {
      closePasswordModal();
    }
  });

  render();
  if (state.screen === 'station' && !state.finished) {
    startTimer();
  }

  /* ------------------------------------------------------------------------
     Scroll-Reactive Parallax Background
     ------------------------------------------------------------------------ */

  (function initScrollBackground() {
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const paintingLayer = document.getElementById('bg-painting-layer');
    const parallaxEls = Array.from(document.querySelectorAll('.dynamic-bg [data-parallax]'));
    if (!paintingLayer && !parallaxEls.length) return;

    let ticking = false;

    function updateParallax() {
      ticking = false;
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, scrollY / maxScroll));

      if (prefersReduced) return;

      // Smoothly pan & subtly zoom the full-screen illustrated library backdrop
      if (paintingLayer) {
        const panY = -(progress * 54);
        const panX = Math.sin(progress * Math.PI) * 14;
        const scale = 1.08 + progress * 0.07;
        paintingLayer.style.transform = `translate3d(${panX.toFixed(1)}px, ${panY.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
      }

      // Subtle parallax on the active station header banner
      const bannerImg = document.querySelector('.station-banner-img');
      if (bannerImg) {
        const bannerShift = Math.min(34, scrollY * 0.14);
        bannerImg.style.transform = `translate3d(0, ${-bannerShift.toFixed(1)}px, 0)`;
      }

      // Ambient warm lamp-glow orbs
      parallaxEls.forEach((el) => {
        const speed = parseFloat(el.dataset.parallax) || 0;
        const offsetY = Math.round(scrollY * speed * 0.45);
        const offsetX = Math.round(Math.sin(progress * Math.PI) * speed * 60);
        el.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0)`;
      });
    }

    function onScroll() {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateParallax);
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    updateParallax();
  })();
})();
