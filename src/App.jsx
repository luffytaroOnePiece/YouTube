import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { LibraryProvider } from './context/LibraryContext';
import AppLayout from './layouts/AppLayout';
import HomeRoute from './pages/HomeRoute';
import VideosPage from './pages/VideosPage';
import MoviesPage from './pages/MoviesPage';
import MovieDetailRoute from './pages/MovieDetailRoute';
import PersonDetailRoute from './pages/PersonDetailRoute';
import SingersPage from './pages/SingersPage';
import SingerDetailRoute from './pages/SingerDetailRoute';
import LatestPage from './pages/LatestPage';
import SuggestionsPage from './pages/SuggestionsPage';
import ScriptsRoute from './pages/ScriptsRoute';
import WatchRoute from './pages/WatchRoute';
import NotFoundPage from './pages/NotFoundPage';
import './styles/App.css';
import './styles/home/Home.css';

const ROUTER_BASENAME = (import.meta.env.BASE_URL || '/').replace(/\/$/, '') || '/';

function App() {
  return (
    <BrowserRouter basename={ROUTER_BASENAME}>
      <LibraryProvider>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<HomeRoute />} />
            <Route path="videos" element={<VideosPage mode="all" />} />
            <Route path="favorites" element={<VideosPage mode="favorites" />} />
            <Route path="tags/:tagName" element={<VideosPage mode="tag" />} />
            <Route path="watch/:videoId" element={<WatchRoute />} />
            <Route path="movies" element={<MoviesPage />}>
              <Route path=":movieId" element={<MovieDetailRoute />}>
                <Route path="person/:personId" element={<PersonDetailRoute />} />
              </Route>
            </Route>
            <Route path="singers" element={<SingersPage />}>
              <Route path=":singerId" element={<SingerDetailRoute />} />
            </Route>
            <Route path="latest" element={<LatestPage />} />
            <Route path="suggestions" element={<SuggestionsPage />} />
            <Route path="scripts" element={<ScriptsRoute />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </LibraryProvider>
    </BrowserRouter>
  );
}

export default App;
