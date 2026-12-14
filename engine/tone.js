// One tone label per party, with the numbers that produced it.
//
// "Tone" here means how the person comes across in this conversation, not what
// they feel inside. A party can be warm in one chat and cold in another, so the
// label is always tied to the messages it came from.

const LABELS = {
  warm: { ar: 'ودود ومهتم', test: (r) => r.warm >= 0.25 && r.conflict < 0.1 },
  tense: { ar: 'متوتر وزعلان', test: (r) => r.conflict >= 0.12 || r.reproach >= 0.25 },
  repairing: { ar: 'بيحاول يصلّح', test: (r) => r.repair >= 0.15 },
  cold: { ar: 'بارد ومختصر', test: (r) => r.cold >= 0.18 },
  practical: { ar: 'عملي ومباشر', test: (r) => r.logistics >= 0.4 },
  neutral: { ar: 'محايد', test: () => true },
};

const ORDER = ['tense', 'repairing', 'cold', 'warm', 'practical', 'neutral'];

export function toneFor(party) {
  const rates = party.rates;
  const picked = ORDER.find((key) => LABELS[key].test(rates)) || 'neutral';
  const sample = party.messages;
  const drivers = [];
  if (rates.conflict >= 0.12) drivers.push(`${Math.round(rates.conflict * 100)}٪ رسايل خلاف`);
  if (rates.reproach >= 0.25) drivers.push(`${Math.round(rates.reproach * 100)}٪ عتاب`);
  if (rates.repair >= 0.15) drivers.push(`${Math.round(rates.repair * 100)}٪ اعتذار/إصلاح`);
  if (rates.warm >= 0.25) drivers.push(`${Math.round(rates.warm * 100)}٪ كلام دافي`);
  if (rates.cold >= 0.18) drivers.push(`${Math.round(rates.cold * 100)}٪ برود`);
  if (rates.logistics >= 0.4) drivers.push(`${Math.round(rates.logistics * 100)}٪ كلام عملي`);
  return {
    party: party.name,
    tone: LABELS[picked].ar,
    key: picked,
    confidence: Number(Math.min(0.88, 0.3 + Math.min(0.5, sample / 20) + (drivers.length ? 0.08 : 0)).toFixed(2)),
    messages: sample,
    drivers,
    topLabels: party.topLabels.slice(0, 4),
  };
}
