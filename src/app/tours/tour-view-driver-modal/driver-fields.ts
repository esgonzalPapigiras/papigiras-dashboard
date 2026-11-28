/// <reference lib="es2021.intl" />
import { CountryCode, getCountries, getCountryCallingCode, parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { TripulationsDTO } from '../../models/tripulations';
import { day } from '../../operations/season';

export function rutKey(text: string): string {
  return String(text || '').replace(/[.\s-]/g,'').toUpperCase();
}

export function formatRut(text: string): string {
  const value = rutKey(text);
  if (!/^\d{0,8}[\dK]?$/.test(value)) return String(text || '');
  if (value.length < 2) return value;
  const body = value.slice(0,-1).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
  return body + '-' + value.slice(-1);
}

export function validRut(text: string): boolean {
  const value = rutKey(text);
  if (!/^\d{1,8}[\dK]$/.test(value)) return false;
  const body = value.slice(0,-1);
  if (Number(body) === 0) return false;
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    sum += Number(body[body.length - 1 - i]) * (2 + i % 6);
  }
  const check = (11 - sum % 11) % 11;
  return value.endsWith(check === 10 ? 'K' : String(check));
}

export function birthDay(text: string): string { return day(text,1); }

export function birthLabel(text: string): string {
  const iso = birthDay(text);
  return iso ? iso.split('-').reverse().join('-') : String(text || '');
}

export function birthInput(text: string): string {
  if (birthDay(text)) return birthLabel(text);
  if (!/^[\d./ -]*$/.test(text)) return text;
  const digits = text.replace(/\D/g,'');
  if (digits.length > 8) return text;
  return [digits.slice(0,2),digits.slice(2,4),digits.slice(4)].filter(Boolean).join('-');
}

// Keep the insertion point next to the same digit when a separator moves during editing.
export function setMaskedInput(input: HTMLInputElement, formatted: string): string {
  const original = input.value;
  if (original === formatted) return formatted;
  const offset = input.selectionStart ?? original.length;
  const meaningful = (value: string) => value.replace(/[.\s/-]/g,'').length;
  const before = meaningful(original.slice(0,offset));
  input.value = formatted;
  let caret = 0;
  let count = 0;
  while (caret < formatted.length && count < before) count += meaningful(formatted[caret++]);
  input.setSelectionRange(caret,caret);
  return formatted;
}

const countryNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames('es',{type:'region'}) : undefined;
export const phoneCountries = getCountries().map(code => ({
  code, name:countryNames?.of(code) || code, prefix:'+' + getCountryCallingCode(code)
})).sort((a,b) => a.name.localeCompare(b.name,'es'));

export function driverPhone(text: string, country: CountryCode = 'CL') {
  const raw = String(text || '').trim();
  if (!/^\+?[\d\s().-]+$/.test(raw)) return undefined;
  const phone = parsePhoneNumberFromString(raw.replace(/^00(?=\d)/,'+'),{defaultCountry:country,extract:false});
  return phone?.isValid() ? phone : undefined;
}

export function driverCard(person: TripulationsDTO) {
  const rut = person.tourTripulationIdentificationId || '';
  const phone = person.tourTripulationPhoneId || '';
  const parsed = driverPhone(phone);
  const problems: string[] = [];
  if (!validRut(rut)) problems.push('RUT');
  if (phone && !parsed) problems.push('teléfono');
  return { person, rut:formatRut(rut), phone:parsed?.formatInternational() || phone,
    birth:birthLabel(person.fechaNacimiento), review:problems.length ? 'Revisar '+problems.join(' y ') : '' };
}
