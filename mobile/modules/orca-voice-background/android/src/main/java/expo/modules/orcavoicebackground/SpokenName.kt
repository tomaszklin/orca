package expo.modules.orcavoicebackground

/**
 * Orca Voice fork: the session's name, said in the call channel while the reply already records
 * (owner, 2026-12-18). The headset's microphone may hear it, so the recognizer's words are checked
 * against it: words that are only the name (or its start) are its echo, not the owner speaking, and
 * an echo at the start of the reply is left out of what is sent.
 */
internal object SpokenName {
  // Letters and digits only, lower case: "Blendspace 3D" and "blend space 3D." are the same.
  private fun plain(text: String): String = text.lowercase().filter { it.isLetterOrDigit() }

  /** Whether [heard] is the name [name], or its start, as the microphone picked it up. */
  fun isEcho(heard: String, name: String): Boolean {
    val words = plain(heard)
    return words.isNotEmpty() && plain(name).startsWith(words)
  }

  /** [text] without the name [name] it starts with; null when nothing else was said. */
  fun withoutEcho(text: String, name: String): String? {
    val target = plain(name)
    if (target.isEmpty()) return text
    val words = text.trim().split(Regex("\\s+"))
    var said = ""
    for ((index, word) in words.withIndex()) {
      said += plain(word)
      if (said == target) {
        val rest = words.drop(index + 1).joinToString(" ").trimStart(' ', '.', ',', ':', ';', '!', '?', '…')
        return rest.replaceFirstChar { it.titlecase() }.takeIf { it.isNotEmpty() }
      }
      if (!target.startsWith(said)) return text
    }
    return text
  }
}
