import AppClient from '../AppClient';

/**
 * Catch-all App Router entry. The client app (src/App.tsx) reads the current
 * pathname and handles landing (`/`), workspace home (`/app`) and project
 * deep links (`/app/p/<id>`) with its own in-app navigation.
 */
export default function Page() {
  return <AppClient />;
}
