import type { MouseEventHandler, ReactNode } from 'react';

import { Tooltip } from '../../Tooltip';
import type { Readiness } from '../validation/readiness';

type Props = {
  readiness: Readiness;
  children: ReactNode;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  className: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
  busy?: boolean;
  readyHint?: ReactNode;
  wrapperClassName?: string;
};

export function ReadinessButton({
  readiness,
  children,
  onClick,
  className,
  type = 'button',
  disabled = false,
  busy = false,
  readyHint,
  wrapperClassName,
}: Props) {
  const blocked = !readiness.ready || disabled || busy;
  const tooltip = readiness.blockers.length ? (
    <>
      <span>Para continuar, complete:</span>
      <ul className="mt-1 list-disc pl-5 text-left">
        {readiness.blockers.map((blocker) => (
          <li key={blocker}>{blocker}</li>
        ))}
      </ul>
    </>
  ) : (
    readyHint
  );

  const button = (
    <button type={type} disabled={blocked} className={className} onClick={onClick}>
      {children}
    </button>
  );

  if (!tooltip) return button;

  return (
    <Tooltip content={tooltip} mode="anchor" className={wrapperClassName} targetClassName="inline-flex">
      {button}
    </Tooltip>
  );
}
