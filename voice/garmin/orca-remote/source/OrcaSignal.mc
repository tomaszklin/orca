// Sends one event about the selected session to Orca on the phone and
// records whether it left the watch.

import Toybox.Communications;
import Toybox.Lang;

module OrcaSignal {
    function send(event) {
        var session = OrcaSessions.current();
        OrcaLog.add(event + " " + session);
        try {
            Communications.transmit({
                "orca" => 1,
                "event" => event,
                "session" => session,
                "key" => OrcaSessions.currentKey()
            }, null, new OrcaTransmitListener(event));
        } catch (e) {
            OrcaLog.add("tx wyjatek " + e.getErrorMessage());
        }
    }
}

class OrcaTransmitListener extends Communications.ConnectionListener {
    var _event;

    function initialize(event) {
        ConnectionListener.initialize();
        _event = event;
    }

    function onComplete() {
        OrcaLog.add("tx ok " + _event);
    }

    function onError() {
        OrcaLog.add("tx blad " + _event);
    }
}
