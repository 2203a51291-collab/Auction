import { create } from 'zustand'

const USER_STORAGE_KEY = 'ipl-auction-user'
const ROOM_STORAGE_KEY = 'ipl-auction-room-id'
const TEAM_STORAGE_KEY = 'ipl-auction-team-name'

function generateGuestUser() {
  const userId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `guest-${Date.now()}`
  const shortId = userId.slice(0, 6).toUpperCase()

  return {
    userId,
    name: `Guest ${shortId}`,
    email: `guest-${shortId.toLowerCase()}@local.auction`,
    image: `https://api.dicebear.com/8.x/initials/svg?seed=Guest+${shortId}`
  }
}

function readJson(key) {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) : null
  } catch {
    return null
  }
}

export const useAuctionStore = create((set) => ({
  user: (() => {
    const savedUser = readJson(USER_STORAGE_KEY)
    if (savedUser?.userId) {
      return savedUser
    }

    const guestUser = generateGuestUser()
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(guestUser))
    return guestUser
  })(),
  roomId: localStorage.getItem(ROOM_STORAGE_KEY) || '',
  teamName: localStorage.getItem(TEAM_STORAGE_KEY) || '',
  roomState: null,
  toast: '',

  setUser: (user) => {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user))
    set({ user })
  },

  logout: () => {
    localStorage.removeItem(USER_STORAGE_KEY)
    localStorage.removeItem(ROOM_STORAGE_KEY)
    localStorage.removeItem(TEAM_STORAGE_KEY)
    set({ user: null, roomId: '', teamName: '', roomState: null })
  },

  setRoomId: (roomId) => {
    localStorage.setItem(ROOM_STORAGE_KEY, roomId)
    set({ roomId })
  },

  clearRoom: () => {
    localStorage.removeItem(ROOM_STORAGE_KEY)
    localStorage.removeItem(TEAM_STORAGE_KEY)
    set({ roomId: '', teamName: '', roomState: null })
  },

  setTeamName: (teamName) => {
    localStorage.setItem(TEAM_STORAGE_KEY, teamName)
    set({ teamName })
  },

  setRoomState: (roomState) => set({ roomState }),

  setToast: (toast) => {
    set({ toast })
    if (toast) {
      setTimeout(() => set({ toast: '' }), 2500)
    }
  }
}))
