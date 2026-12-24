import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';

export async function disconnectFirestore() {
  await disableNetwork(getFirebaseClient().db);
}

export async function reconnectFirestore() {
  await enableNetwork(getFirebaseClient().db);
}