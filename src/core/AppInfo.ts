/**
 * Dane okna „Informacje o programie”. Puste pola nie są wyświetlane: uzupełnij je tutaj (jedno miejsce).
 */
export const APP_INFO = {
  name: 'Zero',
  version: '0.1.0',
  year: '2026',
  description: 'Program do obliczeń matematycznych w arkuszu.',
  /** Autor (imię, nazwisko lub pseudonim). */
  author: 'Jakub Gontarz',
  /** Adres e-mail do kontaktu. */
  email: 'jakubgontarz89@gmail.com',
  /** Strona projektu, np. https://github.com/użytkownik/zero */
  github: '',
  /** Adres zgłaszania błędów (gdy pusty, a jest `github`, używane jest `github` + /issues). */
  issues: '',
  /** Błędy zgłasza się e-mailem (wtedy zamiast `issues` pokazywany jest adres e-mail). */
  bugsByEmail: true,
  /** Licencja programu, np. „MIT” albo „Wszelkie prawa zastrzeżone”. */
  license: 'Apache License 2.0 (SPDX: Apache-2.0)',
};

/** Biblioteki i narzędzia użyte w programie. */
export const APP_LIBRARIES: { name: string; license: string; use: string }[] = [
  { name: 'React', license: 'MIT', use: 'interfejs' },
  { name: 'Vite', license: 'MIT', use: 'budowanie projektu' },
  { name: 'Tailwind CSS', license: 'MIT', use: 'style' },
  { name: 'Tauri', license: 'MIT / Apache-2.0', use: 'aplikacja okienkowa (WebView2)' },
  { name: 'lucide-react', license: 'ISC', use: 'ikony' },
];
