import { parse, localDay, objectKey } from './parser.js'
import { icon as I } from './icons.js'
import * as audio from './audio.js'
import * as voice from './voice.js'
const $ = (q) => document.querySelector(q),
  root = $('#root'),
  sheet = $('#sheet'),
  rec = $('#rec')
const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const uid = () => crypto.randomUUID(),
  day = () => localDay(),
  stamp = (t) => new Date(t).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })
const key = 'dng-v1',
  blank = () => ({
    tasks: [],
    objects: [],
    journal: [],
    start: day(),
    end: '',
    shift: '08:00–20:00',
    captures: [],
  })
function checked(x) {
  const ids = (a) =>
    a.every((v) => /^[\w-]{1,90}$/.test(v.id) && typeof v.id === 'string') &&
    new Set(a.map((v) => v.id)).size === a.length
  const str = (s) => typeof s === 'string'
  if (!Array.isArray(x.tasks) || !Array.isArray(x.objects) || !Array.isArray(x.journal)) throw Error()
  x.captures ??= []
  if (!Array.isArray(x.captures) || ![x.tasks, x.objects, x.captures].every(ids)) throw Error()
  const map = new Map(x.objects.map((o) => [o.id, o]))
  for (const o of x.objects) {
    if (!str(o.name)) throw Error()
    let p = o,
      seen = new Set()
    while (p.parent) {
      if (seen.has(p.id) || !map.has(p.parent)) throw Error()
      seen.add(p.id)
      p = map.get(p.parent)
    }
  }
  if (
    !x.tasks.every(
      (t) =>
        str(t.title) &&
        (!t.object || map.has(t.object)) &&
        (!t.days || Array.isArray(t.days)) &&
        (!t.date || str(t.date)) &&
        (!t.time || str(t.time)),
    ) ||
    !x.journal.every((j) => str(j.text)) ||
    !x.captures.every((a) => str(a.text) && Number.isFinite(a.at))
  )
    throw Error()
  if (x.model && !['tiny', 'base', 'small'].includes(x.model)) throw Error()
  if (x.dict && !str(x.dict)) throw Error()
  return { ...blank(), ...x }
}
let db,
  last,
  locked = false
try {
  last = localStorage.getItem(key)
  db = last ? checked(JSON.parse(last)) : blank()
} catch {
  db = blank()
  locked = true
}
let page = 'home',
  scope = '',
  filter = '',
  period = 'day',
  modelReady = false,
  working = false,
  activeJob,
  installing,
  activeAudio,
  toastTimer,
  offline = false
const find = (id) => db.objects.find((o) => o.id === id)
const path = (id) => {
  const a = []
  for (let o = find(id); o; o = find(o.parent)) a.unshift(o.name)
  return a.join(' / ') || 'Общие задачи'
}
const appleMobile =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const useDictation = () => db.inputMode === 'dictation' || (!db.inputMode && appleMobile)
const context = () => (db.context?.day === day() ? find(db.context.id) : null)
const complete = (t) => (t.kind === 'Ежедневная' ? (t.days || []).includes(day()) : !!t.done)
const today = (t) =>
  t.kind === 'Ежедневная'
    ? (!t.date || t.date <= day()) && (!db.end || day() <= db.end)
    : t.kind === 'На вахту' ||
      !t.date ||
      t.date === day() ||
      (t.date < day() && (!t.done || t.finished === day()))
const pending = () => db.captures.filter((c) => !c.link)
const cap = (id) => db.captures.find((c) => c.id === id)
function save() {
  try {
    if (locked || localStorage.getItem(key) !== last)
      throw Error('Данные изменились. Откройте приложение заново.')
    const next = JSON.stringify(db)
    localStorage.setItem(key, next)
    last = next
    return true
  } catch (e) {
    if (!locked) db = last ? checked(JSON.parse(last)) : blank()
    alert('Изменения не сохранены. ' + (locked ? 'Проверьте хранилище.' : e.message))
    return false
  }
}
function toast(text, action = '', button = 'Открыть') {
  const t = $('#toast')
  clearTimeout(toastTimer)
  t.hidden = false
  t.innerHTML =
    '<div class="between"><span>' + esc(text) + '</span>' + (action ? btn(action, button) : '') + '</div>'
  toastTimer = setTimeout(() => (t.hidden = true), action ? 9500 : 3400)
}
const btn = (a, t, cl = '', label = '') =>
  `<button type="button" class="${cl}" data-a="${esc(a)}" ${label ? 'aria-label="' + esc(label) + '"' : ''}>${t}</button>`
const go = (a, ic, title, sub = '', num = '') =>
  btn(
    a,
    `<span class="badge">${I(ic)}</span><span class="fill">${esc(title)}${sub ? '<small>' + esc(sub) + '</small>' : ''}</span>${esc(num)}${I('right')}`,
    'go',
  )
const box = (body) => '<div class="box">' + body + '</div>'
const empty = (msg) => '<p class="empty">' + esc(msg) + '</p>'
const section = (s, extra = '') => '<div class="section"><h2>' + esc(s) + '</h2>' + extra + '</div>'
const header = (title, desc, act = 'settings', ic = 'settings', label = 'Настройки') =>
  `<header><div class="fill"><small>${esc(desc)}</small><h1>${esc(title)}</h1></div>${btn(act, I(ic), 'round ' + (ic === 'plus' ? 'plus' : ''), label)}</header>`
const calendar = (d) =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : ''
const sorted = (list) =>
  list
    .slice()
    .sort(
      (a, b) =>
        +complete(a) - complete(b) ||
        +(b.priority === 'Срочный') - +(a.priority === 'Срочный') ||
        effective(a).localeCompare(effective(b)) ||
        (a.time || '99').localeCompare(b.time || '99'),
    )
const effective = (t) => (t.kind === 'Ежедневная' && t.date <= day() ? day() : t.date || '9999-12-31')
function taskRow(t) {
  const done = complete(t),
    date = effective(t)
  const urgent = t.priority === 'Срочный' && !done,
    late = date < day() && !done && t.kind === 'Разовая'
  const meta = [
    urgent ? 'Срочно' : t.priority === 'Важный' ? 'Важно' : '',
    path(t.object),
    t.kind === 'Ежедневная' ? 'Каждый день' : t.kind === 'На вахту' ? 'На вахту' : '',
    t.date && date !== day() ? calendar(date) : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return `<div class="entry ${done ? 'done' : ''}">${btn('check:' + t.id, done ? I('done') : I('circle'), 'check', (done ? 'Вернуть в работу ' : 'Выполнить ') + t.title)}
 ${btn('task:' + t.id, `<span>${esc(t.title)}</span><small class="${urgent || late ? 'hot' : ''}">${esc(meta)}</small>`, 'fill')}
 ${t.time ? '<time>' + esc(t.time) + '</time>' : ''}</div>`
}
function list(a, msg = 'Нет задач') {
  return box(a.map(taskRow).join('') || empty(msg))
}
function home() {
  const a = sorted(db.tasks.filter(today)),
    left = a.filter((t) => !complete(t)),
    n = a.length - left.length
  const date = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })
  const dictation = useDictation()
  const status = working
    ? 'Распознаю на телефоне…'
    : modelReady
      ? 'Офлайн · ' + ('Whisper ' + ({ base: 'Base', tiny: 'Tiny', small: 'Small' }[db.model] || ''))
      : 'Загрузить для офлайна'
  return (
    header('Моя смена', date[0].toUpperCase() + date.slice(1) + '  ·  ' + db.shift) +
    `<div class="hero">
 ${btn('context', I('pin') + '<span>' + esc(context()?.name || 'Выбрать куст') + '</span>' + I('down'), 'context')}
 <div class="orbit"><button id="mic" data-a="${dictation ? 'dictate' : 'record'}" aria-label="${dictation ? 'Диктовка iPhone' : 'Записать голосом'}" ${working ? 'disabled' : ''}>${I('mic')}</button></div>
 <h2>${working ? 'Обрабатываю запись' : dictation ? 'Диктовка iPhone' : 'Нажми и говори'}</h2>
 <p>${dictation ? 'Нажми и используй микрофон клавиатуры' : modelReady ? 'Куст, объект и задача одной фразой' : 'Без пакета запись попадёт в «На разбор»'}</p>
 <div class="flex">${dictation ? btn('record', I('wave') + 'Whisper') : btn(appleMobile ? 'dictate' : 'quick', I('keyboard') + (appleMobile ? 'Диктовка iPhone' : 'Текст'))}${btn('models', I('wave') + '<span id="pack">' + status + '</span>')}</div>
 </div>
 <div class="shortcuts">
 ${btn('inbox', I('inbox') + 'На разбор <b>' + pending().length + '</b>')}
 ${btn('urgent', I('list') + 'Срочно <b>' + db.tasks.filter((t) => !complete(t) && t.priority === 'Срочный').length + '</b>')}
 </div>` +
    section('Сегодня', btn('tasks', 'Все задачи ' + I('right'))) +
    (a.length
      ? `<div class="between small"><span>Выполнено ${n} из ${a.length}</span><progress style="width:42%" max="${a.length}" value="${n}"></progress></div><div style="height:10px"></div>`
      : '') +
    (left.length
      ? list(left.slice(0, 5))
      : box(
          go(
            'quick',
            'plus',
            a.length ? 'Всё выполнено' : 'Добавить задачу',
            'Можно ввести фразу с клавиатуры',
          ),
        )) +
    (!modelReady ? btn('help', 'Примеры голосовых команд', 'secondary') : '')
  )
}
const search = (hint) =>
  `<input type="search" id="search" placeholder="${hint}" aria-label="${hint}" value="${esc(filter)}">`
const match = (s) => s.toLowerCase().includes(filter.trim().toLowerCase())
function results() {
  if (page === 'objects') return places()
  let a = sorted(
    db.tasks.filter((t) =>
      page === 'urgent'
        ? t.priority === 'Срочный' && !complete(t)
        : period === 'all' || (period === 'day' ? today(t) : !complete(t) && !today(t)),
    ),
  )
  a = a.filter((t) => match(t.title + ' ' + path(t.object) + ' ' + t.note))
  const n = a.filter(complete).length
  return (
    section(
      (page === 'urgent'
        ? 'Срочные'
        : period === 'day'
          ? 'На сегодня'
          : period === 'all'
            ? 'Все задачи'
            : 'Впереди') +
        ' · ' +
        a.length,
    ) +
    list(a, filter ? 'Ничего не найдено' : 'Здесь пока нет задач') +
    (n ? '<p style="margin-top:10px">Выполнено ' + n + ' из ' + a.length + '</p>' : '')
  )
}
function tasks() {
  return (
    header('Задачи', 'Рабочий план', 'task', 'plus', 'Добавить задачу') +
    '<div class="tabs">' +
    [
      ['day', 'Сегодня'],
      ['next', 'Позже'],
      ['all', 'Вахта'],
    ]
      .map(([id, t]) => btn('period:' + id, t, id === period ? 'on' : ''))
      .join('') +
    '</div>' +
    search('Поиск по задаче или объекту') +
    '<div id="results">' +
    results() +
    '</div>'
  )
}
function under(id, parent) {
  for (let o = find(id); o; o = find(o.parent)) if (o.id === parent) return true
  return false
}
function places() {
  let a = db.objects.filter((o) => (filter ? match(path(o.id)) : (o.parent || '') === scope))
  const tasks = db.tasks.filter((t) => under(t.object, scope))
  return (
    (scope && !filter
      ? `<div class="between">${btn('object:' + find(scope).parent, I('back') + 'Назад')}${btn('rename:' + scope, 'Переименовать')}</div><h2>${esc(path(scope))}</h2>${btn('newhere', 'Задача здесь', 'secondary')}`
      : '') +
    section(filter ? 'Результаты' : scope ? 'Оборудование' : 'Кусты', btn('place', I('plus') + 'Добавить')) +
    box(
      a
        .map((o) =>
          go(
            'object:' + o.id,
            o.parent ? 'layers' : 'pin',
            filter ? path(o.id) : o.name,
            '',
            db.tasks.filter((t) => under(t.object, o.id) && !complete(t)).length,
          ),
        )
        .join('') ||
        empty(
          filter
            ? 'Объект не найден'
            : scope
              ? 'Можно добавить скважину, АГЗУ или БГ'
              : 'Добавьте куст или назовите его в задаче',
        ),
    ) +
    (scope && !filter
      ? section('Задачи объекта') + list(sorted(tasks))
      : !filter
        ? section('Без привязки') + list(sorted(db.tasks.filter((t) => !t.object)))
        : '')
  )
}
const linked = (c) =>
  c.link === 'journal' ? db.journal.some((j) => j.source === c.id) : db.tasks.some((t) => t.source === c.id)
function recordings(all = false) {
  let a = db.captures
    .filter((c) => all || !c.link)
    .slice()
    .reverse()
  return (
    header(all ? 'Все записи' : 'На разбор', 'Голос и текст', 'quick', 'plus', 'Ввести текст') +
    box(
      a
        .map((c) =>
          go(
            'capture:' + c.id,
            c.audio ? 'wave' : 'keyboard',
            c.text || 'Голосовая запись',
            stamp(c.at) +
              ' · ' +
              (c.link ? (linked(c) ? 'Распределено' : 'В архиве') : c.reason || 'Нужно уточнение'),
          ),
        )
        .join('') || empty(all ? 'Записей пока нет' : 'Все записи распределены'),
    ) +
    (all ? '' : btn('archive', 'Все записи', 'secondary'))
  )
}
function journal() {
  return (
    header('Журнал', 'Передача смены', 'log', 'plus', 'Написать заметку') +
    box(
      go('report', 'file', 'Отчёт за вахту', 'Посмотреть или сохранить') +
        go('archive', 'wave', 'История записей', 'Голос и исходные фразы', db.captures.length),
    ) +
    section('Заметки', btn('log', 'Добавить')) +
    box(
      db.journal
        .slice()
        .reverse()
        .map(
          (j) =>
            `<div class="panel"><small>${esc(j.date)}${j.object ? ' · ' + esc(path(j.object)) : ''}</small><div class="note">${esc(j.text)}</div>${cap(j.source) ? btn('capture:' + j.source, 'Исходная запись') : ''}</div>`,
        )
        .join('') || empty('Скажите «В журнал» и продиктуйте заметку'),
    )
  )
}
const modelLabel = (m) => ({ tiny: 'Tiny', base: 'Base', small: 'Small' }[m] || '')
function processingPanel() {
  return `<div class="panel asr-panel" role="status"><small>Whisper ${modelLabel(activeJob.model)} · Локально, без интернета</small>
    <h2 id="asrStage">${esc(activeJob.stage)}</h2>
    <progress aria-label="Распознавание"></progress>
    <p class="small"><span id="asrElapsed">0 с</span> · Аудио сохранено. Оставьте приложение открытым.</p>
    ${btn('cancelRecognition', 'Остановить обработку', 'secondary')}</div>`
}
function updateProcessing() {
  if (!activeJob) return
  const stage = $('#asrStage'), elapsed = $('#asrElapsed')
  if (stage) stage.textContent = activeJob.stage
  if (elapsed) elapsed.textContent = Math.floor((Date.now() - activeJob.started) / 1000) + ' с'
}
setInterval(updateProcessing, 1000)
function render() {
  if (locked) {
    root.innerHTML =
      '<h1>Данные недоступны</h1><p>Хранилище не открывается. Исходные данные не изменены.</p>' +
      btn('rescue', 'Скачать исходные данные', 'primary')
    return
  }
  root.innerHTML = (activeJob ? processingPanel() : '') + {
    home,
    tasks,
    journal,
    objects: () =>
      header('Объекты', 'Кусты и оборудование', 'place', 'plus', 'Добавить объект') +
      search('Куст, скважина, АГЗУ…') +
      '<div id="results">' +
      places() +
      '</div>',
    inbox: () => recordings(),
    archive: () => recordings(true),
    urgent: () => header('Срочно', 'Все даты') + results(),
  }[page]()
  $('nav').innerHTML = [
    ['home', 'Смена'],
    ['tasks', 'Задачи'],
    ['objects', 'Объекты'],
    ['journal', 'Журнал'],
  ]
    .map(([k, t], i) =>
      btn(k, I(['home', 'list', 'layers', 'book'][i]) + t).replace(
        '<button',
        k === page ? '<button aria-current="page"' : '<button',
      ),
    )
    .join('')
}
function navigate(p) {
  page = p
  filter = ''
  if (page === 'tasks') period = 'day'
  if (page === 'objects') scope = ''
  render()
  scrollTo(0, 0)
}
function close() {
  if (activeAudio) {
    URL.revokeObjectURL(activeAudio)
    activeAudio = null
  }
  sheet.close()
}
sheet.oncancel = (e) => {
  e.preventDefault()
  close()
}
function modal(title, body, submit, button = 'Сохранить') {
  close()
  sheet.innerHTML = `<form><div class="toolbar">${btn('close', submit ? 'Отмена' : 'Закрыть')}<h2 id="caption">${title}</h2>${submit ? '<button type="submit">' + button + '</button>' : '<span style="width:60px"></span>'}</div>${body}</form>`
  $('form').onsubmit = (e) => {
    e.preventDefault()
    submit?.(Object.fromEntries(new FormData(e.target)))
  }
  sheet.showModal()
  sheet.scrollTop = 0
}
function options(a, v) {
  return a
    .map((x) => {
      const [key, label] = Array.isArray(x) ? x : [x, x]
      return `<option value="${esc(key)}" ${v === key ? 'selected' : ''}>${esc(label)}</option>`
    })
    .join('')
}
const objOptions = (v) => options([['', 'Общие задачи'], ...db.objects.map((o) => [o.id, path(o.id)])], v)
function contextSheet() {
  modal(
    'Текущий куст',
    `<p>Если пропустить номер куста, добавлю задачу на выбранный куст. Выбор сбрасывается в полночь.</p>` +
      box(
        go('choose', 'layers', 'Без привязки') +
          db.objects
            .filter((o) => !o.parent)
            .map((o) => go('choose:' + o.id, 'pin', o.name, '', context()?.id === o.id ? '✓' : ''))
            .join(''),
      ) +
      btn('addpad', 'Добавить куст', 'secondary'),
  )
}
function place(id = '', top = false) {
  const o = find(id)
  modal(
    o ? 'Переименовать' : 'Новый объект',
    `<label>Название<input name="name" required autofocus placeholder="${scope && !top ? 'Скважина 345' : 'Куст 12'}" value="${esc(o?.name)}"></label>` +
      (!o && !top
        ? `<label>Где находится<select name="parent">${options([['', 'Верхний уровень'], ...db.objects.map((o) => [o.id, path(o.id)])], scope)}</select></label>`
        : '') +
      (o &&
      !db.objects.some((x) => x.parent === id) &&
      !db.tasks.some((x) => x.object === id) &&
      !db.journal.some((x) => x.object === id)
        ? btn('delplace:' + id, 'Удалить пустой объект', 'danger')
        : ''),
    (v) => {
      let parent = o?.parent || v.parent || '',
        name = v.name.trim()
      if (!name) return
      if (/^\d+$/.test(name)) name = (parent ? 'Скважина ' : 'Куст ') + name
      if (db.objects.some((a) => a.id !== id && a.parent === parent && objectKey(a.name) === objectKey(name)))
        return alert('Этот объект уже есть')
      const item = o || { id: uid(), parent }
      item.name = name
      if (!o) db.objects.push(item)
      if (top) db.context = { id: item.id, day: day() }
      if (save()) {
        close()
        filter = ''
        render()
        toast('Сохранено · ' + name)
      }
    },
  )
}
function task(id = '', obj = '', source = '', proposal) {
  const old = db.tasks.find((x) => x.id === id)
  const t = old || {
    title: '',
    object: obj,
    kind: 'Разовая',
    date: day(),
    time: '',
    priority: 'Обычный',
    note: '',
    ...proposal,
  }
  modal(
    old ? 'Задача' : 'Новая задача',
    `
 <label>Что сделать<textarea name="title" required maxlength="2000" autofocus>${esc(t.title)}</textarea></label>
 <label>Объект<select name="object">${objOptions(t.object)}</select></label>
 <div class="flex"><label>Дата<input type="date" name="date" value="${esc(t.date)}"></label><label>Время<input type="time" name="time" value="${esc(t.time)}"></label></div>
 <div class="flex"><label>Повтор<select name="kind">${options(['Разовая', 'Ежедневная', 'На вахту'], t.kind)}</select></label><label>Приоритет<select name="priority">${options(['Обычный', 'Важный', 'Срочный'], t.priority)}</select></label></div>
 <label>Примечание<textarea name="note">${esc(t.note)}</textarea></label>
 ${old ? btn('ics:' + id, I('calendar') + 'В календарь (.ics)', 'secondary') + '<p class="small">Сначала сохраните изменения. Добавьте файл в календарь, чтобы получать напоминания. Автосинхронизации нет.</p>' : ''}
 ${cap(t.source) ? btn('capture:' + t.source, 'Исходная запись', 'secondary') : ''}
 ${old ? btn('delete:' + id, 'Удалить задачу', 'danger') : ''}`,
    (v) => {
      v.title = v.title.trim()
      if (!v.title) return
      if (old) {
        if (old.kind !== v.kind) {
          old.done = false
          old.days = []
          delete old.finished
        }
        Object.assign(old, v)
      } else db.tasks.push({ ...v, id: uid(), days: [], done: false, source })
      if (source) cap(source).link = 'task'
      if (save()) {
        close()
        render()
        toast('Задача сохранена · ' + path(v.object))
      }
    },
  )
}
function log(c) {
  modal(
    'Новая запись',
    `<textarea required autofocus name="text" placeholder="Что передать сменщику?">${esc(c?.text)}</textarea><label>Объект<select name="object">${objOptions(c?.context || context()?.id)}</select></label>`,
    (v) => {
      if (!v.text.trim()) return
      db.journal.push({ ...v, date: stamp(c?.at || Date.now()), source: c?.id })
      if (c) c.link = 'journal'
      if (save()) {
        close()
        render()
        toast('Добавлено в журнал')
      }
    },
  )
}
function plan(c) {
  const p = parse(c.text, find(c.context)?.name || '', c.at, db.dict || '')
  const names = [p.pad, p.unit].filter(Boolean)
  let id = '',
    missing = []
  for (const name of names) {
    const found =
      !missing.length && db.objects.find((o) => o.parent === id && objectKey(o.name) === objectKey(name))
    if (found) id = found.id
    else missing.push(name)
  }
  const duplicate =
    !missing.length &&
    !p.journal &&
    db.tasks.some(
      (t) =>
        t.object === id && t.date === p.date && objectKey(t.title) === objectKey(p.title) && !complete(t),
    )
  if (
    (c.audio || c.input === 'dictation') &&
    !p.journal &&
    p.fields.length &&
    /(?:^|\s)(?:запуск|пуск|запустить)(?![а-я])/i.test(p.title.toLowerCase())
  )
    p.review ||= 'Перед сохранением запуска проверьте номера и время.'
  if (duplicate) p.reason = p.reason || 'Похожая задача уже есть'
  if ((c.audio || c.input === 'dictation') && missing.length)
    p.reason = p.reason || 'Подтвердите новый объект'
  if ((c.audio && db.model === 'tiny') || ((c.audio || c.input === 'dictation') && db.verifyAll))
    p.reason = p.reason || 'Проверьте распознанную задачу'
  if (/(.{6,90})\1{2}/i.test(c.text)) p.reason = 'В расшифровке есть повторы'
  const padField = p.fields.find((f) => f[2] === 'Куст')
  const knownPads =
    padField && p.unit && missing.length
      ? db.objects
          .filter((o) => o.parent && objectKey(o.name) === objectKey(p.unit))
          .map((o) => find(o.parent))
          .filter(
            (o) => o && !o.parent && objectKey(o.name) !== objectKey(p.pad) && /^Куст \d+$/i.test(o.name),
          )
          .filter((o, i, a) => a.findIndex((x) => x.id === o.id) === i)
      : []
  if (knownPads.length) p.review ||= 'Такая скважина уже есть на другом кусту. Проверьте номер.'
  return { ...p, id, missing, knownPads, where: names.join(' / ') || 'Общие задачи' }
}
function assign(c, p) {
  if (c.link) return
  let object = p.id
  for (const name of p.missing) {
    const o = { name, parent: object, id: uid() }
    db.objects.push(o)
    object = o.id
  }
  const common = { source: c.id, object }
  if (p.journal) db.journal.push({ ...common, date: stamp(c.at), text: p.title })
  else {
    const { title, kind, priority, date, time } = p
    db.tasks.push({
      ...common,
      id: uid(),
      days: [],
      done: false,
      title,
      kind,
      priority,
      date,
      time,
      note: '',
    })
  }
  c.link = p.journal ? 'journal' : 'task'
  if (save()) {
    close()
    render()
    toast(
      (p.journal ? 'В журнал' : p.date === day() ? 'В задачи' : 'На ' + calendar(p.date)) +
        ' · ' +
        p.where +
        ' — ' +
        p.title,
      'undo:' + c.id,
      'Отменить',
    )
  }
}
function route(c) {
  const p = plan(c)
  if (!p.reason && !p.review) return assign(c, p)
  c.reason = p.review || p.reason
  save()
  render()
  capture(c)
}
function preview(p) {
  return `<div class="panel"><small>${p.journal ? 'Журнал' : 'Задача'} · ${esc(p.where)}</small><h2>${esc(p.title || 'Нет действия')}</h2><p>${p.journal ? '' : esc([calendar(p.date), p.time, p.priority].filter(Boolean).join(' · '))}</p>${p.reason ? '<strong class="hot">' + esc(p.reason) + '</strong>' : ''}</div>`
}
function quick(dictating = false) {
  modal(
    dictating ? 'Диктовка / текст' : 'Быстрый ввод',
    (dictating
      ? '<p class="small">Нажмите микрофон системной клавиатуры, произнесите задачу и нажмите «Готово». Распознаёт iPhone, как в «Заметках».</p>'
      : '') +
      '<textarea name="text" maxlength="4000" required autofocus placeholder="Куст 12, скважина 345, проверить давление завтра в 11:00"></textarea><div id="preview"></div>' +
      btn('task', 'Заполнить вручную', 'secondary') +
      btn('help', 'Как говорить', 'secondary'),
    (v) => {
      if (!v.text.trim()) return
      const c = {
        id: uid(),
        text: v.text.trim(),
        at: Date.now(),
        context: context()?.id,
        ...(dictating ? { input: 'dictation' } : {}),
      }
      db.captures.push(c)
      if (save()) {
        close()
        route(c)
      }
    },
    'Готово',
  )
  const input = $('textarea')
  if (dictating) input.focus()
  input.oninput = () =>
    ($('#preview').innerHTML = input.value.trim()
      ? preview(
          plan({
            text: input.value,
            at: Date.now(),
            context: context()?.id,
            ...(dictating ? { input: 'dictation' } : {}),
          }),
        )
      : '')
}
async function capture(c) {
  const open = !c.link
  const proposed = () => plan({ ...c, text: $('#words').value.trim() })
  modal(
    open ? 'На разбор' : 'Исходная запись',
    `<small>${stamp(c.at)} · ${esc(find(c.context)?.name || 'Без текущего куста')}</small>
 ${c.audio ? '<div id="player"></div>' : ''}
 ${
   open
     ? `<p id="reviewHint"></p><textarea id="words" maxlength="4000" placeholder="Введите или исправьте текст">${esc(c.text)}</textarea>
 <div id="numbers" class="flex"></div><div id="preview"></div>
 ${c.audio ? btn(modelReady ? 'again:' + c.id : 'models', modelReady ? 'Распознать ещё раз' : 'Настроить распознавание', 'secondary') + (modelReady ? btn('models', 'Выбрать модель распознавания', 'secondary') : '') : ''}
 ${btn('manual:' + c.id, 'Выбрать объект вручную', 'secondary')}${btn('log:' + c.id, 'Записать в журнал', 'secondary')}`
     : '<p class="note">' +
       esc(c.text) +
       '</p>' +
       (linked(c) ? btn('undo:' + c.id, 'Вернуть на разбор', 'secondary') : '')
 }
 ${c.original && c.original !== c.text ? '<p>Первая расшифровка</p><p>' + esc(c.original) + '</p>' : ''}
 ${btn('delcap:' + c.id, 'Удалить исходную запись', 'danger')}`,
  )
  if (open) {
    const words = $('#words'),
      numbers = $('#numbers')
    const update = (rebuild = true) => {
      const p = proposed()
      const manual = c.text !== words.value.trim()
      $('#reviewHint').textContent =
        p.review || (!manual && !p.reason ? c.reason : '') || (!words.value.trim() ? c.reason : '')
      if (rebuild) {
        numbers.innerHTML = p.fields
          .map(
            ([, , name, value], i) =>
              '<label>' +
              esc(name) +
              '<input inputmode="numeric" autocomplete="off" maxlength="10" data-position="' +
              i +
              '" value="' +
              esc(value) +
              '"></label>',
          )
          .join('')
        const inputs = Array.from(numbers.querySelectorAll('input'))
        for (const el of inputs) el.onfocus = () => el.select()
        numbers.oninput = () => {
          if (inputs.some((el) => !/^\d{1,10}$/.test(el.value))) {
            $('#preview').innerHTML = '<p class="hot">Введите номер цифрами</p>'
            return
          }
          let text = p.normalized
          for (let i = inputs.length - 1; i >= 0; i--) {
            const [a, b, name] = p.fields[i]
            text = text.slice(0, a) + name + ' ' + inputs[i].value + text.slice(b)
          }
          words.value = text
          update(false)
        }
      }
      const safe =
        !p.reason ||
        ['Подтвердите новый объект', 'Похожая задача уже есть', 'Проверьте распознанную задачу'].includes(
          p.reason,
        )
      $('#preview').innerHTML = $('#words').value.trim()
        ? preview(p) +
          (p.knownPads.length
            ? '<p class="small">Такая скважина есть в ваших объектах</p>' +
              p.knownPads
                .slice(0, 6)
                .map(
                  (o) =>
                    '<button type="button" class="secondary" data-suggest-pad="' +
                    esc(o.id) +
                    '">' +
                    esc(o.name + ' / ' + p.unit) +
                    '</button>',
                )
                .join('')
            : '') +
          (p.reason === 'Уточните куст' && p.unit
            ? '<label>На каком кусте?<select id="pickPad">' +
              options(
                [['', 'Выберите куст'], ...db.objects.filter((o) => !o.parent).map((o) => [o.id, o.name])],
                '',
              ) +
              '</select></label>'
            : '') +
          (safe
            ? btn(
                'confirm:' + c.id,
                p.review
                  ? 'Номера верны, сохранить'
                  : p.missing.length
                    ? 'Создать объект и сохранить'
                    : 'Подтвердить',
                'primary',
              )
            : '')
        : ''
    }
    $('#words').oninput = () => update()
    update()
    $('#preview').onclick = (e) => {
      const b = e.target.closest('[data-suggest-pad]')
      if (!b) return
      const p = proposed(),
        chosen = p.knownPads.find((o) => o.id === b.dataset.suggestPad)
      const field = p.fields.find((f) => f[2] === 'Куст')
      if (chosen && field) {
        words.value = p.normalized.slice(0, field[0]) + chosen.name + p.normalized.slice(field[1])
        update()
      }
    }
    $('#preview').onchange = (e) => {
      if (e.target.id === 'pickPad' && e.target.value) {
        c.context = e.target.value
        update()
      }
    }
  }
  if (c.audio) {
    const slot = $('#player')
    try {
      const data = await audio.read(c.id)
      if (!data) throw Error()
      if (!slot.isConnected) return
      activeAudio = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }))
      slot.innerHTML =
        '<audio controls src="' + activeAudio + '"></audio>' + btn('wav:' + c.id, 'Скачать WAV')
    } catch {
      slot.textContent = 'Аудио отсутствует на этом устройстве'
    }
  }
}
function help() {
  modal(
    'Как говорить',
    `<p>Одна запись — одна задача. Сначала назовите объект, затем действие. Номер можно произнести словами. Если номер скважины произнесён парами, сверьте цифры. Для исправления нажмите на номер под текстом.</p>
 ${box(['Куст 12, скважина 345, проверить давление завтра в 11:00', 'Куст 16, АГЗУ 2, срочно осмотреть задвижки', 'Куст 15, блок гребёнки, снять показания', 'Общая задача, каждый день подготовить отчёт', 'В журнал, куст 12, пробы отобраны'].map((s) => '<div class="panel">' + s + '</div>').join(''))}
 <p>Если куст уже выбран, можно говорить «Скважина 345, проверить давление». Утро и вечер сохраняются словами. Для календаря укажите точное время.</p>
 <p>Новые номера подтверждайте на слух. Фраза «На всех кустах» создаёт одну общую задачу. Голосом нельзя закрыть задачу или управлять оборудованием.</p>
 <p>В режиме «Диктовка iPhone» речь преобразует в текст системная клавиатура. Нажмите её микрофон, затем «Готово». Аудиофайл при этом не создаётся. Режим Whisper записывает и распознаёт звук отдельно.</p>`,
  )
}
function models() {
  modal(
    'Голос без сети',
    `<p>Загрузите пакет один раз при хорошей связи. Оставьте приложение открытым до проверки. Запись обрабатывается на устройстве.</p>
 ${box(go('install:small', 'wave', 'Whisper Small · 263 МБ', 'Точнее, но больше памяти · экспериментальный', db.model === 'small' && modelReady ? '✓' : '') + go('install:base', 'wave', 'Whisper Base · 91 МБ', 'Средний по размеру', db.model === 'base' && modelReady ? '✓' : '') + go('install:tiny', 'wave', 'Whisper Tiny · 55 МБ', 'Легче, с проверкой каждой записи', db.model === 'tiny' && modelReady ? '✓' : ''))}
 <div id="loading"></div><p>Загрузка с jsDelivr и Hugging Face начинается по нажатию. При обрыве повторите загрузку. Готовые файлы будут использованы снова.</p>
 ${btn('help', 'Примеры команд', 'secondary')}${btn('settings', 'Словарь и настройки', 'secondary')}`,
  )
  if (installing) loading()
}
function loading() {
  if (!$('#loading')) return
  $('#loading').innerHTML =
    '<p id="percent">Подготовка…</p><progress id="loadBar" max="100"></progress>' +
    btn('cancelDownload', 'Остановить', 'secondary')
}
async function install(m) {
  if (working || installing) return
  installing = new AbortController()
  loading()
  try {
    const progress = (n) => {
      if ($('#percent')) {
        $('#loadBar').value = n
        $('#percent').textContent = n === 100 ? 'Проверяю запуск…' : 'Загрузка · ' + n + '%'
      }
    }
    await voice.install(m, progress, installing.signal)
    if (installing.signal.aborted) throw Error()
    await voice.transcribe(m, null, (stage) => {
      if ($('#percent')) $('#percent').textContent = stage + '…'
    })
    if (installing.signal.aborted) throw Error()
    db.model = m
    modelReady = true
    save()
    render()
    if ($('#loading') && sheet.open) close()
    toast('Голосовой пакет готов к работе без сети')
  } catch (e) {
    const msg = installing.signal.aborted
      ? 'Загрузка остановлена'
      : 'Пакет не готов. ' + e.message + ' Попробуйте ещё раз или выберите Tiny.'
    if ($('#loading')) $('#loading').textContent = msg
    if (!sheet.open) toast(msg)
  } finally {
    voice.unload()
    installing = null
  }
}
async function recognize(c, review = false) {
  if (working || installing || !c || c.link) return
  const model = db.model
  if (!modelReady || !model) {
    toast('Сначала загрузите голосовой пакет', 'models', 'Выбрать')
    return
  }
  const job = { model, started: Date.now(), stage: 'Читаю аудиозапись', cancelled: false }
  activeJob = job
  working = true
  const stage = (value) => {
    job.stage = value
    c.asr = { model, stage: value }
    c.reason = value + '…'
    save()
    updateProcessing()
  }
  stage(job.stage)
  render()
  updateProcessing()
  try {
    if (!await voice.available(model)) throw Error('Голосовой пакет неполный. Загрузите его ещё раз.')
    const data = await audio.read(c.id)
    if (!data) throw Error('Аудиофайл не найден')
    if (job.cancelled) throw Error('Распознавание остановлено')
    const result = await voice.transcribe(model, audio.decode(data), stage)
    if (!result) throw Error('Не удалось разобрать фразу')
    c.text = result
    c.original ??= result
    c.reason = ''
  } catch (e) {
    c.reason = job.cancelled
      ? 'Обработка остановлена. Аудио сохранено.'
      : 'Не удалось распознать (' + modelLabel(model) + '). ' + e.message
    review = true
  } finally {
    working = false
    activeJob = null
    delete c.asr
  }
  if (!db.captures.includes(c) || c.link) return render()
  if (!save()) return
  if (sheet.open || review) {
    c.reason = c.reason || plan(c).reason || 'Проверьте текст'
    save()
    render()
    if (!sheet.open) capture(c)
    else toast('Обработка завершена. Проверьте запись.', 'capture:' + c.id)
  } else route(c)
}
async function record() {
  if (working || installing) {
    toast('Дождитесь обработки или завершения загрузки')
    return
  }
  voice.unload()
  const c = { id: uid(), at: Date.now(), audio: true, text: '', context: context()?.id }
  const stop = $('#stop'),
    bars = $('#wave')
  bars.innerHTML = '<i></i>'.repeat(37)
  const heights = Array(37).fill(0)
  stop.disabled = true
  $('#seconds').textContent = '00:00'
  $('#recTitle').textContent = 'Доступ к микрофону…'
  $('#stopHint').textContent = db.manualStop
    ? 'Нажмите стоп · до 25 секунд'
    : 'Стоп после паузы · до 25 секунд'
  rec.showModal()
  rec.oncancel = (e) => e.preventDefault()
  let lastUpdate = 0
  const fail = (msg) => {
    rec.close()
    toast(msg, 'quick', 'Текст')
  }
  try {
    await audio.record({
      auto: !db.manualStop,
      fail,
      ready: (finish) => {
        $('#recTitle').textContent = 'Слушаю…'
        stop.disabled = false
        stop.onclick = () => {
          stop.disabled = true
          finish()
        }
      },
      meter: (v, s) => {
        if (s - lastUpdate < 0.052) return
        lastUpdate = s
        $('#seconds').textContent = '00:' + String(Math.floor(s)).padStart(2, '0')
        heights.shift()
        heights.push(v)
        ;[...bars.children].forEach((el, i) => (el.style.height = 4 + heights[i] * 86 + 'px'))
      },
      finish: async (data, reason) => {
        rec.close()
        c.reason = reason || (modelReady ? 'Ждёт распознавания' : 'Голосовой пакет не установлен')
        try {
          await audio.put(c.id, data)
        } catch {
          modal(
            'Нет места для записи',
            '<p>Не удалось сохранить аудио на телефоне. Скачайте эту запись сейчас.</p><button type="button" class="primary" id="emergency">Скачать WAV</button>',
          )
          $('#emergency').onclick = () => download('voice.wav', data, 'audio/wav')
          return
        }
        db.captures.push(c)
        if (!save()) return
        if (modelReady && !reason && !installing) await recognize(c)
        else {
          render()
          toast('Сохранено в «На разбор». ' + c.reason, 'capture:' + c.id)
        }
      },
    })
  } catch {
    fail('Микрофон недоступен')
  }
}
function download(name, data, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
function ics(t) {
  if (!t.date || !t.time) return alert('Укажите и сохраните дату и время задачи')
  const safe = (s) =>
    s
      .replaceAll('\\', '\\\\')
      .replace(/\r?\n|\r/g, '\\n')
      .replace(/[,;]/g, '\\$&')
  if (t.kind === 'Ежедневная' && db.end && db.end < t.date) return alert('Уточните дату окончания вахты.')
  const dt = t.date.replaceAll('-', '') + 'T' + t.time.slice(0, 5).replace(':', '') + '00'
  const until = db.end && db.end >= t.date ? ';UNTIL=' + db.end.replaceAll('-', '') + 'T235959' : ''
  const event = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CyberSoil//DNG//RU',
    'BEGIN:VEVENT',
    'UID:' + t.id + '@operator-dng',
    'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''),
    'DTSTART:' + dt,
    'DURATION:PT15M',
    'SUMMARY:' + safe(t.title),
    'DESCRIPTION:' + safe(path(t.object) + ' ' + (t.note || '')),
    ...(t.kind === 'Ежедневная' ? ['RRULE:FREQ=DAILY' + until] : []),
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Рабочая задача',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
  download(
    'task.ics',
    event.map((s) => s.match(/.{1,18}/gu)?.join('\r\n ') || '').join('\r\n'),
    'text/calendar;charset=utf-8',
  )
}
function report() {
  const text = [
    'Оператор ДНГ · ' + day(),
    'Вахта ' + db.start + ' — ' + (db.end || '…') + ' · ' + db.shift,
    '',
    'Открытые и выполненные задачи',
    ...sorted(db.tasks).map((t) =>
      [
        complete(t) ? '✓' : '○',
        path(t.object),
        t.title,
        t.date,
        t.time,
        t.note,
        t.kind === 'Ежедневная' ? 'Выполнено по дням ' + (t.days || []).join(', ') : '',
      ]
        .filter(Boolean)
        .join(' · '),
    ),
    '',
    'Журнал',
    ...db.journal.map((j) => [j.date, j.object && path(j.object), j.text].filter(Boolean).join(' · ')),
    '',
    'На разбор · ' + pending().length,
  ].join('\n')
  modal(
    'Отчёт',
    btn('txt', I('download') + 'Скачать TXT', 'primary') +
      '<p>Включены все сохранённые задачи и заметки.</p><div class="panel note">' +
      esc(text) +
      '</div>',
  )
  $('[data-a=txt]').onclick = () => download('shift-' + day() + '.txt', text, 'text/plain;charset=utf-8')
}
function settings() {
  modal(
    'Настройки',
    `<p>Оператор ДНГ 3.3 · ${offline ? 'Офлайн-копия готова' : 'Проверяю офлайн-копию'}</p>
 ${box(go('models', 'wave', 'Распознавание', modelReady ? 'Whisper ' + db.model : 'Пакет не установлен') + go('help', 'mic', 'Как говорить'))}
 <label>Главная кнопка микрофона<select name="inputMode">${options(
   [
     ['dictation', 'Диктовка клавиатуры'],
     ['whisper', 'Whisper с аудиозаписью'],
   ],
   useDictation() ? 'dictation' : 'whisper',
 )}</select></label>
 <label class="switch">Останавливать запись после паузы<input type="checkbox" name="auto" ${db.manualStop ? '' : 'checked'}></label>
 <label class="switch">Проверять все голосовые задачи<input type="checkbox" name="verify" ${db.verifyAll ? 'checked' : ''}></label>
 <details><summary>Мой словарь</summary><p>Одна замена на строку. Слева напишите, что услышала модель, справа — как правильно.</p><textarea name="dict" placeholder="а гэ зэ у = АГЗУ">${esc(db.dict)}</textarea></details>
 <details><summary>Даты вахты и смена</summary>
 <label>Начало<input type="date" name="start" value="${esc(db.start)}"></label>
 <label>Конец<input type="date" name="end" value="${esc(db.end)}"></label>
 <label>Часы смены<input name="shift" value="${esc(db.shift)}"></label><p>После окончания вахты ежедневные задачи перестанут появляться на сегодня. Смените даты для следующей вахты.</p></details>
 <details><summary>Резервная копия</summary>
 ${btn('export', 'Сохранить данные JSON', 'secondary')}
 <p>В копии есть тексты, объекты и отметки. Аудио хранится отдельно. Скачать WAV можно в истории записей.</p>
 <label>Восстановить из JSON<input type="file" id="import" accept=".json,application/json"></label></details>
 <p class="small">Данные хранятся в этом приложении на устройстве. Очистка данных сайта может их удалить. Напоминания экспортируются в календарь вручную.</p>`,
    (v) => {
      if (v.start && v.end && v.end < v.start) return alert('Проверьте даты вахты')
      Object.assign(db, {
        inputMode: v.inputMode,
        manualStop: !v.auto,
        verifyAll: !!v.verify,
        dict: v.dict,
        shift: v.shift,
        start: v.start,
        end: v.end,
      })
      if (save()) {
        close()
        render()
        toast('Настройки сохранены')
      }
    },
  )
  $('#import').onchange = async (e) => {
    if (working || installing) return alert('Дождитесь завершения обработки')
    const file = e.target.files[0]
    if (!file) return
    try {
      const next = checked(JSON.parse(await file.text()))
      if (
        !confirm(
          'Заменить текущие данные? В копии задач — ' +
            next.tasks.length +
            ', объектов — ' +
            next.objects.length +
            '.',
        )
      )
        return
      if (last) localStorage.setItem('dng-before-import', last)
      db = next
      if (save()) location.reload()
    } catch {
      alert('Файл повреждён или недостаточно места. Данные не заменены.')
    }
  }
}
function undo(c) {
  db.tasks = db.tasks.filter((t) => t.source !== c.id)
  db.journal = db.journal.filter((j) => j.source !== c.id)
  c.link = ''
  c.reason = 'Возвращено на разбор'
  if (save()) {
    close()
    render()
    toast('Исходная запись в «На разбор»', 'capture:' + c.id)
  }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-a]')
  if (!b) return
  const [a, id = ''] = b.dataset.a.split(':')
  $('#toast').hidden = true
  const t = db.tasks.find((x) => x.id === id),
    c = cap(id)
  if (working && c && !c.link) {
    toast('Идёт распознавание…')
    return
  }
  if (['home', 'objects', 'tasks', 'journal', 'archive', 'inbox', 'urgent'].includes(a)) {
    close()
    navigate(a)
    return
  }
  switch (a) {
    case 'settings':
      settings()
      break
    case 'rescue':
      if (last) download('original.json', last, 'application/json')
      break
    case 'models':
      models()
      break
    case 'help':
      help()
      break
    case 'close':
      close()
      break
    case 'install':
      await install(id)
      break
    case 'cancelRecognition':
      if (activeJob) {
        activeJob.cancelled = true
        activeJob.stage = 'Останавливаю…'
        voice.unload()
        updateProcessing()
      }
      break
    case 'cancelDownload':
      installing?.abort()
      voice.unload()
      break
    case 'record':
      record()
      break
    case 'context':
      contextSheet()
      break
    case 'choose':
      db.context = { day: day(), id }
      save()
      close()
      render()
      break
    case 'place':
      place()
      break
    case 'addpad':
      place('', true)
      break
    case 'rename':
      place(id)
      break
    case 'delplace':
      if (confirm('Удалить объект?')) {
        scope = find(id).parent
        db.objects = db.objects.filter((o) => o.id !== id)
        save()
        close()
        render()
      }
      break
    case 'object':
      scope = id
      filter = ''
      render()
      scrollTo(0, 0)
      break
    case 'period':
      period = id
      render()
      break
    case 'newhere':
      task('', scope)
      break
    case 'task':
      task(id)
      break
    case 'dictate':
      quick(true)
      break
    case 'quick':
      quick()
      break
    case 'check': {
      const done = complete(t)
      if (t.kind === 'Ежедневная')
        t.days = done ? t.days.filter((d) => d !== day()) : [...(t.days || []), day()]
      else {
        t.done = !done
        t.finished = done ? '' : day()
      }
      if (save()) {
        render()
        toast(done ? 'Возвращено в работу' : 'Задача выполнена', 'check:' + id, 'Отменить')
      }
      break
    }
    case 'delete':
      if (confirm('Удалить задачу?')) {
        db.tasks = db.tasks.filter((t) => t.id !== id)
        save()
        close()
        render()
      }
      break
    case 'ics':
      ics(t)
      break
    case 'report':
      report()
      break
    case 'export':
      download('dng-' + day() + '.json', JSON.stringify(db, null, 2), 'application/json')
      break
    case 'capture':
      await capture(c)
      break
    case 'again':
      if (!working && !installing) {
        close()
        await recognize(c, true)
      }
      break
    case 'wav':
      download('voice-' + id + '.wav', await audio.read(id), 'audio/wav')
      break
    case 'confirm':
    case 'manual':
    case 'log': {
      if (c && $('#words')) {
        if ((c.audio || c.input === 'dictation') && c.text) c.original ??= c.text
        c.text = $('#words').value.trim()
        if (!save()) return
      }
      if (a === 'log') {
        log(c)
        return
      }
      const p = plan(c)
      if (a === 'manual') {
        task('', p.id, id, {
          title: p.reason ? c.text : p.title,
          priority: p.priority,
          date: p.date,
          time: p.time,
          kind: p.kind,
        })
        return
      }
      assign(c, p)
      break
    }
    case 'delcap':
      if (confirm('Удалить исходную запись и её аудио? Созданные задачи останутся.')) {
        if (c.audio)
          try {
            await audio.remove(id)
          } catch {
            alert('Не удалось удалить аудио')
            return
          }
        db.captures = db.captures.filter((x) => x.id !== id)
        save()
        close()
        render()
      }
      break
    case 'undo':
      if (!sheet.open || confirm('Убрать созданную задачу или заметку и вернуть исходник на разбор?')) undo(c)
      break
  }
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'search') {
    filter = e.target.value
    $('#results').innerHTML = results()
  }
})
let lastDay = day()
function refresh() {
  if (document.hidden || rec.open || sheet.open) return
  if (day() !== lastDay) {
    lastDay = day()
    render()
  }
}
document.addEventListener('visibilitychange', refresh)
setInterval(refresh, 30000)
async function init() {
  render()
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then(() => navigator.serviceWorker.ready)
      .then(() => {
        offline = true
      })
      .catch(() => toast('Офлайн-копия недоступна. Проверьте сеть.'))
  }
  if (locked) return
  let recovered = false
  for (const c of pending()) {
    if (c.audio && (c.asr || c.reason === 'Ждёт распознавания')) {
      const stage = c.asr && typeof c.asr.stage === 'string' ? ' (' + c.asr.stage + ')' : ''
      c.reason = 'Обработка не завершена' + stage + '. Аудио сохранено. Повторите распознавание.'
      delete c.asr
      recovered = true
    }
  }
  if (recovered) save()
  if (db.model) modelReady = await voice.available(db.model).catch(() => false)
  try {
    const orphans = (await audio.keys()).filter((id) => !cap(id))
    for (const id of orphans)
      db.captures.push({ id, text: '', audio: true, at: Date.now(), reason: 'Восстановленная аудиозапись' })
    if (orphans.length) save()
  } catch {}
  if (page === 'home' && !rec.open) render()
}
init()
