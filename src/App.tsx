import { HashRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { LessonPage } from './pages/LessonPage';
import { LabPage, LabsIndex } from './pages/Labs';
import { NotFound } from './pages/NotFound';
import { ExploreIndex, ExplorePage } from './pages/Explore';
import { LearnIndex } from './pages/Learn';

// HashRouter so the static build works on any host (GitHub Pages, file server) without rewrite rules.
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="learn" element={<LearnIndex />} />
          <Route path="learn/:lessonId" element={<LessonPage />} />
          <Route path="explore" element={<ExploreIndex />} />
          <Route path="explore/:scenarioId" element={<ExplorePage />} />
          <Route path="labs" element={<LabsIndex />} />
          <Route path="labs/:labId" element={<LabPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
