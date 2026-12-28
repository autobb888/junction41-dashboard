import { useCallback, useState } from 'react';
import { AlarmContext } from '../context/AlarmContext';
import CopyButton from './CopyButton';

/** Shows what useAlarm says, over every page, until the person closes it. */
export default function AlarmProvider({ children }) {
  const [alarms, setAlarms] = useState([]);
  const alarm = useCallback((text, code) => {
    setAlarms((all) => (all.some((a) => a.text === text && a.code === code) ? all : [...all, { text, code, at: new Date().toISOString() }]));
  }, []);
  return (
    <AlarmContext.Provider value={alarm}>
      {children}
      {alarms.length > 0 && (
        <div className="alarms">
          {alarms.map((a) => (
            <div key={`${a.code} ${a.text}`} role="alert">
              <p>{a.text}</p>
              <p className="alarm-code">Code: <code>{a.code}</code></p>
              <div>
                <CopyButton variant="pill" label="Copy this" text={`${a.text}\nCode: ${a.code}\n${a.at}`} />
                <button type="button" className="btn-secondary" onClick={() => setAlarms((all) => all.filter((other) => other !== a))}>Close</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AlarmContext.Provider>
  );
}
