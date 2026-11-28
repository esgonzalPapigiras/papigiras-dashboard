import { FullTourSalesDTO } from '../models/FullTourSalesDTO';
import { PassengerDTO } from '../models/passengerDTO';
import { Trip, trip } from '../operations/season';
import { classifyPassenger } from './passenger-classification';

export function passengerDirectoryRows(people: PassengerDTO[], tours: FullTourSalesDTO[]) {
  const byId = new Map<number, Trip>();
  for (const sale of tours) {
    const item = trip(sale);
    item.code = item.code.trim();
    item.school = sale.collegeName?.trim() || sale.detalle?.nameClient?.trim() || '';
    byId.set(Number(item.id), item);
  }
  const byCode = new Map<string, Trip | null>();
  for (const item of byId.values()) {
    if (item.code) byCode.set(item.code, byCode.has(item.code) ? null : item);
  }

  return people.map(person => {
    const code = person.codigoGira?.trim() || '';
    // The global directory calls the numeric tour_sales_id passengersUuid.
    const reference = String(person.passengersUuid ?? '').trim();
    const id = [reference, String(person.idTour ?? '').trim()].find(value => /^[1-9]\d*$/.test(value));
    const candidate = id ? byId.get(Number(id)) : byCode.get(code || reference);
    const linked = candidate && (!code || !candidate.code || candidate.code === code) ? candidate : undefined;
    // The mobile reader scopes a student's portrait to a numeric sale, including older
    // rows whose directory reference is a trip code. Never guess between conflicting links.
    const explicitId = String(person.idTour ?? '').trim();
    const conflictingIds = /^[1-9]\d*$/.test(reference) && /^[1-9]\d*$/.test(explicitId) && reference !== explicitId;
    const portraitTourId = conflictingIds ? '' : linked ? String(linked.id)
      : id && !candidate && !(code && byCode.has(code)) ? id : '';
    return {
      ...person,
      ...classifyPassenger(person.passengersSex),
      portraitTourId,
      collegeName: person.collegeName?.trim() || linked?.school || '',
      codigoGira: code || linked?.code || '',
      destinationLabel: linked?.destination.trim() || 'Por verificar',
      seasonLabel: linked?.season.trim() || 'Por verificar',
      medicalStatus: person.medicalRecord === true ? 'Completa' : person.medicalRecord === false ? 'Pendiente' : 'Por verificar'
    };
  });
}
