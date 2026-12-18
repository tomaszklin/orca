package expo.modules.orcavoicebackground

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import java.util.Locale
import java.util.UUID

/**
 * Orca Voice fork: a Puck.js (Espruino Bluetooth button, program in voice/puck/orca-puck.js) as the
 * "talk" button for running, next to the Garmin watch ([GarminRemote]).
 *
 * The Puck does not connect for its presses: it puts each gesture in its advertisement (Espruino's
 * manufacturer id, "OR", gesture, counter) for a few seconds, and Orca scans for it. No pairing,
 * months on a coin cell, and the press reaches Orca, not the app that last played media. Orca
 * connects only to light its LED when an agent replied.
 *
 * Gestures: hold = speak a reply to the session heard last ([RemoteHub.current]), sent at the next
 * press, with the recording signal repeating until the Puck is let go; a hold of 3 s or more = the
 * same, to the router; one press = stop reading, or read the selected session's last
 * reply; two presses = next session, three = the previous one; a press, then a hold = say which
 * session is selected.
 */
@SuppressLint("MissingPermission")
object PuckRemote : Remote {
  override val name = "Puck"
  private const val ESPRUINO = 0x0590
  private val MAGIC = byteArrayOf(0x4f, 0x52)
  private const val CLICK = 1
  private const val DOUBLE = 2
  private const val HOLD = 3
  private const val RELEASE = 4
  private const val TRIPLE = 5
  private const val WHICH = 6
  private const val PRESS = 7
  private val STOPS_READING = setOf(CLICK, DOUBLE, TRIPLE, WHICH)
  private const val PERMISSION_REQUEST = 0x5055
  // A 3 s hold sends the words to the router, whichever session is selected, with its own sound at
  // 3 s (owner, 2026-11-29). Timed from the press, which the Puck reports at once.
  private const val ROUTER_HOLD_MS = 3_000L
  // A missed press is taken to have come this long before the hold (450 ms, or 800 ms from c7dab3233b).
  private const val HOLD_AFTER_PRESS_MS = 600L

  // Espruino's console over Nordic UART: Orca writes one JS call to it.
  private val UART = UUID.fromString("6e400001-b5a3-f393-e0a9-e50e24dcca9e")
  private val UART_RX = UUID.fromString("6e400002-b5a3-f393-e0a9-e50e24dcca9e")

  private val GESTURE_NAMES = mapOf(
    CLICK to "jedno naciśnięcie",
    DOUBLE to "dwa naciśnięcia",
    HOLD to "trzymanie (nagrywanie)",
    RELEASE to "puszczenie",
    TRIPLE to "trzy naciśnięcia",
    WHICH to "krótko, potem długo",
    PRESS to "wciśnięcie"
  )
  private var testPressAt = 0L

  /** The gesture as the log names it ("dwa naciśnięcia"). */
  private fun gestureName(gesture: Int): String = GESTURE_NAMES[gesture] ?: "gest $gesture"

  // In the test mode a hold and its release also say how long after the press they came.
  private fun testName(gesture: Int): String {
    val now = SystemClock.elapsedRealtime()
    val held = when (gesture) {
      PRESS -> {
        testPressAt = now
        ""
      }
      HOLD, RELEASE ->
        if (testPressAt > 0) ", %.2f s od wciśnięcia".format(Locale.US, (now - testPressAt) / 1000.0) else ""
      else -> ""
    }
    return gestureName(gesture) + held
  }

  private val main = Handler(Looper.getMainLooper())
  private var appContext: Context? = null
  private var scanning = false
  private var askedPermission = false
  private var lastCount = -1
  private var pressAt = 0L
  private val toRouter = Runnable {
    val context = appContext ?: return@Runnable
    RemoteHub.command(context, RemoteCommand.SendToRouter, name)
  }
  private var puck: BluetoothDevice? = null

  private fun permissions() =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
    } else {
      emptyArray()
    }

  /** Starts scanning; [activity], when Orca is on screen, asks once for "Nearby devices". */
  @Volatile private var listening = false

  override fun start(context: Context, activity: Activity?) {
    val app = context.applicationContext
    appContext = app
    if (!listening) {
      listening = true
      RemoteHub.subscribe { if (it == RemoteEvent.AgentReplied) agentReplied() }
    }
    main.post {
      if (scanning) return@post
      val missing = permissions().filter {
        ContextCompat.checkSelfPermission(app, it) != PackageManager.PERMISSION_GRANTED
      }
      if (missing.isNotEmpty()) {
        if (activity != null && !askedPermission) {
          askedPermission = true
          RemoteHub.log(app, "Puck: asking for ${missing.joinToString()}")
          ActivityCompat.requestPermissions(activity, missing.toTypedArray(), PERMISSION_REQUEST)
        }
        return@post
      }
      val adapter = (app.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
      val scanner = adapter?.takeIf { it.isEnabled }?.bluetoothLeScanner
      if (scanner == null) {
        RemoteHub.log(app, "Puck: Bluetooth is off")
        return@post
      }
      // A filtered scan is the kind Android keeps running with the screen off.
      val filter = ScanFilter.Builder()
        .setManufacturerData(ESPRUINO, MAGIC, byteArrayOf(-1, -1))
        .build()
      val settings = ScanSettings.Builder()
        .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
        .setCallbackType(ScanSettings.CALLBACK_TYPE_ALL_MATCHES)
        .build()
      try {
        scanner.startScan(listOf(filter), settings, scan)
        scanning = true
        RemoteHub.log(app, "Puck: scanning")
      } catch (e: Exception) {
        RemoteHub.log(app, "Puck: scan failed: $e")
      }
    }
  }

  private val scan = object : ScanCallback() {
    override fun onScanResult(callbackType: Int, result: ScanResult) {
      val data = result.scanRecord?.getManufacturerSpecificData(ESPRUINO) ?: return
      if (data.size < 4) return
      if (puck?.address != result.device.address) {
        puck = result.device
        appContext?.let { RemoteHub.log(it, "Puck: found ${result.device.address}") }
      }
      val gesture = data[2].toInt()
      val count = data[3].toInt() and 0xff
      // The Puck repeats each gesture for a few seconds, then idles with gesture 0.
      if (gesture == 0 || count == lastCount) return
      lastCount = count
      main.post { handle(gesture) }
    }

    override fun onScanFailed(errorCode: Int) {
      scanning = false
      appContext?.let { RemoteHub.log(it, "Puck: scan stopped, error $errorCode") }
    }
  }

  private fun runGesture(context: Context, key: String) {
    RemoteGestures.command(context, key)?.let { RemoteHub.command(context, it, name) }
  }

  private fun handle(gesture: Int) {
    val context = appContext ?: return
    // The Controls screen's test mode: only logged, by name.
    if (RemoteHub.testMode) {
      RemoteHub.onlyLogged(context, name, testName(gesture))
      return
    }
    // By name, as the owner reads the log on the phone ("gesture 7" told him nothing).
    RemoteHub.log(context, "Puck: ${gestureName(gesture)}")
    // Any press ends a recording, also when the Puck's immediate PRESS was missed.
    if (gesture != RELEASE && RemoteHub.recording) {
      RemoteHub.command(context, RemoteCommand.FinishReply, name)
      return
    }
    // While Orca talks, any short press (one, two or three) stops it and does nothing else
    // (owner, 2026-11-29: presses did not stop it). Orca has two voices: the reader, and
    // Orca Remote's own ("Wysłałem do …"), during which the presses used to be ignored.
    if (gesture in STOPS_READING && RemoteHub.talking) {
      RemoteHub.command(context, RemoteCommand.StopReading, name)
      return
    }
    when (gesture) {
      HOLD -> {
        val now = SystemClock.elapsedRealtime()
        if (now - pressAt > 2_000L) pressAt = now - HOLD_AFTER_PRESS_MS
        val command = RemoteGestures.command(context, "puck.hold") ?: return
        if (command !is RemoteCommand.RecordReply && RemoteHub.busy) return
        // The Puck reports its release, so the recording signal repeats while it is held.
        val held = (command as? RemoteCommand.RecordReply)?.copy(held = true) ?: command
        if (!RemoteHub.command(context, held, name)) return
        // The 3 s hold moves the words to the router, while they record for the current session.
        if (command != RemoteCommand.RecordReply(ReplyTarget.Selected)) return
        main.removeCallbacks(toRouter)
        main.postDelayed(toRouter, (pressAt + ROUTER_HOLD_MS - now).coerceAtLeast(0L))
      }
      // Like the watch (owner's request, 2026-11-29): letting go keeps recording, the next
      // press ends it. The Puck reports each press at once, before it knows the gesture.
      // Letting go stops the recording signal, and the session's name is said (owner, 2026-12-18).
      RELEASE -> {
        main.removeCallbacks(toRouter)
        if (RemoteHub.recording) RemoteHub.command(context, RemoteCommand.ReleaseHold, name)
      }
      PRESS -> pressAt = SystemClock.elapsedRealtime()
      // A press while Orca talks only stopped it, above. What a press does is the owner's choice on
      // the Remote controls screen (RemoteGestures), by default what it always did.
      CLICK -> if (!RemoteHub.busy) runGesture(context, "puck.click")
      WHICH -> if (!RemoteHub.busy) runGesture(context, "puck.which")
      DOUBLE, TRIPLE -> {
        if (RemoteHub.busy) return
        runGesture(context, if (gesture == DOUBLE) "puck.double" else "puck.triple")
      }
    }
  }

  /**
   * An agent replied. The Puck's LEDs are off (owner, 2026-11-29), so Orca no longer connects to
   * blink it: each connection costs the coin cell and hides presses for a moment. Set to true
   * together with LEDS in orca-puck.js.
   */
  private const val BLINK_ON_REPLY = false

  private fun agentReplied() {
    if (BLINK_ON_REPLY) command("orcaReplied()")
  }

  @Volatile private var connecting = false

  /** Connects, writes [js] to the Puck's console and lets go; Espruino cannot advertise meanwhile. */
  private fun command(js: String) {
    val context = appContext ?: return
    val device = puck ?: return
    main.post {
      if (connecting) return@post
      connecting = true
      val done = Runnable { connecting = false }
      main.postDelayed(done, 15_000)
      RemoteHub.log(context, "Puck: sending $js")
      try {
        device.connectGatt(context, false, object : BluetoothGattCallback() {
          override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
            when (newState) {
              BluetoothProfile.STATE_CONNECTED -> gatt.discoverServices()
              BluetoothProfile.STATE_DISCONNECTED -> {
                gatt.close()
                main.removeCallbacks(done)
                main.post(done)
              }
            }
          }

          override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            val rx = gatt.getService(UART)?.getCharacteristic(UART_RX)
            if (rx == null) {
              RemoteHub.log(context, "Puck: no UART")
              gatt.disconnect()
              return
            }
            // \u0010 keeps the line out of the Puck's console echo.
            val bytes = "\u0010$js\n".toByteArray()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
              gatt.writeCharacteristic(rx, bytes, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT)
            } else {
              @Suppress("DEPRECATION")
              rx.value = bytes
              @Suppress("DEPRECATION")
              gatt.writeCharacteristic(rx)
            }
          }

          override fun onCharacteristicWrite(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
            RemoteHub.log(context, "Puck: written, status $status")
            gatt.disconnect()
          }
        }, BluetoothDevice.TRANSPORT_LE)
      } catch (e: Exception) {
        RemoteHub.log(context, "Puck: connect failed: $e")
        main.removeCallbacks(done)
        connecting = false
      }
    }
  }
}

