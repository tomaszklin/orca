// The player side: every session is the same 2 s track under the session's
// name, which stops by itself. Next and previous select a session; play,
// pause, resume or thumbs up make Orca on the phone listen for a reply to it.

import Toybox.Lang;
import Toybox.Media;
import Toybox.System;

class OrcaContentDelegate extends Media.ContentDelegate {
    var _iterator;
    var _openedAt;

    function initialize() {
        ContentDelegate.initialize();
        _openedAt = System.getTimer();
        _iterator = new OrcaContentIterator();
        OrcaLog.add("odtwarzacz start");
        // Orca answers with the current session list.
        OrcaSignal.send("hello");
    }

    function getContentIterator() {
        return _iterator;
    }

    function resetContentIterator() {
        _iterator = new OrcaContentIterator();
        return _iterator;
    }

    function onSong(refId, songEvent, playbackPosition) {
        var name = songEventName(songEvent);
        // Play is the reply button. Pressed on a stopped player it reports a start,
        // which a skip or the player opening also does, so a start counts only
        // when neither happened in the last seconds.
        var now = System.getTimer();
        var startPressed = songEvent == Media.SONG_EVENT_START
            && now - _openedAt > 5000 && now - OrcaSessions.skippedAt() > 3000;
        if (songEvent == Media.SONG_EVENT_SKIP_NEXT || songEvent == Media.SONG_EVENT_SKIP_PREVIOUS) {
            // The press comes before the iterator's next() or previous(), which
            // tells a skip from the end of the 2 s track.
            OrcaSessions.markSkipPress();
        }
        if (songEvent == Media.SONG_EVENT_PAUSE || songEvent == Media.SONG_EVENT_RESUME) {
            OrcaSignal.send(name);
        } else if (startPressed) {
            // The phone treats it as a resume: a request to reply.
            OrcaSignal.send("wznow");
        } else {
            OrcaLog.add("utwor " + name);
        }
    }

    function onThumbsUp(refId) {
        OrcaSignal.send("kciuk-gora");
    }

    function onThumbsDown(refId) {
        OrcaSignal.send("kciuk-dol");
    }

    function onShuffle() {
        OrcaSignal.send("losowo");
    }

    function onRepeat() {
        OrcaSignal.send("powtorz");
    }

    function songEventName(e) {
        switch (e) {
            case Media.SONG_EVENT_START: return "start";
            case Media.SONG_EVENT_SKIP_NEXT: return "skip-nastepny";
            case Media.SONG_EVENT_SKIP_PREVIOUS: return "skip-poprzedni";
            case Media.SONG_EVENT_PLAYBACK_NOTIFY: return "gra";
            case Media.SONG_EVENT_COMPLETE: return "koniec";
            case Media.SONG_EVENT_STOP: return "stop";
            case Media.SONG_EVENT_PAUSE: return "pauza";
            case Media.SONG_EVENT_RESUME: return "wznow";
            case Media.SONG_EVENT_SKIP_FORWARD: return "do-przodu";
            case Media.SONG_EVENT_SKIP_BACKWARD: return "do-tylu";
        }
        return "zdarzenie-" + e;
    }
}

class OrcaContentIterator extends Media.ContentIterator {

    function initialize() {
        ContentIterator.initialize();
    }

    function canSkip() {
        return true;
    }

    function shuffling() {
        return false;
    }

    function repeatMode() {
        return Media.REPEAT_MODE_OFF;
    }

    function get() {
        return content(OrcaSessions.index());
    }

    function next() {
        // The 2 s track ended by itself: the player stops, which leaves the
        // headset to the phone (a playing watch kept the phone's voice out).
        if (System.getTimer() - OrcaSessions.skipPressedAt() > 1500) {
            OrcaLog.add("koniec utworu, stop");
            return null;
        }
        var i = OrcaSessions.wrap(OrcaSessions.index() + 1);
        OrcaSessions.setIndex(i);
        OrcaSessions.markSkip();
        OrcaSignal.send("nastepna");
        return content(i);
    }

    function previous() {
        var i = OrcaSessions.wrap(OrcaSessions.index() - 1);
        OrcaSessions.setIndex(i);
        OrcaSessions.markSkip();
        OrcaSignal.send("poprzednia");
        return content(i);
    }

    function peekNext() {
        return content(OrcaSessions.wrap(OrcaSessions.index() + 1));
    }

    function peekPrevious() {
        return content(OrcaSessions.wrap(OrcaSessions.index() - 1));
    }

    function getPlaybackProfile() {
        var profile = new Media.PlaybackProfile();
        profile.playbackControls = [
            Media.PLAYBACK_CONTROL_PREVIOUS,
            Media.PLAYBACK_CONTROL_PLAYBACK,
            Media.PLAYBACK_CONTROL_NEXT,
            Media.PLAYBACK_CONTROL_RATING,
            Media.PLAYBACK_CONTROL_VOLUME
        ];
        profile.playbackNotificationThreshold = 0;
        profile.requirePlaybackNotification = false;
        profile.attemptSkipAfterThumbsDown = false;
        // Back always moves to the previous session instead of restarting the track.
        profile.skipPreviousThreshold = 100000;
        return profile;
    }

    function content(i) {
        var id = OrcaSessions.refId();
        if (id == null) {
            OrcaLog.add("brak dzwieku, zrob Pobierz");
            return null;
        }
        // The system's own object for the cached file, as Garmin's MonkeyMusic sample returns it:
        // an ActiveContent built here from a bare ContentRef (builds 86-97) showed its title but
        // never played (no start or pause events at all), with either track.
        var cached = null;
        try {
            cached = Media.getCachedContentObj(new Media.ContentRef(id, Media.CONTENT_TYPE_AUDIO));
        } catch (e) {
            OrcaLog.add("dzwiek niedostepny " + e.getErrorMessage());
        }
        if (cached == null) {
            OrcaLog.add("brak dzwieku w pamieci, zrob Pobierz");
            return null;
        }
        var metadata = cached.getMetadata();
        if (metadata == null) {
            metadata = new Media.ContentMetadata();
        }
        metadata.title = OrcaSessions.name(i);
        metadata.artist = OrcaSessions.project(i);
        metadata.album = "Sesja " + (i + 1) + "/" + OrcaSessions.count();
        metadata.trackNumber = i + 1;
        cached.setMetadata(metadata);
        return cached;
    }
}
