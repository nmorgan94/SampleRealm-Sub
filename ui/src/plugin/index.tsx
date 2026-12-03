import { createRoot } from 'react-dom/client';
import { SubEditor } from '../SubEditor.tsx';
import { subBackend } from './subBackend.ts';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

try {
  root.render(<SubEditor backend={subBackend()} />);
} catch (error) {
  console.error(error);
  root.render(<pre className="p-5 text-fg">{`The editor couldn't connect to the plugin.\n${error}`}</pre>);
}
