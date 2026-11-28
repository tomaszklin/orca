// Downloads the two tracks (see OrcaSessions.TRACKS) one after the other. The
// watch syncs over Wi-Fi (or through the phone) when "Pobierz dzwiek" is
// chosen in the menu, or by itself once a track's address changes.

import Toybox.Communications;
import Toybox.Lang;
import Toybox.Media;

class OrcaSyncDelegate extends Communications.SyncDelegate {
    var _kind = null;

    function initialize() {
        SyncDelegate.initialize();
    }

    function isSyncNeeded() {
        return OrcaSessions.missingTrack() != null;
    }

    function onStartSync() {
        OrcaLog.add("pobieranie start");
        next();
    }

    function next() {
        _kind = OrcaSessions.missingTrack();
        if (_kind == null) {
            OrcaLog.add("pobrano dzwieki");
            Communications.notifySyncComplete(null);
            return;
        }
        Communications.makeWebRequest(OrcaSessions.TRACKS[_kind], null, {
            :method => Communications.HTTP_REQUEST_METHOD_GET,
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_AUDIO,
            :mediaEncoding => Media.ENCODING_MP3,
            :fileDownloadProgressCallback => method(:onProgress)
        }, method(:onTrack));
    }

    function onProgress(done, total) {
        if (total != null && total > 0) {
            var part = (done * 100) / total;
            Communications.notifySyncProgress(_kind == OrcaSessions.SKIP ? part / 10 : 10 + (part * 9) / 10);
        }
    }

    function onTrack(code, data) {
        if (code == 200 && data != null) {
            OrcaSessions.setRefId(_kind, data.getId());
            OrcaLog.add("pobrano dzwiek " + _kind);
            next();
        } else {
            OrcaLog.add("pobieranie blad " + code);
            Communications.notifySyncComplete("Blad " + code);
        }
    }

    function onStopSync() {
        Communications.cancelAllRequests();
        Communications.notifySyncComplete(null);
    }
}
