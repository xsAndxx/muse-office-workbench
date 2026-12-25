const MIME_BY_KIND = Object.freeze({
  md: 'text/markdown; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  ics: 'text/calendar; charset=utf-8',
});

const DEFAULT_BASENAME_BY_KIND = Object.freeze({
  md: 'document',
  csv: 'data',
  ics: 'event',
});

const MAX_BASENAME_BYTES = 120;
const ICS_MAX_LINE_BYTES = 75;
const WINDOWS_RESERVED_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const BIDI_OR_ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const FORMULA_LEADING_WS_RE = /^[\s\uFEFF]+[=+\-@]/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATE_TIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|z|([+-])(\d{2}):?(\d{2}))?$/;

const utf8Encoder = new TextEncoder();

function pad2(num) {
  return String(num).padStart(2, '0');
}

function pad4(num) {
  return String(num).padStart(4, '0');
}

function normalizeNewlines(value) {
  return String(value).replace(/\r\n?/g, '\n');
}

function toText(value) {
  if (value === undefined || value === null) return '';
  return String(value);
}

function truncateUtf8(str, maxBytes) {
  let used = 0;
  let result = '';
  for (const ch of str) {
    const size = utf8Encoder.encode(ch).length;
    if (used + size > maxBytes) break;
    result += ch;
    used += size;
  }
  return result;
}

function sanitizeFileName(rawTitle, kind) {
  const fallback = DEFAULT_BASENAME_BY_KIND[kind];
  let base = toText(rawTitle).normalize('NFC');
  base = base.replace(BIDI_OR_ZERO_WIDTH_RE, '');
  base = base.replace(/[^\p{L}\p{N}._-]+/gu, '-');
  base = base.replace(/\.{2,}/g, '.');
  base = base.replace(/-{2,}/g, '-');
  base = base.replace(/^[._-]+|[._-]+$/g, '');

  if (utf8Encoder.encode(base).length > MAX_BASENAME_BYTES) {
    base = truncateUtf8(base, MAX_BASENAME_BYTES).replace(/[._-]+$/g, '');
  }

  if (!base) {
    base = fallback;
  }

  if (WINDOWS_RESERVED_RE.test(base)) {
    base = `file-${base}`;
  }

  return `${base}.${kind}`;
}

function validateRows(rows) {
  if (rows === undefined || rows === null) return null;
  if (!Array.isArray(rows)) {
    throw new TypeError('rows must be a 2D array');
  }
  for (let i = 0; i < rows.length; i += 1) {
    if (!Array.isArray(rows[i])) {
      throw new TypeError(`rows[${i}] must be an array`);
    }
  }
  return rows;
}

function makeUtcMs(year, month, day, hour, minute, second) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  return date.getTime();
}

function assertValidCalendarDate(year, month, day, label, raw) {
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new RangeError(`Invalid ${label} date: ${raw}`);
  }
  const probe = new Date(0);
  probe.setUTCFullYear(year, month - 1, day);
  probe.setUTCHours(0, 0, 0, 0);
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid ${label} date: ${raw}`);
  }
}

function formatUtcCompact(utcMs) {
  const date = new Date(utcMs);
  const year = date.getUTCFullYear();
  if (year < 1 || year > 9999) {
    throw new RangeError(`Date out of supported range: ${date.toISOString()}`);
  }
  return (
    `${pad4(year)}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

function parseIsoDate(value, label) {
  if (typeof value !== 'string') {
    throw new TypeError(`Invalid ${label} date: expected ISO string`);
  }
  const raw = value.trim();
  if (!raw) {
    throw new RangeError(`Invalid ${label} date: empty string`);
  }

  const dateMatch = ISO_DATE_RE.exec(raw);
  if (dateMatch) {
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);
    assertValidCalendarDate(year, month, day, label, value);
    const compactDate = `${pad4(year)}${pad2(month)}${pad2(day)}`;
    return {
      mode: 'date',
      raw,
      utcMs: makeUtcMs(year, month, day, 0, 0, 0),
      icsValue: compactDate,
      dtstamp: `${compactDate}T000000Z`,
    };
  }

  const dtMatch = ISO_DATE_TIME_RE.exec(raw);
  if (!dtMatch) {
    throw new RangeError(`Invalid ${label} date: ${value}`);
  }

  const year = Number(dtMatch[1]);
  const month = Number(dtMatch[2]);
  const day = Number(dtMatch[3]);
  const hour = Number(dtMatch[4]);
  const minute = Number(dtMatch[5]);
  const second = dtMatch[6] === undefined ? 0 : Number(dtMatch[6]);
  const tzToken = dtMatch[8];

  assertValidCalendarDate(year, month, day, label, value);
  if (hour > 23 || minute > 59 || second > 59) {
    throw new RangeError(`Invalid ${label} time: ${value}`);
  }

  const localAsUtcMs = makeUtcMs(year, month, day, hour, minute, second);
  if (!tzToken) {
    const formatted =
      `${pad4(year)}${pad2(month)}${pad2(day)}` +
      `T${pad2(hour)}${pad2(minute)}${pad2(second)}`;
    return {
      mode: 'floating',
      raw,
      utcMs: localAsUtcMs,
      icsValue: formatted,
      dtstamp: `${formatted}Z`,
    };
  }

  let offsetMinutes = 0;
  if (tzToken !== 'Z' && tzToken !== 'z') {
    const sign = dtMatch[9] === '+' ? 1 : -1;
    const offHour = Number(dtMatch[10]);
    const offMin = Number(dtMatch[11]);
    if (offHour > 23 || offMin > 59) {
      throw new RangeError(`Invalid ${label} timezone offset: ${value}`);
    }
    offsetMinutes = sign * (offHour * 60 + offMin);
  }

  const utcMs = localAsUtcMs - offsetMinutes * 60_000;
  const formattedUtc = formatUtcCompact(utcMs);
  return {
    mode: 'utc',
    raw,
    utcMs,
    icsValue: formattedUtc,
    dtstamp: formattedUtc,
  };
}

function parseDateRange(data, { requireStart }) {
  const hasStart = data.start !== undefined && data.start !== null;
  const hasEnd = data.end !== undefined && data.end !== null;

  if (requireStart && !hasStart) {
    throw new RangeError('start date is required for ics');
  }

  const startInfo = hasStart ? parseIsoDate(data.start, 'start') : null;
  const endInfo = hasEnd ? parseIsoDate(data.end, 'end') : null;

  if (startInfo && endInfo) {
    if (startInfo.mode !== endInfo.mode) {
      throw new RangeError('start and end dates must use the same precision and timezone mode');
    }
    if (endInfo.utcMs <= startInfo.utcMs) {
      throw new RangeError('end date must be later than start date');
    }
  }

  return { startInfo, endInfo };
}

function escapeMarkdownCell(value) {
  return normalizeNewlines(toText(value))
    .replace(/(\\*)\|/g, '$1$1\\|')
    .replace(/\n/g, '<br>');
}

function renderMarkdown(data) {
  const sections = [];
  const titleLine = normalizeNewlines(toText(data.title)).replace(/\n+/g, ' ').trim();
  if (titleLine) {
    sections.push(`# ${titleLine}`);
  }

  const { startInfo, endInfo } = parseDateRange(data, { requireStart: false });
  if (startInfo && endInfo) {
    sections.push(`时间：${startInfo.raw} 至 ${endInfo.raw}`);
  } else if (startInfo) {
    sections.push(`时间：${startInfo.raw}`);
  } else if (endInfo) {
    sections.push(`截止：${endInfo.raw}`);
  }

  const text = normalizeNewlines(toText(data.text)).replace(/^\n+|\n+$/g, '');
  if (text.trim()) {
    sections.push(text);
  }

  const rows = validateRows(data.rows);
  if (rows && rows.length > 0) {
    const colCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
    if (colCount > 0) {
      const formatRow = (row) => {
        const cells = [];
        for (let col = 0; col < colCount; col += 1) {
          cells.push(escapeMarkdownCell(row[col]));
        }
        return `| ${cells.join(' | ')} |`;
      };
      const separator = `| ${Array(colCount).fill('---').join(' | ')} |`;
      const tableLines = [formatRow(rows[0]), separator];
      for (let r = 1; r < rows.length; r += 1) {
        tableLines.push(formatRow(rows[r]));
      }
      sections.push(tableLines.join('\n'));
    }
  }

  return sections.length > 0 ? `${sections.join('\n\n')}\n` : '';
}

function neutralizeFormula(str) {
  if (FORMULA_PREFIX_RE.test(str) || FORMULA_LEADING_WS_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

function formatCsvCell(value) {
  let str;
  if (value === undefined || value === null) {
    str = '';
  } else if (typeof value === 'number') {
    if (Number.isFinite(value)) {
      str = Object.is(value, -0) ? '0' : String(value);
    } else {
      str = neutralizeFormula(String(value));
    }
  } else if (typeof value === 'boolean') {
    str = value ? 'true' : 'false';
  } else {
    str = neutralizeFormula(String(value));
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function renderCsv(data) {
  let rows = validateRows(data.rows);
  if (rows === null) {
    const fallbackRows = [];
    for (const key of ['title', 'text', 'start', 'end']) {
      if (data[key] !== undefined && data[key] !== null && toText(data[key]) !== '') {
        fallbackRows.push([key, data[key]]);
      }
    }
    if (fallbackRows.length === 0) return '';
    rows = [['field', 'value'], ...fallbackRows];
  }

  if (rows.length === 0) return '';

  const lines = rows.map((row) => row.map(formatCsvCell).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

function escapeIcsText(value) {
  return normalizeNewlines(toText(value))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

function foldIcsLine(line) {
  const chunks = [];
  let current = '';
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = utf8Encoder.encode(ch).length;
    if (currentBytes + chBytes > ICS_MAX_LINE_BYTES) {
      chunks.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }

  chunks.push(current);
  return chunks.join('\r\n');
}

function stableHexHash(input) {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0')
  );
}

function buildIcsDescription(data) {
  const parts = [];
  const text = toText(data.text);
  if (text.trim()) {
    parts.push(normalizeNewlines(text));
  }
  const rows = validateRows(data.rows);
  if (rows && rows.length > 0) {
    const tableText = rows
      .map((row) => row.map((cell) => toText(cell)).join(' | '))
      .join('\n');
    if (tableText.trim()) {
      parts.push(tableText);
    }
  }
  return parts.join('\n\n');
}

function renderIcs(data) {
  const { startInfo, endInfo } = parseDateRange(data, { requireStart: true });
  const title = toText(data.title);
  const description = buildIcsDescription(data);

  const uidSource = [
    startInfo.icsValue,
    endInfo ? endInfo.icsValue : '',
    title,
    description,
  ].join('\0');
  const uid = `${startInfo.dtstamp}-${stableHexHash(uidSource)}@muse-office-workbench`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//muse-office-workbench//exports//ZH',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${startInfo.dtstamp}`,
    startInfo.mode === 'date'
      ? `DTSTART;VALUE=DATE:${startInfo.icsValue}`
      : `DTSTART:${startInfo.icsValue}`,
  ];

  if (endInfo) {
    lines.push(
      endInfo.mode === 'date'
        ? `DTEND;VALUE=DATE:${endInfo.icsValue}`
        : `DTEND:${endInfo.icsValue}`,
    );
  }

  if (title.trim()) {
    lines.push(`SUMMARY:${escapeIcsText(title)}`);
  }

  if (description.trim()) {
    lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function makeFile(kind, data) {
  if (typeof kind !== 'string' || !Object.hasOwn(MIME_BY_KIND, kind)) {
    throw new RangeError(`Unsupported export kind: ${String(kind)}`);
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new TypeError('data must be a plain object');
  }

  const name = sanitizeFileName(data.title, kind);
  const mime = MIME_BY_KIND[kind];
  let body;
  if (kind === 'md') {
    body = renderMarkdown(data);
  } else if (kind === 'csv') {
    body = renderCsv(data);
  } else {
    body = renderIcs(data);
  }

  return { name, mime, body };
}
