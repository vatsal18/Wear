import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import { route } from './route'
import './style.css'

route()

createRoot(document.getElementById('root')!).render(<App />)
