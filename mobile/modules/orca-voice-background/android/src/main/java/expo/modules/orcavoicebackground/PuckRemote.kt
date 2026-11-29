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
 * Gestures: hold = speak a reply to the selected session, sent at the next press; a hold of 3 s or
 * more = the same, to the router; one press = stop reading, or read the selected session's last
 * reply; two presses = next session, three = the previous one; a press, then a hold = say which
 * session is selected.
 */
@SuppressLint("MissingPermission")
object PuckRemote {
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

  private val main = Handler(Looper.getMainLooper())
  private var appContext: Context? = null
  private var scanning = false
  private var askedPermission = false
  private var lastCount = -1
  private var pressAt = 0L
  private val toRouter = Runnable {
    val context = appContext ?: return@Runnable
    CarData.sessions.firstOrNull { it.router }?.let { PhoneVoiceTest.toRouter(context, it) }
  }
  private var puck: BluetoothDevice? = null

  private fun permissions() =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
    } else {
      emptyArray()
    }

  /** Starts scanning; [activity], when Orca is on screen, asks once for "Nearby devices". */
  fun start(context: Context, activity: Activity?) {
    val app = context.applicationContext
    appContext = app
    main.post {
      if (scanning) return@post
      val missing = permissions().filter {
        ContextCompat.checkSelfPermission(app, it) != PackageManager.PERMISSION_GRANTED
      }
      if (missing.isNotEmpty()) {
        if (activity != null && !askedPermission) {
          askedPermission = true
          GarminRemote.note(app, "Puck: asking for ${missing.joinToString()}")
          ActivityCompat.requestPermissions(activity, missing.toTypedArray(), PERMISSION_REQUEST)
        }
        return@post
      }
      val adapter = (app.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
      val scanner = adapter?.takeIf { it.isEnabled }?.bluetoothLeScanner
      if (scanner == null) {
        GarminRemote.note(app, "Puck: Bluetooth is off")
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
        GarminRemote.note(app, "Puck: scanning")
      } catch (e: Exception) {
        GarminRemote.note(app, "Puck: scan failed: $e")
      }
    }
  }

  private val scan = object : ScanCallback() {
    override fun onScanResult(callbackType: Int, result: ScanResult) {
      val data = result.scanRecord?.getManufacturerSpecificData(ESPRUINO) ?: return
      if (data.size < 4) return
      if (puck?.address != result.device.address) {
        puck = result.device
        appContext?.let { GarminRemote.note(it, "Puck: found ${result.device.address}") }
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
      appContext?.let { GarminRemote.note(it, "Puck: scan stopped, error $errorCode") }
    }
  }

  private fun handle(gesture: Int) {
    val context = appContext ?: return
    // The Controls screen's test mode: only logged, by name.
    if (RemoteTest.puck(context, gesture)) return
    // By name, as the owner reads the log on the phone ("gesture 7" told him nothing).
    GarminRemote.note(context, "Puck: ${RemoteTest.puckName(gesture)}")
    // Any press ends a recording, also when the Puck's immediate PRESS was missed.
    if (gesture != RELEASE && PhoneVoiceTest.isRecording) return PhoneVoiceTest.stop()
    // While Orca talks, any short press (one, two or three) stops it and does nothing else
    // (owner, 2026-11-29: presses did not stop it). Orca has two voices: the reader, and
    // Orca Remote's own ("Wysłałem do …"), during which the presses used to be ignored.
    if (gesture in STOPS_READING) {
      val reading = CarData.readerState == "reading"
      val speaking = GarminRemote.isSpeaking()
      if (reading || speaking) {
        GarminRemote.note(context, "Puck: stop (reader $reading, own voice $speaking)")
        if (reading) ReadAloudControls.send(ReadAloudControls.STOP_READING, "Puck")
        if (speaking) GarminRemote.stopSpeaking()
        return
      }
    }
    when (gesture) {
      HOLD -> {
        val now = SystemClock.elapsedRealtime()
        if (now - pressAt > 2_000L) pressAt = now - HOLD_AFTER_PRESS_MS
        val target = RemoteSelection.current()
        if (target == null) return GarminRemote.say(context, "Nie ma sesji, na którą mogę odpowiedzieć.")
        PhoneVoiceTest.listen(context, target, pushToTalk = true)
        main.removeCallbacks(toRouter)
        main.postDelayed(toRouter, (pressAt + ROUTER_HOLD_MS - now).coerceAtLeast(0L))
      }
      // Like the watch (owner's request, 2026-11-29): letting go keeps recording, the next
      // press ends it. The Puck reports each press at once, before it knows the gesture.
      RELEASE -> main.removeCallbacks(toRouter)
      PRESS -> pressAt = SystemClock.elapsedRealtime()
      CLICK -> {
        if (PhoneVoiceTest.isBusy) return
        if (CarData.readerState == "reading") ReadAloudControls.send(ReadAloudControls.STOP_READING, "Puck")
        else CarData.read(RemoteSelection.current()?.paneKey)
      }
      WHICH -> {
        if (PhoneVoiceTest.isBusy) return
        val selected = RemoteSelection.current()
        GarminRemote.say(context, selected?.let { "Wybrana: ${it.title}, ${it.project}" } ?: "Nie ma sesji.")
      }
      DOUBLE, TRIPLE -> {
        if (PhoneVoiceTest.isBusy) return
        val next = RemoteSelection.step(if (gesture == DOUBLE) 1 else -1)
        // The name first, the watch after: restarting the watch's player held the speech up
        // for 5 to 9 seconds (log, 2026-11-29). A press that cuts the name short moves on, and
        // only the last name said moves the watch.
        GarminRemote.say(context, next?.let { "${it.title}, ${it.project}" } ?: "Nie ma sesji.") {
          GarminRemote.showSelected()
        }
      }
    }
  }

  /**
   * An agent replied. The Puck's LEDs are off (owner, 2026-11-29), so Orca no longer connects to
   * blink it: each connection costs the coin cell and hides presses for a moment. Set to true
   * together with LEDS in orca-puck.js.
   */
  private const val BLINK_ON_REPLY = false

  fun agentReplied() {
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
      GarminRemote.note(context, "Puck: sending $js")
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
              GarminRemote.note(context, "Puck: no UART")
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
            GarminRemote.note(context, "Puck: written, status $status")
            gatt.disconnect()
          }
        }, BluetoothDevice.TRANSPORT_LE)
      } catch (e: Exception) {
        GarminRemote.note(context, "Puck: connect failed: $e")
        main.removeCallbacks(done)
        connecting = false
      }
    }
  }
}

/** The session the watch and the Puck act on: the watch's choice, else the one that replied last. */
object RemoteSelection {
  @Volatile var paneKey: String? = null

  private fun choices() = CarData.sessions.filter { it.canReply }.take(GarminRemote.MAX_SESSIONS)

  fun current(): CarData.Session? {
    val sessions = choices()
    return sessions.firstOrNull { it.paneKey == paneKey }
      ?: CarData.recent.firstNotNullOfOrNull { recent -> sessions.firstOrNull { it.paneKey == recent.paneKey } }
      ?: sessions.firstOrNull()
  }

  /** Moves [by] sessions on (-1: back); the caller shows it on the watch ([GarminRemote.showSelected]). */
  fun step(by: Int): CarData.Session? {
    val sessions = choices()
    if (sessions.isEmpty()) return null
    val at = sessions.indexOf(current()).coerceAtLeast(0)
    val next = sessions[((at + by) % sessions.size + sessions.size) % sessions.size]
    paneKey = next.paneKey
    return next
  }
}
