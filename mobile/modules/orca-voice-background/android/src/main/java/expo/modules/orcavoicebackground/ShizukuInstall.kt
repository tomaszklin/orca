package expo.modules.orcavoicebackground

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Binder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Parcel
import rikka.shizuku.Shizuku

/**
 * Orca Voice fork: Orca installs its own updates through Shizuku (owner, 2026-11-29).
 * Through Shizuku the shell user starts the system installer, so the install records
 * initiatingPackageName=com.google.android.packageinstaller and installerPackageName=
 * com.android.vending. Android Auto shows Orca's full screen only for such an install. Android 15
 * and later read the installer's launcher, which is the shell here; Android 14 and older need the
 * caller as well. Without this way Orca does not update at all (owner, 2026-12-09: never bypass
 * Shizuku), so Android 14 and older get no in-app updates.
 */
object ShizukuInstall {
  private const val SHIZUKU = "moe.shizuku.privileged.api"
  private const val VENDING = "com.android.vending"
  private const val GOOGLE_INSTALLER = "com.google.android.packageinstaller"
  private const val AOSP_INSTALLER = "com.android.packageinstaller"
  private const val PERMISSION_REQUEST = 7420
  private val main = Handler(Looper.getMainLooper())

  /** Android 15+, Shizuku on the phone and running. Its permission is asked for on the first install. */
  fun usable(context: Context): Boolean =
    Build.VERSION.SDK_INT >= 35 && installed(context) &&
      runCatching { Shizuku.pingBinder() && !Shizuku.isPreV11() }.getOrDefault(false)

  private fun installed(context: Context): Boolean =
    runCatching { context.packageManager.getPackageInfo(SHIZUKU, 0) }.isSuccess

  /** Opens the Shizuku app, where the owner starts it; false when it is not on the phone. */
  fun openApp(context: Context): Boolean {
    val launch = context.packageManager.getLaunchIntentForPackage(SHIZUKU) ?: return false
    return runCatching { context.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess
  }

  /** `done(error)` on the main thread: null once the installer is open, else why it is not. */
  fun install(context: Context, apk: Uri, done: (String?) -> Unit) {
    val finish = { error: String? -> main.post { done(error) }; Unit }
    try {
      if (Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED) {
        launch(context, apk, finish)
        return
      }
      val listener = object : Shizuku.OnRequestPermissionResultListener {
        override fun onRequestPermissionResult(requestCode: Int, grantResult: Int) {
          if (requestCode != PERMISSION_REQUEST) return
          Shizuku.removeRequestPermissionResultListener(this)
          if (grantResult == PackageManager.PERMISSION_GRANTED) launch(context, apk, finish)
          else finish("Shizuku permission denied")
        }
      }
      Shizuku.addRequestPermissionResultListener(listener)
      Shizuku.requestPermission(PERMISSION_REQUEST)
    } catch (error: Throwable) {
      finish("Shizuku: ${error.message}")
    }
  }

  private fun launch(context: Context, apk: Uri, finish: (String?) -> Unit) {
    val installer = systemInstaller(context, apk) ?: return finish("No system installer on this phone")
    // The shell cannot grant Orca's file to the installer, so Orca grants it first.
    listOf(GOOGLE_INSTALLER, AOSP_INSTALLER, installer.packageName).distinct().forEach {
      runCatching { context.grantUriPermission(it, apk, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
    }
    val command = arrayOf(
      "/system/bin/am", "start",
      "-n", installer.flattenToString(),
      "-a", "android.intent.action.INSTALL_PACKAGE",
      "-d", apk.toString(),
      "-t", "application/vnd.android.package-archive",
      "--es", "android.intent.extra.INSTALLER_PACKAGE_NAME", VENDING,
      "--ez", "android.intent.extra.NOT_UNKNOWN_SOURCE", "true",
      "--ei", "android.intent.extra.INSTALL_REASON", "1",
      "--es", "android.intent.extra.REFERRER_NAME", "android-app://$VENDING",
      // Why: the installer then closes when it is done, without its "Open" screen; Orca opens
      // itself again (UpdateReplacedReceiver). Owner, 2026-11-30: too many questions per update.
      "--ez", "android.intent.extra.RETURN_RESULT", "true"
    )
    val args = Shizuku.UserServiceArgs(ComponentName(context.packageName, OrcaShellService::class.java.name))
      .daemon(false).processNameSuffix("shell").debuggable(false).version(1)
    val connection = object : ServiceConnection {
      override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
        val self = this
        Thread {
          val out = runCatching { binder?.let { OrcaShellService.run(it, command) } }.getOrNull()
          runCatching { Shizuku.unbindUserService(args, self, true) }
          finish(if (out == null || out.contains("Error") || out.contains("[exit ")) "The installer did not start: $out" else null)
        }.start()
      }

      override fun onServiceDisconnected(name: ComponentName?) = Unit
    }
    try {
      Shizuku.bindUserService(args, connection)
    } catch (error: Throwable) {
      finish("Shizuku: ${error.message}")
    }
  }

  // Google's installer, else AOSP's, else the phone maker's: an installer app would install as itself.
  private fun systemInstaller(context: Context, apk: Uri): ComponentName? {
    val probe = Intent(Intent.ACTION_INSTALL_PACKAGE).setDataAndType(apk, "application/vnd.android.package-archive")
    val system = context.packageManager.queryIntentActivities(probe, PackageManager.MATCH_DEFAULT_ONLY)
      .map { it.activityInfo }
      .filter { (it.applicationInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0 }
    val best = system.minByOrNull {
      when (it.packageName) {
        GOOGLE_INSTALLER -> 0
        AOSP_INSTALLER -> 1
        else -> 2
      }
    } ?: return null
    return ComponentName(best.packageName, best.name)
  }
}

/**
 * Runs in a process Shizuku starts as the shell user (uid 2000), the identity adb has: from there
 * the system installer honours Google Play as the installer. Shizuku creates it by class name, so
 * R8 keeps it (consumer-rules.pro).
 */
class OrcaShellService() : Binder() {
  @Suppress("UNUSED_PARAMETER")
  constructor(context: Context) : this()

  override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean = when (code) {
    DESTROY -> {
      System.exit(0)
      true
    }
    RUN -> {
      val command = data.createStringArray() ?: emptyArray()
      reply?.writeString(execute(command))
      true
    }
    else -> super.onTransact(code, data, reply, flags)
  }

  private fun execute(command: Array<String>): String? = runCatching {
    val process = ProcessBuilder(*command).redirectErrorStream(true).start()
    val out = process.inputStream.bufferedReader().readText().take(MAX_OUTPUT)
    val code = process.waitFor()
    if (code == 0) out else "$out\n[exit $code]"
  }.getOrNull()

  companion object {
    private const val RUN = IBinder.FIRST_CALL_TRANSACTION + 1
    // Shizuku's own number for stopping a user service when it is unbound.
    private const val DESTROY = IBinder.FIRST_CALL_TRANSACTION + 16777114
    private const val MAX_OUTPUT = 64 * 1024

    /** Client side: runs `command` in the shell process behind `binder`. */
    fun run(binder: IBinder, command: Array<String>): String? {
      val data = Parcel.obtain()
      val reply = Parcel.obtain()
      return try {
        data.writeStringArray(command)
        binder.transact(RUN, data, reply, 0)
        reply.readString()
      } finally {
        data.recycle()
        reply.recycle()
      }
    }
  }
}

/**
 * The computer's way in (install-phone.ps1): adb pushes the release to Orca's external files
 * folder and calls this; result 1 means the installer is on its way. Only the shell and the
 * system hold DUMP, so no app can call it.
 */
class ShellUpdateReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val app = context.applicationContext
    val pending = goAsync()
    Thread {
      val started = runCatching {
        UpdateInstaller.installPushed(app, java.io.File(app.getExternalFilesDir(null), "update.apk"))
      }.getOrDefault(false)
      pending.resultCode = if (started) 1 else 2
      pending.finish()
    }.start()
  }
}

/** The "Update downloaded" notification's tap when Shizuku installs: no activity to open first. */
class UpdateOpenReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    UpdateInstaller.openInstaller(context.applicationContext)
  }
}
