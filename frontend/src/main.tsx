import { render } from 'preact';
import '@/ui.css';
import '@/input.scss';
import '@/components/ui/panel.css';
import './pages/client.css';
import './pages/workspace.css';
import App from '@/pages/App';
render(<App />, document.getElementById('root')!);
document.getElementById('boot-help')?.remove();
