import { readerLanguage } from './reader-words'

// Orca Voice fork: what the phone says about the router's work, in the reader's language.

const WORDS = {
  pl: {
    sent: (title: string, text: string) => `Wysłałem do ${title}: ${text}`,
    notSent: (title: string, reason: string, text: string) =>
      `Nie wysłałem do ${title}. ${reason} Treść: ${text}`,
    nothingSent: (reason: string, text: string) => `${reason} Nic nie wysłałem. Treść: ${text}`,
    selected: (title: string) => `Bieżąca sesja: ${title}.`,
    notChat: (router: string) => `${router} musi być czatem Orki.`,
    offline: 'Komputer nie jest połączony.',
    noSessions: 'Nie ma sesji, do których mogę wysłać.',
    noAnswer: (router: string) => `${router} nie odpowiedział.`,
    unclear: (router: string) => `${router} odpowiedział niejasno.`,
    gone: 'Tej sesji już nie ma.',
    noRouter: 'Nie ma czatu SessionRouter na komputerze.',
    nothingAfterWord: 'Po słowie Orka nic nie usłyszałem.',
    messageKept: (text: string) => `Wiadomości nie wysłałem: ${text}`
  },
  en: {
    sent: (title: string, text: string) => `Sent to ${title}: ${text}`,
    notSent: (title: string, reason: string, text: string) =>
      `Not sent to ${title}. ${reason} Text: ${text}`,
    nothingSent: (reason: string, text: string) => `${reason} Nothing was sent. Text: ${text}`,
    selected: (title: string) => `Current session: ${title}.`,
    notChat: (router: string) => `${router} must be an Orca chat.`,
    offline: 'The computer is not connected.',
    noSessions: 'There are no sessions to send to.',
    noAnswer: (router: string) => `${router} did not answer.`,
    unclear: (router: string) => `${router}'s answer was unclear.`,
    gone: 'This session is gone.',
    noRouter: 'There is no SessionRouter chat on the computer.',
    nothingAfterWord: 'Nothing came after the word Orca.',
    messageKept: (text: string) => `The message was not sent: ${text}`
  }
}

export const routerWords = () => WORDS[readerLanguage() === 'pl' ? 'pl' : 'en']
