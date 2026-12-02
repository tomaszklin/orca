// The sessions the player steps through, as Orca on the phone sent them:
// [[key, title, project], ...], most recently active first. Until the phone
// answers, one placeholder stands in.

import Toybox.Application.Storage;
import Toybox.Lang;
import Toybox.System;

module OrcaSessions {
    const KEY_LIST = "sessions";
    const KEY_INDEX = "index";
    const KEY_REF = "ref";
    const KEY_REF_URL = "refUrl";
    // 2 s, 44.1 kHz stereo MP3 (a tick, then silence) on the fork's
    // garmin-assets branch. A new address makes the watch download again.
    const TRACK_URL = "https://cdn.jsdelivr.net/gh/tomaszklin/orca-voice@366f77d5ba1e88d10a72338cab951ae47026ec5f/orca-remote-tick-2s.mp3";

    function list() {
        var l = Storage.getValue(KEY_LIST);
        if (l instanceof Array && l.size() > 0) {
            return l;
        }
        return [["", "Czekam na Orke", "Orca"]];
    }

    // Called with the phone's list; `current` (or null) is the session to select.
    function setList(sessions, current) {
        // The phone reorders the list as sessions become active. Without a
        // `current`, the selected session is kept by its key, not its place:
        // keeping the place moved the selection to another session while the
        // player still showed the old title, and a reply went to the wrong one
        // (owner, 2026-11-29).
        var keep = currentKey();
        Storage.setValue(KEY_LIST, sessions);
        if (current instanceof Number) {
            setIndex(current);
            return;
        }
        for (var i = 0; i < sessions.size(); i++) {
            if (sessions[i][0].equals(keep)) {
                setIndex(i);
                return;
            }
        }
        setIndex(0);
    }

    // Every project the phone shows, [[name, computer], ...], sessions or not
    // (owner, 2026-12-02: projects without sessions were missing). Empty
    // until a phone that sends it answers.
    function projects() {
        var p = Storage.getValue("projects");
        return p instanceof Array ? p : [];
    }

    function setProjects(projects) {
        Storage.setValue("projects", projects);
    }

    function count() {
        return list().size();
    }

    function index() {
        var i = Storage.getValue(KEY_INDEX);
        return (i instanceof Number && i >= 0 && i < count()) ? i : 0;
    }

    function setIndex(i) {
        Storage.setValue(KEY_INDEX, i);
    }

    function wrap(i) {
        return (i + count()) % count();
    }

    function name(i) {
        return list()[i][1];
    }

    function project(i) {
        return list()[i][2];
    }

    function key(i) {
        return list()[i][0];
    }

    function current() {
        return name(index());
    }

    function currentKey() {
        return key(index());
    }

    var _skippedAt = -100000;

    function markSkip() {
        _skippedAt = System.getTimer();
    }

    function skippedAt() {
        return _skippedAt;
    }

    // The phone showed another session (a Puck choice, a sent message): the
    // player restarts on the short silent track, so its title changes without
    // the talk track's tone (owner, 2026-11-30: "nie chcę tego"). It counts
    // as a skip, so the start is no press of play.
    var _showSilently = false;

    function showSilently() {
        _showSilently = true;
        markSkip();
    }

    function takeShowSilently() {
        var pending = _showSilently;
        _showSilently = false;
        return pending;
    }

    var _completedAt = -100000;

    function markComplete() {
        _completedAt = System.getTimer();
    }

    function completedAt() {
        return _completedAt;
    }

    // A reply runs: from the press of play until pause (or a stop).
    var replying = false;

    // Set by "+ Nowa sesja" before the player starts in a new process: the reply
    // is already running there (stored, since module values do not survive).
    function setReplyPending(on) {
        Storage.setValue("replyPending", on);
    }

    function takeReplyPending() {
        var on = Storage.getValue("replyPending") == true;
        Storage.deleteValue("replyPending");
        return on;
    }
    var replyStartedAt = -100000;

    var _skipPressedAt = -100000;

    function markSkipPress() {
        _skipPressedAt = System.getTimer();
    }

    function skipPressedAt() {
        return _skipPressedAt;
    }

    // The tracks, by kind, on the fork's garmin-assets branch (44.1 kHz stereo
    // MP3). SKIP: 0.4 s of silence, played after a skip, so the player stops at
    // once and its button shows play. TALK: a tick and 3 minutes of silence,
    // played after play, so pause can end the reply. A new address makes the
    // watch download that track again.
    const SKIP = 0;
    const TALK = 1;
    const TRACKS = [
        "https://cdn.jsdelivr.net/gh/tomaszklin/orca-voice@27b71c980fc444a8a94da4086bf8299fbab04e61/orca-remote-skip-art.mp3",
        "https://cdn.jsdelivr.net/gh/tomaszklin/orca-voice@27b71c980fc444a8a94da4086bf8299fbab04e61/orca-remote-talk-art.mp3"
    ];

    function refId(kind) {
        return TRACKS[kind].equals(Storage.getValue("refUrl" + kind)) ? Storage.getValue("ref" + kind) : null;
    }

    function setRefId(kind, id) {
        Storage.setValue("ref" + kind, id);
        Storage.setValue("refUrl" + kind, TRACKS[kind]);
    }

    function clearRefs() {
        for (var kind = 0; kind < TRACKS.size(); kind++) {
            Storage.deleteValue("ref" + kind);
            Storage.deleteValue("refUrl" + kind);
        }
    }

    // The first track still to download, or null when both are there.
    function missingTrack() {
        for (var kind = 0; kind < TRACKS.size(); kind++) {
            if (refId(kind) == null) {
                return kind;
            }
        }
        return null;
    }

    function isTalkRef(id) {
        var talk = refId(TALK);
        return talk != null && id != null && talk.toString().equals(id.toString());
    }
}
