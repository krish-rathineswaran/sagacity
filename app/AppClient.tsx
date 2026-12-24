'use client';

import dynamic from 'next/dynamic';
import { LoaderCircle } from 'lucide-react';
import { LogoMark } from '@/components/Brand';

const App = dynamic(() => import('@/App'), {
  ssr: false,
  loading: () => (
    <div className="boot-screen">
      <div className="grid-backdrop" aria-hidden="true" />
      <div className="boot-inner">
        <LogoMark size={46} />
        <span className="brand-word">Sagacity</span>
        <p>
          <LoaderCircle size={15} className="spin" /> Opening your research workspace…
        </p>
      </div>
    </div>
  ),
});

export default function AppClient() {
  return <App />;
}
