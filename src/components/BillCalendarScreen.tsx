import React, { useMemo, useState } from 'react';
import { ArrowLeft, Bell, CheckCircle2, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { BillingFrequency } from '../types/vault';
import {
  daysInMonth,
  formatMoney,
  getYearMonth,
  parseCurrencyToCents,
  toISODate,
} from '../engine/ledger';
import { makeId, markBillPaidAction } from '../engine/actions';
import { SilverAsset } from './SilverAsset';
import { BottomSheet } from './BottomSheet';

interface CalendarEvent {
  id: string;
  date: string;
  title: string;
  amountCents?: number;
  kind: 'payday' | 'bill' | 'subscription' | 'reminder';
  billId?: string;
  paid?: boolean;
}

export const BillCalendarScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { state, commit, notify } = useVault();
  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;
  const todayISO = toISODate(new Date());

  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [openAddBill, setOpenAddBill] = useState(false);

  // Add bill form
  const [billName, setBillName] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billDate, setBillDate] = useState(todayISO);
  const [billFreq, setBillFreq] = useState<BillingFrequency>('monthly');
  const [billEnvId, setBillEnvId] = useState('');
  const [billReminder, setBillReminder] = useState('3');

  const activeEnvelopes = state.envelopes.filter((e) => e.workspaceId === wsId && !e.archived);

  const events = useMemo<CalendarEvent[]>(() => {
    const list: CalendarEvent[] = [];
    if (state.user.nextPayday) {
      list.push({
        id: 'ev_payday',
        date: state.user.nextPayday,
        title: 'Next Payday',
        amountCents: state.user.typicalPaycheckCents || undefined,
        kind: 'payday',
      });
    }
    for (const bill of state.recurringPayments) {
      if (bill.workspaceId !== wsId || !bill.active) continue;
      const periodKey = `${bill.id}:${getYearMonth(bill.nextDueDate)}`;
      list.push({
        id: `bill_${bill.id}`,
        date: bill.nextDueDate,
        title: bill.name,
        amountCents: bill.amountCents,
        kind: 'bill',
        billId: bill.id,
        paid: bill.lastPaidPeriodKey === periodKey,
      });
    }
    for (const sub of state.subscriptions) {
      if (sub.workspaceId !== wsId || sub.status !== 'active') continue;
      list.push({
        id: `sub_${sub.id}`,
        date: sub.nextRenewalDate,
        title: `${sub.name} Renewal`,
        amountCents: sub.amountCents,
        kind: 'subscription',
      });
    }
    for (const rem of state.reminders) {
      if (rem.workspaceId !== wsId || rem.dismissed) continue;
      list.push({
        id: `rem_${rem.id}`,
        date: rem.dueDate,
        title: rem.title,
        amountCents: rem.amountCents,
        kind: 'reminder',
      });
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [state.user.nextPayday, state.user.typicalPaycheckCents, state.recurringPayments, state.subscriptions, state.reminders, wsId]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const arr = map.get(ev.date) ?? [];
      arr.push(ev);
      map.set(ev.date, arr);
    }
    return map;
  }, [events]);

  const totalDays = daysInMonth(viewMonth.year, viewMonth.month);
  const firstWeekday = new Date(viewMonth.year, viewMonth.month - 1, 1).getDay();
  const monthLabel = new Date(viewMonth.year, viewMonth.month - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => {
      let m = prev.month + delta;
      let y = prev.year;
      if (m < 1) {
        m = 12;
        y -= 1;
      } else if (m > 12) {
        m = 1;
        y += 1;
      }
      return { year: y, month: m };
    });
  };

  const selectedDayEvents = eventsByDate.get(selectedDate) ?? [];

  const handleAddBill = (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseCurrencyToCents(billAmount);
    if (!billName.trim() || cents <= 0) {
      notify('Enter a bill name and valid amount.', 'warning');
      return;
    }
    const now = new Date().toISOString();
    commit(
      (prev) => ({
        ...prev,
        recurringPayments: [
          {
            id: makeId('bill'),
            workspaceId: wsId,
            name: billName.trim(),
            amountCents: cents,
            frequency: billFreq,
            nextDueDate: billDate,
            envelopeId: billEnvId || undefined,
            accountId: prev.accounts.find((a) => a.workspaceId === wsId)?.id,
            reminderDaysBefore: parseInt(billReminder, 10) || 3,
            active: true,
            createdAt: now,
          },
          ...prev.recurringPayments,
        ],
      }),
      `Scheduled bill "${billName.trim()}"`
    );
    setOpenAddBill(false);
    setBillName('');
    setBillAmount('');
  };

  const handleMarkPaid = (billId: string) => {
    const res = markBillPaidAction(state, billId, todayISO);
    if (res.error) {
      notify(res.error, 'warning');
      return;
    }
    commit(() => res.state, 'Bill marked paid and recorded in ledger', true);
  };

  const requestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      notify('Browser notifications are not supported here — in-app reminders remain active.');
      return;
    }
    const perm = await Notification.requestPermission();
    notify(
      perm === 'granted'
        ? 'Bill reminder notifications enabled.'
        : 'Browser notifications blocked — in-app reminder center will be used.'
    );
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-2 -ml-2 inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer"
        >
          <ArrowLeft size={18} /> Back
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={requestBrowserNotifications}
            aria-label="Enable reminder alerts"
            className="min-h-[44px] min-w-[44px] rounded-2xl vault-card inline-flex items-center justify-center cursor-pointer"
          >
            <Bell size={16} />
          </button>
          <button
            type="button"
            onClick={() => setOpenAddBill(true)}
            className="min-h-[44px] px-4 rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={15} /> Add Bill
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="vault-card rounded-[22px] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <SilverAsset id="payday" size={38} shadow={false} />
            <h1 className="text-[19px] font-semibold tracking-tight">{monthLabel}</h1>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[var(--v-surface-2)] inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-[var(--v-surface-2)] inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[var(--v-text-muted)]">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: firstWeekday }).map((_, i) => (
            <div key={`pad-${i}`} />
          ))}
          {Array.from({ length: totalDays }).map((_, i) => {
            const dayNum = i + 1;
            const iso = `${viewMonth.year}-${String(viewMonth.month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
            const dayEvs = eventsByDate.get(iso) ?? [];
            const isSelected = iso === selectedDate;
            const isToday = iso === todayISO;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDate(iso)}
                className={`min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-1 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--v-action)] text-[var(--v-action-fg)]'
                    : isToday
                    ? 'bg-[var(--v-surface-2)] border border-[var(--v-action)]/40'
                    : 'hover:bg-[var(--v-surface-2)]'
                }`}
              >
                <span>{dayNum}</span>
                {dayEvs.length > 0 && (
                  <div className="flex items-center gap-0.5">
                    {dayEvs.slice(0, 3).map((ev) => (
                      <span
                        key={ev.id}
                        className={`w-1.5 h-1.5 rounded-full ${
                          ev.kind === 'payday'
                            ? 'bg-[var(--v-positive)]'
                            : isSelected
                            ? 'bg-[var(--v-action-fg)]'
                            : 'bg-[var(--v-graphite)]'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Events */}
      <section className="vault-card rounded-[20px] p-4 sm:p-5 space-y-3">
        <div className="text-sm font-semibold">Events on {selectedDate}</div>
        {selectedDayEvents.length === 0 ? (
          <p className="text-xs text-[var(--v-text-muted)]">No bills, renewals, or paydays scheduled on this date.</p>
        ) : (
          <div className="divide-y divide-[var(--v-border)]">
            {selectedDayEvents.map((ev) => (
              <div key={ev.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">{ev.title}</div>
                  <div className="text-xs text-[var(--v-text-muted)] capitalize">{ev.kind}</div>
                </div>
                <div className="flex items-center gap-2.5">
                  {ev.amountCents !== undefined && (
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        ev.kind === 'payday' ? 'text-[var(--v-positive)]' : ''
                      }`}
                    >
                      {formatMoney(ev.amountCents, currency, hide)}
                    </span>
                  )}
                  {ev.billId && !ev.paid && (
                    <button
                      type="button"
                      onClick={() => handleMarkPaid(ev.billId!)}
                      className="min-h-[36px] px-3 rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 size={13} /> Mark Paid
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Chronological Upcoming Payments */}
      <section className="vault-card rounded-[20px] p-4 sm:p-5 space-y-3">
        <h2 className="text-[16px] font-semibold">Upcoming Schedule</h2>
        {events.length === 0 ? (
          <p className="text-xs text-[var(--v-text-muted)]">Add recurring bills or subscriptions to see your timeline.</p>
        ) : (
          <div className="divide-y divide-[var(--v-border)]">
            {events.slice(0, 10).map((ev) => (
              <div key={ev.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">{ev.title}</div>
                  <div className="text-xs text-[var(--v-text-muted)]">
                    {ev.date} · <span className="capitalize">{ev.kind}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {ev.amountCents !== undefined && (
                    <span className="text-sm font-semibold tabular-nums">
                      {formatMoney(ev.amountCents, currency, hide)}
                    </span>
                  )}
                  {ev.billId && !ev.paid && (
                    <button
                      type="button"
                      onClick={() => handleMarkPaid(ev.billId!)}
                      className="px-3 min-h-[34px] rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold cursor-pointer"
                    >
                      Mark Paid
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <BottomSheet open={openAddBill} onClose={() => setOpenAddBill(false)} title="Add Recurring Bill">
        <form onSubmit={handleAddBill} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Bill name</label>
            <input
              type="text"
              value={billName}
              onChange={(e) => setBillName(e.target.value)}
              placeholder="e.g. Rent, Electric, Car Insurance"
              className="w-full min-h-[46px] px-4 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Amount</label>
              <input
                type="text"
                inputMode="decimal"
                value={billAmount}
                onChange={(e) => setBillAmount(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Next due date</label>
              <input
                type="date"
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Frequency</label>
              <select
                value={billFreq}
                onChange={(e) => setBillFreq(e.target.value as BillingFrequency)}
                className="w-full min-h-[44px] px-3 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              >
                <option value="weekly">Weekly</option>
                <option value="biweekly">Biweekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Reminder</label>
              <select
                value={billReminder}
                onChange={(e) => setBillReminder(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              >
                <option value="7">7 days before</option>
                <option value="3">3 days before</option>
                <option value="1">1 day before</option>
                <option value="0">On due date</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Linked envelope</label>
            <select
              value={billEnvId}
              onChange={(e) => setBillEnvId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
            >
              <option value="">None</option>
              {activeEnvelopes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-sm font-semibold cursor-pointer"
          >
            Save Bill
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
