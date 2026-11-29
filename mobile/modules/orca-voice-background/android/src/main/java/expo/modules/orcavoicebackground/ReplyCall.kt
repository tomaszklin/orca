package expo.modules.orcavoicebackground

import android.annotation.SuppressLint
import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.telecom.CallAudioState
import android.telecom.CallEndpoint
import android.telecom.Connection
import android.telecom.ConnectionRequest
import android.telecom.ConnectionService
import android.telecom.DisconnectCause
import android.telecom.PhoneAccount
import android.telecom.PhoneAccountHandle
import android.telecom.TelecomManager
import androidx.annotation.RequiresApi

/**
 * Orca Voice fork: a spoken reply records in a call of Orca's own (owner's request, 2026-11-29: one
 * click on the headset ends the recording).
 *
 * During a call the Shokz's click means "end call" (AT+CHUP). The virtual call that
 * `setCommunicationDevice` opens ends on it inside the Bluetooth stack, and apps never hear of it;
 * on this phone the call channel even stays open (build 119 test: `stopScoUsingVirtualVoiceCall`
 * from the Bluetooth process, no broadcast). A self-managed Telecom call is different: the
 * Bluetooth stack reports it to the headset (its InCallService has INCLUDE_SELF_MANAGED_CALLS), and
 * the headset's "end call" reaches [ReplyConnection.onDisconnect], which ends the reply.
 *
 * Main thread only; Telecom calls [ReplyCallService] on it too.
 */
object ReplyCall {
  private const val ACCOUNT_ID = "orca-reply"
  // Telecom routes a call to the Bluetooth headset at once; past this the reply goes on without it.
  private const val READY_TIMEOUT_MS = 4_000L
  // A hang-up ends the call at the latest after this, if the reply does not end it first.
  private const val HANG_UP_END_MS = 3_000L

  private val main = Handler(Looper.getMainLooper())
  private var context: Context? = null
  private var wanted = false
  private var connection: ReplyConnection? = null
  private var ready: ((Boolean) -> Unit)? = null
  private var hangUp: (() -> Unit)? = null
  private var askedForBluetooth = false
  private val readyTimeout = Runnable { deliver(false, "no Bluetooth route in ${READY_TIMEOUT_MS / 1000} s") }

  /** Self-managed calls need Android 8; the call endpoints used here, Android 14. */
  fun usable(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE

  private fun handle(context: Context) =
    PhoneAccountHandle(ComponentName(context, ReplyCallService::class.java), ACCOUNT_ID)

  /**
   * Places the call. [onReady] comes once: true when the call runs through the Bluetooth headset,
   * false when there is no call or no Bluetooth route (the caller then routes the microphone
   * itself). [onHangUp] is the headset's "end call".
   */
  @SuppressLint("MissingPermission") // MANAGE_OWN_CALLS is a normal permission, granted at install.
  fun start(context: Context, onReady: (Boolean) -> Unit, onHangUp: () -> Unit) {
    end()
    val app = context.applicationContext
    this.context = app
    wanted = true
    ready = onReady
    hangUp = onHangUp
    askedForBluetooth = false
    if (!usable()) return deliver(false, "Android too old")
    val telecom = app.getSystemService(TelecomManager::class.java) ?: return deliver(false, "no Telecom")
    val account = handle(app)
    try {
      telecom.registerPhoneAccount(
        PhoneAccount.builder(account, "Orca")
          .setCapabilities(PhoneAccount.CAPABILITY_SELF_MANAGED)
          .build()
      )
      if (!telecom.isOutgoingCallPermitted(account)) return deliver(false, "Telecom does not permit a call now")
      main.postDelayed(readyTimeout, READY_TIMEOUT_MS)
      telecom.placeCall(
        Uri.fromParts(PhoneAccount.SCHEME_SIP, "orca", null),
        Bundle().apply { putParcelable(TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE, account) }
      )
      note("call placed")
    } catch (e: Exception) {
      deliver(false, "placeCall failed: $e")
    }
  }

  /** Ends the call, if there is one; safe to call at any time. */
  fun end() {
    wanted = false
    main.removeCallbacks(readyTimeout)
    main.removeCallbacks(endAfterHangUp)
    ready = null
    hangUp = null
    val call = connection ?: return
    connection = null
    runCatching {
      call.setDisconnected(DisconnectCause(DisconnectCause.LOCAL))
      call.destroy()
    }
    note("call ended")
  }

  private val endAfterHangUp = Runnable { end() }

  private fun note(text: String) {
    context?.let { GarminRemote.note(it, "Voice call: $text") }
  }

  private fun deliver(bluetooth: Boolean, why: String) {
    main.removeCallbacks(readyTimeout)
    val callback = ready ?: return
    ready = null
    note(if (bluetooth) "through the headset" else "without the headset ($why)")
    callback(bluetooth)
  }

  /** Telecom made the connection for [start]; an unwanted one (the reply already ended) fails. */
  internal fun created(call: ReplyConnection): Connection {
    if (!wanted) {
      note("call no longer wanted")
      return Connection.createFailedConnection(DisconnectCause(DisconnectCause.CANCELED))
    }
    connection = call
    call.setActive()
    note("call active")
    return call
  }

  internal fun failed() {
    deliver(false, "Telecom refused the call")
  }

  /** The route Telecom chose: ready once it is the Bluetooth headset, else asked for it once. */
  internal fun route(call: ReplyConnection, bluetooth: Boolean, offered: Boolean, what: String) {
    if (call !== connection) return
    note("route $what")
    if (bluetooth) return deliver(true, "")
    if (offered && !askedForBluetooth && ready != null) {
      askedForBluetooth = true
      @Suppress("DEPRECATION")
      call.setAudioRoute(CallAudioState.ROUTE_BLUETOOTH)
      note("asked for the headset")
    }
  }

  /** The headset's click (or Android) ended the call: the reply ends, and so does the call soon. */
  internal fun hungUp(call: ReplyConnection, how: String) {
    if (call !== connection) {
      runCatching {
        call.setDisconnected(DisconnectCause(DisconnectCause.LOCAL))
        call.destroy()
      }
      return
    }
    note("hung up ($how)")
    val callback = hangUp
    hangUp = null
    main.removeCallbacks(readyTimeout)
    ready = null
    main.removeCallbacks(endAfterHangUp)
    main.postDelayed(endAfterHangUp, HANG_UP_END_MS)
    callback?.invoke()
  }
}

/** Telecom's way into Orca's reply calls ([ReplyCall]). */
class ReplyCallService : ConnectionService() {
  override fun onCreateOutgoingConnection(
    connectionManagerPhoneAccount: PhoneAccountHandle?,
    request: ConnectionRequest?
  ): Connection {
    val call = ReplyConnection()
    call.connectionProperties = Connection.PROPERTY_SELF_MANAGED
    call.audioModeIsVoip = true
    request?.address?.let { call.setAddress(it, TelecomManager.PRESENTATION_ALLOWED) }
    call.setCallerDisplayName("Orca", TelecomManager.PRESENTATION_ALLOWED)
    return ReplyCall.created(call)
  }

  override fun onCreateOutgoingConnectionFailed(
    connectionManagerPhoneAccount: PhoneAccountHandle?,
    request: ConnectionRequest?
  ) {
    ReplyCall.failed()
  }
}

/** One reply call. */
class ReplyConnection : Connection() {
  private var onBluetooth = false
  private var offeredBluetooth = false

  override fun onDisconnect() = ReplyCall.hungUp(this, "disconnect")

  override fun onAbort() = ReplyCall.hungUp(this, "abort")

  @RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
  override fun onCallEndpointChanged(callEndpoint: CallEndpoint) {
    onBluetooth = callEndpoint.endpointType == CallEndpoint.TYPE_BLUETOOTH
    ReplyCall.route(this, onBluetooth, offeredBluetooth, "${callEndpoint.endpointName} (type ${callEndpoint.endpointType})")
  }

  @RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
  override fun onAvailableCallEndpointsChanged(availableEndpoints: List<CallEndpoint>) {
    offeredBluetooth = availableEndpoints.any { it.endpointType == CallEndpoint.TYPE_BLUETOOTH }
    ReplyCall.route(this, onBluetooth, offeredBluetooth, "offered: ${availableEndpoints.joinToString { it.endpointName }}")
  }
}
