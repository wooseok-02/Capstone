import { createRoot } from 'react-dom/client';
import Auth from './Auth';
const root=document.getElementById('root');
if(!root)throw new Error('KOKO auth root missing');
createRoot(root).render(<Auth/>);
