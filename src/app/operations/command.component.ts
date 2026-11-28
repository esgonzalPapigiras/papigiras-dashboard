import { tripReport, Report } from './report';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription, timer } from 'rxjs';
import { exhaustMap, filter } from 'rxjs/operators';
import { OperationService, batch, read } from './operation.service';
import { StadisticsService } from '../services/stadistics.service';
import { Trip, Hito, day, today, upcoming, ongoing, dateLabel, daysFrom, initials, clean, setDriver, readinessStatus, fresh } from './season';
import { DirectoryPortraits } from './directory-portraits';
import { CoordinatorThumbnails } from './coordinator-thumbnails';

@Component({ providers:[DirectoryPortraits, CoordinatorThumbnails], selector: 'app-command', templateUrl: './command.component.html' })
export class CommandComponent implements OnInit, OnDestroy {
    base = today();
    all: Trip[] = [];
    trips: Trip[] = [];
    seasons: string[] = [];
    season = '';
    scope = 'soon';
    query = '';
    category = '';
    page = 0;
    loading = true;
    error = false;
    activityLoading = false;
    photosLoading = false;
    staffLoading = false;
    fullRanking = false;
    activityError = false;
    photosError = false;
    staffError = false;
    hits = 0;
    photos = 0;
    staff = 0;
    liveStaff: number | null = null;
    liveFailed = false;
    leaders: {
        id: number;
        name: string;
        count: number;
    }[] = [];
    acts: Trip[] = [];
    soon: Trip[] = [];
    ready = 0;
    checkingDrivers = false;
    pending = 0;
    unknown = 0;
    bars: {
        label: string;
        value: number;
        height: number;
    }[] = [];
    dateLabel = dateLabel;
    status = readinessStatus;
    initials = initials;
    private loadSub: Subscription;
    private detailSub: Subscription;
    constructor(private api: OperationService, private stats: StadisticsService, public thumbnails: CoordinatorThumbnails) { }
    ngOnInit() { this.reload(); }
    reload() {
        this.loadSub?.unsubscribe();
        this.detailSub?.unsubscribe();
        this.loading = true;
        this.error = false;
        this.base = today();
        this.loadSub = this.api.trips().subscribe(rows => {
            this.all = rows;
            this.seasons = Array.from(new Set(rows.map(t => t.season))).sort().reverse();
            const saved = this.season || sessionStorage.getItem('pilo-season');
            this.season = this.seasons.includes(saved) ? saved : this.seasons.includes(this.base.slice(0, 4)) ? this.base.slice(0, 4) : this.seasons[0] || '';
            this.loading = false;
            this.change();
        }, () => { this.loading = false; this.error = true; });
    }
    change() {
        this.detailSub?.unsubscribe();
        if (this.season)
            sessionStorage.setItem('pilo-season', this.season);
        this.page = 0;
        this.category = '';
        this.trips = this.all.filter(t => t.season === this.season);
        this.acts = this.trips.filter(t => ongoing(t, this.base));
        this.soon = this.trips.filter(t => upcoming(t, this.base));
        this.countReadiness();
        const buckets = Array.from({ length: 11 }, (_, i) => {
            const dt = new Date(Date.parse(this.base + 'T12:00:00Z') + i * 86400000);
            const value = this.soon.filter(t => daysFrom(t.start, this.base) === i).length;
            return { label: i === 0 ? 'Hoy' : String(dt.getUTCDate()), value, height: 0 };
        });
        const max = Math.max(1, ...buckets.map(b => b.value));
        this.bars = buckets.map(b => ({ ...b, height: b.value / max * 100 }));
        this.hits = this.photos = this.staff = 0;
        this.leaders = [];
        this.thumbnails.show([]);
        this.activityLoading = true;
        this.activityError = this.photosError = this.staffError = false;
        const years = Array.from(new Set(this.trips.map(t => Number((t.end || t.start).slice(0, 4))).filter(v => v > 1900)));
        this.fullRanking = false;
        this.staffLoading = this.photosLoading = true;
        this.liveStaff = null;
        this.liveFailed = false;
        this.detailSub = new Subscription();
        this.detailSub.add(timer(0,15000).pipe(filter(() => !document.hidden),
            exhaustMap(() => batch(this.acts, t => read(this.api.gps(t.id), [])))).subscribe(rows => {
            this.liveFailed = rows.some(r=>r.failed);
            this.liveStaff = new Set(rows.flatMap(r=>r.value.filter(p=>fresh(p)).map(p=>p.coordinatorId))).size;
        }));
        this.checkingDrivers = !!this.trips.length;
        this.detailSub.add(this.api.drivers(this.trips).subscribe({
            next: ({tour,state}) => setDriver(tour,state),
            complete: () => { this.checkingDrivers=false; this.countReadiness(); }
        }));
        this.detailSub.add(batch(this.acts, t => read(this.api.tours.getTourCoordinators(t.id), [])).subscribe(rows => {
            this.staffLoading = false;
            this.staffError = rows.some(r => r.failed);
            this.staff = new Set(rows.flatMap(r => r.value.filter(a => a.active !== false).map(a => a.coordinatorId))).size;
        }));
        this.detailSub.add(batch(years, y => read(this.stats.bestCoordinator(y), [])).subscribe(rows => {
            this.photosLoading = false;
            this.photosError = rows.some(r => r.failed);
            const allowed = new Set(this.trips.map(t => t.code)), byTrip = new Map<string, number>();
            for (const r of rows)
                for (const v of r.value)
                    if (allowed.has(v.tourSalesUuid))
                        byTrip.set(v.tourSalesUuid, Math.max(byTrip.get(v.tourSalesUuid) || 0, Number(v.cantidadFotos) || 0));
            this.photos = Array.from(byTrip.values()).reduce((a, b) => a + b, 0);
        }));
        this.detailSub.add(batch(this.trips, t => read(this.api.hitos(t.id), [] as Hito[])).subscribe(rows => {
            this.activityLoading = false;
            this.activityError = rows.some(r => r.failed);
            const ranks = new Map<number, {
                name: string;
                count: number;
            }>();
            for (const r of rows) {
                this.hits += r.value.length;
                for (const h of r.value) {
                    const a = h.author;
                    if (!a?.coordinatorId)
                        continue;
                    const rank = ranks.get(a.coordinatorId) || { name: [a.name, a.lastname].filter(Boolean).join(' ') || 'Coordinador', count: 0 };
                    rank.count++;
                    ranks.set(a.coordinatorId, rank);
                }
            }
            this.leaders = Array.from(ranks, ([id, data]) => ({id, ...data})).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'));
            this.showRanking(this.fullRanking);
        }));
    }
    get visibleLeaders() { return this.fullRanking ? this.leaders : this.leaders.slice(0,5); }
    showRanking(full: boolean) {
        this.fullRanking = full;
        this.thumbnails.show(this.visibleLeaders.map(row => row.id));
    }
    exportTrips = () => tripReport('Control de giras',[this.season, this.tabs.find(tab=>tab[0]===this.scope)?.[1],this.category,this.query].filter(Boolean).join(' · '),this.rows);
    exportLeaders = (): Report => ({title:'Ranking de coordinadores',context:'Hitos de autoría registrada · Temporada '+this.season,
        columns:['Posición','Coordinador','Hitos'],rows:this.leaders.map((person,i)=>[i+1,person.name,person.count])});
    private countReadiness() {
        this.ready = this.trips.filter(t => !t.pending.length && !t.unknown.length).length;
        this.pending = this.trips.filter(t => t.pending.length > 0).length;
        this.unknown = this.trips.filter(t => t.unknown.length > 0).length;
    }
    get alerts() { return this.soon.filter(t => t.pending.length || t.unknown.length).length; }
    categories = [
        { key: 'Bus', label: 'Bus', icon: 'directions_bus' }, { key: 'Coordinador', label: 'Coordinador', icon: 'badge' },
        { key: 'Chofer', label: 'Chofer', icon: 'airline_seat_recline_normal' }, { key: 'Docs', label: 'Documentos', icon: 'description' },
        { key: 'Nómina', label: 'Nómina', icon: 'groups' }
    ];
    lacks(t: Trip, key: string) { return key === 'Docs' ? t.pending.some(v => v === 'Seguro' || v === 'Programa') : t.pending.includes(key); }
    missing(key: string) { return this.trips.filter(t => this.lacks(t, key)).length; }
    selectCategory(key: string) { this.scope = 'all'; this.category = this.category === key ? '' : key; this.page = 0; }
    get rows() {
        const selected = this.scope === 'soon' ? this.soon.filter(t => t.pending.length || t.unknown.length) : this.scope === 'active' ? this.acts : this.scope === 'ready' ? this.trips.filter(t => !t.pending.length && !t.unknown.length) : this.trips;
        return selected.filter(t => (!this.category || this.lacks(t, this.category)) && clean([t.school, t.course, t.destination, ...t.pending].join(' ')).includes(clean(this.query))).sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999') || a.school.localeCompare(b.school, 'es'));
    }
    tabs = [['soon', 'Próximas con alertas'], ['active', 'En curso'], ['ready', 'Completas'], ['all', 'Todas']];
    setScope(s: string) { this.scope = s; this.category = ''; this.page = 0; }
    ngOnDestroy() { this.loadSub?.unsubscribe(); this.detailSub?.unsubscribe(); }
}
