const DB_NAME = 'stillspace-zen-studio';
const DB_VERSION = 1;
const STORE_NAME = 'scenes';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open the scene library.'));
  });
}

async function withStore(mode, operation) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const request = operation(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The scene library request failed.'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => reject(transaction.error ?? new Error('The scene library transaction failed.'));
  });
}

export function listScenes() {
  return withStore('readonly', (store) => store.getAll()).then((scenes) => scenes.sort((a, b) => b.updatedAt - a.updatedAt));
}

export function saveScene(scene) {
  return withStore('readwrite', (store) => store.put(scene));
}

export function deleteScene(id) {
  return withStore('readwrite', (store) => store.delete(id));
}
