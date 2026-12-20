import { createRoot } from 'react-dom/client';
import { CommandPanel } from './CommandPanel';
import { LabSession } from './lab-session';

export function mountCommands(main: HTMLElement, slug: string, title: string) {
  // Keep the prompt outside the parameter drawer's mirrored controls.
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const session = new LabSession(main, slug);
  root.render(<CommandPanel target={session} lab={title} sandbox={slug === 'circuit-sandbox'} />);
  return () => {
    root.unmount();
    host.remove();
  };
}
