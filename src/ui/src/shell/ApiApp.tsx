import { BrowserRouter, Route, Routes } from 'react-router-dom';
import IndexPage from '../pages/IndexPage';
import DrycellPage from '../pages/DrycellPage';

export default function ApiApp() {
  return (
    <BrowserRouter>
      <div className="App">
        <header className="App-header">
          <a className="App-title" href="/">
            Drycells
          </a>
        </header>
        <Routes>
          <Route path="/" element={<IndexPage />} />
          <Route path="/drycells/:id" element={<DrycellPage />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
