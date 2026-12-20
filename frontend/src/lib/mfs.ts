import { toEnglishDigits } from './mfsDigits';

export interface MfsMessage {
  /** "transfer" covers cash in/out: money moves between your own pockets. */
  kind: 'income' | 'expense' | 'transfer';
  amount: number;
  fee: number;
  date: string | null;
  trxId: string | null;
  provider: 'bKash' | 'Nagad' | null;
}

const money = (s: string) => Number(s.replace(/,/g, ''));
const AMOUNT = String.raw`(?:Tk|BDT|৳)\.?\s*:?\s*([\d,]+(?:\.\d+)?)`;

/**
 * Reads a pasted bKash/Nagad message. The patterns are based on common wording,
 * not on a verified set of real messages, so the user always confirms the result.
 */
export function parseMfsMessage(text: string): MfsMessage | null {
  const t = toEnglishDigits(text).replace(/\s+/g, ' ').trim();

  let kind: MfsMessage['kind'];
  if (/cash ?in|cash ?out/i.test(t)) kind = 'transfer';
  else if (/received|money received|refund/i.test(t)) kind = 'income';
  else if (/send money|payment|sent|bill|recharge|paid/i.test(t)) kind = 'expense';
  else return null;

  // The first amount that is not the fee or the remaining balance.
  const amounts = [...t.matchAll(new RegExp(AMOUNT, 'gi'))].filter(
    (m) => !/(fee|charge|balance)\s*:?\s*$/i.test(t.slice(Math.max(0, m.index - 12), m.index))
  );
  const labelled = new RegExp(String.raw`Amount\s*:?\s*(?:${AMOUNT}|([\d,]+(?:\.\d+)?))`, 'i').exec(t);
  const raw = labelled ? labelled[1] ?? labelled[2] : amounts[0]?.[1];
  if (!raw || !(money(raw) > 0)) return null;

  const fee = new RegExp(String.raw`(?:Fee|Charge)\s*:?\s*(?:Tk|BDT|৳)?\.?\s*([\d,]+(?:\.\d+)?)`, 'i').exec(t);
  const day = /\b(\d{2})\/(\d{2})\/(\d{4})\b/.exec(t);
  const trx = /(?:TrxID|TxnID|Txn ID)\s*:?\s*([A-Z0-9]{6,})/i.exec(t);

  return {
    kind,
    amount: money(raw),
    fee: fee ? money(fee[1]) : 0,
    date: day ? `${day[3]}-${day[2]}-${day[1]}` : null,
    trxId: trx ? trx[1] : null,
    provider: /nagad|TxnID/i.test(t) ? 'Nagad' : /bkash|TrxID/i.test(t) ? 'bKash' : null,
  };
}
