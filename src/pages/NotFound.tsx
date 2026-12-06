import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="page center">
      <p className="kicker">404 · Destination Unreachable</p>
      <h1>No route to that page</h1>
      <p className="lead">The link may be outdated. Head back and pick a lesson.</p>
      <Link to="/" className="btn primary">Go home</Link>
    </div>
  );
}
