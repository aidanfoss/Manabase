// frontend/src/pages/NotFound.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import EdgeCard from '../components/EdgeCard';

export default function NotFound() {
  return (
    <div className="dg not-found">
      <EdgeCard name="404" kind="missing" decorative />
      <div>
        <h1>404 - Page Not Found</h1>
        <p>The page you are looking for has been tapped, countered, or does not exist.</p>
        <div className="not-found-links">
          <Link className="dg-btn primary" to="/">Return Home</Link>
          <Link className="dg-btn" to="/builder">Open Deckbuilder</Link>
        </div>
      </div>
    </div>
  );
}
