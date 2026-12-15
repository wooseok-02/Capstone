import { createRoot } from 'react-dom/client';
import Pet from './Pet';
import { useKokoTheme } from './useKokoTheme';
function PetWindow(){useKokoTheme();return <Pet/>;}
const root=document.getElementById('root');
if(!root)throw new Error('KOKO pet root missing');
createRoot(root).render(<PetWindow/>);
