// @ts-nocheck
import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuth, can, canAny } from './features/auth';
import { DashboardView } from './features/dashboard';
import { FilesView } from './features/files';
import { ClientsView } from './features/pcp/clients';
import { PopulatorView } from './features/populator';
import { PriceCatalogView, type PriceCatalogPage } from './features/commercial/price-catalog';
import { RoadmapView } from './features/roadmap';
import { ServiceOrderDeleteView, ServiceOrderView } from './features/service-orders';
import { UsersView } from './features/admin/users';
import { CleanSidebar, CleanTopBar, OperationalPlaceholder, SIDEBAR_ITEMS, viewFromPath } from './app/navigation';

const App = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [view, setView] = useState(() => viewFromPath(location.pathname));
  const [priceCatalogPage, setPriceCatalogPage] = useState<PriceCatalogPage>({ mode: 'list' });
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('rkm-theme') === 'dark');
  const [topBarVisible, setTopBarVisible] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const topBarTimeout = useRef(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    localStorage.setItem('rkm-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(
    () => () => {
      if (topBarTimeout.current) window.clearTimeout(topBarTimeout.current);
    },
    [],
  );

  useEffect(() => {
    setView(viewFromPath(location.pathname));
    setMobileSidebarOpen(false);
  }, [location.pathname]);

  const hideTopBar = () => {
    setTopBarVisible(false);
    topBarTimeout.current = window.setTimeout(() => {
      setTopBarVisible(true);
      topBarTimeout.current = null;
    }, 30000);
  };

  const handleSetView = (nextView) => {
    if (nextView !== 'commercial-price-catalog') setPriceCatalogPage({ mode: 'list' });
    navigate(`/${nextView}`);
  };

  const renderView = () => {
    const route = SIDEBAR_ITEMS.find((item) => item.key === view);

    if (route?.disabled) {
      return React.createElement('main', { className: 'p-6 text-slate-300' }, 'Esta funcionalidade está indisponível.');
    }

    if (route && !canAny(user, route.permissions || [])) {
      return React.createElement('main', { className: 'p-6 text-slate-300' }, 'Você não tem permissão para acessar esta página.');
    }

    if (view === 'workshop-benches') return React.createElement(OperationalPlaceholder, { item: route });
    if (view === 'pcp-clients') return React.createElement(ClientsView);
    if (view === 'users') return React.createElement(UsersView);
    if (view === 'files') return React.createElement(FilesView);
    if (view === 'commercial-price-catalog') {
      return React.createElement(PriceCatalogView, {
        page: priceCatalogPage,
        onPageChange: setPriceCatalogPage,
        readOnly: !can(user, 'price_catalog.manage'),
        canCreate: can(user, 'price_catalog.create') || can(user, 'price_catalog.manage'),
      });
    }
    if (view === 'populator') return React.createElement(PopulatorView);
    const deleteOrderMatch = location.pathname.match(/^\/delete\/(.+)$/);
    if (deleteOrderMatch) return React.createElement(ServiceOrderDeleteView, { id: decodeURIComponent(deleteOrderMatch[1]), user });
    if (view === 'receiving') return React.createElement(ServiceOrderView, { user });
    if (view === 'dashboard') {
      return React.createElement(DashboardView, {
        user,
        onOpenServiceEntry: () => navigate('/receiving'),
      });
    }
    if (view === 'roadmap') return React.createElement(RoadmapView);

    const operationalItem = SIDEBAR_ITEMS.find((item) => item.key === view && item.placeholder);
    return operationalItem ? React.createElement(OperationalPlaceholder, { item: operationalItem }) : null;
  };

  return React.createElement(
    'div',
    { className: 'app-shell min-h-screen flex bg-rkmbg text-slate-200' },
    React.createElement(CleanSidebar, {
      view,
      setView: handleSetView,
      mobileOpen: mobileSidebarOpen,
      onClose: () => setMobileSidebarOpen(false),
      authenticatedUser: user,
      activeRole: user?.role,
      onLogout: logout,
    }),
    React.createElement(
      'main',
      { className: 'flex-1 min-w-0' },
      topBarVisible &&
        React.createElement(CleanTopBar, {
          view,
          darkMode,
          onToggleDarkMode: () => setDarkMode((value) => !value),
          onToggleSidebar: () => setMobileSidebarOpen((open) => !open),
          onHide: hideTopBar,
          onOpenRoadmap: () => handleSetView('roadmap'),
          subpageTitle:
            view === 'commercial-price-catalog' && priceCatalogPage.mode !== 'list'
              ? priceCatalogPage.mode === 'edit'
                ? 'Editar cadastro'
                : 'Novo cadastro'
              : undefined,
          onSubpageBack: () => setPriceCatalogPage({ mode: 'list' }),
        }),
      renderView(),
    ),
  );
};

export default App;
