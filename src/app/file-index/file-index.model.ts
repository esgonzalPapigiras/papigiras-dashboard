export interface ArchiveTour {
  id: number;
  code: string;
  school: string;
  course: string;
  destination: string;
  season: string;
  departure: string;
  coordinators: string[];
  teamPending?: boolean;
  vouchers: number | null;
  documents: number | null;
  photos: number | null;
}

export const unassigned = 'Sin coordinador asignado';

export function normalized(value: string): string {
  return value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
}

function calendarDay(value: string): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/.exec(value);
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  if (!iso && !local) return '';
  const [year, month, day] = iso ? [+iso[1], +iso[2], +iso[3]] : [+local[3], +local[2], +local[1]];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1901 || date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return '';
  return date.toISOString().slice(0, 10);
}

export function departureLabel(value: string): string {
  return value ? value.split('-').reverse().join('/') : 'Sin fecha';
}

export function folderRows(response: ArchiveTour[]): ArchiveTour[] {
  if (!Array.isArray(response)) throw new Error('Índice de archivos no válido');
  const ids = new Set<number>();
  return response.map(row => {
    if (!row || !Number.isSafeInteger(row.id) || row.id < 1 || ids.has(row.id) ||
        ![row.documents, row.vouchers, row.photos].every(n => Number.isSafeInteger(n) && n >= 0) ||
        !Array.isArray(row.coordinators) || !row.coordinators.every(n => typeof n === 'string' && n.trim())) {
      throw new Error('Carpeta sin datos válidos');
    }
    ids.add(row.id);
    const departure = calendarDay(String(row.departure || '').trim());
    return {...row, departure, code: (row.code || '').trim(), school: (row.school || '').trim() || 'Colegio sin registrar',
      destination: (row.destination || '').trim(), course: (row.course || '').trim(),
      season: String(row.season || departure.slice(0, 4) || 'Sin temporada'), coordinators: row.coordinators.map(n => n.trim())};
  }).sort((a, b) => a.school.localeCompare(b.school, 'es') || a.course.localeCompare(b.course, 'es') ||
    a.departure.localeCompare(b.departure) || a.code.localeCompare(b.code, 'es') || a.id - b.id);
}

export const blankFilters = () => ({query: '', code: '', destination: '', school: '', departure: '', coordinator: ''});

export function matchingTours(tours: ArchiveTour[], filters: ReturnType<typeof blankFilters>): ArchiveTour[] {
  const code = normalized(filters.code), destination = normalized(filters.destination), school = normalized(filters.school);
  const coordinator = normalized(filters.coordinator), query = normalized(filters.query);
  return tours.filter(t => (!query || normalized([t.school, t.course, t.code, t.destination, departureLabel(t.departure), ...t.coordinators].join(' ')).includes(query)) &&
    (!code || normalized(t.code).includes(code)) &&
    (!destination || normalized(t.destination).includes(destination)) && (!school || normalized(t.school).includes(school)) &&
    (!filters.departure || t.departure === filters.departure) &&
    (!coordinator || (t.coordinators.length || t.teamPending ? t.coordinators : [unassigned]).some(name => normalized(name).includes(coordinator))));
}
