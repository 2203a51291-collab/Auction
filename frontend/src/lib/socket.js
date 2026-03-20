import { io } from 'socket.io-client'

const backendUrl = import.meta.env.VITE_BACKEND_URL?.trim()

export function createSocket() {
  const socketUrl = backendUrl || undefined

  return io(socketUrl, {
    path: '/socket.io',
    transports: ['websocket'],
    autoConnect: true,
    reconnection: true
  })
}
