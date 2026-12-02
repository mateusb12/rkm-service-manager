// @ts-nocheck

import React from 'react';
import { GitBranch } from 'lucide-react';

import { Tooltip } from '../../Tooltip';
import { SIDEBAR_ITEMS } from './config';
import { LOCAL_DEVELOPMENT_AVAILABLE, toggleLocalDevelopment, useLocalDevelopment } from '../../shared/dev/local-development';
import { getIncompleteAcceptanceCriteriaForBranch } from '../../features/roadmap/roadmap-data';

export const CleanTopBar = ({ view, darkMode, onToggleDarkMode, onHide, onOpenRoadmap, subpageTitle, onSubpageBack }) => {
  const localDevelopmentEnabled = useLocalDevelopment();
  const [currentBranch, setCurrentBranch] = React.useState(import.meta.env.VITE_GIT_BRANCH || 'unknown');
  React.useEffect(() => {
    let active = true;
    const updateBranch = () => {
      fetch('/__rkm/git-branch', { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload) => {
          if (active && payload?.branch) setCurrentBranch(payload.branch);
        })
        .catch(() => {});
    };
    updateBranch();
    const interval = window.setInterval(updateBranch, 2000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);
  const branchTooltip = [`[${currentBranch}]`, ...getIncompleteAcceptanceCriteriaForBranch(currentBranch).map((criterion) => `- ${criterion}`)].join(
    '\n',
  );
  const labels = {
    dashboard: 'Painel',
  };
  return React.createElement(
    'header',
    { className: 'topbar px-4 md:px-6 py-3 flex items-center gap-3 sticky top-0 z-20' },
    React.createElement(
      'div',
      { className: 'flex-1 min-w-0 flex items-center gap-3' },
      React.createElement(
        'div',
        { className: 'min-w-0' },
        React.createElement(
          'div',
          { className: 'flex min-w-0 items-baseline gap-2' },
          subpageTitle
            ? React.createElement(
                'button',
                {
                  type: 'button',
                  onClick: onSubpageBack,
                  className:
                    'truncate text-base font-semibold text-sky-300 transition hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50',
                  title: 'Voltar para a tabela de preços',
                },
                SIDEBAR_ITEMS.find((item) => item.key === view)?.label || labels[view] || 'Operações',
              )
            : React.createElement(
                'div',
                { className: 'truncate text-base font-semibold text-slate-100' },
                SIDEBAR_ITEMS.find((item) => item.key === view)?.label || labels[view] || 'Operações',
              ),
          subpageTitle && React.createElement('span', { className: 'truncate text-sm text-slate-400' }, `/ ${subpageTitle}`),
        ),
      ),
    ),
    React.createElement(
      Tooltip,
      { content: branchTooltip, mode: 'anchor', targetClassName: 'inline-flex' },
      React.createElement(
        'button',
        {
          type: 'button',
          onClick: onOpenRoadmap,
          className: 'btn btn-ghost',
          'aria-label': `Abrir roadmap e branches. Branch: ${currentBranch}`,
        },
        React.createElement(GitBranch, { size: 18, 'aria-hidden': 'true' }),
      ),
    ),
    React.createElement(
      'button',
      {
        ...(LOCAL_DEVELOPMENT_AVAILABLE
          ? {
              onClick: toggleLocalDevelopment,
              className: `btn btn-ghost ${localDevelopmentEnabled ? 'text-emerald-300' : 'text-slate-500'}`,
              title: localDevelopmentEnabled ? 'Ocultar recursos de desenvolvimento' : 'Mostrar recursos de desenvolvimento',
              'aria-label': localDevelopmentEnabled ? 'Ocultar recursos de desenvolvimento' : 'Mostrar recursos de desenvolvimento',
            }
          : { style: { display: 'none' } }),
      },
      React.createElement(
        'svg',
        {
          width: '28',
          height: '18',
          viewBox: '0 0 28 18',
          fill: 'none',
          'aria-hidden': 'true',
        },
        React.createElement('rect', {
          x: '1',
          y: '2',
          width: '26',
          height: '14',
          rx: '7',
          fill: localDevelopmentEnabled ? '#10b981' : '#475569',
        }),
        React.createElement('circle', {
          cx: localDevelopmentEnabled ? '20' : '8',
          cy: '9',
          r: '5',
          fill: '#f8fafc',
        }),
      ),
    ),
    React.createElement(
      'button',
      {
        onClick: onHide,
        className: 'btn btn-ghost',
        title: 'Ocultar topbar por 30 segundos',
        'aria-label': 'Ocultar topbar por 30 segundos',
      },
      React.createElement(
        'svg',
        {
          width: '16',
          height: '16',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: '2',
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        React.createElement('path', { d: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z' }),
        React.createElement('circle', { cx: '12', cy: '12', r: '2.5' }),
      ),
    ),
    React.createElement(
      'button',
      {
        onClick: onToggleDarkMode,
        className: 'btn btn-ghost',
        title: darkMode ? 'Ativar modo claro' : 'Ativar modo escuro',
        'aria-label': darkMode ? 'Ativar modo claro' : 'Ativar modo escuro',
      },
      darkMode ? '☀️' : '🌙',
    ),
  );
};
