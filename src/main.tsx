import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './index.css';

const root = document.getElementById('root');
if (!root) throw Error('Application root missing');
createRoot(root).render(<App />);
