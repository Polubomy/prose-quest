/**
 * Google Apps Script для квеста «Лабиринты женской прозы: код времени»
 *
 * Инструкция (1 минута):
 * 1. Создайте новую Google Таблицу: https://sheets.new
 * 2. В верхнем меню выберите: Расширения -> Apps Script
 * 3. Удалите всё из редактора и вставьте этот код полностью.
 * 4. Нажмите «Начать развёртывание» (Deploy) -> «Новое развёртывание» (New deployment).
 * 5. Тип: «Веб-приложение» (Web app).
 *    - Запуск от имени: «Меня» (Me)
 *    - У кого есть доступ: «Все» (Anyone)
 * 6. Нажмите «Развернуть», разрешите доступ и скопируйте URL веб-приложения (https://script.google.com/macros/s/.../exec).
 * 7. Вставьте этот URL в файл data.js в поле googleScriptUrl.
 */

const TEACHER_KEY = '123';
const HEADERS = [
  'Дата и время',
  'Участник',
  'Класс',
  'С1 (из 8)',
  'С2 (из 6)',
  'С3 (из 8)',
  'С4 (из 5)',
  'С5 (из 12)',
  'Итого',
  'Процент',
  'Оценка',
  'Время (сек)'
];

function getOrInitSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const data = JSON.parse(raw);
    const sheet = getOrInitSheet();

    sheet.appendRow([
      data.finishedAt || new Date().toISOString(),
      data.studentName || 'Без имени',
      data.studentClass || '—',
      Number(data.scores && data.scores.s1) || 0,
      Number(data.scores && data.scores.s2) || 0,
      Number(data.scores && data.scores.s3) || 0,
      Number(data.scores && data.scores.s4) || 0,
      Number(data.scores && data.scores.s5) || 0,
      Number(data.total) || 0,
      `${Number(data.percent) || 0}%`,
      String(data.grade || '2'),
      Number(data.spentSeconds) || 0
    ]);

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  const key = (e && e.parameter && e.parameter.key) ? String(e.parameter.key) : '';
  if (key !== TEACHER_KEY) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const sheet = getOrInitSheet();
  const values = sheet.getDataRange().getValues();
  const rows = [];

  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (!r[1] && !r[0]) continue;
    rows.push({
      id: `gs-${i}`,
      finishedAt: r[0] instanceof Date ? r[0].toISOString() : String(r[0]),
      studentName: String(r[1] || 'Без имени'),
      studentClass: String(r[2] || '—'),
      scores: {
        s1: Number(r[3]) || 0,
        s2: Number(r[4]) || 0,
        s3: Number(r[5]) || 0,
        s4: Number(r[6]) || 0,
        s5: Number(r[7]) || 0
      },
      total: Number(r[8]) || 0,
      maxScore: 39,
      percent: parseInt(String(r[9] || '0').replace('%', ''), 10) || 0,
      grade: String(r[10] || '2'),
      spentSeconds: Number(r[11]) || 0
    });
  }

  rows.reverse();

  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, entries: rows }))
    .setMimeType(ContentService.MimeType.JSON);
}
