import { AlertTriangle, CircleHelp, LoaderCircle } from 'lucide-react';

import { Tooltip } from '../../../Tooltip';
import { formatCommitDate, formatRelativeTimeBR } from '../../../shared/utils/date';

import type { DeploymentStatus } from './deployment-status';

type Props = {
  status: DeploymentStatus;
  availableCommit: string;
  branch: string;
  commitDate: string;
  commitTitle: string;
  darkMode: boolean;
};

export function DeploymentStatusCard({ status, availableCommit, branch, commitDate, commitTitle, darkMode }: Props) {
  const compact = status.state === 'completed';
  const commit = status.commit || availableCommit;
  const hasCommit = commit && commit !== 'unknown';
  const showsAvailableCommit = !status.commit || status.commit === availableCommit;
  const stateClass = `zenit-deployment-${status.state}`;

  return (
    <section
      className={`zenit-deployment-card ${stateClass}${compact ? ' is-compact' : ''}`}
      role="status"
      aria-live={status.state === 'failed' ? 'assertive' : 'polite'}
    >
      {status.state !== 'completed' && (
        <div className="zenit-deployment-icon" aria-hidden="true">
          {status.state === 'publishing' && <LoaderCircle className="zenit-deployment-publish-icon" size={19} strokeWidth={2.2} />}
          {status.state === 'failed' && <AlertTriangle size={19} strokeWidth={2.2} />}
          {status.state === 'unknown' && <CircleHelp size={19} strokeWidth={2} />}
        </div>
      )}

      <div className="zenit-deployment-content">
        {status.state !== 'completed' && (
          <>
            <div className="zenit-deployment-heading">
              {status.state === 'publishing' && 'Publicando nova versão'}
              {status.state === 'failed' && 'Falha na publicação'}
              {status.state === 'unknown' && 'Versão disponível'}
            </div>
            <p className="zenit-deployment-description">
              {status.state === 'publishing' && 'Uma nova versão está sendo disponibilizada nesta instância.'}
              {status.state === 'failed' && 'A publicação não foi concluída. Consulte os logs de deploy.'}
              {status.state === 'unknown' && 'Não há informações sobre uma publicação em andamento.'}
            </p>
          </>
        )}

        {status.state === 'publishing' && status.steps && status.steps.length > 0 && (
          <ol className="zenit-deployment-steps" aria-label="Etapas da publicação">
            {status.steps.map((step) => (
              <li key={step.id} className={`zenit-deployment-step is-${step.state}`} aria-current={step.state === 'running' ? 'step' : undefined}>
                <span aria-hidden="true" />
                {step.label}
              </li>
            ))}
          </ol>
        )}

        {hasCommit && (
          <div className="zenit-deployment-meta">
            {hasCommit && (
              <>
                <span className="zenit-deployment-commit">
                  <Tooltip
                    content={[
                      `Commit: ${commit}`,
                      branch !== 'unknown' ? `Branch: ${branch}` : '',
                      showsAvailableCommit && commitDate !== 'unknown'
                        ? `Data do commit: ${formatCommitDate(commitDate)} (não é a data da publicação)`
                        : '',
                      showsAvailableCommit && commitTitle !== 'unknown' ? commitTitle : '',
                    ]
                      .filter(Boolean)
                      .join('\n')}
                    contentClassName={darkMode ? 'zenit-login-tooltip-dark' : 'zenit-login-tooltip-light'}
                    targetClassName="inline-flex"
                  >
                    <code>{commit.slice(0, 7)}</code>
                  </Tooltip>
                  {showsAvailableCommit && commitDate !== 'unknown' && (
                    <span className="zenit-deployment-age">· {formatRelativeTimeBR(commitDate)}</span>
                  )}
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
