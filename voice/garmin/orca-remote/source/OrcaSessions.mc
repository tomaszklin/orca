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
        Storage.setValue(KEY_LIST, sessions);
        if (current instanceof Number) {
            setIndex(current);
        } else if (index() >= sessions.size()) {
            setIndex(0);
        }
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

    var _skipPressedAt = -100000;

    function markSkipPress() {
        _skipPressedAt = System.getTimer();
    }

    function skipPressedAt() {
        return _skipPressedAt;
    }

    // The one downloaded track every session plays (a short tick, then silence).
    function refId() {
        return TRACK_URL.equals(Storage.getValue(KEY_REF_URL)) ? Storage.getValue(KEY_REF) : null;
    }

    function setRefId(id) {
        if (id == null) {
            Storage.deleteValue(KEY_REF);
            Storage.deleteValue(KEY_REF_URL);
        } else {
            Storage.setValue(KEY_REF, id);
            Storage.setValue(KEY_REF_URL, TRACK_URL);
        }
    }
}
