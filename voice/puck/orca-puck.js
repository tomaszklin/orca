// Orca Puck: the Puck.js button for Orca Voice (mobile/.../PuckRemote.kt).
// Upload with the Espruino Web IDE and save to flash (see README.md).
//
// Each gesture goes into the Puck's advertisement for 3 seconds:
// Espruino's manufacturer id 0x0590, then "OR", the gesture and a counter.
// Gestures: 1 = one press, 2 = two presses, 3 = hold started, 4 = hold ended,
// 5 = three presses, 6 = a press, then a hold (which session is selected),
// 7 = the button went down (ends a recording at once).
// Orca calls orcaReplied() over Bluetooth when an agent replied.

// LEDs off (owner, 2026-11-29: saves the coin cell). true lights them again.
var LEDS = false
// Owner, 2026-11-30: a click is at most 0.4 s, a hold starts at 0.7 s, and a press in between
// counts as nothing, so a slow click never turns into a recording.
var CLICK_MAX_MS = 400
var HOLD_MS = 700
var DOUBLE_MS = 350
var BURST_MS = 3000

var count = 0
var burstTimer
var holdTimer
var clickTimer
var clicks = 0
var held = false
var talking = false
var blinkTimer
// The last presses, to tune HOLD_MS and DOUBLE_MS: "g" = ms since the last release,
// "d" = ms held. Read it over the console: print(pressLog.join(" ")).
var pressLog = []

function logPress(kind, e) {
  if (e.lastTime === undefined) {
    return
  }
  pressLog.push(kind + Math.round((e.time - e.lastTime) * 1000))
  if (pressLog.length > 60) {
    pressLog.shift()
  }
}

function advertise(gesture, interval) {
  NRF.setAdvertising(
    {},
    {
      manufacturer: 0x0590,
      manufacturerData: [0x4f, 0x52, gesture, count],
      interval: interval
    }
  )
}

function send(gesture) {
  count = (count + 1) & 255
  advertise(gesture, 20)
  if (burstTimer) {
    clearTimeout(burstTimer)
  }
  burstTimer = setTimeout(function () {
    burstTimer = undefined
    advertise(0, 500)
  }, BURST_MS)
}

function flash(led, ms) {
  if (!LEDS) {
    return
  }
  led.set()
  setTimeout(function () {
    led.reset()
  }, ms)
}

function stopBlink() {
  if (blinkTimer) {
    clearInterval(blinkTimer)
  }
  blinkTimer = undefined
  LED2.reset()
}

// An agent replied: blink green every 3 seconds, for up to 10 minutes or until pressed.
// eslint-disable-next-line no-unused-vars -- Orca calls it over Bluetooth.
function orcaReplied() {
  if (!LEDS) {
    return
  }
  stopBlink()
  var left = 200
  flash(LED2, 150)
  blinkTimer = setInterval(function () {
    if (--left <= 0) {
      return stopBlink()
    }
    flash(LED2, 80)
  }, 3000)
}

setWatch(
  function (e) {
    stopBlink()
    logPress(e.state ? 'g' : 'd', e)
    if (e.state) {
      send(7)
      flash(LED1, 40) // at once: the Puck heard the press
      // Presses so far are counted once this press ends, or it becomes a press-then-hold.
      if (clickTimer) {
        clearTimeout(clickTimer)
        clickTimer = undefined
      }
      holdTimer = setTimeout(function () {
        holdTimer = undefined
        held = true
        var afterPress = clicks > 0
        clicks = 0
        if (clickTimer) {
          clearTimeout(clickTimer)
        }
        clickTimer = undefined
        if (afterPress) {
          talking = false
          send(6)
          return
        }
        talking = true
        if (LEDS) {
          LED3.set() // blue while talking
        }
        send(3)
      }, HOLD_MS)
      return
    }
    if (holdTimer) {
      clearTimeout(holdTimer)
      holdTimer = undefined
    }
    if (held) {
      held = false
      if (talking) {
        talking = false
        LED3.reset()
        send(4)
      }
      return
    }
    // Neither a click nor a hold: dropped, with any presses counted before it.
    if (e.lastTime !== undefined && (e.time - e.lastTime) * 1000 > CLICK_MAX_MS) {
      clicks = 0
      return
    }
    clicks++
    if (clickTimer) {
      clearTimeout(clickTimer)
    }
    clickTimer = setTimeout(function () {
      clickTimer = undefined
      var n = clicks
      clicks = 0
      send(n >= 3 ? 5 : n === 2 ? 2 : 1)
    }, DOUBLE_MS)
  },
  BTN,
  { edge: 'both', repeat: true, debounce: 30 }
)

advertise(0, 500)
