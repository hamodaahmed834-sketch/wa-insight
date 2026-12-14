// WhatsApp export parser — both locales.
//
// WhatsApp writes two shapes, and his exports contain both:
//   Arabic locale, no brackets:  ١٢‏/٧‏/٢٠٢٥، ٤:٥٥ م - Bassant: السلام عليكم
//   iOS / English, brackets:     [08/01/2026, 7:47:49 PM] Little Queen: text
// The Arabic one carries RLM/LRM marks between the digits and the slashes,
// Arabic-Indic digits, an Arabic comma, and ص/م instead of AM/PM.
//
// The parser also drops the system notices WhatsApp writes into every export:
// the encryption line, "أصبح ... ضمن جهات الاتصال", "تم استبعاد الوسائط",
// the disappearing-messages notice, and media placeholders.

const INVISIBLE = /[\u200B-\u200F\u061C\u202A-\u202E\u2066-\u2069\uFEFF\u00AD]/g;
const NARROW = /[\u00A0\u202F\u2009]/g;
const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

const SYSTEM = [
  /الرسائل والمكالمات مشفرة/,
  /ضمن جهات الاتصال/,
  /تستخدم جهة الاتصال/,
  /غيّر(?:ت)? رقم/,
  /أنشأ(?:ت)? مجموعة/,
  /أضاف(?:ت)? .* إلى المجموعة/,
  /تم استبعادك/,
  /حذف(?:ت)? هذه الرسالة/,
  /الرسائل المؤقتة/,
  /الرسائل التي تختفي/,
  /مفعّلة الآن/,
  /غير متاح للقراءة/,
  /^<Media omitted>$/i,
  /^أنت$/,
  /^‎?تم تعديل هذه الرسالة/,
];

const MEDIA = /(<Media omitted>|<تم استبعاد الوسائط>|<تم حذف هذه الرسالة>|image omitted|video omitted|audio omitted|sticker omitted|document omitted|GIF omitted|وسائط محذوفة|رسالة محذوفة|تم استبعاد الوسائط)/i;

const toLatinDigits = (s) => s.replace(AR_DIGITS, (d) => String(d.charCodeAt(0) & 0x0f));

function clean(s) {
  return toLatinDigits(String(s || ''))
    .replace(INVISIBLE, '')
    .replace(NARROW, ' ')
    .replace(/\u00A0/g, ' ');
}

function toIso(day, month, year, hour, minute, second, marker) {
  let y = Number(year);
  if (y < 100) y += 2000;
  let h = Number(hour);
  const m = (marker || '').toUpperCase();
  if (m === 'PM' || m === 'م') {
    if (h < 12) h += 12;
  } else if (m === 'AM' || m === 'ص') {
    if (h === 12) h = 0;
  }
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${y}-${p(Number(month))}-${p(Number(day))}T${p(h)}:${p(Number(minute))}:${p(Number(second || 0))}`;
}

// Date + time + " - " separator, no brackets (Arabic locale export).
const LINE_DASH = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})[،,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm]|م|ص)?\s*[-–—]\s*(.*)$/;
// Date + time inside brackets (iOS / English export).
const LINE_BRACKET = /^\[(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})[،,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm]|م|ص)?\]\s*(.*)$/;

const SENDER = /^([^:]{1,48}):\s?([\s\S]*)$/;

function cleanAuthor(name) {
  const stripped = String(name || '')
    .replace(/[*_~`]/g, '')
    .replace(/[\u200B-\u200F\u061C\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .trim();
  if (/^\+?[\d\s\-()]{7,}$/.test(stripped)) return '[رقم]';
  return stripped || '[بدون اسم]';
}

function matchLine(raw) {
  const line = clean(raw).trim();
  if (!line) return null;
  const b = LINE_BRACKET.exec(line);
  if (b) return { iso: toIso(b[1], b[2], b[3], b[4], b[5], b[6], b[7]), rest: b[8] };
  const a = LINE_DASH.exec(line);
  if (a) return { iso: toIso(a[1], a[2], a[3], a[4], a[5], a[6], a[7]), rest: a[8] };
  return null;
}

// WhatsApp appends markers to a message body ("<تم تعديل هذه الرسالة>") on their
// own line, so they land inside the text of the previous message. Strip them
// there instead of letting them become messages or pollute the text.
const MARKERS = [
  /<?\s*تم تعديل هذه الرسالة\s*>?/g,
  /<?\s*هذه الرسالة تم تعديلها\s*>?/g,
  /<?\s*تم حذف هذه الرسالة\s*>?/g,
  /<?\s*تم استبعاد الوسائط\s*>?/g,
];

export function stripMarkers(text) {
  let out = String(text || '');
  for (const re of MARKERS) out = out.replace(re, ' ');
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

export function stripPhoneNumbers(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/g, '[رابط]')
    .replace(/\+?\d[\d\s\-().]{7,}\d/g, '[رقم]')
    .replace(/@\d+/g, '@[رقم]');
}

export function parseWhatsApp(text) {
  const raw = String(text || '').split(/\r?\n/);
  const messages = [];
  let current = null;
  let system = 0;
  let unmatched = 0;

  for (const line of raw) {
    const m = matchLine(line);
    if (m) {
      if (current) messages.push(current);
      const s = SENDER.exec(m.rest);
      if (!s) {
        current = null;
        system++;
        continue;
      }
      current = { time: m.iso, author: cleanAuthor(s[1]), text: s[2] || '' };
    } else if (current && line.trim()) {
      current.text += '\n' + clean(line).trim();
    } else if (!current && line.trim()) {
      unmatched++;
    }
  }
  if (current) messages.push(current);

  const kept = [];
  let media = 0;
  let empty = 0;
  for (const msg of messages) {
    const body = stripMarkers(stripPhoneNumbers(msg.text)).trim();
    if (!body) {
      empty++;
      continue;
    }
    if (MEDIA.test(body)) {
      media++;
      continue;
    }
    if (SYSTEM.some((re) => re.test(body))) {
      system++;
      continue;
    }
    kept.push({ author: msg.author, text: body, time: msg.time });
  }

  const authors = new Map();
  for (const msg of kept) authors.set(msg.author, (authors.get(msg.author) || 0) + 1);
  const times = kept.map((m) => m.time).sort();

  return {
    messages: kept,
    stats: {
      parsedLines: messages.length,
      total: kept.length,
      media,
      empty,
      system,
      unmatched,
      first: times[0] || null,
      last: times[times.length - 1] || null,
      authors: [...authors.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([name, count]) => ({ name, count })),
    },
  };
}
