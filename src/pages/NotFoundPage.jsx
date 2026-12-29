import React from 'react';
import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <main className="not-found-page">
      <span className="not-found-page__code">404</span>
      <h2 className="not-found-page__title">Page not found</h2>
      <p className="not-found-page__subtitle">
        The URL you opened doesn&apos;t match any page in YouTube Library.
      </p>
      <div className="not-found-page__actions">
        <Link to="/" className="home-hero__btn home-hero__btn--primary">
          Back to Home
        </Link>
        <Link to="/videos" className="home-hero__btn home-hero__btn--secondary">
          All Videos
        </Link>
        <Link to="/movies" className="home-hero__btn home-hero__btn--secondary">
          Movies
        </Link>
        <Link to="/singers" className="home-hero__btn home-hero__btn--secondary">
          Singers
        </Link>
      </div>
    </main>
  );
}
