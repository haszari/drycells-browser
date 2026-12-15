import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import IndexPage from '../pages/IndexPage';
import DrycellPage from '../pages/DrycellPage';

export default function ApiApp() {
  return (
    <BrowserRouter>
      <div className="App">
        <header className="App-header">
          <Link className="App-title" to="/">
            Drycells
          </Link>
        </header>
        <Routes>
          <Route path="/" element={<IndexPage />} />
          <Route path="/drycells/:id" element={<DrycellPage />} />
          <Route path="/drycells/:id/edit" element={<DrycellPage />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
