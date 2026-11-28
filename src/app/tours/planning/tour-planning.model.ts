import { day, daysFrom, Trip } from '../../operations/season';

export type TourView = 'lista' | 'cronograma' | 'calendario';
export type CalendarScale = 'dia' | 'semana' | 'mes';
export interface PlanningState { view: TourView; date: string; scale: CalendarScale; weeks: number; }
export interface PlanningTrip extends Trip { teamNames?: string[] | null; }
export interface DateRange { start: string; end: string; }
export interface CalendarDay { date: string; number: number; inPeriod: boolean; count: number; more: number; }
export interface CalendarBar { trip: PlanningTrip; column: number; span: number; lane: number; }
export interface CalendarWeek { days: CalendarDay[]; bars: CalendarBar[]; }

const DAY_MS = 86400000;
const makeFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-CL', { timeZone:'UTC', ...options });
const monthTitle = makeFormat({ month:'long', year:'numeric' });
const dayTitle = makeFormat({ weekday:'long', day:'numeric', month:'long', year:'numeric' });
const shortDate = makeFormat({ day:'numeric', month:'short' });
function utc(date: string) { return new Date(date + 'T12:00:00Z'); }
function iso(date: Date) { return date.toISOString().slice(0, 10); }

export function planningState(params: { get(key: string): string | null }, today: string): PlanningState {
  const view = params.get('vista');
  const scale = params.get('escala');
  const weeks = Number(params.get('semanas'));
  const date = day(params.get('fecha'));
  return {
    view: view === 'calendario' || view === 'cronograma' ? view : 'lista',
    date: date && date < '9999-01-01' ? date : today,
    scale: scale === 'dia' || scale === 'semana' ? scale : 'mes',
    weeks: weeks === 2 || weeks === 8 ? weeks : 4
  };
}

export function plusDays(date: string, n: number): string { return iso(new Date(utc(date).getTime() + n * DAY_MS)); }
function firstOfMonth(date: string, offset = 0) {
  const d = utc(date);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + offset);
  return iso(d);
}
function monday(date: string) { return plusDays(date, -((utc(date).getUTCDay() + 6) % 7)); }

export function planningRange(s: PlanningState): DateRange {
  if (s.view === 'calendario' && s.scale === 'mes') {
    return { start:firstOfMonth(s.date), end:plusDays(firstOfMonth(s.date, 1), -1) };
  }
  if (s.view === 'calendario' && s.scale === 'dia') return { start:s.date, end:s.date };
  const start = monday(s.date);
  return { start, end:plusDays(start, (s.view === 'cronograma' ? s.weeks : 1) * 7 - 1) };
}

export function advancePeriod(s: PlanningState, direction: number): string {
  if (s.view === 'calendario' && s.scale === 'mes') {
    const first = firstOfMonth(s.date, direction);
    const lastDay = Number(plusDays(firstOfMonth(first, 1), -1).slice(-2));
    return plusDays(first, Math.min(Number(s.date.slice(-2)), lastDay) - 1);
  }
  const days = s.view === 'cronograma' ? 7 * s.weeks : s.scale === 'semana' ? 7 : 1;
  return plusDays(s.date, direction * days);
}
export function validTrip(trip: Trip) { return !!(trip.start && trip.end && trip.start <= trip.end); }
export function overlaps(trip: Trip, range: DateRange) {
  return validTrip(trip) && trip.start <= range.end && trip.end >= range.start;
}
export function shortDay(date: string) { return shortDate.format(utc(date)).replace(/\./g, ''); }
export function fullDay(date: string) { return dayTitle.format(utc(date)); }
export function spanLabel(r: DateRange) {
  if (r.start === r.end) return shortDay(r.start)+' '+r.start.slice(0,4);
  const sameYear = r.start.slice(0,4) === r.end.slice(0,4);
  const left = r.start.slice(0,7) === r.end.slice(0,7) ? String(Number(r.start.slice(-2))) : shortDay(r.start);
  return left + (sameYear ? '' : ' '+r.start.slice(0,4)) + ' – ' + shortDay(r.end) + ' ' + r.end.slice(0,4);
}
export function planningTitle(s: PlanningState, range: DateRange) {
  const date = utc(s.date);
  if (s.view === 'calendario' && s.scale === 'mes') return monthTitle.format(date);
  if (s.view === 'calendario' && s.scale === 'dia') return fullDay(s.date);
  return spanLabel(range);
}
export function teamLabel(t: PlanningTrip, withRole = true) {
  if (t.teamNames === null) return 'Equipo por verificar';
  if (t.teamNames === undefined) return 'Consultando equipo…';
  if (!t.teamNames.length) return 'Sin coordinador asignado';
  const role = t.teamNames.length === 1 ? 'Coordinador · ' : 'Coordinadores · ';
  return (withRole ? role : '') + t.teamNames.join(' · ');
}

export function calendarWeeks(range: DateRange, trips: PlanningTrip[], monthly: boolean): CalendarWeek[] {
  const weeks: CalendarWeek[] = [];
  for (let first = monday(range.start); first <= range.end; first = plusDays(first, 7)) {
    const days = Array.from({ length:7 }, (_, i) => {
      const date = plusDays(first, i);
      return { date, number:Number(date.slice(-2)), inPeriod:date >= range.start && date <= range.end, count:0, more:0 };
    });
    const bars: CalendarBar[] = [];
    // Keep trips on the same lane while freeing space for previously hidden trips as others end.
    const lanes: (CalendarBar | undefined)[] = [];
    days.forEach((cell, index) => {
      if (!cell.inPeriod) return;
      const active = trips.filter(trip => trip.start <= cell.date && trip.end >= cell.date);
      cell.count = active.length;
      const assigned = new Set<number>();
      lanes.forEach((bar, lane) => {
        if (bar && bar.trip.end >= cell.date) {
          bar.span++;
          assigned.add(bar.trip.id);
        } else lanes[lane] = undefined;
      });
      for (const trip of active) {
        if (assigned.has(trip.id)) continue;
        let lane = lanes.findIndex(slot => !slot);
        if (lane < 0) lane = lanes.length;
        if (monthly && lane >= 2) break;
        const bar = {trip, column:index + 1, span:1, lane:lane + 1};
        lanes[lane] = bar;
        bars.push(bar);
        assigned.add(trip.id);
      }
      cell.more = active.length - assigned.size;
    });
    weeks.push({days, bars});
  }
  return weeks;
}
