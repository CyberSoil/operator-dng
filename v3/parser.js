// Domain grammar. Numbers are interpreted only immediately after an object or time marker.
const values = {
  ноль: 0,
  нуль: 0,
  одна: 1,
  одну: 1,
  две: 2,
  первый: 1,
  первая: 1,
  второй: 2,
  вторая: 2,
  третий: 3,
  третья: 3,
}
for (const [list, start, step] of [
  [
    'один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать',
    1,
    1,
  ],
  ['двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто', 20, 10],
  ['сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот', 100, 100],
])
  list.split(' ').forEach((w, i) => (values[w] = start + i * step))
const norm = (s) => s.toLowerCase().replaceAll('ё', 'е')
function number(s) {
  const digits = s.match(/^(\d+)(?:[-–]?([абвгдкнр])(?=$|[\s.,;]))?/u)
  if (digits) return [digits[1] + (digits[2] || '').toUpperCase(), digits[0].length]
  let total = 0,
    n = 0,
    rank = 4,
    len = 0
  for (const m of s.matchAll(/([а-я]+)(?:[ -]+|$|(?=[.,;:]))/gu)) {
    if (m.index !== len) break
    let v = values[m[1]]
    if (/^тысяч[аи]?$/.test(m[1]) && !total) {
      total = (n || 1) * 1000
      n = 0
      rank = 4
    } else {
      if (v == null) break
      const r = v >= 100 ? 3 : v >= 20 ? 2 : 1
      if (r >= rank) break
      n += v
      rank = r
    }
    len += m[0].length
  }
  return len ? [String(total + n), len] : ['', 0]
}
export function localDay(d = new Date(), off = 0) {
  const t = new Date(d)
  t.setDate(t.getDate() + off)
  return [
    t.getFullYear(),
    String(t.getMonth() + 1).padStart(2, '0'),
    String(t.getDate()).padStart(2, '0'),
  ].join('-')
}
const objects =
  /(?<![а-яa-z])(?:куст(?:овая площадка|овой площадке|а|у|е|ом)?|скважин[аыуе]?|скв\.?|(?:а[ .-]*)?г[ .-]*з[ .-]*у|блок(?:е|а)? гребенк[аи]|б[ .-]*г|бэ гэ|аг з у)(?![а-яa-z])/gu
const kind = (w) =>
  w.startsWith('куст') ? 'Куст' : w.startsWith('скв') ? 'Скважина' : w.startsWith('б') ? 'БГ' : 'АГЗУ'
export function objectKey(s) {
  let v = norm(s)
    .replace(/[.№\s_-]|номер/g, '')
    .replace(/^скв(?!ажина)/, 'скважина')
    .replace(/^гзу/, 'агзу')
    .replace(/^блокгребенки/, 'бг')
  return v
}
export function parse(raw, context = '', ref = new Date(), dict = '') {
  let s = norm(raw).trim().replace(/\s+/g, ' ')
  for (const line of dict.split('\n')) {
    const [a, b] = norm(line)
      .split('=')
      .map((x) => x.trim())
    if (a && b && a.length <= 70 && b.length < 80 && s.length < 4000)
      s = s.replace(
        new RegExp('(?<![а-яa-z0-9])' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![а-яa-z0-9])', 'gu'),
        () => b,
      )
  }
  s = s
    .replace(/(?<![а-я])(?:кус|кушт|куз|кустик)(?= +(?:номер|[0-9]))/g, 'куст')
    .replace(/скваж[еи]нн?[оауы]/g, 'скважина')
  s = s
    .replace(/(?:на |по )?(\d+)(?:-?(?:м|ом|й))? куст(?:у|е)?(?![а-я])/gu, 'куст $1')
    .replace(/(?<![а-я])(?:а[ -])?гэ[ -]з[эе][ -]у(?![а-я])/g, 'агзу')
    .replace(/(?<![а-я])(?:бэ|бе) (?:гэ|ге)(?![а-я])/g, 'бг')
  let general = /(?:общая задача|общие задачи|на всех кустах|все кусты|для всех кустов)/.test(s)
  let journal =
    /(?:^|\s)(?:запись в журнал|в журнал|заметка|запиши в журнал|записать в журнал|журнал)(?=[\s,.:]|$)/.test(
      s,
    )
  let pad = '',
    unit = '',
    reason = '',
    spans = [],
    many = false
  for (const m of s.matchAll(objects)) {
    const k = kind(m[0]),
      from = m.index + m[0].length
    const gap = s.slice(from).match(/^[ ,:.-]*(?:(?:номер(?:ом)?|№|n)\s*)?/)[0]
    const [value, len] = number(s.slice(from + gap.length))
    if ((k === 'Куст' || k === 'Скважина' || /номер|№/.test(gap)) && !value)
      reason = 'Не расслышал номер объекта'
    if (value && /^[ -]+\d/.test(s.slice(from + gap.length + len))) reason = 'Проверьте разделённый номер'
    if (
      value &&
      /^(?:\s*[,.-]?\s*(?:и|или)\s+|\s*[,/]\s*)(?:\d|один|дв[ае]|три|четыре|пять|шесть|семь|восемь|девять|сто)/.test(
        s.slice(from + gap.length + len),
      )
    )
      many = true
    if (value.length > 10) reason = 'Проверьте номер'
    if (k === 'Куст') {
      if (pad) many = true
      pad = k + ' ' + value
    } else {
      if (unit) many = true
      unit = k + (value ? ' ' + value : '')
    }
    spans.push([m.index, from + gap.length + len])
  }
  if (
    many ||
    (general && (unit || pad)) ||
    /(?:скважин[аыуе]?|скв\.?|куст[ауе]?|а?гзу|бг)\s*(?:номер|№)?\s*\d+\s*(?:и|,|или|[-/])\s*\d+/.test(s)
  )
    reason = 'В записи несколько объектов'
  if (!pad && !general && (unit || journal)) pad = context
  if (!unit && !pad && !general && !journal) reason = 'Уточните объект или выберите общую задачу'
  if (unit && !pad && !reason) reason = 'Уточните куст'
  const priority = /(?:^|\s)(срочн|немедленно)/.test(s)
    ? 'Срочный'
    : /важн|приоритет/.test(s)
      ? 'Важный'
      : 'Обычный'
  const taskKind = /ежедневно|каждый день|каждую смену/.test(s)
    ? 'Ежедневная'
    : /на (?:всю )?вахту|до конца вахты/.test(s)
      ? 'На вахту'
      : 'Разовая'
  const offset = s.includes('послезавтра') ? 2 : s.includes('завтра') ? 1 : 0
  const date = localDay(ref, offset)
  let time = ''
  const tm = s.match(/(?:^|\s)(?:(?:в|к|до|на)\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\D|$)/)
  if (tm) time = tm[1].padStart(2, '0') + ':' + tm[2]
  else {
    const timeWord = s.match(/(?:^|\s)(?:в|к|до)\s+([а-я\d ]+)/)
    if (timeWord) {
      const [hour, len] = number(timeWord[1])
      if (hour && +hour < 24) {
        const remain = timeWord[1]
          .slice(len)
          .trim()
          .replace(/^час(?:а|ов)?\s*/, '')
        const [min] = number(remain)
        let h = +hour
        if (h < 12 && /вечер|дня|днем/.test(s)) h += 12
        if ((h >= 12 || /утра|утром|вечер|дня|днем|ночи|час/.test(s) || min) && +min < 60)
          time = String(h).padStart(2, '0') + ':' + min.padStart(2, '0')
      }
    }
  }
  if (
    /(?:понедельник|вторник|среду|четверг|пятниц|суббот|воскресень|через \d+|через [а-я]+ (?:минут|час|дн|недел)|через час|января|февраля|марта|апреля|мая |июня|июля|августа|сентября|октября|ноября|декабря)/.test(
      s,
    )
  )
    reason = 'Уточните дату'
  if (!journal && /(?:^|\s)(?:в|до|к)\s+\d{1,2}(?=[\s.,]|$)/.test(s) && !time)
    reason = reason || 'Уточните время'
  let title = s
  for (const [a, b] of spans.reverse()) title = title.slice(0, a) + ' ' + title.slice(b)
  title = title
    .replace(/(?:^|\s)(?:на|по|для|у|в|со|с)\s+(?=[ ,.;:]|$)/g, ' ')
    .replace(
      /запись в журнал|запиши в журнал|записать в журнал|в журнал|журнал|заметка|общая задача|общие задачи|срочно|ежедневно|каждый день|каждую смену|послезавтра|завтра|сегодня|на вахту|до конца вахты/gu,
      ' ',
    )
    .replace(/^[\s.,:;—-]+|[\s.,:;—-]+$/g, '')
    .replace(/^(?:надо|нужно|требуется|задача)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (time && tm && !journal)
    title = title
      .replace(tm[0].trim(), '')
      .trim()
      .replace(/^[,.:; ]+/, '')
  if (journal && !title) reason = 'Уточните содержание заметки'
  if (/(?:\d{1,2}\.\d{2}|\d{1,2}:\d{2})/.test(s) && !tm && !journal) reason = 'Уточните дату или время'
  if (!many && /\b\d+\s*(?:и|или)\s*\d+\b/.test(s) && unit && !reason) reason = 'Уточните номера'
  if (
    !title ||
    (!journal &&
      !/(?:провер|осмотр|замер|измер|взять|отобр|проб[ыу]|осмотр|помен|менять|замен|отвез|переда|долож|запис|подготов|сдела|устран|снять|сним|контрол|отклю|вклю|запуст|останов|пуск|позвон|позвать|отправ|оформ|собра|вывез|провес|промыт|почист|обойт|обход|[а-я]{3,}ть(?:ся)?(?:\s|$|[.,]))/u.test(
        title,
      ))
  )
    reason = reason || 'Уточните, что нужно сделать'
  if (
    !journal &&
    /(?:^|\s)(?:не|проверил|замерил|сделал|закончил|готово|выполнено|закрой|удалить|отменить|не надо|не нужно)(?:\s|$|[.,])/.test(
      s,
    )
  )
    reason = 'Уточните, это задача или результат работы'
  title = title.replace(/(?<![а-я])агзу(?![а-я])/gi, 'АГЗУ')
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    pad: pad.trim(),
    unit,
    general,
    journal,
    priority,
    kind: taskKind,
    date,
    time,
    reason,
    raw,
  }
}
