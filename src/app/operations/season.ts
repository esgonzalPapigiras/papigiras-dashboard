import { FullTourSalesDTO } from '../models/FullTourSalesDTO';
export interface Trip {
    id: number;
    code: string;
    school: string;
    course: string;
    destination: string;
    season: string;
    start: string;
    end: string;
    pending: string[];
    unknown: string[];
    driverReadFailed?: boolean;
    passengers: number | null;
}
export function day(value: string, earliestYear = 1901): string {
    const raw = String(value || '').trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/.exec(raw);
    const local = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(raw);
    const parts = iso ? [+iso[1], +iso[2], +iso[3]] : local ? [+local[3], +local[2], +local[1]] : null;
    if (!parts)
        return '';
    const [y, m, d] = parts, dt = new Date(0);
    dt.setUTCFullYear(y, m - 1, d);
    return y >= earliestYear && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
        ? dt.toISOString().slice(0, 10) : '';
}
export function today(date = new Date()): string {
    const parts = new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const part = (k: string) => parts.find(p => p.type === k).value;
    return [part('year'), part('month'), part('day')].join('-');
}
export function daysFrom(date: string, base: string): number {
    return date && base ? (Date.parse(date + 'T00:00:00Z') - Date.parse(base + 'T00:00:00Z')) / 86400000 : NaN;
}
export function dateLabel(value: string, full = false): string {
    if (!value)
        return 'Sin fecha';
    return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: full ? 'long' : 'short', timeZone: 'UTC' }).format(new Date(value + 'T12:00:00Z')).replace('.', '');
}
export function trip(row: FullTourSalesDTO): Trip {
    const start = day(row.tourSalesInit), end = day(row.tourSalesFinal);
    const pending: string[] = [], unknown: string[] = [];
    const checks: [
        string,
        boolean | null
    ][] = [
        ['Bus', row.tourSalesBusSelected], ['Coordinador', row.tourSalesCoordinatorSelected],
        ['Chofer', null],
        ['Nómina', row.alumnosCount == null ? row.addAlumnListDocComputed : row.alumnosCount > 0],
        ['Seguro', row.addSegurityPolicyDoc], ['Programa', row.addProgramDoc]
    ];
    for (const [label, state] of checks) {
        if (state == null)
            unknown.push(label);
        else if (!state)
            pending.push(label);
    }
    return { id: row.tourSalesId, code: row.tourSalesUuid || '', school: row.collegeName || row.detalle?.nameClient || 'Gira ' + row.tourSalesId,
        course: row.addCourse || row.detalle?.courseClient || '', destination: row.detalle?.toursName || row.tour || '',
        season: String(row.detalle?.seasonClient || start.slice(0, 4) || 'Sin temporada'), start, end, pending, unknown, passengers: row.alumnosCount };
}
export function ongoing(t: Trip, base: string): boolean { return !!(t.start && t.end && t.start <= base && base <= t.end); }
export function upcoming(t: Trip, base: string): boolean { const d = daysFrom(t.start, base); return d >= 0 && d <= 10; }
export function clean(s: string): string { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
export function initials(s: string): string { return s.trim().split(/\s+/).slice(0, 2).map(v => v.charAt(0)).join('').toUpperCase() || '·'; }
export interface Signal {
    coordinatorId: number;
    coordinatorName: string;
    coordinatorLastname: string;
    latitude: number;
    longitude: number;
    recordedAt: string;
    sharingEnabled: boolean | null;
}
export function fresh(p: Signal, now = Date.now()): boolean {
    const age = now - Date.parse(p.recordedAt);
    return p.sharingEnabled !== false && age >= -5000 && age <= 120000;
}
export function coords(lat: unknown, lng: unknown): boolean {
    return lat != null && lng != null && String(lat).trim() !== '' && String(lng).trim() !== '' && Number.isFinite(+lat) && Number.isFinite(+lng) && Math.abs(+lat) <= 90 && Math.abs(+lng) <= 180;
}
export interface Hito {
    photoIds: number[];
    binnacleDetailId: number;
    binnacleTitulo: string;
    binnacleDescripcion: string;
    binnacleFecha: string;
    binnacleHora: string;
    binnacleLatitud: string;
    binnacleLongitud: string;
    author?: {
        coordinatorId: number;
        name: string;
        lastname: string;
    };
}
export interface InternalFile {
    id: string;
    category: string;
    name: string;
    originalName: string;
    sizeBytes: number;
    createdAt: string;
    activityName?: string;
}
export interface Result<T> {
    value: T;
    failed: boolean;
}

export const PREPARATION = [
  { key: 'Nómina', name: 'Nómina de pasajeros', icon: 'groups' },
  { key: 'Coordinador', name: 'Coordinadores', icon: 'badge' },
  { key: 'Bus', name: 'Buses', icon: 'directions_bus' },
  { key: 'Chofer', name: 'Choferes', icon: 'airline_seat_recline_normal' },
  { key: 'Seguro', name: 'Seguro de viaje', icon: 'health_and_safety' },
  { key: 'Programa', name: 'Programa de la gira', icon: 'description' }
];
export function readinessStatus(t: Trip, key: string): string {
    if (key === 'Chofer' && t.unknown.includes(key))
        return t.driverReadFailed ? 'Consulta no disponible' : 'Consultando…';
    return t.pending.includes(key) ? 'Pendiente' : t.unknown.includes(key) ? 'Por verificar' : 'Completo';
}
export function setDriver(t: Trip, hasDriver: boolean | null): void {
    t.driverReadFailed = hasDriver == null;
    t.pending = t.pending.filter(v => v !== 'Chofer');
    t.unknown = t.unknown.filter(v => v !== 'Chofer');
    if (hasDriver == null) t.unknown.push('Chofer');
    else if (!hasDriver) t.pending.push('Chofer');
}

export function includesDriver(people: {tourTripulationTypeId?: number | string}[]): boolean | null {
    if (!Array.isArray(people)) return null;
    const roles = people.map(p => {
        const value = p?.tourTripulationTypeId;
        return typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
    });
    if (roles.includes(1)) return true;
    return roles.every(role => Number.isInteger(role) && role > 0) ? false : null;
}
