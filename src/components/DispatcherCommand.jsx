import CopyButton from './CopyButton';

/** A command that the person runs beside their own dispatcher. Nothing for one that can't be made. */
export default function DispatcherCommand({ command }) {
  return command && (
    <div className="dispatcher-command">
      <code>{command}</code>
      <CopyButton text={command} label="Copy" />
    </div>
  );
}
