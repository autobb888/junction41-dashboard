import { createContext, useContext } from 'react';

export const AlarmContext = createContext(null);

/** `alarm(text, code)`: something that nobody may miss. It stands on every page until the person closes it (components/Alarms.jsx). */
export const useAlarm = () => useContext(AlarmContext);
