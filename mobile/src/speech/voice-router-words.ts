import { readerLanguage } from './reader-words'

// Orca Voice fork: what the phone says about the router's work, in the reader's language.
//
// A blank line is a real pause in the remotes' voice (RemoteVoice): the session's name and the
// message ran together when only a colon stood between them (owner, 2026-12-13).

/** The pause the remotes' voice makes, and the end of the sentence before it. */
export function pauseAfter(sentence: string): string {
  const ended = sentence.replace(/[\s.,:;!?…]+$/u, '')
  return ended ? `${ended}.\n\n` : '\n\n'
}

const WORDS = {
  pl: {
    sent: (title: string, text: string) => `${pauseAfter(`Wysłałem do ${title}`)}${text}`,
    notSent: (title: string, reason: string, text: string) =>
      `Nie wysłałem do ${title}. ${pauseAfter(reason)}Treść: ${text}`,
    nothingSent: (reason: string, text: string) =>
      `${reason} ${pauseAfter('Nic nie wysłałem')}Treść: ${text}`,
    selected: (title: string) => `Bieżąca sesja: ${title}.`,
    notChat: (router: string) => `${router} musi być czatem Orki.`,
    offline: 'Komputer nie jest połączony.',
    noSessions: 'Nie ma sesji, do których mogę wysłać.',
    noAnswer: (router: string) => `${router} nie odpowiedział.`,
    unclear: (router: string) => `${router} odpowiedział niejasno.`,
    gone: 'Tej sesji już nie ma.',
    noRouter: 'Nie ma czatu SessionRouter na komputerze.',
    nothingAfterWord: 'Po słowie Orka nic nie usłyszałem.',
    newCancelled: 'Dobrze, nie zakładam nowej sesji.'
  },
  en: {
    sent: (title: string, text: string) => `${pauseAfter(`Sent to ${title}`)}${text}`,
    notSent: (title: string, reason: string, text: string) =>
      `Not sent to ${title}. ${pauseAfter(reason)}Text: ${text}`,
    nothingSent: (reason: string, text: string) =>
      `${reason} ${pauseAfter('Nothing was sent')}Text: ${text}`,
    selected: (title: string) => `Current session: ${title}.`,
    notChat: (router: string) => `${router} must be an Orca chat.`,
    offline: 'The computer is not connected.',
    noSessions: 'There are no sessions to send to.',
    noAnswer: (router: string) => `${router} did not answer.`,
    unclear: (router: string) => `${router}'s answer was unclear.`,
    gone: 'This session is gone.',
    noRouter: 'There is no SessionRouter chat on the computer.',
    nothingAfterWord: 'Nothing came after the word Orca.',
    newCancelled: 'OK, no new session.'
  }
}

export const routerWords = () => WORDS[readerLanguage() === 'pl' ? 'pl' : 'en']
