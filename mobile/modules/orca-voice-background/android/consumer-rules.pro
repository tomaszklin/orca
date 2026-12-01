# Orca Voice fork: Garmin Connect sends IQDevice/IQApp as Parcelables by class name and calls
# the SDK through AIDL, so R8 must not rename or drop the Connect IQ SDK (GarminRemote.kt).
-keep class com.garmin.** { *; }
-keep interface com.garmin.** { *; }
# Orca Voice fork: Shizuku creates the shell service by class name (ShizukuInstall.kt).
-keep class expo.modules.orcavoicebackground.OrcaShellService { *; }
# Orca Voice fork: since Orca v1.4.282 release builds run R8 with minify and resource shrinking.
# Upstream keeps its own local modules whole (app.json extraProguardRules); the same for this one,
# whose receivers, services and Shizuku shell service are also reached by class name from adb.
-keep class expo.modules.orcavoicebackground.** { *; }

# CarAudioRecord.create loads the car's microphone by name.
-keep class androidx.car.app.media.ProjectedCarAudioRecord { <init>(androidx.car.app.CarContext); }
