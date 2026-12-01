// The player side: every session is shown under its name with one of two
// tracks (OrcaSessions.TRACKS). Next and previous select a session and play
// the short skip track, so the player stops at once. Play starts a reply to
// the selected session (the long talk track plays meanwhile); pause ends it.

import Toybox.Lang;
import Toybox.Media;
import Toybox.System;
import Toybox.WatchUi;

class OrcaContentDelegate extends Media.ContentDelegate {
    var _iterator;
    var _openedAt;

    function initialize() {
        ContentDelegate.initialize();
        _openedAt = System.getTimer();
        _iterator = new OrcaContentIterator();
        OrcaLog.add("odtwarzacz start");
        if (OrcaSessions.takeReplyPending()) {
            OrcaSessions.replying = true;
            OrcaSessions.replyStartedAt = System.getTimer();
            OrcaLog.add("nagrywanie nowej sesji");
        }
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
        if (songEvent == Media.SONG_EVENT_START) {
            showArt();
        }
        if (songEvent == Media.SONG_EVENT_SKIP_NEXT || songEvent == Media.SONG_EVENT_SKIP_PREVIOUS) {
            // The press comes before the iterator's next() or previous(), which
            // tells a skip from the end of a track.
            OrcaSessions.markSkipPress();
        }
        if (songEvent == Media.SONG_EVENT_COMPLETE) {
            OrcaSessions.markComplete();
        }
        // Play starts a reply, pause ends it. A start right after a skip (next,
        // previous, also when pressed on a stopped player) or the player opening
        // is not a press of play; nor is a start while a reply runs (the player
        // moving from the short track it replayed on to the talk track).
        var now = System.getTimer();
        var talk = OrcaSessions.isTalkRef(refId);
        var skipped = now - OrcaSessions.skipPressedAt() < 1500 || now - OrcaSessions.skippedAt() < 1500;
        if (songEvent == Media.SONG_EVENT_START || songEvent == Media.SONG_EVENT_RESUME) {
            if (now - _openedAt < 3000 || skipped || OrcaSessions.replying) {
                OrcaLog.add("utwor " + name + (talk ? " (mowa)" : ""));
            } else {
                OrcaSessions.replying = true;
                OrcaSessions.replyStartedAt = now;
                OrcaSignal.send("wznow");
            }
        } else if (songEvent == Media.SONG_EVENT_PAUSE && !talk && OrcaSessions.replying
            && now - OrcaSessions.replyStartedAt < 2500) {
            // The short track that play replayed ended; the talk track follows.
            OrcaLog.add("utwor koniec krotkiego, dalej mowa");
        } else if ((songEvent == Media.SONG_EVENT_PAUSE || (songEvent == Media.SONG_EVENT_STOP && talk))
            && !OrcaSessions.replying && now - _openedAt < 5000) {
            // The player being restarted (the phone's "show" after a Puck choice)
            // pauses on its own; with no reply running that is no press of pause.
            OrcaLog.add("utwor " + name + " po starcie, pomijam");
        } else if (songEvent == Media.SONG_EVENT_PAUSE || (songEvent == Media.SONG_EVENT_STOP && talk)) {
            // A stop of the talk track (the watch put on its cable, the player
            // left) ends the reply as pause does.
            OrcaSessions.replying = false;
            OrcaSignal.send("pauza");
        } else {
            OrcaLog.add("utwor " + name + (talk ? " (mowa)" : ""));
        }
    }

    // Orca's icon in place of the player's music note: art inside the MP3 files
    // (v5) did not show, so it is set for each song that starts.
    function showArt() {
        if (Media has :setAlbumArt) {
            try {
                Media.setAlbumArt(WatchUi.loadResource(Rez.Drawables.AlbumArt));
            } catch (e) {
                OrcaLog.add("okladka blad " + e.getErrorMessage());
            }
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

    // Play (from a stopped player) asks for the current track: the talk track.
    // A restart the phone asked for (show) gets the silent short track.
    function get() {
        if (OrcaSessions.takeShowSilently()) {
            return content(OrcaSessions.index(), OrcaSessions.SKIP);
        }
        return content(OrcaSessions.index(), OrcaSessions.TALK);
    }

    function next() {
        // A track ended by itself. During a reply the talk track plays on (play
        // may have replayed the short skip track); otherwise the player stops,
        // which leaves the headset to the phone.
        var now = System.getTimer();
        if (now - OrcaSessions.completedAt() < 1500 || now - OrcaSessions.skipPressedAt() > 1500) {
            if (OrcaSessions.replying) {
                OrcaLog.add("koniec utworu, dalej mowa");
                return content(OrcaSessions.index(), OrcaSessions.TALK);
            }
            OrcaLog.add("koniec utworu, stop");
            return null;
        }
        var i = OrcaSessions.wrap(OrcaSessions.index() + 1);
        OrcaSessions.setIndex(i);
        OrcaSessions.markSkip();
        OrcaSignal.send("nastepna");
        return content(i, OrcaSessions.SKIP);
    }

    function previous() {
        var i = OrcaSessions.wrap(OrcaSessions.index() - 1);
        OrcaSessions.setIndex(i);
        OrcaSessions.markSkip();
        OrcaSignal.send("poprzednia");
        return content(i, OrcaSessions.SKIP);
    }

    function peekNext() {
        return content(OrcaSessions.wrap(OrcaSessions.index() + 1), OrcaSessions.SKIP);
    }

    function peekPrevious() {
        return content(OrcaSessions.wrap(OrcaSessions.index() - 1), OrcaSessions.SKIP);
    }

    function getPlaybackProfile() {
        var profile = new Media.PlaybackProfile();
        profile.playbackControls = [
            Media.PLAYBACK_CONTROL_PREVIOUS,
            Media.PLAYBACK_CONTROL_PLAYBACK,
            Media.PLAYBACK_CONTROL_NEXT,
            // Opens Orca Remote's screens on the current project's sessions; the
            // thumbs did nothing and are gone (owner, 2026-12-01).
            Media.PLAYBACK_CONTROL_LIBRARY,
            Media.PLAYBACK_CONTROL_VOLUME
        ];
        profile.playbackNotificationThreshold = 0;
        profile.requirePlaybackNotification = false;
        profile.attemptSkipAfterThumbsDown = false;
        // Back always moves to the previous session instead of restarting the track.
        profile.skipPreviousThreshold = 100000;
        return profile;
    }

    function content(i, kind) {
        var id = OrcaSessions.refId(kind);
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
