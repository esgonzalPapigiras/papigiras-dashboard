import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { day, daysFrom, today } from '../../operations/season';
import { advancePeriod, calendarWeeks, CalendarWeek, DateRange, fullDay, overlaps, PlanningState,
  planningRange, planningTitle, PlanningTrip, plusDays, shortDay, spanLabel, teamLabel, validTrip } from './tour-planning.model';

@Component({
  selector:'app-tour-planning',
  templateUrl:'./tour-planning.component.html',
  styleUrls:['./tour-planning.component.scss']
})
export class TourPlanningComponent implements OnChanges {
  @Input() plan: PlanningState;
  @Input() rows: PlanningTrip[] = [];
  @Output() planChange = new EventEmitter<Partial<PlanningState>>();

  readonly currentDay = today();
  readonly weekdays = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
  readonly scales = [{id:'dia', label:'Día'}, {id:'semana', label:'Semana'}, {id:'mes', label:'Mes'}] as const;
  readonly fullDay = fullDay;
  readonly shortDay = shortDay;
  readonly spanLabel = spanLabel;
  readonly teamLabel = teamLabel;
  range: DateRange;
  title = '';
  shown: PlanningTrip[] = [];
  undated: PlanningTrip[] = [];
  nextStart: string;
  calendar: CalendarWeek[] = [];
  weekStarts: string[] = [];
  axisDays: { date: string; number: number }[] = [];
  ganttRows: { trip: PlanningTrip; left: number; width: number; days: number; continuesLeft: boolean; continuesRight: boolean }[] = [];
  todayOffset: number | null = null;

  ngOnChanges() {
    this.range = planningRange(this.plan);
    this.title = planningTitle(this.plan, this.range);
    this.shown = this.rows.filter(t => overlaps(t, this.range));
    this.undated = this.rows.filter(t => !validTrip(t));
    this.nextStart = this.rows.reduce((first, trip) =>
      validTrip(trip) && trip.start > this.range.end && (!first || trip.start < first) ? trip.start : first, '');
    if (this.plan.view === 'cronograma') {
      this.buildGantt();
      return;
    }
    if (this.plan.scale !== 'dia') {
      const ordered = this.shown.slice().sort((a,b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end) ||
        a.school.localeCompare(b.school, 'es') || a.id - b.id);
      this.calendar = calendarWeeks(this.range, ordered, this.plan.scale === 'mes');
    }
  }

  private buildGantt() {
    const days = this.plan.weeks * 7;
    this.weekStarts = Array.from({ length:this.plan.weeks }, (_, i) => plusDays(this.range.start, i * 7));
    this.axisDays = Array.from({ length:days }, (_, i) => {
      const date = plusDays(this.range.start, i);
      return {date, number:Number(date.slice(-2))};
    });
    const index = daysFrom(this.currentDay, this.range.start);
    this.todayOffset = index >= 0 && index < days ? (index + .5) * 100 / days : null;
    this.ganttRows = this.shown.map(trip => {
      const first = Math.max(0, daysFrom(trip.start, this.range.start));
      const last = Math.min(days - 1, daysFrom(trip.end, this.range.start));
      return { trip, left:100 * first / days, width:100 * (last - first + 1) / days,
        days:daysFrom(trip.end, trip.start) + 1, continuesLeft:trip.start < this.range.start, continuesRight:trip.end > this.range.end };
    });
  }
  go(date: string) {
    if (day(date) && date < '9999-01-01') this.planChange.emit({date});
  }
  step(direction: number) { this.go(advancePeriod(this.plan, direction)); }
  openDay(date: string) { this.planChange.emit({view:'calendario', scale:'dia', date}); }
  status(t: PlanningTrip) {
    if (t.end < this.currentDay) return 'finalizada';
    return t.start > this.currentDay ? 'proxima' : 'en-curso';
  }
  dayEvent(t: PlanningTrip) {
    if (t.start === t.end) return 'Salida y regreso';
    if (t.start === this.plan.date) return 'Salida';
    if (t.end === this.plan.date) return 'Regreso';
    return 'En viaje';
  }
  tripLabel(t: PlanningTrip) {
    const labels = {'proxima':'Próxima', 'en-curso':'En curso', 'finalizada':'Finalizada'};
    return [t.school, t.course, t.destination, spanLabel(t), labels[this.status(t)]].filter(Boolean).join(' · ');
  }
  trackTrip(_index: number, trip: PlanningTrip) { return trip.id; }
}
