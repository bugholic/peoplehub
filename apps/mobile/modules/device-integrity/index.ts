import { requireOptionalNativeModule } from 'expo';

type DeviceIntegrityModule = { isDeveloperModeEnabled(): boolean };

// Android only; null on iOS, on web and in builds made before this module was added.
const native = requireOptionalNativeModule<DeviceIntegrityModule>('DeviceIntegrity');

/** True when Android's Developer options are switched on. False where that can't be read. */
export function isDeveloperModeEnabled(): boolean {
  return native?.isDeveloperModeEnabled() ?? false;
}
