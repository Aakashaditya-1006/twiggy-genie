const RANGE_PATTERN = /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|–|—|to)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/gi;

function parseClockTime(value: string): number | null {
  const match = value.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const meridiem = match[3]?.toLowerCase();
  if (minutes > 59 || hours > (meridiem ? 12 : 23) || hours < (meridiem ? 1 : 0)) return null;
  if (meridiem) {
    hours %= 12;
    if (meridiem === 'pm') hours += 12;
  }
  return hours * 60 + minutes;
}

/**
 * Returns false for missing or unrecognized schedules. Unknown hours must never
 * be treated as permission to place an order.
 */
export function isWithinOpeningHours(openHours: string, now = new Date(process.env.TWIGGY_TEST_NOW ?? Date.now())): boolean {
  if (typeof openHours !== 'string' || !openHours.trim()) return false;
  const text = openHours.trim().toLowerCase();
  if (/^(?:open\s*)?(?:24\s*(?:hours|hrs)|24\s*[x×/]\s*7|always open)$/i.test(text)) return true;
  if (/^(?:closed|close|off|not open)$/i.test(text)) return false;

  const matches = [...text.matchAll(RANGE_PATTERN)];
  if (!matches.length) return false;
  const remainder = text.replace(RANGE_PATTERN, '').replace(/\band\b/gi, '').replace(/[\s,;&]+/g, '');
  if (remainder.length > 0) return false;

  const windows = matches.map(match => ({
    start: parseClockTime(match[1]),
    end: parseClockTime(match[2])
  }));
  if (windows.some(window => window.start === null || window.end === null || window.start === window.end)) return false;

  const localTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(now);
  const [hours, minutes] = localTime.split(':').map(Number);
  const current = hours * 60 + minutes;
  return windows.some(window => {
    const start = window.start as number;
    const end = window.end as number;
    return start < end ? current >= start && current < end : current >= start || current < end;
  });
}
