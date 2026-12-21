import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { Disc3, House, Settings } from 'lucide-react';
import IndexPage from '../pages/IndexPage';
import DrycellPage from '../pages/DrycellPage';
import ConfigPage from '../pages/ConfigPage';
import TwoDeckPage from '../pages/TwoDeckPage';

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
        </Routes>
        <nav className="App-nav">
          <NavLink
            to="/"
            end
            aria-label="Home"
            className={({ isActive }) => `App-nav-link${isActive ? ' App-nav-link--active' : ''}`}
          >
            <House size={16} />
          </NavLink>
          <NavLink
            to="/decks"
            aria-label="Decks"
            className={({ isActive }) => `App-nav-link${isActive ? ' App-nav-link--active' : ''}`}
          >
            <Disc3 size={16} />
          </NavLink>
          <NavLink
            to="/config"
            aria-label="Config"
            className={({ isActive }) => `App-nav-link${isActive ? ' App-nav-link--active' : ''}`}
          >
            <Settings size={16} />
          </NavLink>
        </nav>
      </div>
    </BrowserRouter>
  );
}
