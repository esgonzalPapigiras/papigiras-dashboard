import { environment } from '../../environments/environment';

export const localLabPanel = environment.readOnly && window.location.origin === 'http://127.0.0.1:4325';

// These two local viewers point to the API version predating WEB-016.
export const legacyPhotoPanel = ['http://127.0.0.1:4318', 'http://127.0.0.1:4324'].includes(window.location.origin);

export function administrationLink(path: string): string | null {
  if (!environment.readOnly || window.location.origin !== 'http://127.0.0.1:4318') return null;
  return 'http://127.0.0.1:4324' + path;
}
