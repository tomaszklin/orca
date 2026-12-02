// The provider's own screens: start playback, choose a session by project,
// download the tracks, read the log of what happened, test the microphone.

import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Media;
import Toybox.Timer;
import Toybox.WatchUi;

module OrcaMenu {
    function build() {
        // Orca answers with the current session list.
        OrcaSignal.send("hello");
        var menu = new OrcaMainMenu();
        menu.addItem(new WatchUi.MenuItem("Graj", OrcaSessions.current(), :play, null));
        menu.addItem(new WatchUi.MenuItem("Projekty", "wybierz sesje", :projects, null));
        // Shown up here only when it is needed.
        if (OrcaSessions.missingTrack() != null) {
            menu.addItem(new WatchUi.MenuItem("Pobierz dzwiek", "wymaga pobrania", :sync, null));
        }
        menu.addItem(new WatchUi.MenuItem("Narzedzia", null, :tools, null));
        return [menu, new OrcaMenuDelegate()];
    }

    // The rarely used items, in a folder of their own (owner, 2026-11-29).
    function showTools() {
        var menu = new WatchUi.Menu2({:title => "Narzedzia"});
        menu.addItem(new WatchUi.MenuItem("Dziennik", null, :log, null));
        menu.addItem(new WatchUi.MenuItem("Test mikrofonu", "nic nie wysyla", :test, null));
        menu.addItem(new WatchUi.MenuItem("Pobierz dzwiek", OrcaSessions.missingTrack() == null ? null : "wymaga pobrania", :sync, null));
        menu.addItem(new WatchUi.MenuItem("Wyczysc dziennik", null, :clear, null));
        menu.addItem(new WatchUi.MenuItem("Wersja", "v" + OrcaVersion.BUILD + OrcaKind.label() + " / Orca " + OrcaVersion.PHONE, :version, null));
        WatchUi.pushView(menu, new OrcaMenuDelegate(), WatchUi.SLIDE_LEFT);
    }
}

// The main menu: "Graj" shows the selected session, which Projekty or the phone
// may change while the menu is open, so it is read again each time it shows.
class OrcaMainMenu extends WatchUi.Menu2 {
    var _opened = false;
    var _timer;

    function initialize() {
        Menu2.initialize({:title => "Orca Remote"});
    }

    function onShow() {
        var at = findItemById(:play);
        if (at >= 0) {
            var item = getItem(at);
            item.setSubLabel(OrcaSessions.current());
            updateItem(item, at);
        }
        Menu2.onShow();
        // Opened (from the player's list button or the music menu): straight to the
        // current project's sessions, the last choice (owner, 2026-12-01). Back
        // returns here, to Graj, Projekty and Narzedzia.
        if (!_opened) {
            _opened = true;
            _timer = new Timer.Timer();
            _timer.start(method(:openCurrent), 50, false);
        }
    }

    function openCurrent() as Void {
        OrcaFolders.showCurrentProject();
    }
}

class OrcaMenuDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() {
        Menu2InputDelegate.initialize();
    }

    function onSelect(item) {
        var id = item.getId();
        if (id == :play) {
            Media.startPlayback(null);
        } else if (id == :projects) {
            OrcaFolders.showProjects();
        } else if (id == :tools) {
            OrcaMenu.showTools();
        } else if (id == :log) {
            var view = new OrcaLogView();
            WatchUi.pushView(view, new OrcaLogDelegate(view), WatchUi.SLIDE_LEFT);
        } else if (id == :test) {
            OrcaSignal.send("test");
            var view = new OrcaLogView();
            WatchUi.pushView(view, new OrcaLogDelegate(view), WatchUi.SLIDE_LEFT);
        } else if (id == :sync) {
            OrcaSessions.clearRefs();
            Communications.startSync();
        } else if (id == :clear) {
            OrcaLog.clear();
        }
    }
}

// Which build this is: the store's beta or the one copied by cable. Each jungle
// leaves out the other's annotation.
module OrcaKind {
    // Short, so the version line fits the screen (owner, 2026-11-29): "v7 / Orca 108",
    // "v7 beta / Orca 108" for the store's beta.
    (:beta)
    function label() {
        return " beta";
    }

    (:sideload)
    function label() {
        return "";
    }
}

// Projects as folders, their sessions inside (owner's request, 2026-11-29). Choosing
// a session only selects it, as next and previous do; the player and its buttons
// work as before.
module OrcaFolders {
    // A session's computer: the phone sends it fourth ([key, title, project,
    // computer]); a phone that does not is one computer.
    function hostOf(entry) {
        return entry.size() > 3 && entry[3] != null ? entry[3] : "Orca";
    }

    function hosts() {
        var names = [];
        var list = OrcaSessions.list();
        for (var i = 0; i < list.size(); i++) {
            if (names.indexOf(hostOf(list[i])) < 0 && !list[i][0].equals("")) {
                names.add(hostOf(list[i]));
            }
        }
        var all = OrcaSessions.projects();
        for (var i = 0; i < all.size(); i++) {
            if (names.indexOf(all[i][1]) < 0) {
                names.add(all[i][1]);
            }
        }
        return names;
    }

    // Projects with sessions first, as the sessions come (most recent work
    // first), then those without sessions.
    function projects(host) {
        var names = [];
        var list = OrcaSessions.list();
        for (var i = 0; i < list.size(); i++) {
            if (hostOf(list[i]).equals(host) && names.indexOf(list[i][2]) < 0 && !list[i][0].equals("")) {
                names.add(list[i][2]);
            }
        }
        var all = OrcaSessions.projects();
        for (var i = 0; i < all.size(); i++) {
            if (all[i][1].equals(host) && names.indexOf(all[i][0]) < 0) {
                names.add(all[i][0]);
            }
        }
        return names;
    }

    // Computers first, then their projects (owner, 2026-12-01); with one
    // computer, straight to its projects.
    function showProjects() {
        var names = hosts();
        if (names.size() == 1) {
            showHostProjects(names[0]);
            return;
        }
        var menu = new WatchUi.Menu2({:title => "Komputery"});
        for (var i = 0; i < names.size(); i++) {
            menu.addItem(new WatchUi.MenuItem(names[i], null, names[i], null));
        }
        WatchUi.pushView(menu, new OrcaHostsDelegate(), WatchUi.SLIDE_LEFT);
    }

    function showHostProjects(host) {
        var menu = new WatchUi.Menu2({:title => "Projekty"});
        var names = projects(host);
        for (var i = 0; i < names.size(); i++) {
            menu.addItem(new WatchUi.MenuItem(names[i], null, names[i], null));
        }
        WatchUi.pushView(menu, new OrcaProjectsDelegate(host), WatchUi.SLIDE_LEFT);
    }

    // The sessions of the selected session's project, unless the phone has not
    // sent a list yet.
    function showCurrentProject() {
        var list = OrcaSessions.list();
        var entry = list[OrcaSessions.index()];
        if (entry[0].equals("")) {
            return;
        }
        showSessions(hostOf(entry), entry[2]);
    }

    function showSessions(host, project) {
        var menu = new WatchUi.Menu2({:title => project});
        var list = OrcaSessions.list();
        var hostKey = null;
        for (var i = 0; i < list.size(); i++) {
            if (list[i][2].equals(project) && hostOf(list[i]).equals(host)) {
                var mark = i == OrcaSessions.index() ? "wybrana" : null;
                menu.addItem(new WatchUi.MenuItem(list[i][1], mark, i, null));
                hostKey = list[i][0];
            }
        }
        // A new Claude chat in this project, last in the list (owner, 2026-11-29).
        menu.addItem(new WatchUi.MenuItem("+ Nowa sesja", "w tym projekcie", :new, null));
        WatchUi.pushView(menu, new OrcaSessionsDelegate(project, hostKey, host), WatchUi.SLIDE_LEFT);
    }
}

class OrcaHostsDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() {
        Menu2InputDelegate.initialize();
    }

    function onSelect(item) {
        OrcaFolders.showHostProjects(item.getId());
    }
}

class OrcaProjectsDelegate extends WatchUi.Menu2InputDelegate {
    var _host;

    function initialize(host) {
        Menu2InputDelegate.initialize();
        _host = host;
    }

    function onSelect(item) {
        OrcaFolders.showSessions(_host, item.getId());
    }
}

class OrcaSessionsDelegate extends WatchUi.Menu2InputDelegate {
    var _project;
    var _hostKey;
    var _host;

    function initialize(project, hostKey, host) {
        Menu2InputDelegate.initialize();
        _project = project;
        _hostKey = hostKey;
        _host = host;
    }

    function onSelect(item) {
        if (item.getId() == :new) {
            // The phone makes the chat (on the host of this project's sessions)
            // and records its first message at once (owner, 2026-11-29). The
            // player starts with the reply already running, so pause sends it.
            OrcaSignal.sendNew(_project, _hostKey, _host);
            OrcaSessions.setReplyPending(true);
            Media.startPlayback(null);
            return;
        }
        OrcaSessions.setIndex(item.getId());
        // The phone takes the selection from the key every signal carries.
        OrcaSignal.send("wybor");
        // Straight to the player with the chosen session (owner, 2026-11-29); a
        // start right after opening is not a press of play, so nothing records.
        Media.startPlayback(null);
    }
}

class OrcaLogView extends WatchUi.View {
    var offset = 0;

    function initialize() {
        View.initialize();
    }

    function onUpdate(dc) {
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        var lines = OrcaLog.all();
        var font = Graphics.FONT_XTINY;
        var h = dc.getFontHeight(font);
        var y = dc.getHeight() / 8;
        if (lines.size() == 0) {
            dc.drawText(dc.getWidth() / 2, dc.getHeight() / 2, font, "pusto", Graphics.TEXT_JUSTIFY_CENTER);
            return;
        }
        for (var i = offset; i < lines.size() && y < dc.getHeight() - h; i++) {
            dc.drawText(dc.getWidth() / 2, y, font, lines[i], Graphics.TEXT_JUSTIFY_CENTER);
            y += h;
        }
    }
}

class OrcaLogDelegate extends WatchUi.BehaviorDelegate {
    var _view;

    function initialize(view) {
        BehaviorDelegate.initialize();
        _view = view;
    }

    function onNextPage() {
        return scroll(4);
    }

    function onPreviousPage() {
        return scroll(-4);
    }

    function scroll(by) {
        var next = _view.offset + by;
        _view.offset = next < 0 ? 0 : next;
        WatchUi.requestUpdate();
        return true;
    }
}
