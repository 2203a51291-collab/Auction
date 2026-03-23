import { io } from 'socket.io-client'

const backendUrl = import.meta.env.VITE_BACKEND_URL?.trim()

function getRuntimeBackendUrl() {
  if (backendUrl) return backendUrl

  if (typeof window === 'undefined') {
    return 'http://127.0.0.1:4000'
  }

  const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:'
  const host = window.location.hostname || '127.0.0.1'
  return `${protocol}//${host}:4000`
}

export function createSocket() {
  const socketUrl = getRuntimeBackendUrl()

  return io(socketUrl, {
    path: '/socket.io',
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true
  })
}
