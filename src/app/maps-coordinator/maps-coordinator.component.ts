import { Report } from '../operations/report';
import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription, from, of, timer, fromEvent } from 'rxjs';
import { auditTime, exhaustMap, filter, map, mergeMap, finalize } from 'rxjs/operators';
import { CoordinatorThumbnails } from '../operations/coordinator-thumbnails';
import { CoordinatorService } from '../services/coordinator.service';
import { DirectoryPortraits } from '../operations/directory-portraits';
import * as L from 'leaflet';
import { OperationService, read } from '../operations/operation.service';
import { Trip, Signal, Hito, coords, day, today, ongoing, daysFrom, fresh, initials, clean } from '../operations/season';
import { TourCoordinatorAssignment } from '../models/tourCoordinatorAssignment';
interface Point {
    key: string;
    trip: Trip;
    name: string;
    author: number;
    lat: number;
    lng: number;
    stamp: string;
    date: string;
    live: boolean;
    kind: 'hito' | 'gps';
    description: string;
}
@Component({ selector: 'app-maps-coordinator', templateUrl: './maps-coordinator.component.html', styleUrls: ['./maps-coordinator.component.scss'], providers: [DirectoryPortraits, CoordinatorThumbnails] })
export class MapsCoordinatorComponent implements AfterViewInit, OnDestroy {
    @ViewChild('canvas')
    canvas: ElementRef;
    all: Trip[] = [];
    seasons: string[] = [];
    season = '';
    phase = 'todas';
    selection: number[] = [];
    authors: number[] = [];
    from = '';
    until = '';
    colorMode = 'gira';
    showMarks = true;
    showPeople = true;
    points: Point[] = [];
    chosen: Point = null;
    people: {
        id: number;
        name: string;
    }[] = [];
    busy = true;
    gpsBusy = false;
    error = '';
    search = '';
    tripQuery = '';
    personQuery = '';
    lastHitos = '';
    missingLocations = 0;
    hitoCount = 0;
    hitoBusy = false;
    private frame = 0;
    private badHitos = new Set<number>();
    private badTeams = new Set<number>();
    get hitoErrors() { return this.badHitos.size; }
    get teamErrors() { return this.badTeams.size; }
    get matchingTrips() {
        const words = clean(this.tripQuery).trim().split(/\s+/);
        return this.available.filter(t => words.every(word => clean([t.school,t.course,t.code,t.destination].join(' ')).includes(word)));
    }
    get matchingPeople() { return this.people.filter(p => clean(p.name).includes(clean(this.personQuery).trim())); }
    clearFilters() {
        this.search = this.from = this.until = this.tripQuery = this.personQuery = '';
        this.showMarks = this.showPeople = true;
        this.phase = 'todas';
        this.changeSeason();
    }
    private queueRender() {
        if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
    }
    private clock() { return new Date().toLocaleTimeString('es-CL'); }
    gpsError = false;
    tilesFailed = false;
    last = '';
    limitList = 18;
    private trips: Trip[] = [];
    private atlas: any;
    private pins = new Map<string, any>();
    private layers = new Map<string, string>();
    private gps = new Map<number, Signal[]>();
    private hitos = new Map<number, Hito[]>();
    private teams = new Map<number, TourCoordinatorAssignment[]>();
    private badGPS = new Set<number>();
    private scopes = new Subscription();
    private life = new Subscription();
    private fitNext = true;
    private firstPointFitted = false;
    private firstGPS = true;
    private firstHitos = true;
    private observer: ResizeObserver;
    private readonly palette = ['#116d60', '#9a4c22', '#6455a0', '#2068a2', '#9d4567', '#58723a', '#975b04', '#246d80'];
    readonly summaryOnly = this.route.snapshot.queryParamMap.get('resumen') === '1';
    get verifiedTours() { return this.gps.size; }
    get totalTours() { return this.trips.length; }
    summaryPeople = 0;
    summaryRecent = 0;
    lastSignal = '';
    constructor(private api: OperationService, private route: ActivatedRoute, public thumbnails: CoordinatorThumbnails, private coordinators: CoordinatorService) { }
    ngAfterViewInit() {
        if (!this.summaryOnly) this.initMap();
        this.life.add(fromEvent(document, 'visibilitychange').subscribe(() => {
            if (!document.hidden && this.trips.length) this.startFeed(false);
        }));
        this.load();
    }
    private initMap() {
        this.atlas = L.map(this.canvas.nativeElement, { zoomControl: false, scrollWheelZoom: true }).setView([-38, -71.7], 6);
        L.control.zoom({ position: 'bottomright' }).addTo(this.atlas);
        const tiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19, attribution: 'Tiles © Esri, HERE, Garmin, OpenStreetMap contributors' }).addTo(this.atlas);
        tiles.on('tileerror', () => this.tilesFailed = true);
        tiles.on('tileload', () => this.tilesFailed = false);
        this.observer = new ResizeObserver(() => this.atlas.invalidateSize());
        this.observer.observe(this.canvas.nativeElement);
        this.life.add(this.thumbnails.changes.pipe(auditTime(0)).subscribe(() => this.render()));
        this.atlas.on('dragstart', () => this.fitNext = false);
    }
    load() {
        this.busy = true;
        this.error = '';
        this.life.add(this.api.trips().subscribe(rows => {
            this.all = rows;
            this.seasons = Array.from(new Set(rows.map(t => t.season))).sort().reverse();
            const selectedTrip = rows.find(t => t.id === Number(this.route.snapshot.queryParamMap.get('gira')));
            const wanted = selectedTrip?.season || this.route.snapshot.queryParamMap.get('temporada') || sessionStorage.getItem('pilo-season');
            this.season = this.seasons.includes(wanted) ? wanted : this.seasons.includes(today().slice(0, 4)) ? today().slice(0, 4) : this.seasons[0] || '';
            this.busy = false;
            const params = this.route.snapshot.queryParamMap;
            this.search = params.get('buscar') || '';
            const ids = (key: string) => Array.from(new Set((params.get(key) || '').split(',').map(Number).filter(n => Number.isSafeInteger(n) && n > 0)));
            this.phase = !selectedTrip && params.get('estado') === 'activas' ? 'activas' : 'todas';
            const selected = selectedTrip ? [selectedTrip.id] : ids('giras');
            this.selection = selected.filter(id=>this.available.some(t=>t.id===id));
            this.authors = ids('autores');
            this.from = day(params.get('desde')); this.until = day(params.get('hasta'));
            this.colorMode = params.get('color') === 'coordinador' ? 'coordinador' : 'gira';
            this.showMarks = params.get('hitos') !== '0'; this.showPeople = params.get('personas') !== '0';
            if (this.season) sessionStorage.setItem('pilo-season',this.season);
            this.startFeed();
        }, () => { this.busy = false; this.error = 'No se pudieron leer las giras.'; }));
    }
    get windowFilters() {
        return {buscar:this.search || null,temporada:this.season,estado:this.phase,giras:this.selection.join(',')||null,autores:this.authors.join(',')||null,
            desde:this.from||null,hasta:this.until||null,color:this.colorMode,hitos:this.showMarks?null:'0',personas:this.showPeople?null:'0'};
    }
    get available() { return this.all.filter(t => t.season === this.season && (this.phase !== 'activas' || ongoing(t, today()))).sort((a, b) => a.school.localeCompare(b.school, 'es')); }
    changeSeason() { this.selection = []; this.authors = []; if (this.season)
        sessionStorage.setItem('pilo-season', this.season); this.startFeed(); }
    toggleTrip(id: number) { this.selection = this.toggle(this.selection, id); this.authors = []; this.startFeed(); }
    togglePerson(id: number) { this.authors = this.toggle(this.authors, id); this.fitNext = true; this.render(); }
    private toggle(list: number[], id: number) { return list.includes(id) ? list.filter(n => n !== id) : list.concat(id); }
    get invalidRange() { return this.from && this.until && this.from > this.until; }
    startFeed(clear = true) {
        this.scopes.unsubscribe();
        this.scopes = new Subscription();
        this.trips = this.available.filter(t => !this.selection.length || this.selection.includes(t.id));
        if (clear) {
            this.fitNext = true;
            this.firstPointFitted = false;
            this.chosen = null;
            this.last = '';
            this.hitos.clear();
            this.gps.clear();
            this.teams.clear();
            this.badGPS.clear();
            this.badHitos.clear(); this.badTeams.clear(); this.lastHitos = ''; this.gpsError = false;
        }
        this.firstGPS = this.firstHitos = this.trips.length > 0;
        this.render();
        this.hitoBusy = this.gpsBusy = this.trips.length > 0;
        if (!this.trips.length)
            return;
        // Poll selected and ongoing trips frequently. Revisit the rest of the season
        // periodically so a previously quiet trip can acquire its first signal or hito.
        const due = (t: Trip) => this.selection.includes(t.id) || ongoing(t,today()) ||
            daysFrom(t.start,today()) === 1 || this.gps.get(t.id)?.some(p => fresh(p));
        let reported: Set<string> | null = null;
        this.scopes.add(timer(0,5000).pipe(filter(() => !document.hidden), exhaustMap(tick =>
            (this.trips.length > 1 && !this.selection.length && tick % 6 === 0
                ? read(this.coordinators.getcoordinatorPosition(), []) : of(null)).pipe(mergeMap(index => {
                if (index) reported = index.failed ? null : new Set(index.value.map(position => position.uuidTour));
                const trips = this.trips.filter(t => this.trips.length === 1 || due(t) ||
                    (reported?.has(t.code) && tick % 6 === 0) ||
                    (reported === null ? tick % 12 === 0 : tick % 60 === 12));
                if (index && !index.failed && !trips.length) { this.last = this.clock(); this.gpsBusy = false; }
                return from(trips.sort((a,b) => Number(!!reported?.has(b.code)) - Number(!!reported?.has(a.code)))).pipe(
                    mergeMap(t => read(this.api.gps(t.id), []).pipe(map(result => ({t, result}))), 4));
            }), finalize(() => { this.firstGPS = false; this.queueRender(); }))
        )).subscribe(({t,result}) => {
            this.gpsBusy = false;
            if (result.failed) this.badGPS.add(t.id);
            else { this.badGPS.delete(t.id); this.gps.set(t.id,result.value); this.last = this.clock(); }
            this.gpsError = this.badGPS.size > 0;
            this.queueRender();
        }));
        if (this.summaryOnly) { this.firstHitos = this.hitoBusy = false; return; }
        this.hitoBusy = true;
        this.scopes.add(timer(0,15000).pipe(filter(() => !document.hidden), exhaustMap(tick =>
            from(this.trips.filter(t => due(t) || tick % 4 === 0)).pipe(mergeMap(t =>
                read(this.api.hitos(t.id), []).pipe(map(result => ({t, result}))), 4),
                finalize(() => { this.firstHitos = false; this.hitoBusy = false; this.queueRender(); }))
        )).subscribe(({t,result}) => {
            if (result.failed) this.badHitos.add(t.id);
            else { this.badHitos.delete(t.id); this.hitos.set(t.id,result.value); this.lastHitos = this.clock(); }
            this.queueRender();
        }));
        this.scopes.add(timer(0,65000).pipe(filter(() => !document.hidden), exhaustMap(() =>
            from(this.trips.filter(t => !this.teams.has(t.id) || due(t) || this.badTeams.has(t.id))).pipe(mergeMap(t =>
                read(this.api.tours.getTourCoordinators(t.id), []).pipe(map(result => ({t,result}))),4))
        )).subscribe(({t,result}) => {
            if (result.failed) this.badTeams.add(t.id);
            else { this.badTeams.delete(t.id); this.teams.set(t.id,result.value); }
            this.queueRender();
        }));
    }
    private colors = new Map<number, string>();
    color(id: number) { return this.colors.get(id) || '#756f67'; }
    private updateColors() {
        const ids = this.colorMode === 'gira' ? this.all.filter(t => t.season === this.season).map(t => t.id) : this.people.map(p => p.id);
        this.colors.clear();
        Array.from(new Set(ids)).sort((a, b) => a - b).forEach((id, pos) => {
            this.colors.set(id, this.palette[pos] || 'hsl(' + Math.round(pos * 137.508) % 360 + ', 54%, 37%)');
        });
    }
    applySearch() { this.fitNext = true; this.render(); }
    changeDates() {
        if (this.phase === 'activas' && this.until && this.until < today()) {
            this.phase = 'todas';
            this.changeSeason();
        }
        else {
            this.fitNext = true;
            this.render();
        }
    }
    pointColor(p: Point) { return this.color(this.colorMode === 'gira' ? p.trip.id : p.author); }
    get legend() { const visible = new Set(this.points.map(p => p.trip.id)); return this.colorMode === 'gira' ? this.trips.filter(t => visible.has(t.id)).map(t => ({ id: t.id, name: t.school + ' ' + t.course })) : this.people; }
    render() {
        if (this.summaryOnly) {
            const known = new Set<number>(), recent = new Set<number>();
            let newest = 0;
            for (const [id, signals] of this.gps) {
                for (const signal of signals) {
                    if (!coords(signal.latitude, signal.longitude)) continue;
                    known.add(signal.coordinatorId);
                    if (!this.badGPS.has(id) && fresh(signal)) recent.add(signal.coordinatorId);
                    const at = Date.parse(signal.recordedAt);
                    if (at > newest) newest = at;
                }
            }
            this.summaryPeople = known.size;
            this.summaryRecent = recent.size;
            this.lastSignal = this.signalTime(newest);
            return;
        }
        if (!this.atlas)
            return;
        const points: Point[] = [];
        this.missingLocations = 0;
        const names = new Map<number, string>();
        const words = clean(this.search).trim().split(/\s+/).filter(Boolean);
        const matches = (t: Trip, name: string, author: string) => !words.length || words.every(w =>
            clean([name,author,t.school,t.course,t.code,t.destination].join(' ')).includes(w));
        for (const t of this.trips) {
            for (const a of this.teams.get(t.id) || []) {
                names.set(a.coordinatorId, [a.name, a.lastname].filter(Boolean).join(' '));
            }
            for (const p of this.gps.get(t.id) || []) {
                const name = [p.coordinatorName, p.coordinatorLastname].filter(Boolean).join(' ') || names.get(p.coordinatorId) || 'Coordinador';
                names.set(p.coordinatorId, name);
                if (!coords(p.latitude, p.longitude))
                    continue;
                points.push({ key: 'p' + t.id + '-' + p.coordinatorId, trip: t, kind: 'gps', name, author: p.coordinatorId, lat: +p.latitude, lng: +p.longitude,
                    stamp: p.recordedAt, date: isNaN(Date.parse(p.recordedAt)) ? '' : today(new Date(p.recordedAt)), live: !this.badGPS.has(t.id) && fresh(p), description: this.badGPS.has(t.id) ? 'Señal por verificar' : p.sharingEnabled === false ? 'Ubicación desactivada' : fresh(p) ? 'En línea' : 'Última ubicación' });
            }
            for (const h of this.hitos.get(t.id) || []) {
                const a = h.author;
                if (a?.coordinatorId)
                    names.set(a.coordinatorId, [a.name, a.lastname].filter(Boolean).join(' '));
                if (!coords(h.binnacleLatitud, h.binnacleLongitud)) {
                    const date = day(h.binnacleFecha);
                    if (matches(t,h.binnacleTitulo,names.get(a?.coordinatorId)) && (!this.authors.length || this.authors.includes(a?.coordinatorId)) && (!this.from || date >= this.from) && (!this.until || date && date <= this.until)) this.missingLocations++;
                    continue;
                }
                points.push({ key: 'h' + t.id + '-' + h.binnacleDetailId, trip: t, kind: 'hito', name: h.binnacleTitulo || 'Hito', author: a?.coordinatorId || 0, lat: +h.binnacleLatitud, lng: +h.binnacleLongitud,
                    stamp: [day(h.binnacleFecha), h.binnacleHora].filter(Boolean).join(' '), date: day(h.binnacleFecha), live: false, description: h.binnacleDescripcion || '' });
            }
        }
        this.people = Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
        this.updateColors();
        this.points = points.filter(p => matches(p.trip,p.name,names.get(p.author)) && !this.invalidRange && (p.kind === 'hito' ? this.showMarks : this.showPeople) && (!this.authors.length || this.authors.includes(p.author)) && (!this.from || !!p.date && p.date >= this.from) && (!this.until || !!p.date && p.date <= this.until));
        this.hitoCount = this.points.filter(p => p.kind === 'hito').length;
        const newestGPS = this.points.reduce((latest, p) => p.kind === 'gps' ? Math.max(latest, Date.parse(p.stamp) || 0) : latest, 0);
        this.lastSignal = this.signalTime(newestGPS);
        if (this.chosen)
            this.chosen = this.points.find(p => p.key === this.chosen.key) || null;
        this.thumbnails.show(this.points.filter(p => p.kind === 'gps').map(p => p.author), this.chosen?.author,
            Array.from(this.teams.values()).flat());
        const keys = new Set(this.points.map(p => p.key));
        this.pins.forEach((marker, key) => { if (!keys.has(key)) {
            marker.remove();
            this.pins.delete(key);
            this.layers.delete(key);
        } });
        this.points.forEach(p => {
            const color = this.pointColor(p), photo = p.kind === 'gps' ? this.thumbnails.url(p.author) : '', sig = [color, photo, p.live, p.name].join('|');
            let pin = this.pins.get(p.key);
            if (!pin) {
                pin = L.marker([p.lat, p.lng], { keyboard: true, alt: p.name, zIndexOffset: p.kind === 'gps' ? 200 : 0 });
                this.pins.set(p.key, pin);
                pin.on('click', () => { this.chosen = this.points.find(x => x.key === p.key) || null; });
            }
            if (this.layers.get(p.key) !== sig) {
                const el = document.createElement('span');
                el.className = p.kind === 'gps' ? 'fleet-pin ' + (p.live ? 'connected' : '') : 'hito-pin';
                el.style.setProperty('--pin', color);
                if (photo) {
                    const img = document.createElement('img');
                    img.src = photo;
                    img.alt = '';
                    const src = this.thumbnails.photo(p.author);
                    img.onerror = () => this.thumbnails.unreadable(p.author, src);
                    el.appendChild(img);
                }
                else {
                    el.textContent = p.kind === 'gps' ? initials(p.name) : '⚑';
                }
                pin.setIcon(L.divIcon({ html: el, className: 'pilo-map-icon', iconSize: p.kind === 'gps' ? [38, 38] : [26, 26], iconAnchor: p.kind === 'gps' ? [19, 19] : [0, 32] }));
                this.layers.set(p.key, sig);
            }
            pin.setLatLng([p.lat, p.lng]);
            if (!this.atlas.hasLayer(pin))
                pin.addTo(this.atlas);
            if (!pin.getTooltip()) {
                pin.bindTooltip(() => {
                    const current = this.points.find(item => item.key === p.key);
                    return current ? this.tip(current) : '';
                }, {direction:'auto', className:'map-hover-card', opacity:1});
            } else if (pin.isTooltipOpen()) pin.getTooltip().update();
        });
        if (this.fitNext && this.points.length && (!this.firstPointFitted || (!this.firstGPS && !this.firstHitos))) {
            this.fit();
            this.firstPointFitted = true;
            if (!this.firstGPS && !this.firstHitos) this.fitNext = false;
        }
    }
    private tip(p: Point): HTMLElement {
        const box = document.createElement('div');
        const add = (tag: string, value: string) => {
            const line = document.createElement(tag); line.textContent = value; box.appendChild(line);
        };
        add('strong',p.name);
        add('div',[p.trip.school,p.trip.course].filter(Boolean).join(' · '));
        add('div',[p.trip.destination,p.trip.code].filter(Boolean).join(' · '));
        add('div',p.kind === 'gps' ? p.description : 'Hito de la gira');
        add('small',this.time(p));
        return box;
    }
    fit() { if (this.points.length)
        this.atlas.fitBounds(L.latLngBounds(this.points.map(p => [p.lat, p.lng])), { padding: [36, 36], maxZoom: 14, animate: false }); }
    focus(p: Point) { this.fitNext = false; this.chosen = p; this.atlas.setView([p.lat, p.lng], Math.max(this.atlas.getZoom(), 13)); }
    time(p: Point) {
        if (p.kind === 'hito')
            return p.stamp || 'Sin fecha registrada';
        const ms = Date.parse(p.stamp);
        if (!Number.isFinite(ms))
            return 'Sin hora registrada';
        const minutes = Math.max(0, Math.floor((Date.now() - ms) / 60000));
        return minutes < 1 ? 'Hace instantes' : minutes < 60 ? 'Hace ' + minutes + ' min' : minutes < 1440 ? 'Hace ' + Math.floor(minutes / 60) + ' h' : new Date(ms).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' });
    }
    exportPoints = (): Report => ({
        title:'Coordinadores e hitos en el mapa',
        context:[this.search,this.season,this.phase==='activas'?'Giras en curso':'Toda la temporada',this.from && 'Desde '+this.from,this.until && 'Hasta '+this.until,
          this.selection.length ? this.trips.map(t=>t.school+' '+t.course).join(', ') : 'Todas las giras del filtro',
          this.authors.length ? this.people.filter(p=>this.authors.includes(p.id)).map(p=>p.name).join(', ') : 'Todos los coordinadores'].filter(Boolean).join(' · '),
        columns:['Gira','Curso','Tipo','Nombre','Autor','Fecha y hora','Latitud','Longitud','Detalle'],
        rows:this.points.map(p=>[p.trip.school,p.trip.course,p.kind==='gps'?'Ubicación':'Hito',p.name,this.people.find(a=>a.id===p.author)?.name || '', p.stamp,p.lat,p.lng,p.description])
    });
    private signalTime(timestamp: number) {
        return timestamp ? new Date(timestamp).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' }) : '';
    }
    get live() { return new Set(this.points.filter(p => p.kind === 'gps' && p.live).map(p => p.author)).size; }
    ngOnDestroy() { this.life.unsubscribe(); this.scopes.unsubscribe(); cancelAnimationFrame(this.frame); this.observer?.disconnect(); this.atlas?.remove(); }
}
