package com.peoplehub.deviceintegrity

import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DeviceIntegrityModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DeviceIntegrity")

    // Fake GPS apps have to be picked under Developer options, so this switch must be on to use one.
    Function("isDeveloperModeEnabled") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      Settings.Global.getInt(context.contentResolver, Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) != 0
    }
  }
}
