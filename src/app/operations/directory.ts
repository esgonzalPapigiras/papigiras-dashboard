import { passengerSexOptions } from '../passengers/passenger-classification';
import { clean, day } from './season';

export interface DirectoryField { name: string; keys: string[]; }
export interface DirectoryFilter { key: string; name: string; all: string; values?: string[]; }
export interface DirectorySection {
  id: string; plural: string; singular: string; icon: string;
  title: DirectoryField; detail: DirectoryField[]; subtitle: string[]; filters?: DirectoryFilter[];
  contact?: boolean;
}
function field(name: string, ...keys: string[]): DirectoryField { return {name, keys}; }
const company = field('Empresa','empresa'), office = field('Oficina','branchName'), school = field('Colegio','collegeName');
export const directories: Record<string, DirectorySection> = {
  buses: { id:'id', plural:'Buses', singular:'Bus', icon:'directions_bus', title:field('Patente','patente'), subtitle:['marca','modelo'], filters:[{key:'empresa',name:'Empresa',all:'Todas'}],
    detail:[company,field('Marca','marca'),field('Modelo','modelo'),field('Año','anoBus'),field('Capacidad','capacidad')] },
  coordinator: {id:'coordinatorId', plural:'Coordinadores', singular:'Coordinador', icon:'badge', title:field('Nombre','coordinatorName','coordinatorLastname'),subtitle:[],contact:true,
    detail:[field('RUT','coordinatorRut'),field('Fecha de nacimiento','coordinatorFechaNacimiento'),field('Teléfono','coordinatorCelular'),field('Correo','coordinatorCorreo')] },
  passengers: {id:'passengersId', plural:'Pasajeros',singular:'Pasajero',icon:'person',title:field('Nombre','passengersNames','passengersFatherLastName','passengersMotherLastName'),subtitle:['collegeName','passengersCourse'],
    filters:[
      {key:'collegeName', name:'Colegio', all:'Todos los colegios'},
      {key:'codigoGira', name:'Código de gira', all:'Todos los códigos'},
      {key:'destinationLabel', name:'Destino', all:'Todos'},
      {key:'seasonLabel', name:'Temporada', all:'Todas'},
      {key:'sexLabel', name:'Sexo', all:'Todos', values:passengerSexOptions},
      {key:'medicalStatus', name:'Ficha médica', all:'Todos los estados', values:['Completa','Pendiente','Por verificar']}
    ],
    detail:[field('Tipo de pasajero','roleLabel'),field('RUT','passengersIdentification'),school,field('Curso','passengersCourse'),field('Código de gira','codigoGira'),field('Destino','destinationLabel'),field('Temporada','seasonLabel'),field('Ficha médica','medicalStatus'),field('Comuna','communeName'),field('Fecha de nacimiento','passengersBirthDate'),field('Sexo','sexLabel')] },
  school: {id:'id',plural:'Colegios',singular:'Colegio',icon:'school',title:field('Colegio','name'),subtitle:[], detail:[field('Identificador','id'),field('Código de colegio','numeral')] },
  programs: {id:'tours_id',plural:'Programas',singular:'Programa',icon:'article',title:field('Nombre','longName'),subtitle:['toursName'],detail:[field('Identificador','toursName'),field('Descripción','descripcion'),field('Días','tour_day_quantity'),field('Noches','tour_nigth_quantity')] },
  activities: {id:'itinerary_id',plural:'Actividades',singular:'Actividad',icon:'flag',title:field('Actividad','itinerary_name'),subtitle:['itinerary_description'],detail:[field('Descripción','itinerary_description'),field('Incluye','itinerary_includes'),field('Proveedor','name_suppliers')] },
  suppliers: {id:'suppliers_id',plural:'Proveedores',singular:'Proveedor',icon:'storefront',title:field('Proveedor','nameSuppliers'),subtitle:['contactSuppliers'],contact:true,
    detail:[field('Contacto','contactSuppliers'),field('Correo','emailSuppliers'),field('Teléfono','phoneSuppliers'),field('Dirección','addressSuppliers')] },
  branch: {id:'branchId',plural:'Oficinas',singular:'Oficina',icon:'business',title:office,subtitle:[],detail:[field('Identificador','branchId')] },
  comunnes: {id:'communesId',plural:'Comunas',singular:'Comuna',icon:'place',title:field('Comuna','communesName'),subtitle:['branchName'],filters:[{key:'branchName',name:'Oficina',all:'Todas'}],detail:[office,field('Identificador','communesId')] }
};
export function coordinatorBirthDate(value: string): string {
  if (!String(value || '').trim()) return '';
  const iso = day(value);
  return iso ? iso.split('-').reverse().join('-') : 'Por verificar';
}
export function fieldValue(row: any, f: DirectoryField) {
  if (f.keys[0] === 'coordinatorFechaNacimiento') return coordinatorBirthDate(row.coordinatorFechaNacimiento);
  if (f.keys[0] === 'capacidad' && (row.capacidad === 0 || row.capacidad === '0')) return '';
  const values = f.keys.map(k => row[k]).filter(v => v != null && String(v).trim() !== '');
  if (values.length === 1 && typeof values[0] === 'number') return values[0];
  return values.map(String).join(' ');
}
export function directoryTitle(row: any, spec: DirectorySection): string {
  return String(fieldValue(row, spec.title) || (spec===directories.programs && row.toursName) || spec.singular);
}
const collator = new Intl.Collator('es', {numeric:true, sensitivity:'base'});
function matchesFilters(row: any, entries: [string, string][]): boolean {
  return entries.every(([key, value]) => String(row[key] ?? '').trim() === value);
}

export function directoryFilterOptions(filters: DirectoryFilter[], records: any[], selected: Record<string, string>) {
  const options: Record<string, string[]> = {};
  const entries = Object.entries(selected);
  for (const filter of filters) {
    if (filter.values) {
      options[filter.key] = filter.values;
      continue;
    }
    const otherFilters = entries.filter(([key]) => key !== filter.key);
    const values = new Set<string>();
    for (const row of records) {
      const value = String(row[filter.key] ?? '').trim();
      if (value && matchesFilters(row, otherFilters)) values.add(value);
    }
    if (filters.length > 1 && selected[filter.key]) values.add(selected[filter.key]);
    options[filter.key] = Array.from(values).sort(collator.compare);
  }
  return options;
}

export function selectRecords(spec: DirectorySection, records: any[], query: string, selected: Record<string, string>, sortField: DirectoryField, reverse: boolean) {
  const entries = Object.entries(selected);
  const tokens = clean(query).trim().split(/\s+/).filter(Boolean);
  const fields = [spec.title, ...spec.detail];
  const sortValue = (row: any) => {
    if (sortField.keys[0] === 'coordinatorFechaNacimiento') return day(row.coordinatorFechaNacimiento);
    return sortField === spec.title ? directoryTitle(row,spec) : String(fieldValue(row,sortField));
  };
  return (records || []).filter(row => {
    if (!matchesFilters(row, entries)) return false;
    if (!tokens.length) return true;
    const content = clean(fields.map(f => fieldValue(row,f)).join(' '));
    return tokens.every(word => content.includes(word));
  }).sort((a,b) => collator.compare(sortValue(a), sortValue(b)) * (reverse ? -1 : 1));
}
