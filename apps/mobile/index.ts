// The app's entry point. Android and iOS also start this bundle with no screen (background sync, widget punch), and
// then no route module is loaded, so background tasks must be registered here and not in src/app/_layout.tsx.
import '@/lib/sync/background';
import { registerWidgetPunchTask } from '@/lib/widget-punch';

import 'expo-router/entry';

registerWidgetPunchTask();
