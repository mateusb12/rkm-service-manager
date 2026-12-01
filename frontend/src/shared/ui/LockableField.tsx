import { Lock } from 'lucide-react';

/** Applies the same disabled behavior and visual treatment to any field control. */
export const LockableField = ({ locked, children, className = '', showIcon = true, onUnlock = null }) => (
  <fieldset
    disabled={locked}
    aria-disabled={locked || undefined}
    className={`lockable-field relative m-0 min-w-0 border-0 p-0 ${locked ? 'is-locked' : ''} ${className}`.trim()}
  >
    {locked &&
      showIcon &&
      (onUnlock ? (
        // The first legend child stays interactive when the fieldset is disabled.
        <legend className="lockable-field-icon lockable-field-unlock">
          <button type="button" onClick={onUnlock} title="Liberar edição (admin)" aria-label="Liberar edição (admin)">
            <Lock size={14} aria-hidden="true" />
          </button>
        </legend>
      ) : (
        <Lock className="lockable-field-icon" size={14} aria-hidden="true" />
      ))}
    {children}
  </fieldset>
);
