import { io } from 'socket.io-client';

let socketInstance = null;

export function getSocket() {
  if (!socketInstance) {
    socketInstance = io({
      autoConnect: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 12,
      reconnectionDelay: 600,
    });
  }
  return socketInstance;
}

export function emitWithAck(event, payload = {}) {
  const socket = getSocket();
  return new Promise((resolve, reject) => {
    socket.emit(event, payload, (response) => {
      if (!response) {
        reject(new Error('No response from server'));
      } else if (!response.ok) {
        reject(new Error(response.error || 'Action failed'));
      } else {
        resolve(response);
      }
    });
  });
}
