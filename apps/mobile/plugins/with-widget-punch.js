/**
 * Makes the attendance widget's button punch without opening the app: rewrites the AttendanceWidgetProvider.kt that
 * expo-widgets generates so a tap also starts WidgetPunchService (modules/widget-punch).
 *
 * expo-widgets has no hook for this: it only tells JS about a tap when the app is already running.
 *
 * Must come BEFORE expo-widgets in the plugins list: Expo runs the dangerous mods last to first, and this one needs
 * the generated file. It fails the prebuild if the file isn't the one it expects, e.g. after an Expo upgrade.
 */
const { AndroidConfig, withDangerousMod, createRunOncePlugin } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const WIDGET = 'AttendanceWidget';

function provider(androidPackage) {
  return `package ${androidPackage}

import android.content.Context
import android.content.Intent
import com.peoplehub.widgetpunch.WidgetPunch
import expo.modules.widgets.ExpoWidgetsAppWidgetProvider

// Written by plugins/with-widget-punch.js.
class ${WIDGET}Provider : ExpoWidgetsAppWidgetProvider("${WIDGET}") {
  override fun onReceive(context: Context, intent: Intent) {
    // Starts the punch first; expo-widgets then repaints the widget as "Checking in".
    if (WidgetPunch.onReceive(context, intent)) super.onReceive(context, intent)
  }
}
`;
}

const withWidgetPunch = (config) =>
  withDangerousMod(config, [
    'android',
    (cfg) => {
      const androidPackage = AndroidConfig.Package.getPackage(cfg);
      const file = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/java',
        ...androidPackage.split('.'),
        `${WIDGET}Provider.kt`,
      );
      const generated = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (!generated.includes(`class ${WIDGET}Provider : ExpoWidgetsAppWidgetProvider("${WIDGET}")`)) {
        throw new Error(`with-widget-punch: ${file} is not what expo-widgets used to generate; update the plugin.`);
      }
      fs.writeFileSync(file, provider(androidPackage));
      return cfg;
    },
  ]);

module.exports = createRunOncePlugin(withWidgetPunch, 'peoplehub-widget-punch', '1.0.0');
