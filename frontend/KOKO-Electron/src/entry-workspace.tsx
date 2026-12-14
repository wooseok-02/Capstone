import { createRoot } from 'react-dom/client';
import Workspace from './Workspace';
const root = document.getElementById('root');
if (!root) throw new Error('KOKO workspace root missing');
createRoot(root).render(<Workspace/>);
