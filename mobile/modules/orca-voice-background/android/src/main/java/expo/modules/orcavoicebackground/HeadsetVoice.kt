package expo.modules.orcavoicebackground

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle

/**
 * Orca Voice fork: the headset's 2-second hold (owner's request, 2026-11-29). The Shokz then asks
 * the phone for its voice assistant, and Android's Bluetooth stack opens whichever app takes
 * `android.intent.action.VOICE_COMMAND`. Unlike play and skip, that reaches Orca whatever app last
 * played music. Orca records the owner's words, as the Puck's hold does, for the router chat
 * (Rozdzielacz), which picks the session; with no router they go to the selected session. One click
 * on the headset sends them ([PhoneVoiceTest]).
 *
 * The first hold may make Android ask which app answers: Orca, then "Always". This screen shows
 * nothing and closes at once; the reply goes on in the background.
 */
class HeadsetVoiceActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    HeadsetVoice.hold(applicationContext, intent)
    finish()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    HeadsetVoice.hold(applicationContext, intent)
    finish()
  }
}

internal object HeadsetVoice {
  fun hold(context: Context, intent: Intent?) {
    GarminRemote.note(
      context,
      "Headset: hold (${intent?.action}), mic type in service: ${ReadAloudService.hasMicrophone}"
    )
    if (RemoteTest.headset(context, "trzymanie 2 s")) return
    // During a reply the headset is in a call, where Android does not pass the hold on.
    if (PhoneVoiceTest.isRecording) return PhoneVoiceTest.stop()
    if (PhoneVoiceTest.isBusy) return
    val target = CarData.sessions.firstOrNull { it.router && it.canReply } ?: RemoteSelection.current()
    if (target == null) GarminRemote.say(context, "Nie ma sesji, na którą mogę odpowiedzieć.")
    else PhoneVoiceTest.listen(context, target, pushToTalk = true)
  }
}
