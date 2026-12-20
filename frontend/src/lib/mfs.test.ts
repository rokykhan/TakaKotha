import { describe, expect, it } from 'vitest';
import { parseMfsMessage } from './mfs';

describe('parseMfsMessage', () => {
  it('reads money received and ignores the balance', () => {
    const m = parseMfsMessage(
      'You have received Tk 1,500.00 from 01XXXXXXXXX. Fee Tk 0.00. Balance Tk 2,300.00. TrxID ABC123XYZ at 25/12/2026 14:30'
    );
    expect(m).toEqual({ kind: 'income', amount: 1500, fee: 0, date: '2026-12-25', trxId: 'ABC123XYZ', provider: 'bKash' });
  });

  it('reads a payment with its fee', () => {
    const m = parseMfsMessage('Send Money Tk 500.00 to 01XXXXXXXXX successful. Fee Tk 5.00. Balance Tk 100.00. TrxID QWE456RTY');
    expect(m).toMatchObject({ kind: 'expense', amount: 500, fee: 5 });
  });

  it('reads the line-by-line style', () => {
    const m = parseMfsMessage('Money Received.\nAmount: Tk 250.00\nSender: 01XXXXXXXXX\nTxnID: 71ABCDEF\nBalance: Tk 900.00\n01/06/2026 10:00');
    expect(m).toMatchObject({ kind: 'income', amount: 250, date: '2026-06-01', provider: 'Nagad' });
  });

  it('treats cash in and cash out as transfers', () => {
    expect(parseMfsMessage('Cash Out Tk 1,000.00 to 01XXXXXXXXX successful. Fee Tk 18.50.')?.kind).toBe('transfer');
  });

  it('returns null for other text', () => {
    expect(parseMfsMessage('আগামীকাল দেখা হবে')).toBeNull();
    expect(parseMfsMessage('Your balance is Tk 500.00')).toBeNull();
  });
});
