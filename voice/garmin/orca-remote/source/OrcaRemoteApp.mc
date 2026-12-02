// Orca Voice fork: a prototype that puts Orca on the watch's music controls.
// The watch's native player shows a "song" per agent session; next, previous,
// pause and the thumbs buttons become signals sent to Orca on the phone.
// See voice/garmin/README.md.

import Toybox.Application;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.Media;
import Toybox.WatchUi;

class OrcaRemoteApp extends Application.AudioContentProviderApp {

    function initialize() {
        AudioContentProviderApp.initialize();
        if (Communications has :registerForPhoneAppMessages) {
            Communications.registerForPhoneAppMessages(method(:onPhone));
        }
    }

    // Orca on the phone confirms each signal it got ("tel ok ...") and sends the
    // session list whenever the watch says hello or the list changes.
    function onPhone(msg) {
        var data = msg.data;
        if (data instanceof Dictionary && data["sessions"] instanceof Array) {
            if (data["projects"] instanceof Array) {
                OrcaSessions.setProjects(data["projects"]);
            }
            OrcaSessions.setList(data["sessions"], data["current"]);
            OrcaLog.add("tel lista " + data["sessions"].size() + ", " + OrcaSessions.current());
            // The Puck chose this session: the player shows a new title only once restarted.
            if (data["show"] != null && Media has :startPlayback) {
                OrcaLog.add("tel pokaz");
                OrcaSessions.showSilently();
                Media.startPlayback(null);
            }
        } else if (data instanceof Dictionary && data["ack"] != null) {
            OrcaLog.add("tel ok " + data["ack"]);
        } else {
            OrcaLog.add("tel " + data);
        }
    }

    function getContentDelegate(args) {
        return new OrcaContentDelegate();
    }

    function getSyncDelegate() {
        return new OrcaSyncDelegate();
    }

    function getPlaybackConfigurationView() {
        return OrcaMenu.build();
    }

    function getSyncConfigurationView() {
        return OrcaMenu.build();
    }

    // Orca's icon in the watch's music player (the one Orca Mobile uses).
    function getProviderIconInfo() {
        return new Media.ProviderIconInfo(Rez.Drawables.ProviderIcon, 0xFFFFFF);
    }
}
