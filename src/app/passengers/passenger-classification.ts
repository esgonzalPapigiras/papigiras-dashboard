export const passengerSexOptions = ['Masculino', 'Femenino', 'Sin clasificar'];

interface PassengerClassification {
  sexLabel: string;
  roleLabel: 'Alumno' | 'Acompañante' | 'Sin clasificar';
  roleIcon: 'school' | 'group' | 'help_outline';
}

// Shared with the mobile roster's PG-013 rules. The legacy code describes both
// sex and role; a different code, including MC/FC, does not establish either.
export function classifyPassenger(code: unknown): PassengerClassification {
  switch (typeof code === 'string' ? code.trim().toUpperCase() : '') {
    case 'M': return { sexLabel: 'Masculino', roleLabel: 'Alumno', roleIcon: 'school' };
    case 'F': return { sexLabel: 'Femenino', roleLabel: 'Alumno', roleIcon: 'school' };
    case 'AM':
    case 'PM':
    case 'APM': return { sexLabel: 'Masculino', roleLabel: 'Acompañante', roleIcon: 'group' };
    case 'AF':
    case 'PF':
    case 'APF': return { sexLabel: 'Femenino', roleLabel: 'Acompañante', roleIcon: 'group' };
    default: return { sexLabel: 'Sin clasificar', roleLabel: 'Sin clasificar', roleIcon: 'help_outline' };
  }
}
