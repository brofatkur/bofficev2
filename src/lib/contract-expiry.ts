import type { Contract } from './types';

export type ExpiryPeriod = 'all' | 'this_month' | 'next_month' | 'custom';
export type ReminderChannel = 'email' | 'whatsapp';

export function baliDate(date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Makassar' }).format(date);
}

export function expiryRange(period: ExpiryPeriod, from: string, to: string, today: string) {
  if (period === 'all') return null;
  if (period === 'custom') return { from, to };

  const [year, month] = today.split('-').map(Number);
  const offset = period === 'next_month' ? 1 : 0;
  return {
    from: offset ? new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10) : today,
    to: new Date(Date.UTC(year, month + offset, 0)).toISOString().slice(0, 10),
  };
}

export function canRemindContract(contract: Pick<Contract, 'endDate' | 'status'>, today: string) {
  return (contract.status === 'active' || contract.status === 'expiring_soon')
    && /^\d{4}-\d{2}-\d{2}$/.test(contract.endDate)
    && contract.endDate >= today;
}

export function formatContractDate(date: string) {
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`));
}
