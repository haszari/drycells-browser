import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { Disc3, Settings, Turntable } from 'lucide-react';
import IndexPage from '../pages/IndexPage';
import DrycellPage from '../pages/DrycellPage';
import ConfigPage from '../pages/ConfigPage';
import TwoDeckPage from '../pages/TwoDeckPage';
import ComponentLibraryPage from '../pages/ComponentLibraryPage';

export default function ApiApp() {
  return (
    <BrowserRouter>
      <div className="App">
        <Routes>
          <Route path="/" element={<IndexPage />} />
          <Route path="/drycells/:id" element={<DrycellPage />} />
          <Route path="/drycells/:id/edit" element={<DrycellPage />} />
          <Route path="/decks" element={<TwoDeckPage />} />
          <Route path="/config" element={<ConfigPage />} />
          <Route path="/components" element={<ComponentLibraryPage />} />
        </Routes>
        <nav className="App-nav">
          <div className="App-nav-group">
            <NavLink
              to="/"
              end
              aria-label="Home"
              className={({ isActive }) => `App-nav-link${isActive ? ' App-nav-link--active' : ''}`}
            >
              <Disc3 size={16} />
            </NavLink>
            <NavLink
              to="/decks"
              aria-label="Decks"
              className={({ isActive }) => `App-nav-link${isActive ? ' App-nav-link--active' : ''}`}
            >
              <Turntable size={16} />
            </NavLink>
          </div>
          <div className="App-nav-group">
            <NavLink
              to="/config"
              aria-label="Config"
              className={({ isActive }) => `App-nav-link${isActive ? ' App-nav-link--active' : ''}`}
            >
              <Settings size={16} />
            </NavLink>
          </div>
        </nav>
      </div>
    </BrowserRouter>
  );
}
