import React, { useEffect, useState } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Sidebar } from '../components/Sidebar';
import { Header } from '../components/Header';
import { handleTallyKeyDown, autoFillZeroIfBlankNumeric } from '../utils/tallyNavigation';
import './AppLayout.css';

const UI_SCALE_STORAGE_KEY = 'jewel_ui_scale';
const SIDEBAR_STORAGE_KEY = 'jewel_sidebar_collapsed';
const VALID_SCALES = ['AUTO', '75', '80', '85', '90', '95', '100', '110'];

export const AppLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [uiScale, setUiScale] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(UI_SCALE_STORAGE_KEY);
      return saved && VALID_SCALES.includes(saved) ? saved : 'AUTO';
    } catch {
      return 'AUTO';
    }
  });

  useEffect(() => {
    if (uiScale === 'AUTO') {
      document.documentElement.removeAttribute('data-ui-scale');
    } else {
      document.documentElement.setAttribute('data-ui-scale', uiScale);
    }
    try {
      localStorage.setItem(UI_SCALE_STORAGE_KEY, uiScale);
    } catch {}
  }, [uiScale]);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      // Skip if a page/component already handled this shortcut (e.g., dropdown close or Tally field step)
      if (e.defaultPrevented) return;

      // Ctrl + B = Toggle Sidebar for full-width billing space on 1366x768 & laptops
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      // Alt + Left = Back, Alt + Right = Forward (Aage)
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (location.pathname !== '/dashboard') {
            if (window.history.length > 1 && location.key !== 'default') {
              navigate(-1);
            } else {
              navigate('/dashboard');
            }
          }
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          navigate(1);
          return;
        }
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const isTextInput =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.isContentEditable);

      // =========================================================================
      // ESCAPE KEY: Smart Tally Back across entire app
      //   1. Close any open suggestion/dropdown flyout
      //   2. Close any open modal / dialog popup
      //   3. If focused in an input/textarea, step backward (Tally) or blur first
      //   4. Otherwise navigate Back to previous screen (or Dashboard)
      // =========================================================================
      if (e.key === 'Escape') {
        // 1. Close open modal/dialog first if any exists
        const openModalCloseBtn = document.querySelector<HTMLButtonElement>(
          '.modal-backdrop .close-btn, .modal-backdrop .modal-close, .modal-backdrop .modal-close-btn, .customer-modal-backdrop .customer-modal-close-btn, [role="dialog"] .close-btn'
        );
        if (openModalCloseBtn && openModalCloseBtn.offsetParent !== null) {
          e.preventDefault();
          openModalCloseBtn.click();
          return;
        }

        // 2. If user is typing inside an input/select/textarea, try Tally previous-field or blur first
        if (isTextInput && activeEl) {
          const movedBack = handleTallyKeyDown(e);
          if (movedBack) return;
          // At first field or standalone search input: blur so a second Esc goes Back cleanly
          e.preventDefault();
          activeEl.blur();
          return;
        }

        // 3. Navigate Back (never exit Dashboard)
        if (location.pathname !== '/dashboard') {
          e.preventDefault();
          if (window.history.length > 1 && location.key !== 'default') {
            navigate(-1);
          } else {
            navigate('/dashboard');
          }
        }
        return;
      }

      // =========================================================================
      // ENTER KEY: Global Tally Forward / Continue (Aage) inside inputs & selects
      // =========================================================================
      if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
        if (
          activeEl &&
          (activeEl.tagName === 'INPUT' || activeEl.tagName === 'SELECT') &&
          (activeEl as HTMLInputElement).type !== 'submit' &&
          (activeEl as HTMLInputElement).type !== 'button' &&
          activeEl.getAttribute('aria-expanded') !== 'true'
        ) {
          handleTallyKeyDown(e);
        }
      }
    };

    // Capture-phase listener: auto-fill "0" on any blank numeric column when pressing Tab or Enter
    const onAutoZeroCapture = (e: KeyboardEvent) => {
      if ((e.key !== 'Tab' && e.key !== 'Enter') || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      const activeEl = document.activeElement as HTMLElement | null;
      if (!activeEl) return;
      if (e.key === 'Enter' && (e.shiftKey || activeEl.getAttribute('aria-expanded') === 'true')) {
        return;
      }
      autoFillZeroIfBlankNumeric(activeEl);
    };

    window.addEventListener('keydown', onAutoZeroCapture, true);
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', onAutoZeroCapture, true);
      window.removeEventListener('keydown', onGlobalKeyDown);
    };
  }, [navigate, location.pathname, location.key]);

  return (
    <div className="app-shell">
      <Sidebar collapsed={sidebarCollapsed} />
      <div className="app-main-viewport">
        <Header
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={toggleSidebar}
          uiScale={uiScale}
          onChangeUiScale={setUiScale}
        />
        <main className="app-content-area">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
