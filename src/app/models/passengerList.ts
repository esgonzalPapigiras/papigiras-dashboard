export interface PassengerDTO {
    codigoGira?: string;
    passengersId: number;
    passengersCourse: string;
    passengersFatherLastName: string;
    passengersMotherLastName: string;
    passengersNames: string;
    passengersIdentification: string;
    passengersBirthDate: string;
    passengersPhone: string;
    passengersEmail: string;
    passengersSex: string;
    passengersSize: string;
    passengersDiet: string;
    passengersPaidOrReleased: string;
    passengersType: string;
    passengersComment: string;
    passengersTotalPayment: string;
    passengersUuid?: string; // Opcional
    passengersTotalTruePayment?: boolean; // Opcional
    idPassengerAttorney?: number; // Opcional
    emailPassengersAttorney?: string; // Opcional
    namePassengersAttorney?: string; // Opcional
    phonePassengersAttorney?: string; // Opcional
    passengersIdAttorney?: number; // Opcional
    active?: boolean; // Opcional
    voucher?: boolean; // Opcional
    medicalRecord?: boolean; // Opcional
  }

export function medicalFileName(passenger: PassengerDTO): string {
  const name = [passenger.passengersNames, passenger.passengersFatherLastName, passenger.passengersMotherLastName]
    .filter(Boolean).join(' ');
  const parts = [name, passenger.passengersIdentification].filter(Boolean);
  const safe = parts.join(' - ').replace(/[\\/:*?"<>|\u0000-\u001F]/g, ' ').replace(/\s+/g, ' ').trim();
  return (safe || 'Ficha médica') + '.pdf';
}
