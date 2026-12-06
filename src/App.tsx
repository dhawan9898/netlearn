import { HashRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { LessonPage } from './pages/LessonPage';
import { LabPage, LabsIndex } from './pages/Labs';
import { NotFound } from './pages/NotFound';

// HashRouter so the static build works on any host (GitHub Pages, file server) without rewrite rules.
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="learn/:lessonId" element={<LessonPage />} />
          <Route path="labs" element={<LabsIndex />} />
          <Route path="labs/:labId" element={<LabPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
