import { useEffect, useState } from 'react'
import { cleanCode, isCode } from '../shared/config'
import { CardDefs } from './ui/CardFace'
import { Home } from './ui/Home'
import { TableScreen } from './ui/TableScreen'

const codeInAddress = () => {
  const m = /^\/t\/([^/]+)\/?$/.exec(location.pathname)
  const c = m ? cleanCode(decodeURIComponent(m[1])) : ''
  return isCode(c) ? c : null
}

export function App() {
  const [code, setCode] = useState(codeInAddress)
  useEffect(() => {
    const f = () => setCode(codeInAddress())
    addEventListener('popstate', f)
    return () => removeEventListener('popstate', f)
  }, [])
  const go = (c: string | null) => {
    history.pushState(null, '', c ? `/t/${c}` : '/')
    setCode(c)
    scrollTo(0, 0)
  }
  return (
    <>
      <CardDefs />
      {code ? <TableScreen key={code} code={code} goHome={() => go(null)} /> : <Home go={go} />}
    </>
  )
}
