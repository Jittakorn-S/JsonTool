import { useEffect, useState } from 'react';
import ComparePage from '../features/json-compare/ComparePage';
import FormatterPage from '../features/json-formatter/FormatterPage';
import JwtPage from '../features/jwt-decoder/JwtPage';
import PdfPage from '../features/base64-pdf/PdfPage';
import ExcelPage from '../features/base64-excel/ExcelPage';
import ImageCheckerPage from '../features/image-checker/ImageCheckerPage';

type ThemePreference = 'system' | 'light' | 'dark';
type ResolvedTheme = 'light' | 'dark';

const navigation = [
  { id: 'excel', label: 'Base64 to Excel', icon: '▦' },
  { id: 'pdf', label: 'Base64 to PDF', icon: '▤' },
  { id: 'image-checker', label: 'Image Type Checker', icon: '▧' },
  { id: 'compare', label: 'JSON Compare', icon: '⇄' },
  { id: 'formatter', label: 'JSON Formatter', icon: '{ }' },
  { id: 'jwt', label: 'JWT Decoder', icon: '⚿' },
  { id: 'settings', label: 'Settings', icon: '⚙' },
];

function initialTheme(): ThemePreference {
  try {
    const stored = localStorage.getItem('devkit-local-theme');
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
  } catch {
    return 'dark';
  }
  return 'dark';
}

export default function App() {
  const [page, setPage] = useState('formatter');
  const [themePreference, setThemePreference] = useState<ThemePreference>(initialTheme);
  const [systemDark, setSystemDark] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [editorFontSize, setEditorFontSize] = useState(14);
  const [lineWrapping, setLineWrapping] = useState(true);
  const theme: ResolvedTheme = themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference;

  useEffect(() => {
    if (!window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!event.altKey || !/^[1-7]$/.test(event.key)) return;
      const target = event.target as HTMLElement;
      if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const index = Number(event.key) - 1;
      if (navigation[index]) {
        event.preventDefault();
        setPage(navigation[index].id);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function changeTheme(value: ThemePreference) {
    setThemePreference(value);
    try {
      localStorage.setItem('devkit-local-theme', value);
    } catch {
      // Theme selection remains available when browser storage is blocked.
    }
    if (value !== 'system') document.documentElement.dataset.theme = value;
    else document.documentElement.dataset.theme = systemDark ? 'dark' : 'light';
  }

  const activeLabel = navigation.find((item) => item.id === page)?.label ?? 'JSON Formatter';

  function renderPage() {
    if (page === 'compare') return <ComparePage theme={theme} fontSize={editorFontSize} lineWrapping={lineWrapping} />;
    if (page === 'pdf') return <PdfPage />;
    if (page === 'excel') return <ExcelPage />;
    if (page === 'jwt') return <JwtPage />;
    if (page === 'image-checker') return <ImageCheckerPage />;
    if (page === 'settings') return <SettingsPage themePreference={themePreference} onThemeChange={changeTheme} fontSize={editorFontSize} onFontSizeChange={setEditorFontSize} lineWrapping={lineWrapping} onLineWrappingChange={setLineWrapping} />;
    return <FormatterPage theme={theme} fontSize={editorFontSize} lineWrapping={lineWrapping} />;
  }

  return (
    <div className={`app${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      <aside className="sidebar" aria-label="Application sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">D</div>
          {!sidebarCollapsed && <div>
            <div className="brand-name">DevKit Local</div>
            <div className="brand-sub">OFFLINE TOOLKIT</div>
          </div>}
        </div>
        <button className="sidebar-toggle" type="button" aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'} onClick={() => setSidebarCollapsed(!sidebarCollapsed)}>{sidebarCollapsed ? '›' : '‹'}</button>
        <nav className="nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <button
              aria-current={page === item.id ? 'page' : undefined}
              aria-label={item.label}
              aria-keyshortcuts={`Alt+${navigation.indexOf(item) + 1}`}
              title={`${item.label} · Alt+${navigation.indexOf(item) + 1}`}
              className={page === item.id ? 'active' : ''}
              key={item.id}
              onClick={() => setPage(item.id)}
              type="button"
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              {!sidebarCollapsed && item.label}
            </button>
          ))}
        </nav>
        {!sidebarCollapsed && <p className="privacy-card">Your content stays in this browser tab. No network or cloud storage.</p>}
        {!sidebarCollapsed && <span className="version">DEVKIT LOCAL · 1.0.0</span>}
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>DevKit Local</span>
            <span aria-hidden="true">›</span>
            <strong>{activeLabel}</strong>
          </div>
          <div className="topbar-actions">
            <span className="pill" role="status"><span className="dot" />Offline / No network</span>
          </div>
        </header>
        {renderPage()}
      </main>
    </div>
  );
}

function SettingsPage({ themePreference, onThemeChange, fontSize, onFontSizeChange, lineWrapping, onLineWrappingChange }: {
  themePreference: ThemePreference;
  onThemeChange: (value: ThemePreference) => void;
  fontSize: number;
  onFontSizeChange: (value: number) => void;
  lineWrapping: boolean;
  onLineWrappingChange: (value: boolean) => void;
}) {
  return <section className="page tool-page" aria-labelledby="settings-title">
    <div className="tool-heading"><div><p className="eyebrow">PREFERENCES</p><h1 id="settings-title">Settings</h1></div></div>
    <div className="settings-row"><div><strong>Appearance</strong><p>Choose how DevKit Local looks on this device.</p></div>
      <div className="segmented" role="group" aria-label="Theme">
        {(['system', 'light', 'dark'] as const).map((value) => <button key={value} aria-pressed={themePreference === value} onClick={() => onThemeChange(value)} type="button">{value[0].toUpperCase() + value.slice(1)}</button>)}
      </div>
    </div>
    <div className="settings-row"><div><strong>Editor</strong><p>Editor preferences apply while this tab is open.</p></div>
      <div className="editor-settings"><label>Font size<select aria-label="Editor font size" value={fontSize} onChange={(event) => onFontSizeChange(Number(event.target.value))}><option value={12}>12 px</option><option value={14}>14 px</option><option value={16}>16 px</option><option value={18}>18 px</option></select></label>
        <label><input aria-label="Editor line wrapping" type="checkbox" checked={lineWrapping} onChange={(event) => onLineWrappingChange(event.target.checked)} /> Line wrapping</label></div>
    </div>
    <div className="settings-row"><div><strong>Privacy</strong><p>Inputs and results are kept in tab memory only. Theme preference is the only stored setting.</p></div><span className="privacy-label">Local only</span></div>
    <p className="muted-note">Keyboard navigation: Alt+1 through Alt+7. Browser memory is released according to browser lifecycle when the tab closes.</p>
  </section>;
}
