import { getFirestore } from 'firebase/firestore/lite';
import { app, ensureAppCheck } from './firebase';

ensureAppCheck();

/** Instancia diferida de Cloud Firestore Lite para no acoplarla al arranque de Auth. */
export const fs = getFirestore(app);
