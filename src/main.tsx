import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/besley/wght.css'
import { App } from './App'
import './styles/base.css'
import './styles/table.css'
import './styles/room.css'
import './styles/home.css'

createRoot(document.getElementById('root')!).render(<App />)
