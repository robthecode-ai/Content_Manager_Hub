import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { Component } from 'react'

class BootErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Renderer boot error:', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <main style={{ padding: '24px', color: '#ecf2ff', fontFamily: '"Space Grotesk", sans-serif' }}>
          <h1 style={{ marginTop: 0 }}>Renderer Error</h1>
          <p>The UI failed to render. See error details below.</p>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{this.state.error?.message || String(this.state.error)}</pre>
        </main>
      )
    }
    return this.props.children
  }
}

const root = document.getElementById('root')
if (!root) {
  throw new Error('Root element #root not found in document.')
}

createRoot(root).render(
  <StrictMode>
    <BootErrorBoundary>
      <App />
    </BootErrorBoundary>
  </StrictMode>
)
